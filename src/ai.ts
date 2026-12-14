/**
 * Optional "smarter cards" with your own Gemini API key.
 *
 * The on-device extractor picks the passages; Gemini then reads each chapter and,
 * for every card, writes a headline, a plain-language explanation (the context a
 * reader needs without having read the book), a takeaway, and a usefulness rating
 * that the Reed recommender uses. Chapter summaries get rewritten key points.
 *
 * The key is stored only in this browser (IndexedDB, never in backups) and is sent
 * only to Google's Gemini API, together with the chapter text. One request per
 * chapter, paced to stay inside the free tier's rate limits.
 */
// Loaded lazily so the pure helpers below can be unit tested without IndexedDB.
const db = async () => (await import('./db')).db();
import type { Book, Idea } from './types';

const API = 'https://generativelanguage.googleapis.com/v1beta';
const KV = 'gemini';
/** Bump to re-run cards made by an older prompt. */
export const AI_VERSION = 1;
const FALLBACK_MODEL = 'gemini-2.5-flash';
const FALLBACK_LITE = 'gemini-2.5-flash-lite';
const GAP_MS = 6500; // ~9 requests a minute, inside Flash's free-tier limit
const MAX_CHARS = 60_000; // chapter text sent per request

export interface AiConfig {
  key: string;
  model?: string;
  /** Flash-Lite model to switch to when the main model's limit is reached. */
  lite?: string;
  enabled: boolean;
  error?: string;
}

export interface AiStatus {
  running: boolean;
  /** What it is doing right now, e.g. waiting out a rate limit. */
  note?: string;
  /** True once this run switched to Flash-Lite because Flash hit a limit. */
  lite?: boolean;
  done: number;
  total: number;
  error?: string;
}

export const getAi = async (): Promise<AiConfig | undefined> => (await (await db()).get('kv', KV)) as AiConfig | undefined;
const setAi = async (c: AiConfig | undefined) => {
  const d = await db();
  if (c) await d.put('kv', c, KV);
  else await d.delete('kv', KV);
};

let status: AiStatus = { running: false, done: 0, total: 0 };
export const aiStatus = (): AiStatus => status;
const emit = (patch: Partial<AiStatus>) => {
  status = { ...status, ...patch };
  window.dispatchEvent(new CustomEvent('ai-progress', { detail: status }));
};

class ApiError extends Error {
  code: number;
  retryMs: number;
  /** A per-day quota (not per-minute): waiting a few seconds won't help. */
  daily: boolean;
  constructor(message: string, code: number, retryMs = 0, daily = false) {
    super(message);
    this.code = code;
    this.retryMs = retryMs;
    this.daily = daily;
  }
}

const TIMEOUT_MS = 90_000;

async function call(key: string, path: string, body?: unknown): Promise<any> {
  // Never wait forever on one request (a phone switching networks can leave it hanging).
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${API}/${path}`, {
      method: body ? 'POST' : 'GET',
      signal: ctrl.signal,
      headers: { 'x-goog-api-key': key, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      referrerPolicy: 'no-referrer',
    });
    if (res.ok) return await res.json();
  } catch (e) {
    throw new ApiError((e as Error).name === 'AbortError' ? 'Gemini took too long to answer' : 'Network error, retrying', 0);
  } finally {
    clearTimeout(timer);
  }
  let msg = `Gemini error ${res.status}`;
  let retryMs = 0;
  let daily = false;
  try {
    const j = await res.json();
    msg = j?.error?.message ?? msg;
    daily = /per ?day|PerDay|daily/i.test(JSON.stringify(j?.error ?? ''));
    const retry = j?.error?.details?.find((d: any) => d.retryDelay)?.retryDelay as string | undefined;
    if (retry) retryMs = parseFloat(retry) * 1000;
  } catch {
    /* not JSON */
  }
  throw new ApiError(msg, res.status, retryMs, daily);
}

type ModelInfo = { name: string; supportedGenerationMethods?: string[] };

function newest(models: ModelInfo[], re: RegExp): string | undefined {
  const ok = models
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
    .map((m) => m.name.replace(/^models\//, ''))
    .filter((n) => re.test(n));
  const ver = (n: string) => parseFloat(n.match(/^gemini-(\d+(?:\.\d+)?)/)?.[1] ?? '0');
  ok.sort((a, b) => ver(b) - ver(a) || a.length - b.length);
  return ok[0];
}

/** Newest general Flash model this key can use (fast, good quality, in the free tier). */
export function pickModel(models: ModelInfo[]): string {
  return newest(models, /^gemini-\d+(\.\d+)?-flash(-\d+|-latest)?$/) ?? FALLBACK_MODEL;
}

/** Newest Flash-Lite model: used when Flash hits its rate or daily limit (it has more free requests). */
export function pickLite(models: ModelInfo[]): string {
  return newest(models, /^gemini-\d+(\.\d+)?-flash-lite(-\d+|-latest)?$/) ?? FALLBACK_LITE;
}

/** Check the key and pick a model. Throws with a readable message on a bad key. */
export async function connectAi(key: string): Promise<AiConfig> {
  key = key.trim();
  if (!key) throw new Error('Paste your Gemini API key first');
  let model = FALLBACK_MODEL;
  let lite = FALLBACK_LITE;
  try {
    const list = await call(key, 'models?pageSize=200');
    model = pickModel(list.models ?? []);
    lite = pickLite(list.models ?? []);
  } catch (e) {
    if (e instanceof ApiError && (e.code === 400 || e.code === 401 || e.code === 403)) throw new Error('Gemini did not accept this key');
    throw new Error(`Could not reach Gemini: ${(e as Error).message}`);
  }
  const cfg: AiConfig = { key, model, lite, enabled: true };
  await setAi(cfg);
  return cfg;
}

export async function disconnectAi(): Promise<void> {
  await setAi(undefined);
  emit({ running: false, error: undefined });
}

/* ---------- the prompt ---------- */

const SYSTEM = `You turn passages from a reader's own ebook into short learning cards for a vertical, reels-style reading app.
Rules:
- Stay faithful to the book. Never invent facts, numbers, studies or advice the chapter does not support.
- Write for someone who has NOT read the book: explain names, terms and "this/that" references.
- Plain, vivid, concrete language. No hype, no emojis, no hashtags, no "the author says".
- Use the language the book is written in.`;

function prompt(book: Book, chapterTitle: string, text: string, cards: Idea[], summary: Idea | undefined): string {
  const list = cards.map((c) => ({ id: c.id, excerpt: c.text }));
  return [
    `Book: "${book.title}"${book.author ? ` by ${book.author}` : ''}`,
    `Chapter: ${chapterTitle || '(untitled)'}`,
    '',
    'CHAPTER TEXT:',
    text.length > MAX_CHARS ? text.slice(0, MAX_CHARS) + '\n[…chapter continues]' : text,
    '',
    'CARDS (excerpts picked from this chapter):',
    JSON.stringify(list),
    '',
    'For EVERY card return:',
    '- id: the same id',
    '- title: a headline of at most 10 words that states the insight as a claim (or a sharp question). Not a vague label like "Physical function".',
    '- gist: ONE sentence (max 30 words) that explains the idea in plain words, with the context needed to understand the excerpt.',
    '- takeaway: ONE sentence (max 25 words): something concrete the reader can do, or why the idea matters in their life. Grounded in the chapter.',
    '- takeawayKind: "try" if it is an action, "why" if it is a reason it matters.',
    '- usefulness: 1–5. 5 = an insight a curious reader is glad to learn; 3 = fine; 1 = a story fragment, filler, or meaningless on its own.',
    summary ? 'Also return chapter: { points: the chapter\'s 3 most important ideas, one sentence each (max 22 words), in reading order; concepts: up to 4 key concepts, 1–3 words each }.' : '',
  ].join('\n');
}

const SCHEMA = (withChapter: boolean) => ({
  type: 'OBJECT',
  properties: {
    cards: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          id: { type: 'STRING' },
          title: { type: 'STRING' },
          gist: { type: 'STRING' },
          takeaway: { type: 'STRING' },
          takeawayKind: { type: 'STRING', enum: ['try', 'why'] },
          usefulness: { type: 'INTEGER' },
        },
        required: ['id', 'title', 'gist', 'takeaway', 'takeawayKind', 'usefulness'],
      },
    },
    ...(withChapter
      ? {
          chapter: {
            type: 'OBJECT',
            properties: { points: { type: 'ARRAY', items: { type: 'STRING' } }, concepts: { type: 'ARRAY', items: { type: 'STRING' } } },
            required: ['points', 'concepts'],
          },
        }
      : {}),
  },
  required: withChapter ? ['cards', 'chapter'] : ['cards'],
});

export interface AiReply {
  cards: { id: string; title: string; gist: string; takeaway: string; takeawayKind: 'try' | 'why'; usefulness: number }[];
  chapter?: { points: string[]; concepts: string[] };
}

const clean = (s: unknown, max: number): string =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .replace(/^["“]|["”]$/g, '')
    .trim()
    .slice(0, max);

/** Merge Gemini's answer into the cards (pure, unit tested). Originals are kept in `ai`. */
export function applyReply(cards: Idea[], summary: Idea | undefined, reply: AiReply): Idea[] {
  const out: Idea[] = [];
  const byId = new Map((reply.cards ?? []).map((c) => [c.id, c]));
  for (const card of cards) {
    const r = byId.get(card.id);
    if (!r || !clean(r.title, 120)) continue;
    const orig = card.ai ?? { origTitle: card.title, origTakeaway: card.takeaway, origTakeawayKind: card.takeawayKind };
    const takeaway = clean(r.takeaway, 240);
    out.push({
      ...card,
      title: clean(r.title, 100).replace(/[.]$/, ''),
      gist: clean(r.gist, 260) || undefined,
      takeaway: takeaway || card.takeaway,
      takeawayKind: takeaway ? (r.takeawayKind === 'why' ? 'why' : 'try') : card.takeawayKind,
      ai: { ...orig, v: AI_VERSION, score: Math.max(1, Math.min(5, Math.round(Number(r.usefulness) || 3))) },
    });
  }
  const pts = (reply.chapter?.points ?? []).map((p) => clean(p, 200)).filter(Boolean);
  if (summary && pts.length >= 2) {
    const orig = summary.ai ?? { origTitle: summary.title, origText: summary.text };
    const concepts = (reply.chapter?.concepts ?? []).map((c) => clean(c, 40)).filter(Boolean).slice(0, 4);
    out.push({ ...summary, text: pts.slice(0, 4).map((p) => `• ${p}`).join('\n'), concepts: concepts.length ? concepts : summary.concepts, ai: { ...orig, v: AI_VERSION, score: 4 } });
  }
  return out;
}

/* ---------- the background queue ---------- */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let running: Promise<void> | null = null;

/** Upgrade every card that Gemini hasn't seen yet. Safe to call often; runs once at a time. */
export function runAi(): Promise<void> {
  if (!running) running = work().finally(() => (running = null));
  return running;
}

async function work(): Promise<void> {
  const cfg = await getAi();
  if (!cfg?.enabled || !cfg.key) return;
  const d = await db();
  const books = new Map((await d.getAll('books')).map((b) => [b.id, b]));
  const ideas = (await d.getAll('ideas')).filter((i) => !i.custom && books.has(i.bookId));
  const todo = new Map<string, Idea[]>();
  for (const i of ideas) {
    const k = `${i.bookId}:${i.chapterIndex}`;
    const list = todo.get(k) ?? [];
    list.push(i);
    todo.set(k, list);
  }
  const jobs = [...todo.entries()].filter(([, list]) => list.some((i) => (i.ai?.v ?? 0) < AI_VERSION));
  if (!jobs.length) return emit({ running: false, done: 0, total: 0, error: undefined });
  emit({ running: true, lite: false, done: 0, total: jobs.length, error: undefined });
  let done = 0;
  // Flash first; once it reports a limit, the rest of this run uses Flash-Lite.
  let model = cfg.model ?? FALLBACK_MODEL;
  const lite = cfg.lite ?? FALLBACK_LITE;
  for (const [k, list] of jobs) {
    const [bookId, ci] = k.split(':');
    const chapter = await d.get('chapters', `${bookId}:${ci}`);
    const book = books.get(bookId)!;
    if (!chapter) {
      emit({ done: ++done });
      continue;
    }
    const cards = list.filter((i) => i.kind !== 'summary').sort((a, b) => a.paragraph - b.paragraph);
    const summary = list.find((i) => i.kind === 'summary');
    const body = {
      systemInstruction: { parts: [{ text: SYSTEM }] },
      contents: [{ role: 'user', parts: [{ text: prompt(book, chapter.title, chapter.text, cards, summary) }] }],
      generationConfig: { temperature: 0.4, responseMimeType: 'application/json', responseSchema: SCHEMA(!!summary) },
    };
    let reply: AiReply | null = null;
    for (let attempt = 0; attempt < 4 && !reply; attempt++) {
      emit({ note: `Chapter ${done + 1}: waiting for ${model}…` });
      try {
        const res = await call(cfg.key, `models/${model}:generateContent`, {
          ...body,
          // 2.5 models "think" before answering by default; not needed here and much slower.
          generationConfig: { ...body.generationConfig, ...(/^gemini-2\.5/.test(model) ? { thinkingConfig: { thinkingBudget: 0 } } : {}) },
        });
        const text = res?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? '';
        if (!text) throw new ApiError(`Empty answer (${res?.candidates?.[0]?.finishReason ?? res?.promptFeedback?.blockReason ?? 'unknown'})`, 0);
        reply = JSON.parse(text) as AiReply;
      } catch (e) {
        const err = e instanceof ApiError ? e : new ApiError('Could not read Gemini’s answer', 0);
        if (err.code === 429) {
          if (model !== lite) {
            model = lite; // limit reached: carry on with Flash-Lite straight away
            emit({ lite: true });
            attempt--;
            continue;
          }
          if (err.daily) {
            const error = 'Daily free limit reached on Flash and Flash-Lite. It continues tomorrow, or tap Upgrade now later.';
            emit({ running: false, note: undefined, error });
            return;
          }
          const wait = Math.max(err.retryMs, 15_000);
          emit({ note: `Rate limit reached, retrying in ${Math.round(wait / 1000)} s` });
          await sleep(wait);
          continue;
        }
        if (err.code === 400 || err.code === 401 || err.code === 403 || err.code === 404) {
          const error = err.code === 404 ? `Model ${model} is not available` : err.message;
          await setAi({ ...cfg, error });
          return emit({ running: false, note: undefined, error });
        }
        emit({ note: `${err.message} (try ${attempt + 2} of 4)` });
        if (attempt === 3) break;
        await sleep(4000 * (attempt + 1));
      }
    }
    if (reply) {
      const updated = applyReply(cards, summary, reply);
      // Cards Gemini skipped are marked done so they aren't sent again and again.
      const seen = new Set(updated.map((i) => i.id));
      for (const i of list) if (!seen.has(i.id)) updated.push({ ...i, ai: { ...(i.ai ?? { origTitle: i.title }), v: AI_VERSION, score: i.ai?.score ?? 3 } });
      const tx = d.transaction('ideas', 'readwrite');
      await Promise.all([...updated.map((i) => tx.store.put(i)), tx.done]);
    }
    emit({ done: ++done, note: done < jobs.length ? 'Short pause to stay under the rate limit…' : undefined });
    await sleep(GAP_MS);
  }
  if (cfg.error) await setAi({ ...cfg, error: undefined });
  emit({ running: false, note: undefined });
}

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
const GAP_MS = 7000; // between request starts: under ~9 a minute, inside Flash's free-tier limit
const BATCH = 16; // cards per request in the background
const QUICK = 6; // cards per request for what Reed is about to show
/** Same paragraph split as the extractor (kept local so this file stays testable under node). */
const paragraphsOf = (t: string) => t.split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean);
const NEAR_CHARS = 700; // of the paragraph before and after each card, for context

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
- Stay faithful to the book. Never invent facts, numbers, studies or advice the passages do not support.
- Write for someone who has NOT read the book: explain names, terms and "this/that" references using the surrounding text.
- Plain, vivid, concrete language. No hype, no emojis, no hashtags, no "the author says".
- Use the language the book is written in.`;

/** One card as sent to Gemini: the excerpt plus a little text around it. */
export interface AiItem {
  id: string;
  book: string;
  chapter: string;
  before?: string;
  excerpt: string;
  after?: string;
  /** Summary cards: the chapter's extracted key points, to rewrite. */
  summary?: boolean;
}

function prompt(items: AiItem[]): string {
  return [
    'CARDS (each with the text just before and after it in the book):',
    JSON.stringify(items),
    '',
    'For EVERY card return:',
    '- id: the same id',
    '- title: a headline of at most 10 words that states the insight as a claim (or a sharp question). Not a vague label like "Physical function". For summary cards: the chapter title, tidied.',
    '- gist: ONE sentence (max 30 words) that explains the idea in plain words, with the context needed to understand the excerpt.',
    '- takeaway: ONE sentence (max 25 words): something concrete the reader can do, or why the idea matters in their life. Grounded in the text.',
    '- takeawayKind: "try" if it is an action, "why" if it is a reason it matters.',
    '- usefulness: 1–5. 5 = an insight a curious reader is glad to learn; 3 = fine; 1 = a story fragment, filler, or meaningless on its own.',
    '- For cards with "summary": true, also points (the 3 key ideas, one clear sentence each, max 22 words) and concepts (up to 4 key concepts, 1–3 words each).',
  ].join('\n');
}

const SCHEMA = {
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
          points: { type: 'ARRAY', items: { type: 'STRING' } },
          concepts: { type: 'ARRAY', items: { type: 'STRING' } },
        },
        required: ['id', 'title', 'gist', 'takeaway', 'takeawayKind', 'usefulness'],
      },
    },
  },
  required: ['cards'],
};

export interface AiCardReply {
  id: string;
  title: string;
  gist: string;
  takeaway: string;
  takeawayKind: 'try' | 'why';
  usefulness: number;
  points?: string[];
  concepts?: string[];
}
export interface AiReply {
  cards: AiCardReply[];
}

const clean = (s: unknown, max: number): string =>
  String(s ?? '')
    .replace(/\s+/g, ' ')
    .replace(/^["“]|["”]$/g, '')
    .trim()
    .slice(0, max);

/** Merge Gemini's answer into the cards (pure, unit tested). The book excerpt is never changed; originals are kept in `ai`. */
export function applyReply(cards: Idea[], reply: AiReply): Idea[] {
  const out: Idea[] = [];
  const byId = new Map((reply.cards ?? []).map((c) => [c.id, c]));
  for (const card of cards) {
    const r = byId.get(card.id);
    if (!r) continue;
    if (card.kind === 'summary') {
      const pts = (r.points ?? []).map((p) => clean(p, 200)).filter(Boolean);
      if (pts.length < 2) continue;
      const orig = card.ai ?? { origTitle: card.title, origText: card.text };
      const concepts = (r.concepts ?? []).map((c) => clean(c, 40)).filter(Boolean).slice(0, 4);
      out.push({ ...card, text: pts.slice(0, 4).map((p) => `• ${p}`).join('\n'), concepts: concepts.length ? concepts : card.concepts, ai: { ...orig, v: AI_VERSION, score: 4 } });
      continue;
    }
    if (!clean(r.title, 120)) continue;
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
  return out;
}

/** What Gemini sees for one card: the excerpt and the paragraphs around it. */
export function itemFor(card: Idea, book: Book | undefined, chapterText: string | undefined): AiItem {
  const paras = chapterText ? paragraphsOf(chapterText) : [];
  const cut = (t: string | undefined, fromEnd: boolean) => (!t ? undefined : t.length <= NEAR_CHARS ? t : fromEnd ? '…' + t.slice(-NEAR_CHARS) : t.slice(0, NEAR_CHARS) + '…');
  const summary = card.kind === 'summary';
  return {
    id: card.id,
    book: `${book?.title ?? ''}${book?.author ? ` by ${book.author}` : ''}`,
    chapter: card.chapterTitle,
    ...(summary ? { summary: true, before: cut(paras[0], false) } : { before: cut(paras[card.paragraph - 1], true), after: cut(paras[card.paragraph + 1], false) }),
    excerpt: card.text,
  };
}

/* ---------- the background queue ---------- */

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let running: Promise<void> | null = null;
/** Cards Reed is about to show: they jump the queue and go in small, fast batches. */
const urgent: string[] = [];

/** Upgrade every card that Gemini hasn't seen yet. Safe to call often; runs once at a time. */
export function runAi(): Promise<void> {
  if (!running) running = work().finally(() => (running = null));
  return running;
}

/** Ask for these cards first (Reed calls this for the reels it is about to show). */
export function prioritize(ids: string[]): void {
  for (const id of [...ids].reverse()) {
    const k = urgent.indexOf(id);
    if (k >= 0) urgent.splice(k, 1);
    urgent.unshift(id);
  }
  urgent.length = Math.min(urgent.length, 40);
  void runAi();
}

const needs = (i: Idea) => !i.custom && (i.ai?.v ?? 0) < AI_VERSION;

async function work(): Promise<void> {
  const cfg = await getAi();
  if (!cfg?.enabled || !cfg.key) return;
  const d = await db();
  const books = new Map((await d.getAll('books')).map((b) => [b.id, b]));
  const todo = new Map((await d.getAll('ideas')).filter((i) => needs(i) && books.has(i.bookId)).map((i) => [i.id, i]));
  const total = todo.size;
  if (!total) return emit({ running: false, done: 0, total: 0, error: undefined, note: undefined });
  emit({ running: true, lite: false, done: 0, total, error: undefined, note: undefined });
  const chapters = new Map<string, string | undefined>();
  const chapterText = async (bookId: string, ci: number) => {
    const k = `${bookId}:${ci}`;
    if (!chapters.has(k)) chapters.set(k, (await d.get('chapters', k))?.text);
    return chapters.get(k);
  };

  // Flash first; once it reports a limit, the rest of this run uses Flash-Lite.
  let model = cfg.model ?? FALLBACK_MODEL;
  const lite = cfg.lite ?? FALLBACK_LITE;
  let lastStart = 0;
  let done = 0;
  let failures = 0;

  while (todo.size) {
    // Next batch: urgent cards first (small batch, fast answer), else the next cards in reading order.
    const quick = urgent.filter((id) => todo.has(id));
    urgent.length = 0;
    let batch: Idea[];
    if (quick.length) batch = quick.slice(0, QUICK).map((id) => todo.get(id)!);
    else {
      const first = todo.values().next().value as Idea;
      const same = [...todo.values()].filter((i) => i.bookId === first.bookId).sort((a, b) => a.chapterIndex - b.chapterIndex || a.paragraph - b.paragraph);
      batch = same.slice(0, BATCH);
    }
    const items: AiItem[] = [];
    for (const c of batch) items.push(itemFor(c, books.get(c.bookId), await chapterText(c.bookId, c.chapterIndex)));

    const wait = lastStart + (quick.length ? 3000 : GAP_MS) - Date.now();
    if (wait > 0) {
      emit({ note: 'Short pause to stay under the rate limit…' });
      await sleep(wait);
    }
    lastStart = Date.now();
    emit({ note: quick.length ? `Upgrading the cards you’re about to see (${model})…` : `Asking ${model} for ${batch.length} cards…` });
    let reply: AiReply | null = null;
    try {
      const res = await call(cfg.key, `models/${model}:generateContent`, {
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [{ role: 'user', parts: [{ text: prompt(items) }] }],
        generationConfig: {
          temperature: 0.4,
          responseMimeType: 'application/json',
          responseSchema: SCHEMA,
          // 2.5 models "think" before answering by default; not needed here and much slower.
          ...(/^gemini-2\.5/.test(model) ? { thinkingConfig: { thinkingBudget: 0 } } : {}),
        },
      });
      const text = res?.candidates?.[0]?.content?.parts?.map((p: any) => p.text ?? '').join('') ?? '';
      if (!text) throw new ApiError(`Empty answer (${res?.candidates?.[0]?.finishReason ?? res?.promptFeedback?.blockReason ?? 'unknown'})`, 0);
      reply = JSON.parse(text) as AiReply;
      failures = 0;
    } catch (e) {
      const err = e instanceof ApiError ? e : new ApiError('Could not read Gemini’s answer', 0);
      urgent.unshift(...quick); // try those again first
      if (err.code === 429) {
        if (model !== lite) {
          model = lite; // limit reached: carry on with Flash-Lite straight away
          emit({ lite: true });
          continue;
        }
        if (err.daily) {
          emit({ running: false, note: undefined, error: 'Daily free limit reached on Flash and Flash-Lite. It continues tomorrow, or tap Upgrade now later.' });
          return;
        }
        const pause = Math.max(err.retryMs, 15_000);
        emit({ note: `Rate limit reached, retrying in ${Math.round(pause / 1000)} s` });
        await sleep(pause);
        continue;
      }
      if (err.code === 400 || err.code === 401 || err.code === 403 || err.code === 404) {
        const error = err.code === 404 ? `Model ${model} is not available` : err.message;
        await setAi({ ...cfg, error });
        return emit({ running: false, note: undefined, error });
      }
      if (++failures >= 4) {
        emit({ running: false, note: undefined, error: `${err.message}. Tap Upgrade now to try again.` });
        return;
      }
      emit({ note: `${err.message}, retrying…` });
      await sleep(3000 * failures);
      continue;
    }

    const updated = applyReply(batch, reply);
    // Cards Gemini skipped are marked done so they aren't sent again and again.
    const seen = new Set(updated.map((i) => i.id));
    for (const i of batch) if (!seen.has(i.id)) updated.push({ ...i, ai: { ...(i.ai ?? { origTitle: i.title }), v: AI_VERSION, score: i.ai?.score ?? 3 } });
    const tx = d.transaction('ideas', 'readwrite');
    await Promise.all([...updated.map((i) => tx.store.put(i)), tx.done]);
    for (const i of batch) todo.delete(i.id);
    done += batch.length;
    emit({ done });
    window.dispatchEvent(new CustomEvent('ai-cards', { detail: updated }));
  }
  if (cfg.error) await setAi({ ...cfg, error: undefined });
  emit({ running: false, note: undefined });
}

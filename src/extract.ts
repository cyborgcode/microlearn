/**
 * Turns the chapters of a book into bite-sized "idea" cards, entirely on device.
 *
 * Extractive approach:
 *  1. Every content word gets a TF-IDF-like weight (frequent in the book, but
 *     concentrated in a few chapters = a key concept).
 *  2. Each paragraph yields candidate windows of 1–4 consecutive sentences
 *     (20–95 words). A window is scored by its mean word weight plus
 *     heuristics: advice/insight signal words and definitions score up;
 *     dangling openers ("But", "This"), dialogue, citations score down.
 *  3. The best windows per chapter are kept, with a quota that grows with
 *     chapter length and a similarity check so cards do not repeat.
 *  4. Bulleted lists and attributed quotes become their own card kinds.
 *
 * Pure string code, no DOM: it runs in the browser and under `node --test`.
 */
import type { Chapter, IdeaDraft } from './types';

const STOP = new Set(
  `a about above after again against all almost along already also although always am among an and another any anyone anything are around as at away back be became because become becomes been before being below between both but by came can cannot could did do does doing done down during each either else enough even ever every few for from further get gets getting give given go goes going gone good got great had has have having he her here hers herself him himself his how however i if in instead into is it its itself just know known last least less let like likely made make makes making many may me might more most much must my myself need never new next no nor not nothing now of off often oh ok old on once one only or other others our ours ourselves out over own part per perhaps put quite rather really right said same saw say says see seem seemed seems seen several shall she should show since so some someone something sometimes soon still such sure take taken than that the their theirs them themselves then there these they thing things think this those though thought three through thus to together too took toward two under until up upon us use used using very want was way ways we well went were what whatever when where whether which while who whole whom whose why will with within without would yes yet you your yours yourself yourselves first second time times year years day days people person lot lots kind sort mr mrs ms dr chapter`.split(
    /\s+/,
  ),
);

const SKIP_CHAPTER =
  /^\s*(copyright|contents|table of contents|acknowledg|index\b|bibliography|(end)?notes\b|references|about the (author|publisher)|also by|dedication|praise|title page|cover\b|half[- ]title|colophon|permissions|credits|further reading|glossary|list of (figures|tables)|imprint)/i;

const SIGNAL =
  /\b(key|important|essential|crucial|critical|secret|lesson|principle|rule|law|truth|insight|in other words|the point|means that|the reason|research|studies|study shows|evidence|the best|the most|the biggest|you should|you must|you need|never|always|remember|realize|the problem|the solution|the goal|the answer|matters?|strategy|habits?|mistakes?|instead of|the difference|simple|powerful)\b/gi;

const DANGLING = /^(but|and|or|so|then|also|however|yet|this|that|these|those|it|its|he|she|they|his|her|their|him|them|here|there|such|thus|hence|still|which)\b/i;

const WORD = /[a-z][a-z'’-]*[a-z]|[a-z]/g;

export function tokenize(text: string): string[] {
  const out: string[] = [];
  for (const raw of text.toLowerCase().match(WORD) ?? []) {
    const w = raw.replace(/['’]s$/, '');
    if (w.length < 3 || STOP.has(w)) continue;
    out.push(stem(w));
  }
  return out;
}

function stem(w: string): string {
  if (w.length > 5 && w.endsWith('ies')) return w.slice(0, -3) + 'y';
  if (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') && !w.endsWith('us') && !w.endsWith('is')) return w.slice(0, -1);
  return w;
}

export function countWords(text: string): number {
  return (text.match(/\S+/g) ?? []).length;
}

const ABBR = /\b(Mr|Mrs|Ms|Dr|Prof|Sr|Jr|St|vs|etc|e\.g|i\.e|cf|Fig|fig|No|Vol|pp|Inc|Ltd|U\.S|a\.m|p\.m)\./g;

export function splitSentences(paragraph: string): string[] {
  const guarded = paragraph.replace(ABBR, (m) => m.replace(/\./g, '․'));
  return guarded
    .split(/(?<=[.!?…]["”’')\]]?)\s+(?=["“‘'(\[]?[A-Z0-9])/)
    .map((s) => s.replace(/․/g, '.').trim())
    .filter(Boolean);
}

export function paragraphsOf(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((p) => p.trim())
    .filter(Boolean);
}

interface Weights {
  get(w: string): number;
  tf(w: string): number;
}

function buildWeights(chapters: Chapter[]): Weights {
  const tf = new Map<string, number>();
  const df = new Map<string, number>();
  for (const ch of chapters) {
    const seen = new Set<string>();
    for (const t of tokenize(ch.text)) {
      tf.set(t, (tf.get(t) ?? 0) + 1);
      seen.add(t);
    }
    for (const t of seen) df.set(t, (df.get(t) ?? 0) + 1);
  }
  const n = Math.max(chapters.length, 1);
  const cache = new Map<string, number>();
  return {
    tf: (w) => tf.get(w) ?? 0,
    get(w) {
      let v = cache.get(w);
      if (v === undefined) {
        const f = tf.get(w) ?? 0;
        if (f === 0) v = 0;
        else {
          const idf = Math.log((n + 1) / (df.get(w) ?? 1)) + 0.5;
          // Words used once are usually names or noise, not concepts.
          v = (f === 1 ? 0.4 : 1 + Math.log(f)) * idf;
        }
        cache.set(w, v);
      }
      return v;
    },
  };
}

function lexicalScore(text: string, weights: Weights): number {
  const toks = tokenize(text);
  if (!toks.length) return 0;
  const uniq = new Set(toks);
  let sum = 0;
  for (const t of uniq) sum += weights.get(t);
  return sum / Math.pow(toks.length, 0.75);
}

function heuristicBonus(text: string): number {
  let b = 0;
  const signals = text.match(SIGNAL)?.length ?? 0;
  b += Math.min(signals * 0.12, 0.36);
  if (/^[A-Z][^,.;:]{2,50}\b(is|are|means|refers to)\b/.test(text)) b += 0.15;
  if (/\byou(r)?\b/i.test(text)) b += 0.08;
  if (DANGLING.test(text)) b -= 0.3;
  const quoteMarks = text.match(/["“”]/g)?.length ?? 0;
  if (quoteMarks >= 4) b -= 0.35;
  if ((text.match(/\?/g)?.length ?? 0) > 1) b -= 0.15;
  if (/https?:\/\/|www\.|\bdoi\b|\bibid\b|\(\d{4}\)|\[\d+\]/i.test(text)) b -= 0.4;
  if ((text.match(/\d/g)?.length ?? 0) > text.length * 0.08) b -= 0.3;
  if (!/[.!?…]["”’')\]]?$/.test(text)) b -= 0.5;
  if (/^[a-z]/.test(text)) b -= 0.4; // starts mid-sentence (PDF artefact)
  return b;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter || 1);
}

const PRONOUN_START = /^(it|this|that|these|those|he|she|they|we|i|but|and|so|or|then)\b/i;

const okLead = (t: string) => !PRONOUN_START.test(t) && !/^(if|when|while|as|because|although|though|after|before|whatever|whenever|instead)\b/i.test(t);

/** Pick a short, punchy headline for an idea. Returns [title, body]. */
export function makeTitle(text: string, weights: Weights, fallback: string): [string, string] {
  const sentences = splitSentences(text);
  const lead = sentences[0] ?? '';
  const rest = sentences.slice(1).join(' ');
  const n = countWords(lead);
  // 1) A short lead sentence is the headline; the rest is the body.
  if (sentences.length > 1 && n >= 3 && n <= 14 && lead.length <= 72 && okLead(lead) && countWords(rest) >= 12) {
    return [lead.replace(/[.:;]$/, ''), rest];
  }
  // 2) The lead sentence's opening clause, if it stands on its own.
  const clause = lead.match(/^([^,;:—–()]+?)\s*[,;:—–]/)?.[1];
  if (clause && countWords(clause) >= 4 && countWords(clause) <= 11 && okLead(clause) && /\b(is|are|was|were|can|will|has|have|beats?|makes?|means?|matters?)\b/i.test(clause)) {
    return [clause, text];
  }
  // 3) Otherwise the strongest key phrase made only of recurring concepts.
  const words = text.match(/[A-Za-z][A-Za-z'’-]*|[^\sA-Za-z'’-]/g) ?? [];
  let best = '';
  let bestScore = 0;
  let run: string[] = [];
  const key = (w: string) => stem(w.toLowerCase().replace(/['’]s$/, ''));
  const flush = () => {
    for (let len = Math.min(3, run.length); len >= 1; len--) {
      for (let i = 0; i + len <= run.length; i++) {
        const phrase = run.slice(i, i + len);
        if (phrase.some((w) => weights.tf(key(w)) < 2)) continue;
        let s = 0;
        for (const w of phrase) s += weights.get(key(w));
        s *= len === 1 ? 0.75 : len === 2 ? 1 : 0.9;
        if (s > bestScore) {
          bestScore = s;
          best = phrase.join(' ');
        }
      }
    }
    run = [];
  };
  for (const w of words) {
    const lw = w.toLowerCase().replace(/['’]s$/, '');
    if (!/^[a-z]/.test(lw) || lw.length < 3 || STOP.has(lw) || /(ly|ed)$/.test(lw)) {
      flush();
      continue;
    }
    if (run.some((r) => r.toLowerCase() === lw)) flush();
    run.push(w.replace(/['’]s$/, ''));
  }
  flush();
  if (!best) return [fallback, text];
  return [best.charAt(0).toUpperCase() + best.slice(1), text];
}

interface Candidate {
  draft: IdeaDraft;
  tokens: Set<string>;
}

export interface ExtractOptions {
  density?: 'fewer' | 'normal' | 'more';
}

export function extractIdeas(chapters: Chapter[], opts: ExtractOptions = {}): IdeaDraft[] {
  const weights = buildWeights(chapters);
  const densityFactor = opts.density === 'fewer' ? 0.6 : opts.density === 'more' ? 1.6 : 1;
  const perChapter: Candidate[][] = [];
  const allScores: number[] = [];

  chapters.forEach((ch, ci) => {
    const list: Candidate[] = [];
    perChapter.push(list);
    if (SKIP_CHAPTER.test(ch.title) || countWords(ch.text) < 120) return;
    const paras = paragraphsOf(ch.text);

    paras.forEach((para, pi) => {
      // Bulleted lists become "list" cards.
      const lines = para.split('\n').map((l) => l.trim());
      if (lines.length >= 3 && lines.every((l) => /^[•\-*]\s|^\d+[.)]\s/.test(l))) {
        const items = lines.map((l) => l.replace(/^([•\-*]|\d+[.)])\s+/, ''));
        if (items.length <= 9 && items.every((it) => countWords(it) <= 35)) {
          const prev = pi > 0 ? splitSentences(paras[pi - 1]).pop() ?? '' : '';
          const intro = /:$/.test(prev) && countWords(prev) <= 16 ? prev.replace(/:$/, '') : '';
          const text = items.map((it) => `• ${it}`).join('\n');
          const score = lexicalScore(items.join(' '), weights) * 1.1 + 0.3;
          const title = intro || `${items.length} key points`;
          list.push({ draft: { chapterIndex: ci, paragraph: pi, title, text, kind: 'list', score }, tokens: new Set(tokenize(text)) });
          allScores.push(score);
        }
        return;
      }

      const flat = para.replace(/\s*\n\s*/g, ' ');

      // Attributed quotes / epigraphs.
      const q = flat.match(/^["“]([^"”]{40,320})["”]\s*(?:[—–-]{1,2}\s*([A-Z][\w .,'’-]{2,60}))?$/);
      if (q) {
        if (q[2]) {
          const score = lexicalScore(q[1], weights) + 0.25;
          list.push({
            draft: { chapterIndex: ci, paragraph: pi, title: q[2].trim().replace(/[.,]$/, ''), text: `“${q[1].trim()}”`, kind: 'quote', score },
            tokens: new Set(tokenize(q[1])),
          });
          allScores.push(score);
        }
        return;
      }

      const sents = splitSentences(flat);
      if (!sents.length) return;
      const lens = sents.map(countWords);
      const sentScores = sents.map((s) => lexicalScore(s, weights));
      let best: { text: string; score: number } | null = null;
      for (let i = 0; i < sents.length; i++) {
        let words = 0;
        let lex = 0;
        for (let j = i; j < Math.min(sents.length, i + 4); j++) {
          words += lens[j];
          lex += sentScores[j] * lens[j];
          if (words > 95) break;
          if (words < 20) continue;
          const text = sents.slice(i, j + 1).join(' ');
          let score = lex / words + heuristicBonus(text);
          if (i === 0 && j === sents.length - 1) score += 0.12; // self-contained paragraph
          if (i === 0) score += 0.05;
          if (!best || score > best.score) best = { text, score };
        }
      }
      if (best) {
        list.push({
          draft: { chapterIndex: ci, paragraph: pi, title: '', text: best.text, kind: 'idea', score: best.score },
          tokens: new Set(tokenize(best.text)),
        });
        allScores.push(best.score);
      }
    });
  });

  if (!allScores.length) return [];
  const sorted = [...allScores].sort((a, b) => a - b);
  const pct = (s: number) => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (sorted[mid] < s) lo = mid + 1;
      else hi = mid;
    }
    return lo / sorted.length;
  };
  const floor = sorted[Math.floor(sorted.length * 0.35)];

  const out: IdeaDraft[] = [];
  perChapter.forEach((cands, ci) => {
    if (!cands.length) return;
    const words = countWords(chapters[ci].text);
    const quota = Math.max(2, Math.min(Math.round(16 * densityFactor), Math.round((words / 550) * densityFactor)));
    const picked: Candidate[] = [];
    let ideas = 0;
    const extras = { quote: 0, list: 0 };
    for (const c of [...cands].sort((a, b) => b.draft.score - a.draft.score)) {
      const kind = c.draft.kind;
      // Lists and quotes are bonus cards (max 2 each) on top of the idea quota.
      if (kind === 'idea' && (ideas >= quota || (c.draft.score < floor && ideas > 0))) continue;
      if (kind !== 'idea' && extras[kind] >= 2) continue;
      if (picked.some((p) => jaccard(p.tokens, c.tokens) > 0.45)) continue;
      if (kind === 'idea') ideas++;
      else extras[kind]++;
      picked.push(c);
    }
    picked.sort((a, b) => a.draft.paragraph - b.draft.paragraph);
    for (const p of picked) {
      const d = p.draft;
      let title = d.title;
      let text = d.text;
      if (d.kind === 'idea') [title, text] = makeTitle(d.text, weights, chapters[ci].title || 'Idea');
      out.push({ ...d, title: tidyTitle(title), text, score: Math.round(pct(d.score) * 1000) / 1000 });
    }
  });
  return out;
}

function tidyTitle(t: string): string {
  t = t.replace(/\s+/g, ' ').trim();
  if (t.length > 80) t = t.slice(0, 77).replace(/\s+\S*$/, '') + '…';
  return t;
}

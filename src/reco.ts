/**
 * The Reed recommender: learns what you like from how you scroll, and picks
 * the next chunk from your books. Pure functions, no DOM; unit tested.
 *
 * Signals per reel: how long you stayed compared with how long it takes to
 * read, quick skips, likes, saves, shares and "Read more". Each signal becomes
 * a reward r in [-1, 1.5]. The reel's features (topic, book, chapter, kind,
 * length) move toward r with a learning rate of max(0.15, 1/(n+1)), so early
 * reactions count a lot and later ones refine.
 *
 * Next reel = the candidate with the highest
 *   0.55·quality + 1.2·affinity + novelty + review + exploration − sameness,
 * where exploration is a random bonus scaled by how little we know about the
 * reel's features (a cheap Thompson-style explore/exploit balance).
 *
 * Chapters read in order: a chapter is started at part 1 where possible, and
 * the part after one you've read gets a boost, so threads feel like a series.
 *
 * Chapter threads: when you stay on a reel, the next chunk of the same chapter
 * is offered as "Part k of N", so you can binge a chapter like a series.
 */
import type { Idea, Progress } from './types';

export interface Weight {
  w: number; // learned preference, about −1…1.5
  n: number; // how many reactions it has seen
}
export interface Taste {
  f: Record<string, Weight>;
  reels: number; // reels judged so far
}
export const emptyTaste = (): Taste => ({ f: {}, reels: 0 });

export interface Signal {
  dwellMs: number;
  expectedMs: number;
  liked?: boolean;
  saved?: boolean;
  shared?: boolean;
  opened?: boolean;
}

const WPM = 230;
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

/** Time a reel needs: reading speed plus a moment to take in the picture. */
export function expectedMs(idea: Pick<Idea, 'title' | 'text'> & Partial<Pick<Idea, 'context' | 'takeaway' | 'gist'>>): number {
  const ms = ((words(idea.title) + words(idea.text) + words(idea.gist ?? (idea.context ?? '')) + words(idea.takeaway ?? '')) / WPM) * 60_000 + 1200;
  return Math.round(Math.min(45_000, Math.max(3000, ms)));
}

/** Turn what happened on one reel into a reward. */
export function reward(s: Signal): number {
  const ratio = s.dwellMs / Math.max(1, s.expectedMs);
  let r: number;
  if (s.dwellMs < 1200 || ratio < 0.15) r = -0.6; // flicked past
  else if (ratio < 0.5) r = -0.15; // glanced
  else if (ratio < 1.6) r = 0.15 + (ratio - 0.5) * 0.45; // read it
  else r = Math.min(0.75, 0.65 + (ratio - 1.6) * 0.05); // lingered
  if (s.opened) r += 0.5;
  if (s.liked) r += 0.6;
  if (s.saved) r += 0.7;
  if (s.shared) r += 0.6;
  return Math.max(-1, Math.min(1.5, r));
}

const lengthBucket = (idea: Idea) => {
  const n = words(idea.text);
  return n < 40 ? 'short' : n < 90 ? 'medium' : 'long';
};

/** What the taste model knows about a reel. */
export function features(idea: Idea, topic: string): string[] {
  return [`t:${topic}`, `b:${idea.bookId}`, `c:${idea.bookId}:${idea.chapterIndex}`, `k:${idea.kind}`, `l:${lengthBucket(idea)}`];
}

/** Topic and book count most; chapter, kind and length refine. */
const IMPORTANCE: Record<string, number> = { t: 1, b: 0.8, c: 0.5, k: 0.5, l: 0.35 };

export function learn(taste: Taste, feats: string[], r: number): void {
  for (const k of feats) {
    const cur = taste.f[k] ?? { w: 0, n: 0 };
    const lr = Math.max(0.15, 1 / (cur.n + 1));
    taste.f[k] = { w: cur.w + lr * (r - cur.w), n: cur.n + 1 };
  }
  taste.reels++;
}

export function affinity(taste: Taste, feats: string[]): number {
  let sum = 0;
  let norm = 0;
  for (const k of feats) {
    const imp = IMPORTANCE[k[0]] ?? 0.3;
    const wt = taste.f[k];
    norm += imp;
    if (wt) sum += imp * wt.w * Math.min(1, wt.n / 2); // one reaction is a hint, two is a trend
  }
  return norm ? sum / norm : 0;
}

/** 1 when we know nothing about these features, toward 0 as reactions pile up. */
export function uncertainty(taste: Taste, feats: string[]): number {
  return feats.reduce((s, k) => s + 1 / Math.sqrt((taste.f[k]?.n ?? 0) + 1), 0) / feats.length;
}

/** The next chunk of the same chapter, if there is one. */
export function nextInChapter(idea: Idea, all: Idea[]): Idea | null {
  let best: Idea | null = null;
  for (const i of all) {
    if (i.hidden || i.bookId !== idea.bookId || i.chapterIndex !== idea.chapterIndex || i.paragraph <= idea.paragraph) continue;
    if (!best || i.paragraph < best.paragraph) best = i;
  }
  return best;
}

/** Where a chunk sits in its chapter: part k of N (the "In a nutshell" summary is part 0). */
export function partOf(idea: Idea, all: Idea[]): { k: number; n: number } {
  const parts = all.filter((i) => !i.hidden && i.kind !== 'summary' && i.bookId === idea.bookId && i.chapterIndex === idea.chapterIndex).sort((a, b) => a.paragraph - b.paragraph);
  return { k: parts.findIndex((i) => i.id === idea.id) + 1, n: parts.length };
}

export interface PickCtx {
  taste: Taste;
  progress: Map<string, Progress>;
  /** Reed items already shown this session, most recent last. */
  history: Idea[];
  topicOf: (i: Idea) => string;
  bookTitle?: (bookId: string) => string;
  /** Where a chunk sits in its chapter, and whether you've already read the part before it. */
  series?: (i: Idea) => { k: number; prevSeen: boolean };
  now?: number;
  rnd?: () => number;
}

export interface RecoPick {
  idea: Idea;
  review: boolean;
  /** A short reason, when taste was what decided it. */
  why?: string;
  score: number;
}

const HOUR = 3_600_000;

export function scoreIdea(idea: Idea, c: PickCtx): { score: number; review: boolean; aff: number } {
  const now = c.now ?? Date.now();
  const rnd = c.rnd ?? Math.random;
  const tp = c.topicOf(idea);
  const feats = features(idea, tp);
  const p = c.progress.get(idea.id);
  const aff = affinity(c.taste, feats);
  // Gemini's usefulness rating (1–5), when there is one, replaces the extractor's score.
  const quality = idea.ai ? (idea.ai.score - 1) / 4 : idea.score;
  let s = 0.55 * quality + 1.2 * aff + uncertainty(c.taste, feats) * rnd() * 0.7;

  let review = false;
  if (!p || p.seenCount === 0) s += 0.6;
  else if (p.due !== undefined && p.due <= now) {
    s += 0.45; // spaced review is due
    review = true;
  } else s -= 0.9 * Math.exp(-(now - p.lastSeen) / (48 * HOUR)); // seen lately: hold back

  // Keep it varied: avoid the same book or topic again and again.
  const recent = c.history.slice(-3);
  const last = recent[recent.length - 1];
  if (last && last.bookId === idea.bookId) s -= 0.22;
  s -= 0.12 * recent.filter((h) => c.topicOf(h) === tp).length;

  // Series order: continue a chapter you've started, otherwise start one at part 1.
  if (c.series && !review) {
    const { k, prevSeen } = c.series(idea);
    if (k > 1) s += prevSeen ? 0.3 : -0.12 * Math.min(k - 1, 4);
  }
  return { score: s, review, aff };
}

/** Best next reel from the candidates (already filtered to ones not shown this session). */
export function pickNext(cands: Idea[], c: PickCtx): RecoPick | null {
  let best: RecoPick | null = null;
  let bestAff = 0;
  for (const idea of cands) {
    if (idea.hidden) continue;
    const { score, review, aff } = scoreIdea(idea, c);
    if (!best || score > best.score) {
      best = { idea, review, score };
      bestAff = aff;
    }
  }
  if (best && !best.review && bestAff > 0.25 && c.taste.reels >= 4) {
    const tp = c.topicOf(best.idea);
    const tw = c.taste.f[`t:${tp}`]?.w ?? 0;
    const bw = c.taste.f[`b:${best.idea.bookId}`]?.w ?? 0;
    best.why = bw > tw && c.bookTitle ? `More from ${c.bookTitle(best.idea.bookId)}` : `Because you like ${tp}`;
  }
  return best;
}

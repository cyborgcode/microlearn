import type { Idea, Progress } from './types';

export interface FeedItem {
  idea: Idea;
  review: boolean;
}

/**
 * Order ideas for an endless, Upscroll-style feed:
 *  - unseen ideas first, sampled by strength (higher score = earlier on average)
 *    and interleaved so consecutive cards come from different books;
 *  - every `reviewEvery` cards, one due review (liked/saved ideas whose
 *    spaced-repetition date has passed);
 *  - then remaining reviews, then already-seen ideas, least recently seen first.
 */
export function buildQueue(
  ideas: Idea[],
  progress: Map<string, Progress>,
  opts: { now?: number; random?: () => number; reviewEvery?: number; reviews?: boolean } = {},
): FeedItem[] {
  const now = opts.now ?? Date.now();
  const rnd = opts.random ?? Math.random;
  const every = opts.reviewEvery ?? 4;
  const visible = ideas.filter((i) => !i.hidden);

  const due: Idea[] = [];
  const unseen: Idea[] = [];
  const seen: Idea[] = [];
  for (const i of visible) {
    const p = progress.get(i.id);
    if (opts.reviews !== false && p?.due !== undefined && p.due <= now && p.seenCount > 0) due.push(i);
    else if (!p || p.seenCount === 0) unseen.push(i);
    else seen.push(i);
  }
  due.sort((a, b) => progress.get(a.id)!.due! - progress.get(b.id)!.due!);
  seen.sort((a, b) => progress.get(a.id)!.lastSeen - progress.get(b.id)!.lastSeen);

  // Weighted shuffle within each book (Efraimidis–Spirakis keys).
  const byBook = new Map<string, { idea: Idea; key: number }[]>();
  for (const i of unseen) {
    const w = 0.35 + i.score;
    const list = byBook.get(i.bookId) ?? [];
    list.push({ idea: i, key: Math.pow(rnd(), 1 / w) });
    byBook.set(i.bookId, list);
  }
  const piles = [...byBook.values()].map((l) => l.sort((a, b) => b.key - a.key).map((x) => x.idea));

  // Interleave books, weighted by how many cards each still has, avoiding repeats.
  const fresh: Idea[] = [];
  let last = '';
  while (piles.some((p) => p.length)) {
    const options = piles.filter((p) => p.length && (p[0].bookId !== last || piles.filter((q) => q.length).length === 1));
    const total = options.reduce((n, p) => n + p.length, 0);
    let r = rnd() * total;
    let pick = options[0];
    for (const p of options) {
      r -= p.length;
      if (r <= 0) {
        pick = p;
        break;
      }
    }
    const idea = pick.shift()!;
    last = idea.bookId;
    fresh.push(idea);
  }

  const out: FeedItem[] = [];
  let d = 0;
  fresh.forEach((idea, i) => {
    out.push({ idea, review: false });
    if ((i + 1) % every === 0 && d < due.length) out.push({ idea: due[d++], review: true });
  });
  while (d < due.length) out.push({ idea: due[d++], review: true });
  for (const idea of seen) out.push({ idea, review: false });
  return out;
}

/** Consecutive days with activity, ending today (or yesterday if today is still empty). */
export function streak(activity: Map<string, number>, todayKey: (d: Date) => string, now = new Date()): number {
  const d = new Date(now);
  if (!activity.get(todayKey(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (activity.get(todayKey(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

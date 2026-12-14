import * as db from '../db';
import { streak } from '../feed';
import { art, loadCtx, miniCard, openReader } from '../card';
import { hash } from '../importer';
import type { Idea } from '../types';
import { cover, h, icon, plural } from '../ui';
import { emptyLibrary, pageHeader } from './feed';
import { statusChip } from '../status';
import { buildGroups, storiesRow } from '../stories';

/** One featured idea per day: stable for the whole day, prefers strong unseen ideas. */
async function ideaOfTheDay(ideas: Idea[], seen: (i: Idea) => boolean): Promise<Idea | undefined> {
  const day = db.today();
  const d = await db.db();
  const stored = (await d.get('kv', 'today')) as { day: string; id: string } | undefined;
  if (stored?.day === day) {
    const i = ideas.find((x) => x.id === stored.id && !x.hidden);
    if (i) return i;
  }
  // Prefer strong, unseen ideas with a real headline (3+ words) for the hero.
  const pool = ideas.filter((i) => !i.hidden && !seen(i) && i.score >= 0.4 && i.title.split(/\s+/).length >= 3);
  const fallback = ideas.filter((i) => !i.hidden);
  const from = pool.length ? pool : fallback;
  if (!from.length) return undefined;
  const pick = from[parseInt(hash(day).slice(0, 8), 16) % from.length];
  await d.put('kv', { day, id: pick.id }, 'today');
  return pick;
}

function carousel(title: string, items: HTMLElement[], link?: { href: string; label: string }): HTMLElement | null {
  if (!items.length) return null;
  return h(
    'section',
    { class: 'shelf' },
    h('div', { class: 'shelf-head' }, h('h2', {}, title), link ? h('a', { href: link.href }, link.label) : null),
    h('div', { class: 'rail' }, ...items),
  );
}

export async function renderToday(root: HTMLElement): Promise<() => void> {
  const [ctx, ideas, act, settings, saves] = await Promise.all([loadCtx(), db.allIdeas(), db.activity(), db.getSettings(), db.allSaves()]);
  const page = h('div', { class: 'page' });
  root.append(page);
  page.append(pageHeader('Today’s Idea', ctx.books.size ? statusChip() : null, 'A new idea from your books every day.'));
  if (!ctx.books.size) {
    page.append(emptyLibrary());
    return () => {};
  }
  const rerender = () => window.dispatchEvent(new HashChangeEvent('hashchange'));
  const row = storiesRow(buildGroups(ideas, ctx), ctx, rerender);
  if (row) page.append(row);

  const seen = (i: Idea) => (ctx.progress.get(i.id)?.seenCount ?? 0) > 0;
  const featured = await ideaOfTheDay(ideas, seen);
  if (featured) {
    page.append(
      h(
        'button',
        { class: 'hero', onclick: () => openReader(featured, ctx) },
        art(featured, 'art', { tall: true }),
        h('div', { class: 'hero-shade' }),
        h('div', { class: 'hero-text' }, h('h2', {}, featured.title), h('span', { class: 'pillbtn ghost' }, 'See the idea')),
      ),
    );
  }

  page.append(
    h('a', { class: 'pillbtn solid big swipe-cta', href: '#/play?from=today' }, icon('play', true), ' Start swiping'),
  );

  // Goal + streak strip
  const todayCount = act.get(db.today()) ?? 0;
  const s = streak(act, db.today);
  const pct = Math.min(100, Math.round((todayCount / settings.dailyGoal) * 100));
  page.append(
    h(
      'a',
      { class: 'goal', href: '#/feed' },
      h('div', { class: 'goal-fire' }, icon('fire', true), h('b', {}, String(s))),
      h('div', { class: 'grow' }, h('b', {}, todayCount >= settings.dailyGoal ? 'Daily goal done 🎉' : `${todayCount} of ${settings.dailyGoal} ideas today`), h('div', { class: 'bar' }, h('i', { style: `width:${pct}%` }))),
      icon('back'),
    ),
  );

  const now = Date.now();
  const due = ideas.filter((i) => {
    const p = ctx.progress.get(i.id);
    return !i.hidden && p?.due !== undefined && p.due <= now && p.seenCount > 0;
  });
  if (due.length) {
    page.append(
      h('a', { class: 'review-banner', href: '#/feed?review=1' }, h('span', { class: 'emoji' }, '🔁'), h('div', { class: 'grow' }, h('b', {}, `${plural(due.length, 'idea')} to review`), h('small', {}, 'Quick recall keeps them in memory.')), icon('back')),
    );
  }

  // Picks: strongest unseen ideas, at most two per book, varied order.
  const perBook = new Map<string, number>();
  const picks = ideas
    .filter((i) => !i.hidden && !seen(i) && i.id !== featured?.id)
    .sort((a, b) => b.score - a.score)
    .filter((i) => {
      const n = perBook.get(i.bookId) ?? 0;
      perBook.set(i.bookId, n + 1);
      return n < 2;
    })
    .slice(0, 10);
  page.append(carousel('Picks for you', picks.map((i) => miniCard(i, ctx)), { href: '#/feed', label: 'See all' }) ?? h('span'));

  // Continue: books with progress
  const byBook = new Map<string, { read: number; total: number }>();
  for (const i of ideas) {
    if (i.hidden) continue;
    const r = byBook.get(i.bookId) ?? { read: 0, total: 0 };
    r.total++;
    if (seen(i)) r.read++;
    byBook.set(i.bookId, r);
  }
  const books = [...ctx.books.values()].sort((a, b) => (byBook.get(b.id)?.read ?? 0) / (byBook.get(b.id)?.total || 1) - (byBook.get(a.id)?.read ?? 0) / (byBook.get(a.id)?.total || 1));
  page.append(
    carousel(
      'Your books',
      books.map((b) => {
        const r = byBook.get(b.id) ?? { read: 0, total: 0 };
        return h(
          'a',
          { class: 'bcard', href: `#/feed?book=${b.id}` },
          cover(b, 'md'),
          h('b', {}, b.title),
          h('div', { class: 'bar' }, h('i', { style: `width:${r.total ? Math.round((r.read / r.total) * 100) : 0}%` })),
          h('small', {}, `${r.read}/${r.total} ideas`),
        );
      }),
      { href: '#/library', label: 'Library' },
    ) ?? h('span'),
  );

  const recent = saves
    .sort((a, b) => b.savedAt - a.savedAt)
    .map((s) => ideas.find((i) => i.id === s.ideaId))
    .filter((i, k, arr): i is Idea => !!i && arr.findIndex((x) => x?.id === i.id) === k)
    .slice(0, 10);
  page.append(carousel('Recently saved', recent.map((i) => miniCard(i, ctx)), { href: '#/library?tab=stashes', label: 'Stashes' }) ?? h('span'));
  return () => {};
}

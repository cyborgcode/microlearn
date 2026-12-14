import * as db from '../db';
import { illustration } from '../art';
import { loadCtx, miniCard, topic } from '../card';
import { TOPICS, TOPIC_EMOJI } from '../topics';
import { cover, h, icon, plural } from '../ui';
import { emptyLibrary, pageHeader } from './feed';

export async function renderExplore(root: HTMLElement): Promise<() => void> {
  const [ctx, ideas] = await Promise.all([loadCtx(), db.allIdeas()]);
  const visible = ideas.filter((i) => !i.hidden);
  const page = h('div', { class: 'page' });
  root.append(page);
  page.append(pageHeader('Explore'));
  if (!ctx.books.size) {
    page.append(emptyLibrary());
    return () => {};
  }

  // Search across every idea in every book.
  const results = h('div', { class: 'results' });
  const browse = h('div', { class: 'stack' });
  const input = h('input', { type: 'search', placeholder: `Search ${plural(visible.length, 'idea')}…`, 'aria-label': 'Search ideas', enterkeyhint: 'search' });
  let t = 0;
  input.addEventListener('input', () => {
    clearTimeout(t);
    t = window.setTimeout(() => {
      const q = input.value.trim().toLowerCase();
      results.replaceChildren();
      browse.hidden = !!q;
      if (!q) return;
      const words = q.split(/\s+/);
      const hits = visible
        .map((i) => {
          const hay = `${i.title} ${i.text} ${i.chapterTitle}`.toLowerCase();
          if (!words.every((w) => hay.includes(w))) return null;
          return { i, s: (i.title.toLowerCase().includes(q) ? 2 : 0) + i.score };
        })
        .filter((x): x is { i: (typeof visible)[number]; s: number } => !!x)
        .sort((a, b) => b.s - a.s)
        .slice(0, 40);
      results.append(hits.length ? h('div', { class: 'grid2' }, ...hits.map((x) => miniCard(x.i, ctx))) : h('p', { class: 'empty' }, `Nothing found for “${input.value.trim()}”.`));
    }, 150);
  });
  page.append(h('label', { class: 'search' }, icon('search'), input), results, browse);

  // Topics
  const counts = new Map<string, number>();
  for (const i of visible) counts.set(topic(i), (counts.get(topic(i)) ?? 0) + 1);
  browse.append(
    h('h2', { class: 'section-title' }, 'Topics'),
    h(
      'div',
      { class: 'topic-grid' },
      ...TOPICS.filter((tp) => counts.get(tp)).map((tp) =>
        h(
          'a',
          { class: 'topic', href: `#/reels?topic=${tp}` },
          h('div', { class: 'art', html: illustration(`topic-${tp}`, tp) }),
          h('div', { class: 'topic-label' }, h('b', {}, `${TOPIC_EMOJI[tp]} ${tp}`), h('small', {}, plural(counts.get(tp) ?? 0, 'idea'))),
        ),
      ),
    ),
  );

  // Kinds
  const kinds: [string, string, string][] = [
    ['quote', '❝ Quotes', 'quote'],
    ['list', '☰ Key points', 'list'],
  ];
  const kindRows = kinds
    .map(([k, label]) => ({ label, items: visible.filter((i) => i.kind === k) }))
    .filter((r) => r.items.length);
  for (const r of kindRows) {
    browse.append(h('h2', { class: 'section-title' }, r.label), h('div', { class: 'rail' }, ...r.items.slice(0, 12).map((i) => miniCard(i, ctx))));
  }

  // Books
  browse.append(
    h('h2', { class: 'section-title' }, 'By book'),
    h('div', { class: 'rail' }, ...[...ctx.books.values()].map((b) => h('a', { class: 'bcard', href: `#/book/${b.id}` }, cover(b, 'md'), h('b', {}, b.title), h('small', {}, plural(b.ideaCount, 'idea'))))),
  );
  return () => clearTimeout(t);
}

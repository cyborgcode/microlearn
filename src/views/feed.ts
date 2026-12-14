import * as db from '../db';
import { buildQueue, type FeedItem } from '../feed';
import { ideaCard, loadCtx, quizCard, recordRead, topic } from '../card';
import { makeQuiz } from '../quiz';
import { statusChip } from '../status';
import { TOPICS, TOPIC_EMOJI } from '../topics';
import type { Idea } from '../types';
import { h, icon, sheet } from '../ui';
import { pickAndImport } from './library';

const BATCH = 6;
const rerender = () => window.dispatchEvent(new HashChangeEvent('hashchange'));

export function pageHeader(title: string, action?: HTMLElement | null, sub?: string): HTMLElement {
  return h('header', { class: 'top' }, h('div', {}, h('h1', {}, title), sub ? h('p', { class: 'sub' }, sub) : null), action ?? null);
}

export function emptyLibrary(): HTMLElement {
  return h(
    'div',
    { class: 'welcome' },
    h('h2', {}, 'Learn from your own books'),
    h('p', {}, 'Add EPUB, PDF, TXT or Markdown ebooks. Microlearn turns them into bite-sized idea cards you can scroll, save and review.'),
    h('p', { class: 'note' }, '🔒 Files are processed on this device and never uploaded.'),
    h('button', { class: 'pillbtn solid big', onclick: () => pickAndImport(rerender) }, icon('upload'), ' Add ebooks'),
  );
}

export async function renderFeed(root: HTMLElement, params: URLSearchParams): Promise<() => void> {
  const [ctx, ideasAll, stashes, settings] = await Promise.all([loadCtx(), db.allIdeas(), db.listStashes(), db.getSettings()]);
  const ideaMap = new Map(ideasAll.map((i) => [i.id, i]));
  const book = params.get('book');
  const stash = params.get('stash');
  const tpc = params.get('topic');
  const reviewOnly = params.get('review') === '1';
  const start = params.get('start');

  // ----- filter sheet -----
  const openFilter = () => {
    const opt = (label: string, href: string, on: boolean) => h('a', { class: `fopt${on ? ' on' : ''}`, href, onclick: () => close() }, label);
    const noFilter = !book && !stash && !tpc && !reviewOnly;
    const close = sheet(
      'Filter feed',
      h(
        'div',
        { class: 'stack' },
        h('div', { class: 'fgroup' }, opt('✨ Everything', '#/feed', noFilter), opt('🔁 Due for review', '#/feed?review=1', reviewOnly)),
        h('h3', { class: 'fhead' }, 'Topics'),
        h('div', { class: 'fgroup' }, ...TOPICS.filter((t) => ideasAll.some((i) => !i.hidden && topic(i) === t)).map((t) => opt(`${TOPIC_EMOJI[t]} ${t}`, `#/feed?topic=${t}`, tpc === t))),
        h('h3', { class: 'fhead' }, 'Books'),
        h('div', { class: 'fgroup' }, ...[...ctx.books.values()].map((b) => opt(b.title, `#/feed?book=${b.id}`, book === b.id))),
        h('h3', { class: 'fhead' }, 'Stashes'),
        h('div', { class: 'fgroup' }, ...stashes.map((s) => opt(`${s.emoji} ${s.name}`, `#/feed?stash=${s.id}`, stash === s.id))),
      ),
    );
  };
  const filterBtn = h('button', { class: 'roundbtn', 'aria-label': 'Filter feed', onclick: openFilter }, icon('sliders'));
  const playHref = `#/play${location.hash.includes('?') ? '?' + location.hash.split('?')[1] : ''}`;
  const actions = h('div', { class: 'row' }, ctx.books.size ? statusChip() : null, h('a', { class: 'roundbtn', href: playHref, 'aria-label': 'Full-screen mode' }, icon('play', true)), filterBtn);

  const label = book ? ctx.books.get(book)?.title : stash ? stashes.find((s) => s.id === stash)?.name : tpc ? tpc : reviewOnly ? 'Due for review' : '';
  const list = h('div', { class: 'cards' });
  root.append(
    h('div', { class: 'page', style: `--fs:${settings.fontScale}` }, pageHeader('Feed', actions), label ? h('a', { class: 'filter-chip', href: '#/feed', 'aria-label': `Clear filter ${label}` }, label, icon('x')) : null, list),
  );

  if (!ctx.books.size) {
    list.append(emptyLibrary());
    return () => {};
  }

  // ----- queue -----
  let queue: FeedItem[];
  if (stash) {
    const saves = await db.savesOfStash(stash);
    queue = saves.map((s) => ideaMap.get(s.ideaId)).filter((i): i is Idea => !!i).map((idea) => ({ idea, review: false }));
  } else {
    let pool = ideasAll;
    if (book) pool = pool.filter((i) => i.bookId === book);
    if (tpc) pool = pool.filter((i) => topic(i) === tpc);
    queue = buildQueue(pool, ctx.progress);
    if (reviewOnly) queue = queue.filter((q) => q.review);
  }
  if (start) {
    const i = queue.findIndex((q) => q.idea.id === start);
    const item = i >= 0 ? queue.splice(i, 1)[0] : ideaMap.get(start) ? { idea: ideaMap.get(start)!, review: false } : null;
    if (item) queue.unshift(item);
  }

  // ----- rendering + read tracking (a card counts as read after 1.5s mostly in view) -----
  const seen = new Set<string>();
  let rendered = 0;
  let shown = 0;
  const timers = new Map<Element, number>();
  const sentinel = h('div', { class: 'sentinel' });

  const more = () => {
    const next = queue.slice(rendered, rendered + BATCH);
    for (const item of next) {
      const c = ideaCard(item.idea, ctx, { review: item.review });
      list.insertBefore(c, sentinel);
      cardIO.observe(c);
      // Every 7th card, a quick quiz on something already read.
      if (++shown % 7 === 0) {
        const pool = ideasAll.filter((i) => !i.hidden && (ctx.progress.get(i.id)?.seenCount ?? 0) > 0);
        const q = pool.length >= 3 ? makeQuiz(pool[Math.floor(Math.random() * pool.length)], pool) : null;
        if (q) list.insertBefore(quizCard(q, ctx), sentinel);
      }
    }
    rendered += next.length;
    if (rendered >= queue.length) {
      moreIO.disconnect();
      sentinel.replaceWith(endCard());
    }
  };

  const cardIO = new IntersectionObserver(
    (entries) => {
      for (const en of entries) {
        const id = (en.target as HTMLElement).dataset.id!;
        if (en.isIntersecting && !seen.has(id)) {
          timers.set(
            en.target,
            window.setTimeout(() => {
              seen.add(id);
              const idea = ideaMap.get(id);
              if (idea) recordRead(idea, ctx);
            }, 1500),
          );
        } else clearTimeout(timers.get(en.target));
      }
    },
    { threshold: 0.6 },
  );
  const moreIO = new IntersectionObserver((e) => e.some((x) => x.isIntersecting) && more(), { rootMargin: '600px' });

  const endCard = () =>
    h(
      'div',
      { class: 'endcard' },
      h('b', {}, stash ? 'That’s the whole stash' : 'You’re all caught up'),
      h('p', { class: 'muted' }, 'Add another book, or come back later. Liked and saved ideas return for review.'),
      h('button', { class: 'pillbtn solid', onclick: () => pickAndImport(rerender) }, icon('upload'), ' Add ebooks'),
    );

  list.append(sentinel);
  if (!queue.length) sentinel.replaceWith(endCard());
  else {
    more();
    if (sentinel.isConnected) moreIO.observe(sentinel);
  }

  return () => {
    cardIO.disconnect();
    moreIO.disconnect();
    timers.forEach((t) => clearTimeout(t));
  };
}

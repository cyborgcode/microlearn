/** Full-screen vertical swipe mode (TikTok-style), same filters as the Feed. */
import * as db from '../db';
import { buildQueue, type FeedItem } from '../feed';
import { art, heartBurst, likeBtn, loadCtx, openReader, quizCard, recordRead, saveBtn, shareBtn, toggleLike, topic } from '../card';
import { makeQuiz } from '../quiz';
import { isGolden } from '../rewards';
import { statusChip } from '../status';
import type { Idea } from '../types';
import { h, icon } from '../ui';

type Slide = FeedItem | { quiz: true; idea: Idea };

export async function renderPlay(root: HTMLElement, params: URLSearchParams): Promise<() => void> {
  const [ctx, ideasAll] = await Promise.all([loadCtx(), db.allIdeas()]);
  const ideaMap = new Map(ideasAll.map((i) => [i.id, i]));
  const book = params.get('book');
  const tpc = params.get('topic');
  const stash = params.get('stash');
  const start = params.get('start');
  document.body.classList.add('playing');

  let items: FeedItem[];
  if (stash) {
    items = (await db.savesOfStash(stash)).map((s) => ideaMap.get(s.ideaId)).filter((i): i is Idea => !!i).map((idea) => ({ idea, review: false }));
  } else {
    let pool = ideasAll;
    if (book) pool = pool.filter((i) => i.bookId === book);
    if (tpc) pool = pool.filter((i) => topic(i) === tpc);
    items = buildQueue(pool, ctx.progress);
  }
  if (start) {
    const i = items.findIndex((q) => q.idea.id === start);
    if (i > 0) items.unshift(items.splice(i, 1)[0]);
  }

  // Mix in a quiz every 6 slides once there are read ideas to quiz on.
  const readPool = () => ideasAll.filter((i) => (ctx.progress.get(i.id)?.seenCount ?? 0) > 0 && !i.hidden);
  const slides: Slide[] = [];
  items.forEach((it, i) => {
    slides.push(it);
    if ((i + 1) % 6 === 0) slides.push({ quiz: true, idea: it.idea });
  });

  const feed = h('div', { class: 'play', tabindex: '0', 'aria-label': 'Full-screen ideas' });
  const close = h('a', { class: 'roundbtn play-close', href: params.get('from') === 'today' ? '#/today' : '#/feed', 'aria-label': 'Exit full screen' }, icon('x'));
  root.append(h('div', { class: 'play-wrap' }, h('div', { class: 'play-top' }, statusChip(), close), feed));

  const seen = new Set<string>();
  const timers = new Map<Element, number>();
  const els: HTMLElement[] = [];
  let rendered = 0;

  const makeSlide = (s: Slide): HTMLElement | null => {
    if ('quiz' in s) {
      const pool = readPool();
      const target = pool[Math.floor(Math.random() * pool.length)];
      const q = target ? makeQuiz(target, pool) : null;
      if (!q) return null;
      return h('section', { class: 'slide quiz' }, art(q.idea, 'art slide-art'), h('div', { class: 'slide-shade' }), quizCard(q, ctx, 'slide'));
    }
    const { idea, review } = s;
    const golden = isGolden(idea.id);
    const el = h(
      'section',
      { class: `slide${golden ? ' golden' : ''}`, 'data-id': idea.id },
      art(idea, 'art slide-art'),
      h('div', { class: 'slide-shade' }),
      h(
        'div',
        { class: 'slide-body' },
        h('div', { class: 'kicker' }, review ? '🔁 Review' : golden ? `✨ Golden idea · ${topic(idea)}` : topic(idea)),
        h('h2', { class: 'slide-title' }, idea.title),
        h('p', { class: `slide-text kind-${idea.kind}` }, idea.text),
        h('button', { class: 'slide-src', onclick: () => openReader(idea, ctx) }, icon('book'), h('span', {}, ctx.books.get(idea.bookId)?.title ?? ''), h('u', {}, 'Read')),
      ),
      h('aside', { class: 'slide-rail' }, likeBtn(idea, ctx), saveBtn(idea, ctx), shareBtn(idea, ctx)),
    );
    let last = 0;
    el.addEventListener('pointerup', (e) => {
      if ((e.target as HTMLElement).closest('button,a')) return;
      const t = Date.now();
      if (t - last < 320) {
        last = 0;
        toggleLike(idea, ctx, true);
        heartBurst(e.clientX, e.clientY);
      } else last = t;
    });
    return el;
  };

  const more = () => {
    let added = 0;
    while (rendered < slides.length && added < 5) {
      const el = makeSlide(slides[rendered++]);
      if (!el) continue;
      els.push(el);
      feed.append(el);
      io.observe(el);
      added++;
    }
    if (rendered >= slides.length && !feed.querySelector('.slide.end')) {
      const end = h(
        'section',
        { class: 'slide end' },
        h('div', { class: 'slide-body center' }, h('div', { class: 'kicker' }, '✅ All caught up'), h('h2', { class: 'slide-title' }, 'You’ve seen every idea here'), h('a', { class: 'pillbtn solid', href: '#/today' }, 'Back to Today')),
      );
      els.push(end);
      feed.append(end);
    }
  };

  let current = 0;
  const io = new IntersectionObserver(
    (entries) => {
      for (const en of entries) {
        const el = en.target as HTMLElement;
        if (!en.isIntersecting) {
          clearTimeout(timers.get(el));
          continue;
        }
        current = els.indexOf(el);
        if (current >= els.length - 2) more();
        const id = el.dataset.id;
        if (!id || seen.has(id)) continue;
        timers.set(
          el,
          window.setTimeout(() => {
            seen.add(id);
            const idea = ideaMap.get(id);
            if (idea) recordRead(idea, ctx);
          }, 1300),
        );
      }
    },
    { root: feed, threshold: 0.7 },
  );

  const go = (i: number) => els[Math.max(0, Math.min(i, els.length - 1))]?.scrollIntoView({ behavior: 'smooth' });
  const onKey = (e: KeyboardEvent) => {
    if (document.querySelector('.backdrop,.reader-page')) return;
    if (e.key === 'ArrowDown' || e.key === 'j') go(current + 1);
    else if (e.key === 'ArrowUp' || e.key === 'k') go(current - 1);
    else if (e.key === 'l') (els[current]?.querySelector('[data-like]') as HTMLButtonElement | null)?.click();
    else if (e.key === 'Escape') location.hash = close.getAttribute('href')!;
    else return;
    e.preventDefault();
  };
  document.addEventListener('keydown', onKey);
  more();
  feed.focus({ preventScroll: true });

  return () => {
    io.disconnect();
    timers.forEach((t) => clearTimeout(t));
    document.removeEventListener('keydown', onKey);
    document.body.classList.remove('playing');
  };
}

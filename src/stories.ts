/**
 * Instagram-style stories: one ring per book (plus "For you"). The viewer
 * auto-advances with progress bars; tap right/left to skip, hold to pause,
 * swipe down to close, swipe sideways to jump between books.
 */
import { art, likeBtn, openReader, recordRead, saveBtn, shareBtn, topic, type Ctx } from './card';
import { illustration } from './art';
import type { Topic } from './topics';
import type { Idea } from './types';
import { h, icon } from './ui';

/** A book's ring picture: seeded by the book and drawn in its most common topic. */
function bookArt(bookId: string, pool: Idea[]): HTMLElement {
  const counts = new Map<Topic, number>();
  for (const i of pool) counts.set(topic(i), (counts.get(topic(i)) ?? 0) + 1);
  const main = [...counts].sort((a, b) => b[1] - a[1])[0][0];
  return h('div', { class: 'art', html: illustration(bookId, main, { motif: false }) });
}

export interface StoryGroup {
  id: string;
  name: string;
  avatar: HTMLElement;
  ideas: Idea[];
  fresh: boolean; // has unseen ideas
}

const PER_GROUP = 7;

export function buildGroups(ideas: Idea[], ctx: Ctx): StoryGroup[] {
  const seen = (i: Idea) => (ctx.progress.get(i.id)?.seenCount ?? 0) > 0;
  const visible = ideas.filter((i) => !i.hidden);
  const groups: StoryGroup[] = [];
  const pickFor = (pool: Idea[]) => {
    const unseen = pool.filter((i) => !seen(i)).sort((a, b) => a.order - b.order);
    const rest = pool.filter(seen).sort(() => Math.random() - 0.5);
    return [...unseen, ...rest].slice(0, PER_GROUP);
  };

  const forYou = visible.filter((i) => !seen(i)).sort((a, b) => b.score - a.score).slice(0, PER_GROUP);
  if (forYou.length) groups.push({ id: 'foryou', name: 'For you', avatar: art(forYou[0], 'art', { small: true }), ideas: forYou, fresh: true });

  for (const b of ctx.books.values()) {
    const pool = visible.filter((i) => i.bookId === b.id);
    if (!pool.length) continue;
    groups.push({ id: b.id, name: b.title, avatar: bookArt(b.id, pool), ideas: pickFor(pool), fresh: pool.some((i) => !seen(i)) });
  }
  return groups.sort((a, b) => Number(b.fresh) - Number(a.fresh));
}

export function storiesRow(groups: StoryGroup[], ctx: Ctx, onClose: () => void): HTMLElement | null {
  if (!groups.length) return null;
  return h(
    'div',
    { class: 'stories', role: 'list', 'aria-label': 'Stories' },
    ...groups.map((g, i) =>
      h(
        'button',
        { class: `story-ring${g.fresh ? ' fresh' : ''}`, role: 'listitem', onclick: () => openStories(groups, i, ctx, onClose) },
        h('span', { class: 'ring' }, h('span', { class: 'avatar' }, g.avatar.cloneNode(true))),
        h('small', {}, g.name),
      ),
    ),
  );
}

export function openStories(groups: StoryGroup[], startGroup: number, ctx: Ctx, onClose: () => void): void {
  let gi = startGroup;
  let si = 0;
  let elapsed = 0;
  let duration = 6000;
  let paused = false;
  let last = performance.now();
  let raf = 0;
  const counted = new Set<string>();

  const bars = h('div', { class: 'st-bars' });
  const head = h('div', { class: 'st-head' });
  const stage = h('div', { class: 'st-stage' });
  const actions = h('div', { class: 'st-actions' });
  const view = h('div', { class: 'story', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Stories' }, stage, h('div', { class: 'st-top' }, bars, head), actions);

  const show = () => {
    const g = groups[gi];
    const idea = g.ideas[si];
    elapsed = 0;
    const words = idea.text.split(/\s+/).length + idea.title.split(/\s+/).length;
    duration = Math.max(5000, Math.min(14000, 3000 + words * 230));
    bars.replaceChildren(...g.ideas.map((_, k) => h('span', { class: k < si ? 'done' : '' }, h('i'))));
    head.replaceChildren(
      h('span', { class: 'avatar sm' }, g.avatar.cloneNode(true)),
      h('b', {}, g.name),
      h('small', {}, `${si + 1}/${g.ideas.length}`),
      h('span', { class: 'grow' }),
      h('button', { class: 'st-x', 'aria-label': 'Close stories', onclick: (e: Event) => { e.stopPropagation(); closeViaHistory(); } }, icon('x')),
    );
    stage.replaceChildren(
      art(idea, 'art st-art'),
      h('div', { class: 'st-shade' }),
      h('div', { class: 'st-body' }, h('div', { class: 'kicker' }, topic(idea)), h('h2', {}, idea.title), h('p', { class: `kind-${idea.kind}` }, idea.text)),
    );
    actions.replaceChildren(
      h('div', { class: 'actions-pill' }, likeBtn(idea, ctx), saveBtn(idea, ctx), shareBtn(idea, ctx)),
      h('button', { class: 'pillbtn', onclick: (e: Event) => { e.stopPropagation(); paused = true; openReader(idea, ctx); } }, 'Read more'),
    );
  };

  const next = () => {
    if (si < groups[gi].ideas.length - 1) si++;
    else if (gi < groups.length - 1) {
      gi++;
      si = 0;
    } else return closeViaHistory();
    show();
  };
  const prev = () => {
    if (si > 0) si--;
    else if (gi > 0) {
      gi--;
      si = 0;
    }
    show();
  };

  const tick = (t: number) => {
    const dt = t - last;
    last = t;
    const blocked = paused || document.querySelector('.backdrop,.reader-page');
    if (!blocked) {
      elapsed += dt;
      const idea = groups[gi].ideas[si];
      if (elapsed > 1500 && !counted.has(idea.id)) {
        counted.add(idea.id);
        recordRead(idea, ctx);
      }
      if (elapsed >= duration) next();
    }
    const fill = bars.children[si]?.firstElementChild as HTMLElement | undefined;
    if (fill) fill.style.width = `${Math.min(100, (elapsed / duration) * 100)}%`;
    raf = requestAnimationFrame(tick);
  };

  // Gestures: tap sides, hold to pause, swipe down to close, swipe sideways to change book.
  let downX = 0;
  let downY = 0;
  let downT = 0;
  stage.addEventListener('pointerdown', (e) => {
    downX = e.clientX;
    downY = e.clientY;
    downT = Date.now();
    paused = true;
  });
  stage.addEventListener('pointerup', (e) => {
    paused = false;
    const dx = e.clientX - downX;
    const dy = e.clientY - downY;
    if (dy > 90 && Math.abs(dy) > Math.abs(dx)) return closeViaHistory();
    if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy)) {
      if (dx < 0 && gi < groups.length - 1) { gi++; si = 0; show(); }
      else if (dx > 0 && gi > 0) { gi--; si = 0; show(); }
      return;
    }
    if (Date.now() - downT > 300) return; // it was a hold
    if (e.clientX < innerWidth * 0.3) prev();
    else next();
  });
  stage.addEventListener('pointercancel', () => (paused = false));

  const onKey = (e: KeyboardEvent) => {
    if (document.querySelector('.backdrop,.reader-page')) return;
    if (e.key === 'ArrowRight') next();
    else if (e.key === 'ArrowLeft') prev();
    else if (e.key === ' ') paused = !paused;
    else if (e.key === 'Escape') closeViaHistory();
  };
  const onVis = () => (paused = document.hidden);
  // Closing the reader (opened from a story) also fires popstate; only close when our entry is gone.
  const onPop = () => {
    if (!history.state?.story) close();
  };
  const close = () => {
    cancelAnimationFrame(raf);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('visibilitychange', onVis);
    window.removeEventListener('popstate', onPop);
    view.classList.remove('open');
    setTimeout(() => view.remove(), 220);
    onClose();
  };
  const closeViaHistory = () => (history.state?.story ? history.back() : close());

  document.body.append(view);
  history.pushState({ story: 1 }, '');
  window.addEventListener('popstate', onPop);
  document.addEventListener('keydown', onKey);
  document.addEventListener('visibilitychange', onVis);
  show();
  requestAnimationFrame(() => view.classList.add('open'));
  raf = requestAnimationFrame(tick);
}

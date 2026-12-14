/**
 * Reed: a full-screen, endless vertical feed of chunks from your books.
 *
 * Every reel you see teaches the recommender (src/reco.ts) what you like:
 * how long you stayed versus how long it takes to read, quick skips, likes,
 * saves, shares and "Read". The reel two ahead is re-picked after each swipe,
 * so the feed adapts as you scroll. If you stay on a chunk, the next part of
 * the same chapter slides in next, so a chapter can be binged like a series.
 * When everything has been shown it starts over with the ones you liked most.
 */
import * as db from '../db';
import { art, ideaConcepts, ideaContext, ideaTakeaway, heartBurst, likeBtn, loadCtx, openReader, quizCard, recordRead, saveBtn, shareBtn, toggleLike, topic } from '../card';
import { makeQuiz } from '../quiz';
import { cleanChapterTitle } from '../extract';
import { prioritize } from '../ai';
import { emptyTaste, expectedMs, features, learn, nextInChapter, partOf, pickNext, reward, type Signal, type Taste } from '../reco';
import { TOPICS, TOPIC_EMOJI } from '../topics';
import type { Idea } from '../types';
import { h, icon, sheet } from '../ui';
import { emptyLibrary, pageHeader } from './feed';

const QUIZ_EVERY = 7;
const READ_AFTER = 1300;

interface Meta {
  idea?: Idea;
  quiz?: boolean;
  end?: boolean;
  thread?: boolean;
  viewed?: boolean;
  sig?: Omit<Signal, 'dwellMs' | 'expectedMs'>;
  opts?: ReelOpts;
}
type ReelOpts = { review?: boolean; why?: string; thread?: boolean; again?: boolean };

async function loadTaste(): Promise<Taste> {
  const t = (await (await db.db()).get('kv', 'taste')) as Taste | undefined;
  return t?.f ? t : emptyTaste();
}
async function saveTaste(t: Taste): Promise<void> {
  await (await db.db()).put('kv', t, 'taste');
}

export async function renderReels(root: HTMLElement, params: URLSearchParams): Promise<() => void> {
  const [ctx, ideasAll, stashes, settings, taste] = await Promise.all([loadCtx(), db.allIdeas(), db.listStashes(), db.getSettings(), loadTaste()]);
  if (!ctx.books.size) {
    root.append(h('div', { class: 'page' }, pageHeader('Reed'), emptyLibrary()));
    return () => {};
  }
  const visible = ideasAll.filter((i) => !i.hidden);
  const book = params.get('book');
  const tpc = params.get('topic');
  const stash = params.get('stash');
  const reviewOnly = params.get('review') === '1';
  const start = params.get('start');

  // Cards Gemini rated as meaningless on their own stay out of the feed (still in the book).
  let pool = visible.filter((i) => !i.ai || i.ai.score > 1);
  if (stash) {
    const ids = new Set((await db.savesOfStash(stash)).map((s) => s.ideaId));
    pool = pool.filter((i) => ids.has(i.id));
  }
  if (book) pool = pool.filter((i) => i.bookId === book);
  if (tpc) pool = pool.filter((i) => topic(i) === tpc);
  if (reviewOnly) pool = pool.filter((i) => (ctx.progress.get(i.id)?.due ?? Infinity) <= Date.now());

  // ----- top bar: status chip and a "For you ▾" filter pill -----
  const label = book ? ctx.books.get(book)?.title : stash ? stashes.find((s) => s.id === stash)?.name : tpc ? `${TOPIC_EMOJI[tpc as keyof typeof TOPIC_EMOJI] ?? ''} ${tpc}` : reviewOnly ? '🔁 Review' : 'For you';
  const openFilter = () => {
    const opt = (text: string, href: string, on: boolean) => h('a', { class: `fopt${on ? ' on' : ''}`, href, onclick: () => close() }, text);
    const close = sheet(
      'What to watch',
      h(
        'div',
        { class: 'stack' },
        h('div', { class: 'fgroup' }, opt('✨ For you', '#/reed', label === 'For you'), opt('🔁 Due for review', '#/reed?review=1', reviewOnly)),
        h('h3', { class: 'fhead' }, 'Topics'),
        h('div', { class: 'fgroup' }, ...TOPICS.filter((t) => visible.some((i) => topic(i) === t)).map((t) => opt(`${TOPIC_EMOJI[t]} ${t}`, `#/reed?topic=${t}`, tpc === t))),
        h('h3', { class: 'fhead' }, 'Books'),
        h('div', { class: 'fgroup' }, ...[...ctx.books.values()].map((b) => opt(b.title, `#/reed?book=${b.id}`, book === b.id))),
        stashes.length ? h('h3', { class: 'fhead' }, 'Stashes') : null,
        stashes.length ? h('div', { class: 'fgroup' }, ...stashes.map((s) => opt(`${s.emoji} ${s.name}`, `#/reed?stash=${s.id}`, stash === s.id))) : null,
      ),
    );
  };
  const pill = h('button', { class: 'reels-pill', onclick: openFilter, 'aria-label': `Showing ${label}. Change what to watch` }, h('span', {}, label ?? 'For you'), icon('chevron'));

  const feed = h('div', { class: 'play', tabindex: '0', 'aria-label': 'Reed', style: `--fs:${settings.fontScale}` });
  root.append(h('div', { class: 'play-wrap reels-wrap' }, h('div', { class: 'play-top' }, h('span'), pill, h('span')), feed));
  document.body.classList.add('reels');

  // ----- picking -----
  const shown = new Set<string>(); // in the DOM this session
  const history: Idea[] = []; // actually viewed, in order
  let sinceQuiz = 0;
  let round = 0; // how many times we've gone through everything
  const bookTitle = (id: string) => ctx.books.get(id)?.title ?? 'this book';
  const readPool = () => visible.filter((i) => (ctx.progress.get(i.id)?.seenCount ?? 0) > 0);

  // Each chunk's place in its chapter, for series order.
  const prevOf = new Map<string, { k: number; prev?: string }>();
  const chapters = new Map<string, Idea[]>();
  for (const i of visible) {
    const key = `${i.bookId}:${i.chapterIndex}`;
    chapters.set(key, [...(chapters.get(key) ?? []), i]);
  }
  for (const list of chapters.values()) list.sort((a, b) => a.paragraph - b.paragraph).forEach((i, n) => prevOf.set(i.id, { k: n + 1, prev: list[n - 1]?.id }));
  const series = (i: Idea) => {
    const s = prevOf.get(i.id) ?? { k: 1 };
    const prevSeen = !!s.prev && ((ctx.progress.get(s.prev)?.seenCount ?? 0) > 0 || history.some((x) => x.id === s.prev));
    return { k: s.k, prevSeen };
  };

  const pickIdea = (): { idea: Idea; review: boolean; why?: string; again?: boolean } | null => {
    if (start && !shown.has(start) && history.length === 0 && !shown.size) {
      const s = ideasAll.find((i) => i.id === start);
      if (s) return { idea: s, review: false };
    }
    let cands = pool.filter((i) => !shown.has(i.id));
    let again = false;
    if (!cands.length) {
      if (reviewOnly || pool.length < 2) return null;
      // Gone through everything: start over, keeping the most recent ones out.
      round++;
      const keep = new Set(history.slice(-Math.min(8, pool.length - 1)).map((i) => i.id));
      for (const id of [...shown]) if (!keep.has(id)) shown.delete(id);
      cands = pool.filter((i) => !shown.has(i.id));
      again = true;
    }
    // Chapter summaries are a change of pace, not the whole feed: at most one every few reels.
    const queued = els.slice(-3).map((e) => metas.get(e)?.idea);
    if ([...history.slice(-4), ...queued].some((i) => i?.kind === 'summary')) {
      const rest = cands.filter((i) => i.kind !== 'summary');
      if (rest.length) cands = rest;
    }
    const p = pickNext(cands, { taste, progress: ctx.progress, history, topicOf: topic, bookTitle, series });
    return p ? { idea: p.idea, review: p.review, why: p.why, again: again || round > 0 } : null;
  };

  // ----- building reels -----
  const metas = new Map<HTMLElement, Meta>();
  const els: HTMLElement[] = [];

  const ideaReel = (idea: Idea, o: ReelOpts): HTMLElement => {
    // Smarter cards: have Gemini do this one (and what follows in its chapter) right away.
    if (!idea.custom && !idea.ai) {
      const after: string[] = [];
      for (let n = nextInChapter(idea, visible); n && after.length < 3; n = nextInChapter(n, visible)) if (!n.ai) after.push(n.id);
      prioritize([idea.id, ...after]);
    }
    const part = partOf(idea, visible);
    const next = nextInChapter(idea, visible);
    const summary = idea.kind === 'summary';
    const chapterName = cleanChapterTitle(idea.chapterTitle) || idea.chapterTitle;
    const kicker = summary
      ? '📖 In a nutshell'
      : o.review
        ? '🔁 Review'
        : o.thread
          ? `↪ Part ${part.k} of ${part.n}`
          : o.again
            ? `🔁 Again · ${topic(idea)}`
            : topic(idea);
    const sub = summary
      ? `${bookTitle(idea.bookId)} · ${part.n} part${part.n === 1 ? '' : 's'}`
      : (o.why ?? (part.n > 1 && !o.thread ? `Part ${part.k} of ${part.n} · ${chapterName}` : chapterName));
    const el = h(
      'section',
      { class: 'slide reel', 'data-id': idea.id, style: `--dur:${expectedMs(idea)}ms` },
      art(idea, 'art slide-art'),
      h('div', { class: 'slide-shade' }),
      h('div', { class: 'reel-bar' }, h('i')),
      h(
        'div',
        { class: 'slide-body' },
        h('div', { class: 'kicker' }, kicker),
        sub ? h('div', { class: `reel-sub${o.why ? ' why' : ''}` }, sub) : null,
        h('h2', { class: 'slide-title' }, idea.title),
        ideaConcepts(idea),
        ideaContext(idea),
        h('p', { class: `slide-text kind-${idea.kind}${idea.gist ? ' excerpt' : ''}` }, idea.text),
        ideaTakeaway(idea),
        h('button', { class: 'slide-src', onclick: () => openReader(idea, ctx) }, icon('book'), h('span', {}, bookTitle(idea.bookId)), h('u', {}, 'Read')),
        next ? h('div', { class: 'reel-next', 'aria-hidden': 'true' }, summary ? `Start: part 1 of ${part.n} ↓` : `Next: part ${part.k + 1} of ${part.n} ↓`) : null,
      ),
      h('aside', { class: 'slide-rail' }, likeBtn(idea, ctx), saveBtn(idea, ctx), shareBtn(idea, ctx)),
    );
    const meta: Meta = { idea, thread: o.thread, sig: {}, opts: o };
    // What you do on a reel is what the recommender learns from.
    el.addEventListener('click', (e) => {
      const t = e.target as HTMLElement;
      if (t.closest('[data-like]')) setTimeout(() => (meta.sig!.liked = ctx.progress.get(idea.id)?.liked ?? true));
      else if (t.closest('[data-save]')) meta.sig!.saved = true;
      else if (t.closest('.slide-src')) meta.sig!.opened = true;
      else if (t.closest('.slide-rail .ibtn')) meta.sig!.shared = true;
    });
    let last = 0;
    el.addEventListener('pointerup', (e) => {
      if ((e.target as HTMLElement).closest('button,a')) return;
      const now = Date.now();
      if (now - last < 320) {
        last = 0;
        toggleLike(idea, ctx, true);
        heartBurst(e.clientX, e.clientY);
        meta.sig!.liked = true;
      } else last = now;
    });
    metas.set(el, meta);
    return el;
  };

  const quizReel = (): HTMLElement | null => {
    const rp = readPool();
    if (rp.length < 3) return null;
    const q = makeQuiz(rp[Math.floor(Math.random() * rp.length)], rp);
    if (!q) return null;
    const el = h('section', { class: 'slide quiz' }, art(q.idea, 'art slide-art'), h('div', { class: 'slide-shade' }), quizCard(q, ctx, 'slide'));
    metas.set(el, { quiz: true });
    return el;
  };

  const endReel = (): HTMLElement => {
    const el = h(
      'section',
      { class: 'slide end' },
      h(
        'div',
        { class: 'slide-body center' },
        h('div', { class: 'kicker' }, '✅ All caught up'),
        h('h2', { class: 'slide-title' }, reviewOnly ? 'No more reviews due' : 'You’ve seen everything here'),
        h('a', { class: 'pillbtn solid', href: '#/reed' }, '✨ Back to For you'),
      ),
    );
    metas.set(el, { end: true });
    return el;
  };

  /** The next reel to append: a quiz now and then, otherwise the best pick. */
  const makeNext = (): HTMLElement => {
    if (++sinceQuiz >= QUIZ_EVERY) {
      const q = quizReel();
      if (q) {
        sinceQuiz = 0;
        return q;
      }
    }
    const p = pickIdea();
    if (!p) return endReel();
    shown.add(p.idea.id);
    return ideaReel(p.idea, p);
  };

  /** Shrink a reel's text a little when a long chunk wouldn't fit on screen. */
  const fit = (el: HTMLElement) => {
    const body = el.querySelector<HTMLElement>('.reel .slide-body');
    if (!body) return;
    const room = el.clientHeight - 74; // keep clear of the top bar
    let f = 1;
    el.style.setProperty('--fit', '1');
    while (body.offsetHeight > room && f > 0.68) {
      f = Math.round((f - 0.04) * 100) / 100;
      el.style.setProperty('--fit', String(f));
    }
  };

  const add = (el: HTMLElement) => {
    els.push(el);
    feed.append(el);
    fit(el);
    io.observe(el);
  };
  const replace = (i: number, el: HTMLElement) => {
    const old = els[i];
    const m = metas.get(old);
    if (m?.idea) shown.delete(m.idea.id);
    if (m?.quiz) sinceQuiz = QUIZ_EVERY - 1;
    io.unobserve(old);
    metas.delete(old);
    old.replaceWith(el);
    els[i] = el;
    fit(el);
    io.observe(el);
  };

  // ----- watching what you do -----
  let active: HTMLElement | null = null;
  let activeAt = 0;
  let hiddenAt = 0;
  let readTimer = 0;
  let threadTimer = 0;
  const readIds = new Set<string>();

  const finish = (el: HTMLElement | null) => {
    if (!el) return;
    el.classList.remove('active');
    clearTimeout(readTimer);
    clearTimeout(threadTimer);
    const m = metas.get(el);
    if (!m?.idea || !activeAt) return;
    const sig: Signal = { ...m.sig, dwellMs: Date.now() - activeAt, expectedMs: expectedMs(m.idea) };
    learn(taste, features(m.idea, topic(m.idea)), reward(sig));
    m.sig = {}; // count each visit once
    saveTaste(taste);
  };

  const activate = (el: HTMLElement) => {
    if (el === active) return;
    finish(active);
    active = el;
    activeAt = Date.now();
    el.classList.add('active');
    const i = els.indexOf(el);
    const m = metas.get(el);
    if (m) m.viewed = true;
    if (m?.end) return;

    // Keep two reels ahead. The one two ahead is re-picked with what we just learned.
    if (els[i + 2] && !metas.get(els[i + 2])?.viewed && !metas.get(els[i + 2])?.end) replace(i + 2, makeNext());
    while (els.length < i + 3 && !metas.get(els[els.length - 1])?.end) add(makeNext());

    const idea = m?.idea;
    if (!idea) return;
    history.push(idea);
    if (!readIds.has(idea.id))
      readTimer = window.setTimeout(() => {
        readIds.add(idea.id);
        recordRead(idea, ctx);
      }, READ_AFTER);

    // Staying on a chunk? Line up the next part of its chapter right after it.
    const next = nextInChapter(idea, visible);
    if (next && !history.some((x) => x.id === next.id) && pool.some((x) => x.id === next.id)) {
      threadTimer = window.setTimeout(
        () => {
          if (active !== el) return;
          const after = els[i + 1];
          const am = after && metas.get(after);
          const atRest = Math.abs(feed.scrollTop - el.offsetTop) < 4;
          if (!after || (am?.idea?.id === next.id && am.thread) || am?.viewed || !atRest) return;
          if (shown.has(next.id)) {
            const j = els.findIndex((x) => metas.get(x)?.idea?.id === next.id);
            if (j > i + 1 && !metas.get(els[j])?.viewed) replace(j, makeNext());
          }
          shown.add(next.id);
          replace(i + 1, ideaReel(next, { thread: true }));
          el.classList.add('has-next');
        },
        Math.min(6000, expectedMs(idea) * 0.55),
      );
    }
  };

  const io = new IntersectionObserver(
    (entries) => {
      for (const en of entries) if (en.isIntersecting) activate(en.target as HTMLElement);
    },
    { root: feed, threshold: 0.6 },
  );

  const onVis = () => {
    if (document.hidden) hiddenAt = Date.now();
    else if (hiddenAt) {
      activeAt += Date.now() - hiddenAt; // time away doesn't count as reading
      hiddenAt = 0;
    }
  };
  document.addEventListener('visibilitychange', onVis);

  const go = (d: number) => {
    const i = active ? els.indexOf(active) : 0;
    els[Math.max(0, Math.min(i + d, els.length - 1))]?.scrollIntoView({ behavior: 'smooth' });
  };
  const onKey = (e: KeyboardEvent) => {
    if (document.querySelector('.backdrop,.reader-page')) return;
    if (e.key === 'ArrowDown' || e.key === 'j') go(1);
    else if (e.key === 'ArrowUp' || e.key === 'k') go(-1);
    else if (e.key === 'l') (active?.querySelector('[data-like]') as HTMLButtonElement | null)?.click();
    else return;
    e.preventDefault();
  };
  document.addEventListener('keydown', onKey);
  const onResize = () => els.forEach(fit);
  window.addEventListener('resize', onResize);
  // Measure again once the display font has loaded (the fallback font is wider).
  document.fonts?.ready.then(onResize);

  // Upgraded cards arrive from Gemini: swap in the new version of reels not shown yet.
  const byId = new Map(ideasAll.map((i) => [i.id, i]));
  const onAi = (e: Event) => {
    const changed = new Set<string>();
    for (const u of (e as CustomEvent<Idea[]>).detail) {
      const cur = byId.get(u.id);
      if (cur) {
        Object.assign(cur, u);
        changed.add(u.id);
      }
    }
    const at = active ? els.indexOf(active) : -1;
    els.forEach((old, j) => {
      const m = metas.get(old);
      if (j <= at || !m?.idea || m.viewed || !changed.has(m.idea.id)) return;
      const el = ideaReel(m.idea, m.opts ?? {});
      io.unobserve(old);
      metas.delete(old);
      old.replaceWith(el);
      els[j] = el;
      fit(el);
      io.observe(el);
    });
  };
  window.addEventListener('ai-cards', onAi);

  if (!pool.length) add(endReel());
  else for (let n = 0; n < 3 && !metas.get(els[els.length - 1])?.end; n++) add(makeNext());
  feed.focus({ preventScroll: true });

  return () => {
    finish(active);
    io.disconnect();
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('resize', onResize);
    window.removeEventListener('ai-cards', onAi);
    document.removeEventListener('visibilitychange', onVis);
    document.body.classList.remove('reels');
  };
}

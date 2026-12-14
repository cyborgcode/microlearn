import * as db from './db';
import { illustration } from './art';
import { openMoreSheet, openSaveSheet, shareIdea } from './actions';
import { paragraphsOf } from './extract';
import { topicOf, type Topic } from './topics';
import type { Book, Idea, Progress } from './types';
import { h, icon, plural } from './ui';

/** Shared state for every card on screen, so like/save stay in sync everywhere. */
export interface Ctx {
  books: Map<string, Book>;
  progress: Map<string, Progress>;
  saved: Set<string>;
}

export async function loadCtx(): Promise<Ctx> {
  const [books, progress, saves] = await Promise.all([db.listBooks(), db.allProgress(), db.allSaves()]);
  return { books: new Map(books.map((b) => [b.id, b])), progress, saved: new Set(saves.map((s) => s.ideaId)) };
}

export const topic = (i: Idea): Topic => (i.topic as Topic) ?? topicOf(`${i.title} ${i.text}`);

const KIND_BOX: Record<string, string> = { idea: 'Key idea', quote: 'Quote', list: 'Key points' };

export function art(idea: Idea, cls = 'art'): HTMLElement {
  return h('div', { class: cls, html: illustration(idea.id, topic(idea)) });
}

/* ---------- like / save buttons that stay in sync across cards ---------- */

function syncAll(id: string, kind: 'like' | 'save', on: boolean) {
  document.querySelectorAll<HTMLButtonElement>(`[data-${kind}="${CSS.escape(id)}"]`).forEach((b) => {
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    b.querySelector('svg')!.replaceWith(icon(kind === 'like' ? 'heart' : 'bookmark', on));
  });
}

export async function toggleLike(idea: Idea, ctx: Ctx, force = false): Promise<void> {
  if (force && ctx.progress.get(idea.id)?.liked) return;
  const liked = await db.toggleLike(idea.id);
  ctx.progress.set(idea.id, await db.getProgress(idea.id));
  syncAll(idea.id, 'like', liked);
}

function likeBtn(idea: Idea, ctx: Ctx): HTMLButtonElement {
  const on = !!ctx.progress.get(idea.id)?.liked;
  return h('button', { class: `ibtn${on ? ' on' : ''}`, 'data-like': idea.id, 'aria-label': 'Like', 'aria-pressed': String(on), onclick: (e: Event) => { e.stopPropagation(); toggleLike(idea, ctx); } }, icon('heart', on));
}

function saveBtn(idea: Idea, ctx: Ctx): HTMLButtonElement {
  const on = ctx.saved.has(idea.id);
  return h(
    'button',
    {
      class: `ibtn save${on ? ' on' : ''}`,
      'data-save': idea.id,
      'aria-label': 'Save',
      'aria-pressed': String(on),
      onclick: async (e: Event) => {
        e.stopPropagation();
        const saved = await openSaveSheet(idea);
        if (saved) ctx.saved.add(idea.id);
        else ctx.saved.delete(idea.id);
        syncAll(idea.id, 'save', saved);
      },
    },
    icon('bookmark', on),
  );
}

function shareBtn(idea: Idea, ctx: Ctx): HTMLButtonElement {
  return h('button', { class: 'ibtn', 'aria-label': 'Share', onclick: (e: Event) => { e.stopPropagation(); shareIdea(idea, ctx.books.get(idea.bookId)); } }, icon('share'));
}

function heartBurst(x: number, y: number) {
  const burst = h('div', { class: 'burst', style: `left:${x}px;top:${y}px` }, icon('heart', true));
  document.body.append(burst);
  setTimeout(() => burst.remove(), 800);
}

/* ---------- feed card ---------- */

export interface CardOpts {
  review?: boolean;
  onGone?: () => void;
  onReviewed?: () => void;
}

export function ideaCard(idea: Idea, ctx: Ctx, opts: CardOpts = {}): HTMLElement {
  const book = ctx.books.get(idea.bookId);
  const pic = art(idea);
  const title = h('h2', { class: 'icard-title' }, idea.title);
  const text = h('p', { class: `icard-text kind-${idea.kind}` }, idea.text);
  const body = h(
    'div',
    { class: 'icard-body' },
    h('div', { class: 'kicker' }, opts.review ? '🔁 Review' : topic(idea)),
    title,
    text,
    h('p', { class: 'src' }, icon('book'), h('span', {}, `${book?.title ?? 'My idea'}${idea.chapterTitle && !idea.custom ? ` · ${idea.chapterTitle}` : ''}`)),
  );
  const card = h('article', { class: `icard${opts.review ? ' review' : ''}`, 'data-id': idea.id }, pic, body);

  const actions = h(
    'div',
    { class: 'icard-actions' },
    likeBtn(idea, ctx),
    saveBtn(idea, ctx),
    shareBtn(idea, ctx),
    h('button', { class: 'ibtn', 'aria-label': 'More', onclick: (e: Event) => { e.stopPropagation(); more(); } }, icon('more')),
    h('span', { class: 'grow' }),
    h('button', { class: 'readmore', onclick: () => openReader(idea, ctx) }, idea.custom ? 'Open' : 'Read full passage'),
  );

  const more = () =>
    openMoreSheet(idea, book, (changed) => {
      if (!changed || changed.hidden) {
        card.classList.add('gone');
        setTimeout(() => { card.remove(); opts.onGone?.(); }, 260);
      } else {
        title.textContent = changed.title;
        text.textContent = changed.text;
      }
    });

  if (opts.review) {
    text.classList.add('blur');
    const ctl = h('div', { class: 'review-ctl' });
    const answer = async (remembered: boolean) => {
      const pr = db.review(ctx.progress.get(idea.id) ?? (await db.getProgress(idea.id)), remembered);
      await db.saveProgress(pr);
      await db.markReviewed();
      ctx.progress.set(idea.id, pr);
      ctl.replaceChildren(h('p', { class: 'note' }, remembered ? `Nice! Next review in ${plural(pr.interval!, 'day')}.` : 'No worries, you’ll see it again tomorrow.'));
      opts.onReviewed?.();
    };
    ctl.append(
      h('p', { class: 'note' }, 'Try to recall the idea, then reveal it.'),
      h('button', {
        class: 'pillbtn',
        onclick: () => {
          text.classList.remove('blur');
          ctl.replaceChildren(
            h('button', { class: 'pillbtn', onclick: () => answer(false) }, 'Forgot'),
            h('button', { class: 'pillbtn solid', onclick: () => answer(true) }, 'I remembered'),
          );
        },
      }, 'Reveal'),
    );
    body.append(ctl);
  }
  body.append(actions);

  // Double-tap the picture to like.
  let last = 0;
  pic.addEventListener('pointerup', (e) => {
    const t = Date.now();
    if (t - last < 320) {
      last = 0;
      toggleLike(idea, ctx, true);
      heartBurst(e.clientX, e.clientY);
    } else last = t;
  });
  pic.addEventListener('click', () => setTimeout(() => last && Date.now() - last >= 300 && openReader(idea, ctx), 330));
  return card;
}

/** Small poster card used in carousels. */
export function miniCard(idea: Idea, ctx: Ctx): HTMLElement {
  const book = ctx.books.get(idea.bookId);
  return h(
    'button',
    { class: 'mcard', onclick: () => openReader(idea, ctx) },
    art(idea, 'art'),
    h('div', { class: 'mcard-body' }, h('div', { class: 'kicker' }, topic(idea)), h('b', {}, idea.title), h('small', {}, book?.title ?? '')),
  );
}

/* ---------- full-screen reader ---------- */

let readerOpen: HTMLElement | null = null;

export async function openReader(idea: Idea, ctx: Ctx): Promise<void> {
  readerOpen?.remove();
  const book = ctx.books.get(idea.bookId);
  const chapter = idea.custom ? undefined : await db.getChapter(idea.bookId, idea.chapterIndex);
  db.markFullRead();

  const passage = h('div', { class: 'passage' });
  if (chapter) {
    const paras = paragraphsOf(chapter.text);
    const render = (all: boolean) => {
      passage.replaceChildren();
      const from = all ? 0 : Math.max(0, idea.paragraph - 2);
      const to = all ? paras.length : Math.min(paras.length, idea.paragraph + 6);
      let mark: HTMLElement | null = null;
      for (let i = from; i < to; i++) {
        const p = h('p', { class: i === idea.paragraph ? 'here' : '' }, paras[i]);
        if (i === idea.paragraph) mark = p;
        passage.append(p);
      }
      if (!all && (from > 0 || to < paras.length)) {
        passage.append(h('button', { class: 'pillbtn wide', onclick: () => render(true) }, icon('book'), ` Read the whole chapter (${plural(paras.length, 'paragraph')})`));
      }
      if (all) setTimeout(() => mark?.scrollIntoView({ block: 'center' }), 60);
    };
    render(false);
  }

  const close = () => {
    page.classList.remove('open');
    document.removeEventListener('keydown', onKey);
    window.removeEventListener('popstate', onPop);
    setTimeout(() => page.remove(), 250);
    if (readerOpen === page) readerOpen = null;
  };
  const closeViaHistory = () => (history.state?.reader ? history.back() : close());
  const onKey = (e: KeyboardEvent) => e.key === 'Escape' && !document.querySelector('.backdrop') && closeViaHistory();
  const onPop = () => close();

  const page: HTMLElement = h(
    'div',
    { class: 'reader-page', role: 'dialog', 'aria-modal': 'true', 'aria-label': idea.title },
    h('div', { class: 'reader-art' }, art(idea, 'art'), h('button', { class: 'roundbtn close', 'aria-label': 'Close', onclick: closeViaHistory }, icon('x'))),
    h(
      'div',
      { class: 'reader-sheet' },
      h('div', { class: 'grip' }),
      h('div', { class: 'kicker' }, topic(idea)),
      h('h1', {}, idea.title),
      h('div', { class: 'keybox' }, h('span', { class: 'tag' }, KIND_BOX[idea.kind] ?? 'Key idea'), h('p', { class: `kind-${idea.kind}` }, idea.text)),
      chapter ? h('div', { class: 'from' }, `From ${book?.title ?? ''}${book?.author ? ` by ${book.author}` : ''} · ${chapter.title}`) : null,
      passage,
    ),
    h(
      'div',
      { class: 'reader-bar' },
      h('div', { class: 'actions-pill' }, likeBtn(idea, ctx), saveBtn(idea, ctx), shareBtn(idea, ctx)),
      h('button', {
        class: 'roundbtn',
        'aria-label': 'More',
        onclick: () => openMoreSheet(idea, book, (c) => { if (!c || c.hidden) closeViaHistory(); }),
      }, icon('more')),
    ),
  );
  document.body.append(page);
  readerOpen = page;
  history.pushState({ reader: 1 }, '');
  window.addEventListener('popstate', onPop);
  document.addEventListener('keydown', onKey);
  requestAnimationFrame(() => page.classList.add('open'));
}

export function closeReader(): void {
  readerOpen?.remove();
  readerOpen = null;
}

import * as db from '../db';
import { buildQueue, streak, type FeedItem } from '../feed';
import { openContext, openMoreSheet, openSaveSheet, shareIdea } from '../actions';
import type { Idea, Progress } from '../types';
import { cover, h, icon, plural, toast } from '../ui';
import { pickAndImport } from './library';

const KIND_LABEL: Record<string, string> = { idea: '💡 Idea', quote: '❝ Quote', list: '☰ Key points' };
const BATCH = 8;
const rerender = () => window.dispatchEvent(new HashChangeEvent('hashchange'));

export async function renderFeed(root: HTMLElement, params: URLSearchParams): Promise<() => void> {
  const [books, ideasAll, progress, saves, stashes, act, settings] = await Promise.all([
    db.listBooks(),
    db.allIdeas(),
    db.allProgress(),
    db.allSaves(),
    db.listStashes(),
    db.activity(),
    db.getSettings(),
  ]);
  const bookMap = new Map(books.map((b) => [b.id, b]));
  const savedIds = new Set(saves.map((s) => s.ideaId));
  const ideaMap = new Map(ideasAll.map((i) => [i.id, i]));
  const bookFilter = params.get('book');
  const stashFilter = params.get('stash');
  const reviewOnly = params.get('review') === '1';
  const startId = params.get('start');

  // ----- top bar -----
  const todayKey = db.today();
  let todayCount = act.get(todayKey) ?? 0;
  const pill = h('div', { class: 'pill', title: 'Streak · ideas read today' });
  const updatePill = () => {
    const s = streak(new Map([...act, [todayKey, todayCount]]), db.today);
    pill.replaceChildren(icon('fire', true), h('b', {}, String(s)), h('span', { class: 'sep' }), `${todayCount}/${settings.dailyGoal}`);
    pill.classList.toggle('done', todayCount >= settings.dailyGoal);
  };
  updatePill();

  const now = Date.now();
  const dueCount = [...progress.values()].filter((p) => p.due !== undefined && p.due <= now && p.seenCount > 0 && ideaMap.has(p.ideaId) && !ideaMap.get(p.ideaId)!.hidden).length;
  const chip = (label: string, href: string, active: boolean) => h('a', { class: `chip${active ? ' on' : ''}`, href }, label);
  const chips = h('nav', { class: 'chips', 'aria-label': 'Feed filter' });
  const stash = stashFilter ? stashes.find((s) => s.id === stashFilter) : undefined;
  if (stash) chips.append(chip(`${stash.emoji} ${stash.name}  ✕`, '#/feed', true));
  chips.append(chip('For you', '#/feed', !bookFilter && !stashFilter && !reviewOnly));
  if (dueCount) chips.append(chip(`🔁 Review ${dueCount}`, '#/feed?review=1', reviewOnly));
  for (const b of books) chips.append(chip(b.title.length > 28 ? b.title.slice(0, 26) + '…' : b.title, `#/feed?book=${b.id}`, bookFilter === b.id));

  const feed = h('div', { class: 'feed', tabindex: '0', 'aria-label': 'Idea feed' });
  root.append(h('div', { class: 'feed-wrap' }, h('header', { class: 'feed-top' }, chips, pill), feed));
  root.style.setProperty('--fs', String(settings.fontScale));
  requestAnimationFrame(() => chips.querySelector('.on')?.scrollIntoView({ inline: 'center', block: 'nearest' }));

  // ----- empty library -----
  if (!books.length) {
    feed.append(
      h(
        'article',
        { class: 'card welcome', style: '--h:262' },
        h(
          'div',
          { class: 'card-inner' },
          h('div', { class: 'badge' }, '👋 Welcome'),
          h('h2', { class: 'title' }, 'Learn from your own books, one swipe at a time'),
          h(
            'div',
            { class: 'body' },
            'Add EPUB, PDF, TXT or Markdown ebooks. Microlearn pulls out key ideas, quotes and lists and turns them into cards you can swipe, save into stashes and review later.',
          ),
          h('p', { class: 'note' }, '🔒 Your files are processed on this device and never uploaded anywhere.'),
          h('button', { class: 'btn primary big', onclick: () => pickAndImport(rerender) }, icon('upload'), ' Add ebooks'),
        ),
      ),
    );
    return () => {};
  }

  // ----- queue -----
  let queue: FeedItem[];
  if (stashFilter) {
    const inStash = await db.savesOfStash(stashFilter);
    queue = inStash.map((s) => ideaMap.get(s.ideaId)).filter((i): i is Idea => !!i).map((idea) => ({ idea, review: false }));
  } else {
    const pool = bookFilter ? ideasAll.filter((i) => i.bookId === bookFilter) : ideasAll;
    queue = buildQueue(pool, progress);
    if (reviewOnly) queue = queue.filter((q) => q.review);
  }
  if (startId) {
    const i = queue.findIndex((q) => q.idea.id === startId);
    const item = i >= 0 ? queue.splice(i, 1)[0] : ideaMap.get(startId) ? { idea: ideaMap.get(startId)!, review: false } : null;
    if (item) queue.unshift(item);
  }

  // ----- cards -----
  const seenThisSession = new Set<string>();
  let rendered = 0;
  const cards: HTMLElement[] = [];

  const actBtn = (name: string, label: string, on: boolean, onclick: (b: HTMLButtonElement) => void) => {
    const b = h('button', { class: `act${on ? ' on' : ''}`, 'aria-label': label, 'aria-pressed': String(on) }, icon(name, on), h('span', {}, label));
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      onclick(b);
    });
    return b;
  };
  const setOn = (b: HTMLButtonElement, name: string, on: boolean) => {
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    b.firstElementChild!.replaceWith(icon(name, on));
  };

  const like = async (idea: Idea, btn: HTMLButtonElement, force?: boolean) => {
    const p = progress.get(idea.id);
    if (force && p?.liked) return;
    const liked = await db.toggleLike(idea.id);
    progress.set(idea.id, await db.getProgress(idea.id));
    setOn(btn, 'heart', liked);
  };

  const makeCard = (item: FeedItem): HTMLElement => {
    const { idea } = item;
    const book = bookMap.get(idea.bookId);
    const p = progress.get(idea.id);
    const card = h('article', { class: `card kind-${idea.kind}${item.review ? ' review' : ''}`, style: `--h:${book?.hue ?? 262}`, 'data-id': idea.id });

    const title = h('h2', { class: 'title' }, idea.title);
    const body = h('div', { class: 'body' }, idea.text);
    const inner = h('div', { class: 'card-inner' }, h('div', { class: 'badge' }, item.review ? '🔁 Review' : KIND_LABEL[idea.kind]), title, body);

    if (item.review) {
      body.classList.add('blur');
      const controls = h('div', { class: 'review-ctl' });
      const answer = async (remembered: boolean) => {
        const pr = db.review(progress.get(idea.id) ?? (await db.getProgress(idea.id)), remembered);
        await db.saveProgress(pr);
        progress.set(idea.id, pr);
        controls.replaceChildren(h('p', { class: 'note' }, remembered ? `Nice! Next review in ${plural(pr.interval!, 'day')}.` : 'No worries — you’ll see it again tomorrow.'));
        setTimeout(() => scrollTo(cards.indexOf(card) + 1), 700);
      };
      const reveal = h('button', { class: 'btn big' }, 'Tap to reveal');
      reveal.addEventListener('click', (e) => {
        e.stopPropagation();
        body.classList.remove('blur');
        controls.replaceChildren(
          h('button', { class: 'btn', onclick: () => answer(false) }, 'Forgot'),
          h('button', { class: 'btn primary', onclick: () => answer(true) }, 'I remembered'),
        );
      });
      controls.append(h('p', { class: 'note' }, 'Try to recall the idea before revealing it.'), reveal);
      inner.append(controls);
    }

    const likeBtn = actBtn('heart', 'Like', !!p?.liked, (b) => like(idea, b));
    const saveBtn = actBtn('bookmark', 'Save', savedIds.has(idea.id), async (b) => {
      const saved = await openSaveSheet(idea);
      if (saved) savedIds.add(idea.id);
      else savedIds.delete(idea.id);
      setOn(b, 'bookmark', saved);
    });
    const shareBtn = actBtn('share', 'Share', false, () => shareIdea(idea, book));
    const moreBtn = actBtn('more', 'More', false, () =>
      openMoreSheet(idea, book, (changed) => {
        if (!changed || changed.hidden) {
          card.classList.add('gone');
          setTimeout(() => scrollTo(cards.indexOf(card) + 1), 250);
        } else {
          title.textContent = changed.title;
          body.textContent = changed.text;
        }
      }),
    );
    const source = h(
      'button',
      { class: 'source', onclick: () => openContext(idea, book), 'aria-label': 'Read in context' },
      book ? cover(book, 'sm') : '',
      h('span', { class: 'src-text' }, h('b', {}, book?.title ?? 'My idea'), h('small', {}, idea.chapterTitle || book?.author || '')),
      icon('book'),
    );

    card.append(inner, h('aside', { class: 'rail' }, likeBtn, saveBtn, shareBtn, moreBtn), source);

    // Double-tap to like (pointer based, works with touch and mouse).
    let lastTap = 0;
    inner.addEventListener('pointerup', (e) => {
      if ((e.target as HTMLElement).closest('button')) return;
      const t = Date.now();
      if (t - lastTap < 320) {
        lastTap = 0;
        like(idea, likeBtn, true);
        const burst = h('div', { class: 'burst', style: `left:${e.clientX}px;top:${e.clientY}px` }, icon('heart', true));
        document.body.append(burst);
        setTimeout(() => burst.remove(), 800);
      } else lastTap = t;
    });
    return card;
  };

  const endCard = () =>
    h(
      'article',
      { class: 'card end', style: '--h:150' },
      h(
        'div',
        { class: 'card-inner' },
        h('div', { class: 'badge' }, '✅ All caught up'),
        h('h2', { class: 'title' }, stashFilter ? 'That’s the whole stash' : 'You’ve seen every idea here'),
        h('div', { class: 'body' }, 'Add another book, or come back later — saved and liked ideas will come back for review.'),
        h(
          'div',
          { class: 'row' },
          h('button', { class: 'btn primary', onclick: () => pickAndImport(rerender) }, icon('upload'), ' Add ebooks'),
          h('a', { class: 'btn', href: '#/stashes' }, 'My stashes'),
        ),
      ),
    );

  const renderMore = () => {
    const next = queue.slice(rendered, rendered + BATCH);
    for (const item of next) {
      const c = makeCard(item);
      cards.push(c);
      feed.append(c);
      io.observe(c);
    }
    rendered += next.length;
    if (rendered >= queue.length && !feed.querySelector('.end')) {
      const e = endCard();
      cards.push(e);
      feed.append(e);
    }
  };

  // Seen tracking: a card counts as read after ~1.2s mostly in view.
  let current = 0;
  let seenTimer = 0;
  const io = new IntersectionObserver(
    (entries) => {
      for (const en of entries) {
        if (!en.isIntersecting) continue;
        const card = en.target as HTMLElement;
        current = cards.indexOf(card);
        if (current >= rendered - 3) renderMore();
        clearTimeout(seenTimer);
        const id = card.dataset.id;
        if (!id || seenThisSession.has(id)) continue;
        seenTimer = window.setTimeout(async () => {
          seenThisSession.add(id);
          const pr: Progress = await db.markSeen(id);
          progress.set(id, pr);
          todayCount++;
          updatePill();
          if (todayCount === settings.dailyGoal) toast('🎉 Daily goal reached!');
        }, 1200);
      }
    },
    { root: feed, threshold: 0.6 },
  );

  const scrollTo = (i: number) => {
    if (i >= cards.length) renderMore();
    cards[Math.max(0, Math.min(i, cards.length - 1))]?.scrollIntoView({ behavior: 'smooth' });
  };

  const onKey = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).closest('input,textarea') || document.querySelector('.backdrop')) return;
    const card = cards[current];
    if (e.key === 'ArrowDown' || e.key === 'j' || e.key === ' ') scrollTo(current + 1);
    else if (e.key === 'ArrowUp' || e.key === 'k') scrollTo(current - 1);
    else if (e.key === 'l') (card?.querySelector('.act') as HTMLButtonElement | null)?.click();
    else if (e.key === 's') (card?.querySelectorAll('.act')[1] as HTMLButtonElement | undefined)?.click();
    else return;
    e.preventDefault();
  };
  document.addEventListener('keydown', onKey);

  if (!queue.length) {
    const e = endCard();
    cards.push(e);
    feed.append(e);
  } else renderMore();
  feed.focus({ preventScroll: true });

  return () => {
    io.disconnect();
    clearTimeout(seenTimer);
    document.removeEventListener('keydown', onKey);
  };
}


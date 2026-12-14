import * as db from './db';
import type { Book, Idea } from './types';
import { confirmSheet, h, icon, promptSheet, sheet, toast } from './ui';
import { paragraphsOf } from './extract';

/** Bottom sheet to add/remove an idea from stashes. Resolves with whether it is saved anywhere. */
export async function openSaveSheet(idea: Idea): Promise<boolean> {
  const stashes = await db.listStashes();
  const inSet = await db.stashesOfIdea(idea.id);
  const list = h('div', { class: 'stash-pick' });

  const row = (s: { id: string; name: string; emoji: string }) => {
    const btn = h(
      'button',
      {
        class: `pick${inSet.has(s.id) ? ' on' : ''}`,
        onclick: async () => {
          const on = !inSet.has(s.id);
          await db.setSaved(s.id, idea.id, on);
          if (on) inSet.add(s.id);
          else inSet.delete(s.id);
          btn.classList.toggle('on', on);
          toast(on ? `Saved to ${s.name}` : `Removed from ${s.name}`);
        },
      },
      h('span', { class: 'emoji' }, s.emoji),
      h('span', { class: 'grow' }, s.name),
      h('span', { class: 'tick' }, icon('check')),
    );
    return btn;
  };
  stashes.forEach((s) => list.append(row(s)));

  const add = h(
    'button',
    {
      class: 'pick add',
      onclick: async () => {
        const r = await promptSheet('New stash', [
          { label: 'Name', placeholder: 'e.g. Productivity' },
          { label: 'Emoji', value: '📌' },
        ], 'Create');
        if (!r || !r[0]) return;
        const s = { id: db.uid(), name: r[0], emoji: r[1] || '📌', createdAt: Date.now() };
        await db.putStash(s);
        await db.setSaved(s.id, idea.id, true);
        inSet.add(s.id);
        list.append(row(s));
        list.lastElementChild?.classList.add('on');
        toast(`Saved to ${s.name}`);
      },
    },
    h('span', { class: 'emoji' }, icon('plus')),
    h('span', { class: 'grow' }, 'New stash'),
  );

  return new Promise((resolve) => {
    sheet('Save to stash', h('div', {}, list, add), { onClose: () => resolve(inSet.size > 0) });
  });
}

export async function shareIdea(idea: Idea, book?: Book): Promise<void> {
  const text = `${idea.title}\n\n${idea.text}\n\n— ${book?.title ?? ''}${book?.author ? `, ${book.author}` : ''}`;
  if (navigator.share) {
    try {
      await navigator.share({ title: idea.title, text });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  await navigator.clipboard?.writeText(text);
  toast('Copied to clipboard');
}

/** Show the passage around an idea, with the option to read the whole chapter. */
export async function openContext(idea: Idea, book?: Book): Promise<void> {
  const chapter = await db.getChapter(idea.bookId, idea.chapterIndex);
  const body = h('div', { class: 'reader' });
  if (!chapter) {
    body.append(h('p', { class: 'muted' }, 'This idea has no source passage (it was written by you).'));
    sheet('In context', body);
    return;
  }
  const paras = paragraphsOf(chapter.text);
  const render = (all: boolean) => {
    body.replaceChildren();
    body.append(h('p', { class: 'kicker' }, `${book?.title ?? ''} · ${chapter.title}`));
    const from = all ? 0 : Math.max(0, idea.paragraph - 2);
    const to = all ? paras.length : Math.min(paras.length, idea.paragraph + 3);
    if (from > 0) body.append(h('p', { class: 'muted ellipsis' }, '…'));
    let target: HTMLElement | null = null;
    for (let i = from; i < to; i++) {
      const p = h('p', { class: i === idea.paragraph ? 'hl' : '' }, paras[i]);
      if (i === idea.paragraph) target = p;
      body.append(p);
    }
    if (!all && to < paras.length) {
      body.append(h('button', { class: 'btn wide', onclick: () => render(true) }, icon('book'), ' Read the whole chapter'));
    }
    if (all) setTimeout(() => target?.scrollIntoView({ block: 'center' }), 50);
  };
  render(false);
  sheet('In context', body, { tall: true });
}

/** "More" menu: edit, copy, hide. onChange is called after the idea is changed or hidden. */
export function openMoreSheet(idea: Idea, book: Book | undefined, onChange: (i: Idea | null) => void): void {
  const close = sheet(
    'Idea',
    h(
      'div',
      { class: 'menu' },
      h('button', { onclick: () => { close(); openContext(idea, book); } }, icon('book'), 'Read in context'),
      h('button', {
        onclick: async () => {
          close();
          const r = await promptSheet('Edit idea', [
            { label: 'Title', value: idea.title },
            { label: 'Text', value: idea.text, multiline: true },
          ]);
          if (!r) return;
          idea.title = r[0] || idea.title;
          idea.text = r[1] || idea.text;
          await db.putIdea(idea);
          onChange(idea);
          toast('Idea updated');
        },
      }, icon('edit'), 'Edit text'),
      h('button', {
        onclick: async () => {
          close();
          await navigator.clipboard?.writeText(`${idea.title}\n\n${idea.text}`);
          toast('Copied');
        },
      }, icon('copy'), 'Copy'),
      h('button', {
        class: 'danger',
        onclick: async () => {
          close();
          if (idea.custom) {
            if (!(await confirmSheet('Delete idea?', 'This idea was written by you and will be removed.', 'Delete'))) return;
            await db.deleteIdea(idea.id);
          } else {
            idea.hidden = true;
            await db.putIdea(idea);
          }
          onChange(null);
          toast(idea.custom ? 'Deleted' : 'Hidden — you won’t see this idea again');
        },
      }, icon(idea.custom ? 'trash' : 'eyeoff'), idea.custom ? 'Delete idea' : 'Not useful — hide it'),
    ),
  );
}

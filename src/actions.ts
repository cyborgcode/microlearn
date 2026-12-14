import * as db from './db';
import type { Book, Idea } from './types';
import { confirmSheet, h, icon, promptSheet, sheet, toast } from './ui';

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
          toast(on ? `Added to ${s.name}` : `Removed from ${s.name}`);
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
        toast(`Added to ${s.name}`);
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

/** "More" menu: edit, copy, hide. onChange is called after the idea is changed or hidden. */
export function openMoreSheet(idea: Idea, _book: Book | undefined, onChange: (i: Idea | null) => void): void {
  const close = sheet(
    'Idea',
    h(
      'div',
      { class: 'menu' },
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

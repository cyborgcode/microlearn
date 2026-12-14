import * as db from '../db';
import type { Idea } from '../types';
import { libraryTop } from './library';
import { confirmSheet, download, h, icon, plural, promptSheet, toast } from '../ui';

export async function renderStashes(root: HTMLElement): Promise<() => void> {
  const [stashes, saves] = await Promise.all([db.listStashes(), db.allSaves()]);
  const counts = new Map<string, number>();
  for (const s of saves) counts.set(s.stashId, (counts.get(s.stashId) ?? 0) + 1);

  const create = async () => {
    const r = await promptSheet('New stash', [
      { label: 'Name', placeholder: 'e.g. Mindset' },
      { label: 'Emoji', value: '📌' },
    ], 'Create');
    if (!r || !r[0]) return;
    await db.putStash({ id: db.uid(), name: r[0], emoji: r[1] || '📌', createdAt: Date.now() });
    root.replaceChildren();
    renderStashes(root);
  };

  root.append(
    h(
      'div',
      { class: 'page' },
      ...libraryTop('stashes', `${plural(saves.length, 'saved idea')} in ${stashes.length} stash${stashes.length === 1 ? '' : 'es'}`),
      h(
        'div',
        { class: 'stash-grid' },
        ...stashes.map((s) =>
          h('a', { class: 'stash-tile', href: `#/stash/${s.id}` }, h('span', { class: 'emoji big' }, s.emoji), h('b', {}, s.name), h('small', { class: 'muted' }, plural(counts.get(s.id) ?? 0, 'idea'))),
        ),
        h('button', { class: 'stash-tile add', onclick: create }, icon('plus'), h('b', {}, 'New stash')),
      ),
    ),
  );
  return () => {};
}

export async function renderStash(root: HTMLElement, id: string): Promise<() => void> {
  const stash = await db.getStash(id);
  if (!stash) {
    root.append(h('div', { class: 'page' }, h('p', { class: 'empty' }, 'Stash not found.'), h('a', { class: 'btn', href: '#/library?tab=stashes' }, 'Back')));
    return () => {};
  }
  const [saves, books] = await Promise.all([db.savesOfStash(id), db.listBooks()]);
  const bookMap = new Map(books.map((b) => [b.id, b]));
  const ideas = (await Promise.all(saves.map((s) => db.getIdea(s.ideaId)))).filter((i): i is Idea => !!i);
  const refresh = () => {
    root.replaceChildren();
    renderStash(root, id);
  };

  const exportMd = () => {
    const md = [`# ${stash.emoji} ${stash.name}`, ''];
    for (const i of ideas) {
      const b = bookMap.get(i.bookId);
      md.push(`## ${i.title}`, '', i.kind === 'quote' ? `> ${i.text}` : i.text, '', `*— ${b?.title ?? ''}${b?.author ? `, ${b.author}` : ''}${i.chapterTitle ? ` · ${i.chapterTitle}` : ''}*`, '');
    }
    download(`${stash.name.replace(/[^\w -]+/g, '').trim() || 'stash'}.md`, md.join('\n'), 'text/markdown');
  };

  const rename = async () => {
    const r = await promptSheet('Edit stash', [
      { label: 'Name', value: stash.name },
      { label: 'Emoji', value: stash.emoji },
    ]);
    if (!r) return;
    stash.name = r[0] || stash.name;
    stash.emoji = r[1] || stash.emoji;
    await db.putStash(stash);
    refresh();
  };

  const remove = async () => {
    if (!(await confirmSheet('Delete stash?', `“${stash.name}” will be deleted. The ideas stay in your books.`, 'Delete'))) return;
    await db.deleteStash(id);
    toast('Stash deleted');
    location.hash = '#/library?tab=stashes';
  };

  const list = h('div', { class: 'saved-list' });
  for (const i of ideas) {
    const b = bookMap.get(i.bookId);
    const row = h(
      'div',
      { class: 'saved', style: `--h:${b?.hue ?? 262}` },
      h(
        'a',
        { class: 'grow', href: `#/reels?stash=${id}&start=${i.id}` },
        h('small', { class: 'kicker' }, b?.title ?? ''),
        h('b', {}, i.title),
        h('p', {}, i.text),
      ),
      h(
        'button',
        {
          class: 'icon-btn',
          'aria-label': 'Remove from stash',
          onclick: async () => {
            await db.setSaved(id, i.id, false);
            row.remove();
            toast('Removed');
          },
        },
        icon('x'),
      ),
    );
    list.append(row);
  }

  root.append(
    h(
      'div',
      { class: 'page' },
      h('a', { class: 'back', href: '#/library?tab=stashes' }, icon('back'), 'Stashes'),
      h('header', { class: 'page-head' }, h('h1', {}, `${stash.emoji} ${stash.name}`), h('p', { class: 'muted' }, plural(ideas.length, 'idea'))),
      h(
        'div',
        { class: 'row wrap' },
        ideas.length ? h('a', { class: 'btn primary', href: `#/reels?stash=${id}` }, icon('play', true), ' Read') : null,
        ideas.length ? h('button', { class: 'btn', onclick: exportMd }, icon('download'), ' Export .md') : null,
        h('button', { class: 'btn', onclick: rename }, icon('edit'), ' Edit'),
        h('button', { class: 'btn danger', onclick: remove }, icon('trash'), ' Delete'),
      ),
      ideas.length ? list : h('p', { class: 'empty' }, 'Nothing here yet. Tap the bookmark on any card to save it.'),
    ),
  );
  return () => {};
}

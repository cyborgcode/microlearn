import { runAi } from '../ai';
import * as db from '../db';
import { ACCEPT, formatOf, importFile } from '../importer';
import type { Idea } from '../types';
import { confirmSheet, cover, h, icon, plural, promptSheet, sheet, toast } from '../ui';

/** Open the OS file picker, import every chosen file, then call done(). */
export function pickAndImport(done: () => void): void {
  const input = h('input', { type: 'file', accept: ACCEPT, multiple: true, style: 'display:none' });
  input.addEventListener('change', () => {
    const files = [...(input.files ?? [])];
    input.remove();
    if (files.length) importMany(files).then(done);
  });
  document.body.append(input);
  input.click();
}

/** Import files one by one inside a progress sheet. */
export async function importMany(files: File[]): Promise<number> {
  const list = h('div', { class: 'imports' });
  let ok = 0;
  let closed = false;
  const close = sheet('Adding to your library', list, { onClose: () => (closed = true) });
  for (const f of files) {
    const bar = h('div', { class: 'bar' }, h('i'));
    const label = h('small', { class: 'muted' }, 'Waiting…');
    const row = h('div', { class: 'imp' }, h('b', {}, f.name), label, bar);
    list.append(row);
  }
  for (let i = 0; i < files.length; i++) {
    const row = list.children[i] as HTMLElement;
    const label = row.querySelector('small')!;
    const fill = row.querySelector('.bar i') as HTMLElement;
    try {
      if (!formatOf(files[i].name)) throw new Error('Unsupported file type — use EPUB, PDF, TXT or MD');
      const book = await importFile(files[i], (step, frac) => {
        label.textContent = step;
        fill.style.width = `${Math.round(frac * 100)}%`;
      });
      label.textContent = `✓ ${plural(book.ideaCount, 'idea')} from ${plural(book.chapterCount, 'chapter')}`;
      row.classList.add('ok');
      ok++;
    } catch (e) {
      console.error(e);
      label.textContent = `✕ ${(e as Error).message}`;
      row.classList.add('err');
    }
  }
  if (ok) {
    toast(`${plural(ok, 'book')} added`);
    void runAi(); // smarter cards, if a Gemini key is set
  }
  if (!closed && list.querySelector('.err') === null) setTimeout(close, 900);
  return ok;
}

/** Shared Library header with the Books | Stashes switcher. */
export function libraryTop(tab: 'books' | 'stashes', sub: string): HTMLElement[] {
  const tabBtn = (t: 'books' | 'stashes', label: string) =>
    h('a', { class: tab === t ? 'on' : '', href: t === 'books' ? '#/library' : '#/library?tab=stashes', role: 'tab', 'aria-selected': String(tab === t) }, label);
  return [
    h('header', { class: 'top' }, h('div', {}, h('h1', {}, 'Library'), h('p', { class: 'sub' }, sub))),
    h('nav', { class: 'seg', role: 'tablist' }, tabBtn('books', 'Books'), tabBtn('stashes', 'Stashes')),
  ];
}

export async function renderLibrary(root: HTMLElement): Promise<() => void> {
  const books = await db.listBooks();
  const rerender = () => {
    root.replaceChildren();
    renderLibrary(root);
  };

  const drop = h(
    'button',
    { class: 'dropzone', onclick: () => pickAndImport(rerender) },
    icon('upload'),
    h('b', {}, 'Add ebooks'),
    h('small', {}, 'EPUB · PDF · TXT · Markdown — or drop files here'),
  );
  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    drop.classList.remove('over');
    const files = [...(e.dataTransfer?.files ?? [])];
    if (files.length) importMany(files).then(rerender);
  };
  const onOver = (e: DragEvent) => {
    e.preventDefault();
    drop.classList.add('over');
  };
  const onLeave = () => drop.classList.remove('over');
  document.addEventListener('drop', onDrop);
  document.addEventListener('dragover', onOver);
  document.addEventListener('dragleave', onLeave);

  const totalIdeas = books.reduce((n, b) => n + b.ideaCount, 0);
  const grid = h('div', { class: 'book-grid' });
  for (const b of books) {
    grid.append(
      h(
        'a',
        { class: 'book-tile', href: `#/book/${b.id}` },
        cover(b, 'md'),
        h('b', {}, b.title),
        h('small', { class: 'muted' }, b.author || b.format.toUpperCase()),
        h('small', { class: 'muted' }, plural(b.ideaCount, 'idea')),
      ),
    );
  }

  root.append(
    h(
      'div',
      { class: 'page' },
      ...libraryTop('books', books.length ? `${plural(books.length, 'book')} · ${plural(totalIdeas, 'idea')}` : 'Your books stay on this device.'),
      drop,
      books.length ? grid : h('p', { class: 'empty' }, 'No books yet. Add an ebook to start your feed.'),
    ),
  );

  return () => {
    document.removeEventListener('drop', onDrop);
    document.removeEventListener('dragover', onOver);
    document.removeEventListener('dragleave', onLeave);
  };
}

export async function renderBook(root: HTMLElement, id: string): Promise<() => void> {
  const book = await db.getBook(id);
  if (!book) {
    root.append(h('div', { class: 'page' }, h('p', { class: 'empty' }, 'Book not found.'), h('a', { class: 'btn', href: '#/library' }, 'Back to library')));
    return () => {};
  }
  const [ideas, progress] = await Promise.all([db.ideasOfBook(id), db.allProgress()]);
  const read = ideas.filter((i) => (progress.get(i.id)?.seenCount ?? 0) > 0).length;
  const pct = ideas.length ? Math.round((read / ideas.length) * 100) : 0;

  const byChapter = new Map<string, Idea[]>();
  for (const i of ideas) {
    const key = i.custom ? '✍️ My ideas' : i.chapterTitle || 'Ideas';
    byChapter.set(key, [...(byChapter.get(key) ?? []), i]);
  }

  const chapters = h('div', { class: 'chapters' });
  for (const [title, list] of byChapter) {
    const visible = list.filter((i) => !i.hidden);
    if (!visible.length) continue;
    chapters.append(
      h(
        'details',
        { class: 'chapter', open: byChapter.size <= 3 },
        h('summary', {}, h('span', { class: 'grow' }, title), h('small', { class: 'muted' }, String(visible.length))),
        ...visible.map((i) =>
          h(
            'a',
            { class: `idea-row${(progress.get(i.id)?.seenCount ?? 0) > 0 ? ' read' : ''}`, href: `#/reed?book=${id}&start=${i.id}` },
            h('b', {}, i.title),
            h('span', { class: 'muted' }, i.text.slice(0, 120) + (i.text.length > 120 ? '…' : '')),
          ),
        ),
      ),
    );
  }

  const addIdea = async () => {
    const r = await promptSheet('Write your own idea', [
      { label: 'Title', placeholder: 'A short headline' },
      { label: 'Idea', multiline: true, placeholder: 'What did you learn?' },
    ], 'Add idea');
    if (!r || !r[0] || !r[1]) return;
    const idea: Idea = {
      id: db.uid(),
      bookId: id,
      chapterIndex: -1,
      chapterTitle: 'My idea',
      paragraph: 0,
      title: r[0],
      text: r[1],
      kind: 'idea',
      score: 1,
      order: ideas.length,
      custom: true,
    };
    await db.putIdea(idea);
    book.ideaCount++;
    await db.updateBook(book);
    toast('Idea added');
    root.replaceChildren();
    renderBook(root, id);
  };

  const remove = async () => {
    if (!(await confirmSheet('Delete this book?', `“${book.title}”, its ${plural(ideas.length, 'idea')} and any saves of them will be removed from this device.`, 'Delete'))) return;
    await db.deleteBook(id);
    toast('Book deleted');
    location.hash = '#/library';
  };

  const rename = async () => {
    const r = await promptSheet('Edit details', [
      { label: 'Title', value: book.title },
      { label: 'Author', value: book.author },
    ]);
    if (!r) return;
    book.title = r[0] || book.title;
    book.author = r[1];
    await db.updateBook(book);
    root.replaceChildren();
    renderBook(root, id);
  };

  root.append(
    h(
      'div',
      { class: 'page' },
      h('a', { class: 'back', href: '#/library' }, icon('back'), 'Library'),
      h(
        'header',
        { class: 'book-head', style: `--h:${book.hue}` },
        cover(book, 'lg'),
        h(
          'div',
          { class: 'stack' },
          h('h1', {}, book.title),
          book.author ? h('p', { class: 'muted' }, book.author) : null,
          h('p', { class: 'muted small' }, `${plural(ideas.length, 'idea')} · ${plural(book.chapterCount, 'chapter')} · ${book.wordCount >= 1000 ? `${Math.round(book.wordCount / 1000)}k` : book.wordCount} words · ${book.format.toUpperCase()}`),
          h('div', { class: 'progress', title: `${pct}% read` }, h('i', { style: `width:${pct}%` })),
          h('small', { class: 'muted' }, `${read} of ${ideas.length} ideas read`),
        ),
      ),
      h(
        'div',
        { class: 'row wrap' },
        h('a', { class: 'btn primary', href: `#/reed?book=${id}` }, icon('play', true), ' Read ideas'),
        h('button', { class: 'btn', onclick: addIdea }, icon('plus'), ' Add idea'),
        h('button', { class: 'btn', onclick: rename }, icon('edit'), ' Edit'),
        h('button', { class: 'btn danger', onclick: remove }, icon('trash'), ' Delete'),
      ),
      chapters,
    ),
  );
  return () => {};
}

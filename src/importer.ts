import { addBook, getBook, getSettings } from './db';
import { countWords, extractIdeas } from './extract';
import { bookBias, topicOf } from './topics';
import type { Book, ChapterRec, Format, Idea, ParsedBook } from './types';

export const ACCEPT = '.epub,.pdf,.txt,.md,.markdown,application/epub+zip,application/pdf,text/plain,text/markdown';

export function formatOf(name: string): Format | null {
  const ext = name.toLowerCase().split('.').pop();
  if (ext === 'epub') return 'epub';
  if (ext === 'pdf') return 'pdf';
  if (ext === 'txt') return 'txt';
  if (ext === 'md' || ext === 'markdown') return 'md';
  return null;
}

/** FNV-1a hash (two seeds → 16 hex chars), used for stable ids. */
export function hash(str: string): string {
  const run = (seed: number) => {
    let x = seed >>> 0;
    for (let i = 0; i < str.length; i++) {
      x ^= str.charCodeAt(i);
      x = Math.imul(x, 0x01000193) >>> 0;
    }
    return x.toString(16).padStart(8, '0');
  };
  return run(0x811c9dc5) + run(0x12345678);
}

function hueFor(s: string): number {
  let h = 0;
  for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return h % 360;
}

export type ImportStep = (label: string, fraction: number) => void;

export async function importFile(file: File, step: ImportStep = () => {}): Promise<Book> {
  const format = formatOf(file.name);
  if (!format) throw new Error(`${file.name}: unsupported file type (use EPUB, PDF, TXT or MD)`);

  step('Reading file', 0.02);
  let parsed: ParsedBook;
  if (format === 'epub') {
    const { parseEpub } = await import('./parsers/epub');
    parsed = await parseEpub(await file.arrayBuffer(), (f) => step('Reading chapters', 0.05 + f * 0.55));
  } else if (format === 'pdf') {
    const { parsePdf } = await import('./parsers/pdf');
    parsed = await parsePdf(await file.arrayBuffer(), file.name, (f) => step('Reading pages', 0.05 + f * 0.55));
  } else {
    const { parseText } = await import('./parsers/text');
    parsed = parseText(await file.text(), file.name, format === 'md');
  }
  if (!parsed.chapters.length) throw new Error(`${file.name}: no readable text found`);

  step('Finding key ideas', 0.65);
  await new Promise((r) => setTimeout(r, 30));
  const settings = await getSettings();
  const drafts = extractIdeas(parsed.chapters, { density: settings.ideasPerChapter });
  if (!drafts.length) throw new Error(`${file.name}: not enough prose to build idea cards`);

  step('Saving to your library', 0.9);
  const wordCount = parsed.chapters.reduce((n, c) => n + countWords(c.text), 0);
  // Same ebook → same ids, so re-adding is detected and backups line up after a reinstall.
  const id = 'b' + hash(`${parsed.title}|${parsed.author}|${parsed.chapters.length}|${wordCount}`);
  const existing = await getBook(id);
  if (existing) throw new Error(`“${existing.title}” is already in your library`);
  const book: Book = {
    id,
    title: parsed.title || file.name,
    author: parsed.author,
    format,
    fileName: file.name,
    cover: parsed.cover,
    hue: hueFor(parsed.title || file.name),
    addedAt: Date.now(),
    chapterCount: parsed.chapters.length,
    wordCount,
    ideaCount: drafts.length,
  };
  const chapters: ChapterRec[] = parsed.chapters.map((c, index) => ({ id: `${id}:${index}`, bookId: id, index, title: c.title, text: c.text }));
  const bias = bookBias(parsed.chapters.map((c) => c.text));
  const ideas: Idea[] = drafts.map((d, order) => ({
    topic: topicOf(`${d.title} ${d.text} ${parsed.chapters[d.chapterIndex]?.title ?? ''}`, bias),
    ...d,
    id: `${id}-${d.chapterIndex}-${d.paragraph}`,
    bookId: id,
    chapterTitle: parsed.chapters[d.chapterIndex]?.title ?? '',
    order,
  }));
  await addBook(book, chapters, ideas);
  step('Done', 1);
  return book;
}

import { addBook, allSaves, chaptersOfBook, getBook, getSettings, ideasOfBook, listBooks, replaceBookIdeas } from './db';
import { countWords, extractIdeas } from './extract';
import { bookBias, topicOf } from './topics';
import type { Book, Chapter, ChapterRec, Format, Idea, IdeaDraft, ParsedBook } from './types';

/** Bump when the extractor changes enough that existing books should get new cards. */
export const EXTRACT_VERSION = 2;

function ideasFrom(drafts: IdeaDraft[], bookId: string, chapters: Chapter[]): Idea[] {
  const bias = bookBias(chapters.map((c) => c.text));
  return drafts.map((d, order) => ({
    topic: topicOf(`${d.title} ${d.text} ${chapters[d.chapterIndex]?.title ?? ''}`, bias),
    ...d,
    id: `${bookId}-${d.chapterIndex}-${d.paragraph}`,
    bookId,
    chapterTitle: chapters[d.chapterIndex]?.title ?? '',
    order,
  }));
}

/**
 * Re-extract books imported with an older extractor, from their stored chapters.
 * Ids are stable (book-chapter-paragraph), so likes, reviews and saves carry over;
 * your own cards and hidden flags are kept, and a saved card is never dropped.
 */
export async function upgradeLibrary(): Promise<number> {
  const books = (await listBooks()).filter((b) => (b.extractVersion ?? 1) < EXTRACT_VERSION);
  if (!books.length) return 0;
  const settings = await getSettings();
  const saved = new Set((await allSaves()).map((s) => s.ideaId));
  let n = 0;
  for (const book of books) {
    const chapters = await chaptersOfBook(book.id);
    if (!chapters.length) continue;
    const drafts = extractIdeas(chapters, { density: settings.ideasPerChapter });
    if (!drafts.length) {
      await replaceBookIdeas({ ...book, extractVersion: EXTRACT_VERSION }, [], []);
      continue;
    }
    const old = await ideasOfBook(book.id);
    const oldById = new Map(old.map((i) => [i.id, i]));
    const fresh = ideasFrom(drafts, book.id, chapters).map((i) => {
      const o = oldById.get(i.id);
      let n = o?.hidden ? { ...i, hidden: true } : i;
      // Same passage: keep Gemini's rewrite.
      if (o?.ai && o.text === (o.ai.origText ?? i.text) && i.kind !== 'summary') n = { ...n, title: o.title, gist: o.gist, takeaway: o.takeaway, takeawayKind: o.takeawayKind, ai: o.ai };
      return n;
    });
    const freshIds = new Set(fresh.map((i) => i.id));
    const remove = old.filter((i) => !i.custom && !freshIds.has(i.id) && !saved.has(i.id)).map((i) => i.id);
    const kept = old.filter((i) => !freshIds.has(i.id) && !remove.includes(i.id)).length;
    await replaceBookIdeas({ ...book, ideaCount: fresh.length + kept, extractVersion: EXTRACT_VERSION }, fresh, remove);
    n++;
    await new Promise((r) => setTimeout(r, 0));
  }
  return n;
}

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
    extractVersion: EXTRACT_VERSION,
  };
  const chapters: ChapterRec[] = parsed.chapters.map((c, index) => ({ id: `${id}:${index}`, bookId: id, index, title: c.title, text: c.text }));
  const ideas = ideasFrom(drafts, id, parsed.chapters);
  await addBook(book, chapters, ideas);
  step('Done', 1);
  return book;
}

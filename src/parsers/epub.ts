import JSZip from 'jszip';
import type { Chapter, ParsedBook } from '../types';

const BLOCK = new Set(['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'LI', 'BLOCKQUOTE', 'PRE', 'DD', 'DT', 'FIGCAPTION', 'TD']);
const SKIP = new Set(['SCRIPT', 'STYLE', 'NAV', 'ASIDE', 'SUP', 'RT', 'SVG', 'MATH', 'HEAD']);

function resolve(base: string, href: string): string {
  const clean = decodeURIComponent(href.split('#')[0]);
  if (!base.includes('/')) return clean;
  const parts = base.split('/').slice(0, -1);
  for (const seg of clean.split('/')) {
    if (seg === '..') parts.pop();
    else if (seg !== '.' && seg !== '') parts.push(seg);
  }
  return parts.join('/');
}

function parseXml(src: string, type: DOMParserSupportedType = 'application/xhtml+xml'): Document {
  const dp = new DOMParser();
  let doc = dp.parseFromString(src, type);
  if (doc.getElementsByTagName('parsererror').length) doc = dp.parseFromString(src, 'text/html');
  return doc;
}

function byLocal(root: Document | Element, name: string): Element[] {
  return Array.from(root.getElementsByTagName('*')).filter((e) => e.localName === name);
}

const norm = (s: string) => s.replace(/[\s ]+/g, ' ').trim();

/** Collect readable paragraphs from an XHTML body. Lists become "• item" lines. */
export function blocksFromElement(root: Element): { paragraphs: string[]; heading: string } {
  const paragraphs: string[] = [];
  let heading = '';
  let listBuf: string[] = [];
  const flushList = () => {
    if (listBuf.length) paragraphs.push(listBuf.join('\n'));
    listBuf = [];
  };
  const walk = (el: Element) => {
    for (const child of Array.from(el.children)) {
      const tag = child.tagName.toUpperCase();
      if (SKIP.has(tag)) continue;
      const hasBlockChild = Array.from(child.children).some((c) => BLOCK.has(c.tagName.toUpperCase()) || c.tagName.toUpperCase() === 'DIV');
      if (tag === 'LI' && !hasBlockChild) {
        const t = norm(child.textContent ?? '');
        if (t) listBuf.push(`• ${t}`);
        continue;
      }
      if (BLOCK.has(tag) && !hasBlockChild) {
        flushList();
        const t = norm(child.textContent ?? '');
        if (!t) continue;
        if (/^H[1-6]$/.test(tag)) {
          if (!heading && t.length < 120) heading = t;
          continue; // headings are titles, not idea text
        }
        paragraphs.push(t);
        continue;
      }
      if (tag !== 'UL' && tag !== 'OL') flushList();
      if (child.children.length) walk(child);
      else if (tag === 'DIV') {
        const t = norm(child.textContent ?? '');
        if (t) paragraphs.push(t);
      }
    }
  };
  walk(root);
  flushList();
  return { paragraphs, heading };
}

export async function parseEpub(data: ArrayBuffer, onProgress?: (f: number) => void): Promise<ParsedBook> {
  const zip = await JSZip.loadAsync(data);
  const read = async (path: string) => {
    const f = zip.file(path) ?? zip.file(decodeURIComponent(path));
    if (!f) throw new Error(`Missing file in EPUB: ${path}`);
    return f.async('string');
  };

  const container = parseXml(await read('META-INF/container.xml'), 'application/xml');
  const opfPath = byLocal(container, 'rootfile')[0]?.getAttribute('full-path');
  if (!opfPath) throw new Error('Invalid EPUB: no package file');
  const opf = parseXml(await read(opfPath), 'application/xml');

  const meta = (name: string) => norm(byLocal(opf, name)[0]?.textContent ?? '');
  const title = meta('title');
  const author = byLocal(opf, 'creator')
    .map((e) => norm(e.textContent ?? ''))
    .filter(Boolean)
    .join(', ');

  const manifest = new Map<string, { href: string; type: string; props: string }>();
  for (const item of byLocal(opf, 'item')) {
    manifest.set(item.getAttribute('id') ?? '', {
      href: resolve(opfPath, item.getAttribute('href') ?? ''),
      type: item.getAttribute('media-type') ?? '',
      props: item.getAttribute('properties') ?? '',
    });
  }

  // Cover image
  let cover: Blob | undefined;
  try {
    const coverId = byLocal(opf, 'meta').find((m) => m.getAttribute('name') === 'cover')?.getAttribute('content');
    const coverItem =
      [...manifest.values()].find((m) => m.props.includes('cover-image')) ??
      (coverId ? manifest.get(coverId) : undefined) ??
      [...manifest.values()].find((m) => m.type.startsWith('image/') && /cover/i.test(m.href));
    if (coverItem?.type.startsWith('image/')) {
      const f = zip.file(coverItem.href);
      if (f) cover = new Blob([await f.async('arraybuffer')], { type: coverItem.type });
    }
  } catch {
    /* cover is optional */
  }

  // Table of contents: href -> title
  const toc = new Map<string, string>();
  const navItem = [...manifest.values()].find((m) => m.props.split(/\s+/).includes('nav'));
  const ncxItem = [...manifest.values()].find((m) => m.type === 'application/x-dtbncx+xml');
  try {
    if (navItem) {
      const nav = parseXml(await read(navItem.href));
      const tocNav = byLocal(nav, 'nav').find((n) => /toc/.test(n.getAttribute('epub:type') ?? n.getAttribute('type') ?? '')) ?? byLocal(nav, 'nav')[0];
      for (const a of tocNav ? byLocal(tocNav, 'a') : []) {
        const href = resolve(navItem.href, a.getAttribute('href') ?? '');
        const t = norm(a.textContent ?? '');
        if (t && !toc.has(href)) toc.set(href, t);
      }
    } else if (ncxItem) {
      const ncx = parseXml(await read(ncxItem.href), 'application/xml');
      for (const np of byLocal(ncx, 'navPoint')) {
        const src = byLocal(np, 'content')[0]?.getAttribute('src');
        const t = norm(byLocal(np, 'text')[0]?.textContent ?? '');
        if (src && t) {
          const href = resolve(ncxItem.href, src);
          if (!toc.has(href)) toc.set(href, t);
        }
      }
    }
  } catch {
    /* toc is optional */
  }

  const spine = byLocal(opf, 'itemref')
    .map((r) => manifest.get(r.getAttribute('idref') ?? ''))
    .filter((m): m is { href: string; type: string; props: string } => !!m && /html|xml/.test(m.type));

  const chapters: Chapter[] = [];
  for (let i = 0; i < spine.length; i++) {
    onProgress?.(i / spine.length);
    let html: string;
    try {
      html = await read(spine[i].href);
    } catch {
      continue;
    }
    const doc = parseXml(html);
    const body = doc.body ?? byLocal(doc, 'body')[0];
    if (!body) continue;
    const { paragraphs, heading } = blocksFromElement(body);
    const text = paragraphs.join('\n\n');
    const tocTitle = toc.get(spine[i].href);
    const newChapter = !!tocTitle || !!heading || chapters.length === 0;
    if (newChapter) {
      chapters.push({ title: tocTitle || heading || `Section ${chapters.length + 1}`, text });
    } else if (text) {
      const last = chapters[chapters.length - 1];
      last.text = last.text ? `${last.text}\n\n${text}` : text;
    }
    if (i % 5 === 4) await new Promise((r) => setTimeout(r));
  }

  return { title, author, cover, chapters: chapters.filter((c) => c.text.trim()) };
}

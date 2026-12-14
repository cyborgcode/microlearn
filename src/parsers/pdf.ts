import * as pdfjs from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { Chapter, ParsedBook } from '../types';

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;

interface Line {
  text: string;
  x: number;
  y: number;
  h: number;
  w: number;
}

interface TextItemLike {
  str: string;
  transform: number[];
  width: number;
  height: number;
  hasEOL?: boolean;
}

function pageLines(items: TextItemLike[]): Line[] {
  const lines: Line[] = [];
  let cur: Line | null = null;
  for (const it of items) {
    const x = it.transform[4];
    const y = it.transform[5];
    const h = Math.abs(it.transform[3]) || it.height || 10;
    if (cur && Math.abs(cur.y - y) > h * 0.5) {
      lines.push(cur);
      cur = null;
    }
    if (it.str) {
      if (!cur) cur = { text: it.str, x, y, h, w: it.width };
      else {
        const gap = x - (cur.x + cur.w);
        cur.text += gap > h * 0.15 && !cur.text.endsWith(' ') && !it.str.startsWith(' ') ? ' ' + it.str : it.str;
        cur.w = x + it.width - cur.x;
      }
    }
    if (it.hasEOL && cur) {
      lines.push(cur);
      cur = null;
    }
  }
  if (cur) lines.push(cur);
  return lines.map((l) => ({ ...l, text: l.text.replace(/\s+/g, ' ').trim() })).filter((l) => l.text);
}

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
};

function joinLine(prev: string, next: string): string {
  if (/[A-Za-z]-$/.test(prev) && /^[a-z]/.test(next)) return prev.slice(0, -1) + next;
  return prev + ' ' + next;
}

export async function parsePdf(data: ArrayBuffer, fileName: string, onProgress?: (f: number) => void): Promise<ParsedBook> {
  const pdf = await pdfjs.getDocument({ data, isEvalSupported: false }).promise;
  const n = pdf.numPages;

  let title = '';
  let author = '';
  try {
    const meta = (await pdf.getMetadata()).info as Record<string, string>;
    title = (meta?.Title ?? '').trim();
    author = (meta?.Author ?? '').trim();
  } catch {
    /* optional */
  }

  // 1) Lines per page
  const pages: Line[][] = [];
  for (let p = 1; p <= n; p++) {
    const page = await pdf.getPage(p);
    const tc = await page.getTextContent();
    pages.push(pageLines(tc.items as TextItemLike[]));
    page.cleanup();
    onProgress?.((p / n) * 0.9);
    if (p % 10 === 0) await new Promise((r) => setTimeout(r));
  }

  // 2) Drop running headers/footers and page numbers
  const key = (s: string) => s.toLowerCase().replace(/\d+/g, '#').replace(/\s+/g, ' ');
  const freq = new Map<string, number>();
  for (const lines of pages) {
    const edge = new Set([...lines.slice(0, 2), ...lines.slice(-2)].map((l) => key(l.text)));
    for (const k of edge) freq.set(k, (freq.get(k) ?? 0) + 1);
  }
  const repeated = new Set([...freq].filter(([, c]) => n >= 5 && c >= n * 0.3).map(([k]) => k));
  for (let i = 0; i < pages.length; i++) {
    const lines = pages[i];
    pages[i] = lines.filter((l, idx) => {
      if (/^[\divxlc]+$/i.test(l.text) && l.text.length <= 5) return false;
      const edge = idx < 2 || idx >= lines.length - 2;
      return !(edge && repeated.has(key(l.text)));
    });
  }

  // 3) Paragraphs per page (gap, indent and short-line heuristics)
  const pageParas: string[][] = pages.map((lines) => {
    if (!lines.length) return [];
    const gaps: number[] = [];
    for (let i = 1; i < lines.length; i++) gaps.push(Math.abs(lines[i - 1].y - lines[i].y));
    const lineGap = median(gaps.filter((g) => g > 0)) || 12;
    const minX = Math.min(...lines.map((l) => l.x));
    const fullW = median(lines.map((l) => l.w));
    const paras: string[] = [];
    let cur = lines[0].text;
    for (let i = 1; i < lines.length; i++) {
      const prev = lines[i - 1];
      const l = lines[i];
      const gap = Math.abs(prev.y - l.y);
      const ended = /[.!?:”"’)]$/.test(prev.text);
      const breakHere =
        gap > lineGap * 1.45 ||
        (ended && l.x > minX + l.h * 0.8) ||
        (ended && prev.w < fullW * 0.7) ||
        /^([•▪●◦\-–]|\d+[.)])\s/.test(l.text);
      if (breakHere) {
        paras.push(cur);
        cur = l.text;
      } else cur = joinLine(cur, l.text);
    }
    paras.push(cur);
    return paras.map((p) => p.replace(/^[▪●◦]\s*/, '• '));
  });

  // 4) Chapters from the outline, falling back to ~2500-word parts.
  const pageText: string[] = [];
  let carry = '';
  for (const paras of pageParas) {
    const ps = [...paras];
    if (carry && ps.length && /^[a-z(]/.test(ps[0])) ps[0] = joinLine(carry, ps.shift()!);
    else if (carry) ps.unshift(carry);
    carry = '';
    if (ps.length && !/[.!?:”"’)]$/.test(ps[ps.length - 1])) carry = ps.pop()!;
    pageText.push(ps.join('\n\n'));
  }
  if (carry) pageText[pageText.length - 1] += (pageText[pageText.length - 1] ? '\n\n' : '') + carry;

  const marks: { title: string; page: number }[] = [];
  try {
    let outline = (await pdf.getOutline()) ?? [];
    if (outline.length === 1 && outline[0].items?.length) outline = outline[0].items;
    for (const item of outline) {
      let dest = item.dest;
      if (typeof dest === 'string') dest = await pdf.getDestination(dest);
      if (Array.isArray(dest) && dest[0]) {
        const page = typeof dest[0] === 'number' ? dest[0] : await pdf.getPageIndex(dest[0]);
        marks.push({ title: item.title.trim(), page });
      }
    }
    marks.sort((a, b) => a.page - b.page);
  } catch {
    /* no outline */
  }

  const chapters: Chapter[] = [];
  if (marks.length >= 2) {
    if (marks[0].page > 0) marks.unshift({ title: 'Opening', page: 0 });
    for (let i = 0; i < marks.length; i++) {
      const end = i + 1 < marks.length ? marks[i + 1].page : n;
      const text = pageText.slice(marks[i].page, Math.max(end, marks[i].page + 1)).filter(Boolean).join('\n\n');
      if (text.trim()) chapters.push({ title: marks[i].title, text });
    }
  } else {
    let cur: string[] = [];
    let words = 0;
    let start = 1;
    pageText.forEach((t, i) => {
      if (t) cur.push(t);
      words += t.split(/\s+/).length;
      if (words > 2500 || i === pageText.length - 1) {
        if (cur.length) chapters.push({ title: `Pages ${start}–${i + 1}`, text: cur.join('\n\n') });
        cur = [];
        words = 0;
        start = i + 2;
      }
    });
  }

  // 5) Cover = first page thumbnail
  let cover: Blob | undefined;
  try {
    const page = await pdf.getPage(1);
    const vp0 = page.getViewport({ scale: 1 });
    const vp = page.getViewport({ scale: 360 / vp0.width });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(vp.width);
    canvas.height = Math.round(vp.height);
    await page.render({ canvasContext: canvas.getContext('2d')!, viewport: vp }).promise;
    cover = (await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.8))) ?? undefined;
  } catch {
    /* optional */
  }
  onProgress?.(1);
  await pdf.destroy();

  if (!chapters.length) throw new Error('No selectable text found in this PDF (scanned PDFs are not supported yet).');
  return { title: title || fileName.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' '), author, cover, chapters };
}

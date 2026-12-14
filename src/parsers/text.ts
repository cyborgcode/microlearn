import type { Chapter, ParsedBook } from '../types';

const CHAPTER_LINE = /^(chapter|part|book|section)\s+([0-9ivxlcdm]+|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|[a-z-]+teen|twenty[a-z-]*)\b.*$/i;

/** Strip common Markdown syntax down to plain prose (keeps list bullets). */
export function stripMarkdown(md: string): string {
  return md
    .replace(/```[\s\S]*?```/g, '')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '• ')
    .replace(/(\*\*|__)(.+?)\1/g, '$2')
    .replace(/(^|[^*\w])[*_]([^*_\n]+)[*_](?=[^*\w]|$)/g, '$1$2')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/^\s*([-*_]\s*){3,}$/gm, '');
}

/** Join hard-wrapped lines into paragraphs, keeping bullet lines separate. */
export function reflow(block: string): string {
  const lines = block.split('\n').map((l) => l.trim());
  const isItem = (l: string) => /^([•\-*]|\d+[.)])\s/.test(l);
  if (lines.length > 1 && lines.every(isItem)) return lines.join('\n');
  return lines.join(' ').replace(/(\w)-\s(\w)/g, '$1$2').replace(/\s+/g, ' ').trim();
}

export function parseText(raw: string, fileName: string, markdown: boolean): ParsedBook {
  const text = raw.replace(/\r\n?/g, '\n').replace(/^﻿/, '');
  const lines = text.split('\n');
  const chapters: Chapter[] = [];
  let title = '';
  let curTitle = '';
  let buf: string[] = [];

  const push = () => {
    const body = (markdown ? stripMarkdown(buf.join('\n')) : buf.join('\n'))
      .split(/\n\s*\n/)
      .map(reflow)
      .filter(Boolean)
      .join('\n\n');
    if (body.trim()) chapters.push({ title: curTitle || `Part ${chapters.length + 1}`, text: body });
    buf = [];
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const md = markdown ? line.match(/^(#{1,3})\s+(.+?)\s*#*$/) : null;
    if (md) {
      if (md[1] === '#' && !title && !buf.join('').trim() && !chapters.length) {
        title = md[2];
        continue;
      }
      push();
      curTitle = md[2];
      continue;
    }
    const t = line.trim();
    const blankAround = (lines[i - 1] ?? '').trim() === '' && (lines[i + 1] ?? '').trim() === '';
    if (!markdown && blankAround && t.length < 80 && CHAPTER_LINE.test(t)) {
      push();
      // "CHAPTER 3" followed by a subtitle line
      const next = (lines[i + 2] ?? '').trim();
      if (next && next.length < 80 && (lines[i + 3] ?? '').trim() === '' && !/[.!?]$/.test(next)) {
        curTitle = `${t} · ${next}`;
        i += 2;
      } else curTitle = t;
      continue;
    }
    buf.push(line);
  }
  push();

  // No structure found: chunk into ~2500-word parts so the feed has variety.
  if (chapters.length === 1 && chapters[0].text.split(/\s+/).length > 4000) {
    const paras = chapters[0].text.split('\n\n');
    chapters.length = 0;
    let cur: string[] = [];
    let words = 0;
    for (const p of paras) {
      cur.push(p);
      words += p.split(/\s+/).length;
      if (words > 2500) {
        chapters.push({ title: `Part ${chapters.length + 1}`, text: cur.join('\n\n') });
        cur = [];
        words = 0;
      }
    }
    if (cur.length) chapters.push({ title: `Part ${chapters.length + 1}`, text: cur.join('\n\n') });
  }

  return { title: title || fileName.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' '), author: '', chapters };
}

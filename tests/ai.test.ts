import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AI_VERSION, applyReply, itemFor, pickLite, pickModel } from '../src/ai.ts';
import type { Idea } from '../src/types.ts';

const card = (id: string, extra: Partial<Idea> = {}): Idea => ({
  id, bookId: 'b1', chapterIndex: 0, chapterTitle: 'Ch', paragraph: Number(id.split('-').pop()), order: 0,
  title: 'Physical function', text: 'But the performance of every physical function is a part of life.', kind: 'idea', score: 0.5, ...extra,
});

test('pickModel takes the newest Flash, pickLite the newest Flash-Lite for when limits hit', () => {
  const m = (name: string) => ({ name: `models/${name}`, supportedGenerationMethods: ['generateContent'] });
  const all = [m('gemini-2.0-flash'), m('gemini-2.5-flash'), m('gemini-2.0-flash-lite'), m('gemini-2.5-flash-lite'), m('gemini-2.5-pro'), m('gemini-2.5-flash-image'), { name: 'models/gemini-3-flash', supportedGenerationMethods: ['embedContent'] }];
  assert.equal(pickModel(all), 'gemini-2.5-flash');
  assert.equal(pickLite(all), 'gemini-2.5-flash-lite');
  assert.equal(pickModel([m('gemini-3-flash'), m('gemini-2.5-flash')]), 'gemini-3-flash');
  assert.equal(pickModel([]), 'gemini-2.5-flash');
  assert.equal(pickLite([]), 'gemini-2.5-flash-lite');
});

test('applyReply rewrites cards and summaries, keeps originals and rates usefulness', () => {
  const a = card('b1-0-3', { takeaway: 'old', takeawayKind: 'why' });
  const b = card('b1-0-7');
  const sum = card('b1-0--1', { kind: 'summary', paragraph: -1, title: 'Ch', text: '• x\n• y\n• z', concepts: ['x'] });
  const out = applyReply([a, b, sum], {
    cards: [
      { id: 'b1-0-3', title: 'Your body is part of a full life.', gist: '“Wattles argues that denying the body is not virtue.”', takeaway: 'Treat rest and food as part of the work.', takeawayKind: 'try', usefulness: 9 },
      { id: 'b1-0--1', title: 'Ch', gist: 'g', takeaway: 't', takeawayKind: 'why', usefulness: 4, points: ['One.', 'Two.', 'Three.'], concepts: ['life', 'function'] },
    ],
  });
  assert.equal(out.length, 2, 'card b was not answered');
  const r = out[0];
  assert.equal(r.title, 'Your body is part of a full life');
  assert.equal(r.gist, 'Wattles argues that denying the body is not virtue.');
  assert.equal(r.takeaway, 'Treat rest and food as part of the work.');
  assert.equal(r.takeawayKind, 'try');
  assert.equal(r.text, a.text, 'the book excerpt itself is never changed');
  assert.deepEqual(r.ai, { origTitle: 'Physical function', origTakeaway: 'old', origTakeawayKind: 'why', v: AI_VERSION, score: 5 });
  const s = out[1];
  assert.equal(s.text, '• One.\n• Two.\n• Three.');
  assert.deepEqual(s.concepts, ['life', 'function']);
  assert.equal(s.ai?.origText, '• x\n• y\n• z');
});

test('itemFor sends the excerpt with the paragraphs around it, trimmed', () => {
  const text = ['P0 intro.', 'P1 ' + 'a'.repeat(2000), 'P2 excerpt.', 'P3 after.'].join('\n\n');
  const it = itemFor(card('b1-0-2', { text: 'P2 excerpt.' }), { id: 'b1', title: 'Book', author: 'Ann', format: 'txt', fileName: '', hue: 0, addedAt: 0, chapterCount: 1, wordCount: 1, ideaCount: 1 }, text);
  assert.equal(it.book, 'Book by Ann');
  assert.equal(it.excerpt, 'P2 excerpt.');
  assert.equal(it.after, 'P3 after.');
  assert.ok(it.before!.startsWith('…') && it.before!.length <= 701);
});

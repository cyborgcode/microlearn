import { test } from 'node:test';
import assert from 'node:assert/strict';
import { affinity, emptyTaste, expectedMs, features, learn, nextInChapter, partOf, pickNext, reward } from '../src/reco.ts';
import type { Idea, Progress } from '../src/types.ts';

const idea = (id: string, o: Partial<Idea> = {}): Idea => ({
  id, bookId: 'b1', chapterIndex: 0, paragraph: 0, title: 'A title here', text: 'word '.repeat(40), kind: 'idea',
  score: 0.5, chapterTitle: 'Ch', order: 0, topic: 'Mind', ...o,
});
const topicOf = (i: Idea) => i.topic ?? 'Mind';

test('reading time grows with length and is clamped', () => {
  assert.equal(expectedMs({ title: '', text: 'hi' }), 3000);
  assert.ok(expectedMs({ title: 'x', text: 'w '.repeat(115) }) > 30_000);
  assert.equal(expectedMs({ title: '', text: 'w '.repeat(5000) }), 45_000);
});

test('reward: skips are negative, reading and engagement positive', () => {
  assert.ok(reward({ dwellMs: 600, expectedMs: 10_000 }) < 0);
  assert.ok(reward({ dwellMs: 10_000, expectedMs: 10_000 }) > 0.3);
  assert.ok(reward({ dwellMs: 10_000, expectedMs: 10_000, saved: true }) > reward({ dwellMs: 10_000, expectedMs: 10_000 }));
  assert.ok(reward({ dwellMs: 60_000, expectedMs: 5000, liked: true, saved: true, shared: true, opened: true }) <= 1.5);
});

test('taste learns: liked topics rank higher, skipped topics lower', () => {
  const t = emptyTaste();
  const money = idea('m', { topic: 'Money', bookId: 'b2' });
  const health = idea('h', { topic: 'Health', bookId: 'b3' });
  for (let k = 0; k < 4; k++) {
    learn(t, features(money, 'Money'), 1);
    learn(t, features(health, 'Health'), -0.6);
  }
  assert.ok(affinity(t, features(money, 'Money')) > 0.5);
  assert.ok(affinity(t, features(health, 'Health')) < -0.2);

  // With exploration noise switched off, the liked topic wins.
  const cands = [idea('x', { topic: 'Health', bookId: 'b3' }), idea('y', { topic: 'Money', bookId: 'b2' })];
  const p = pickNext(cands, { taste: t, progress: new Map(), history: [], topicOf, rnd: () => 0 });
  assert.equal(p?.idea.id, 'y');
  assert.match(p?.why ?? '', /Money/);
});

test('unseen beats recently seen, and due reviews come back', () => {
  const now = Date.now();
  const progress = new Map<string, Progress>([
    ['seen', { ideaId: 'seen', seenCount: 1, lastSeen: now - 1000, liked: false }],
    ['due', { ideaId: 'due', seenCount: 2, lastSeen: now - 9e8, liked: true, due: now - 1 } as Progress],
  ]);
  const c = { taste: emptyTaste(), progress, history: [], topicOf, rnd: () => 0, now };
  assert.equal(pickNext([idea('seen'), idea('new')], c)?.idea.id, 'new');
  const p = pickNext([idea('seen'), idea('due')], c);
  assert.equal(p?.idea.id, 'due');
  assert.equal(p?.review, true);
});

test('variety: the same book right after is held back', () => {
  const a = idea('a', { bookId: 'b1', score: 0.6 });
  const b = idea('b', { bookId: 'b2', score: 0.5, topic: 'Money' });
  const p = pickNext([a, b], { taste: emptyTaste(), progress: new Map(), history: [idea('prev', { bookId: 'b1' })], topicOf, rnd: () => 0 });
  assert.equal(p?.idea.id, 'b');
});

test('chapter threads: next part and part numbers', () => {
  const all = [idea('p0', { paragraph: 0 }), idea('p5', { paragraph: 5 }), idea('p2', { paragraph: 2 }), idea('other', { chapterIndex: 1, paragraph: 1 }), idea('hid', { paragraph: 1, hidden: true })];
  assert.equal(nextInChapter(all[0], all)?.id, 'p2');
  assert.equal(nextInChapter(all[1], all), null);
  assert.deepEqual(partOf(all[2], all), { k: 2, n: 3 });
});

test('series order: start at part 1, continue after a part you read', () => {
  const p1 = idea('p1', { paragraph: 1 });
  const p3 = idea('p3', { paragraph: 3, score: 0.7 });
  const base = { taste: emptyTaste(), progress: new Map<string, Progress>(), history: [], topicOf, rnd: () => 0 };
  const fresh = (i: Idea) => ({ k: i.id === 'p1' ? 1 : 2, prevSeen: false });
  assert.equal(pickNext([p3, p1], { ...base, series: fresh })?.idea.id, 'p1');
  const started = (i: Idea) => ({ k: i.id === 'p1' ? 1 : 2, prevSeen: i.id === 'p3' });
  assert.equal(pickNext([p3, idea('q', { bookId: 'b9', topic: 'Money' })], { ...base, series: started })?.idea.id, 'p3');
});

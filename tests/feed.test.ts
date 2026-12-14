import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildQueue, streak } from '../src/feed.ts';
import type { Idea, Progress } from '../src/types.ts';

const idea = (id: string, bookId: string, score = 0.5): Idea => ({
  id,
  bookId,
  score,
  chapterIndex: 0,
  paragraph: 0,
  chapterTitle: '',
  title: id,
  text: id,
  kind: 'idea',
  order: 0,
});

function seeded(seed = 1) {
  return () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
}

test('unseen ideas come first and books are interleaved', () => {
  const ideas = [...Array.from({ length: 6 }, (_, i) => idea(`a${i}`, 'A')), ...Array.from({ length: 6 }, (_, i) => idea(`b${i}`, 'B'))];
  const progress = new Map<string, Progress>([['a0', { ideaId: 'a0', seenCount: 1, lastSeen: 1, liked: false }]]);
  const q = buildQueue(ideas, progress, { random: seeded(7) });
  assert.equal(q.length, 12);
  assert.equal(q[q.length - 1].idea.id, 'a0', 'seen idea goes last');
  const fresh = q.slice(0, 11);
  for (let i = 1; i < fresh.length - 1; i++) {
    if (fresh.slice(i).some((x) => x.idea.bookId !== fresh[i].idea.bookId)) {
      assert.notEqual(fresh[i].idea.bookId, fresh[i - 1].idea.bookId, `repeat at ${i}`);
    }
  }
});

test('due reviews are mixed in every few cards and hidden ideas are skipped', () => {
  const ideas = Array.from({ length: 10 }, (_, i) => idea(`i${i}`, i % 2 ? 'A' : 'B'));
  ideas[9].hidden = true;
  const now = 1_000_000;
  const progress = new Map<string, Progress>([
    ['i0', { ideaId: 'i0', seenCount: 2, lastSeen: 1, liked: true, due: now - 10 }],
    ['i1', { ideaId: 'i1', seenCount: 1, lastSeen: 1, liked: true, due: now + 10 }],
  ]);
  const q = buildQueue(ideas, progress, { now, random: seeded(3), reviewEvery: 3 });
  assert.equal(q.length, 9);
  assert.deepEqual(q[3], { idea: ideas[0], review: true });
  assert.equal(q[q.length - 1].idea.id, 'i1');
});

test('streak counts consecutive days', () => {
  const key = (d: Date) => d.toISOString().slice(0, 10);
  const now = new Date('2026-12-14T12:00:00Z');
  const act = new Map([['2026-12-13', 3], ['2026-12-12', 1], ['2026-12-10', 5]]);
  assert.equal(streak(act, key, now), 2);
  act.set('2026-12-14', 1);
  assert.equal(streak(act, key, now), 3);
});

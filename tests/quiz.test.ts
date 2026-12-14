import { test } from 'node:test';
import assert from 'node:assert/strict';
import { clozeWord, makeQuiz } from '../src/quiz.ts';
import { levelOf, threshold } from '../src/levels.ts';
import type { Idea } from '../src/types.ts';

const idea = (id: string, title: string, text: string): Idea => ({ id, bookId: 'b', title, text, kind: 'idea', score: 0.5, chapterIndex: 0, paragraph: 0, chapterTitle: '', order: 0 });

test('clozeWord prefers a long word that also appears in the title', () => {
  assert.equal(clozeWord(idea('1', 'Attention is the gatekeeper', 'Whatever you ignore is never encoded. Attention decides what memory keeps.')), 'Attention');
});

test('makeQuiz blanks the answer and offers 3 distinct options', () => {
  const pool = [
    idea('1', 'Spacing beats cramming', 'Spacing your reviews over several days produces stronger memories than cramming.'),
    idea('2', 'Curiosity primes memory', 'Curiosity prepares the brain to remember details encountered nearby.'),
    idea('3', 'Explaining reveals gaps', 'Explaining an idea simply exposes what you do not understand.'),
  ];
  const q = makeQuiz(pool[0], pool, () => 0.3)!;
  assert.ok(q);
  assert.ok(['spacing', 'cramming'].includes(q.answer), q.answer);
  assert.equal(q.options.length, 3);
  assert.equal(new Set(q.options).size, 3);
  assert.ok(q.options.includes(q.answer));
  assert.ok(!(q.before + q.after).toLowerCase().includes(q.answer));
});

test('levels follow T(L) = 25·L·(L+1)', () => {
  assert.deepEqual([threshold(1), threshold(2), threshold(3)], [50, 150, 300]);
  assert.equal(levelOf(0).level, 1);
  assert.equal(levelOf(49).level, 1);
  assert.equal(levelOf(50).level, 2);
  assert.deepEqual(levelOf(200), { level: 3, into: 50, need: 150 });
});

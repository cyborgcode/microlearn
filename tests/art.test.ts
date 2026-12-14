import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GALLERY_KEYS, illustration, motifFor, RARE_ODDS, sceneInfo } from '../src/art.ts';

test('motif follows what the idea is about', () => {
  assert.equal(motifFor('Your attention and focus decide what you remember of a goal.', 'Mind', 'Focus is a goal'), 'target');
  assert.equal(motifFor('Every minute and every hour adds up over a year.', 'Learning'), 'hourglass');
  assert.equal(motifFor('Trust grows between friends who care.', 'Mind'), 'heart');
  assert.equal(motifFor('Nothing matches here.', 'Money'), 'gem'); // falls back to the topic
});

test('scene info is stable and rare scenes are about 1 in 9', () => {
  assert.deepEqual(sceneInfo('b1-0-3', 'Learning'), sceneInfo('b1-0-3', 'Learning'));
  let rare = 0;
  const N = 4000;
  for (let i = 0; i < N; i++) {
    const info = sceneInfo(`b${i}-1-${i % 7}`, 'Science');
    assert.ok(GALLERY_KEYS.includes(info.key), info.key);
    if (info.rare) rare++;
  }
  assert.ok(Math.abs(rare / N - RARE_ODDS) < 0.02, `rare rate ${rare / N}`);
  assert.equal(GALLERY_KEYS.length, 35);
});

test('illustration draws the forced scene and stays the same for a seed', () => {
  const a = illustration('x', 'Health', { scene: 'peaks', rare: 'aurora' });
  assert.equal(a, illustration('x', 'Health', { scene: 'peaks', rare: 'aurora' }));
  assert.match(a, /class="a-au"/);
  assert.match(illustration('x', 'Health', { text: 'focus on the goal', motif: true }), /class="a-mo"/);
  assert.doesNotMatch(illustration('x', 'Health', { text: 'focus on the goal' }), /class="a-mo"/, 'no shapes on pictures by default');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractIdeas, splitSentences, tokenize } from '../src/extract.ts';

const para = (s: string) => s;
const chapter1 = [
  para('Habits are the compound interest of self-improvement. The same way that money multiplies through compound interest, the effects of your habits multiply as you repeat them. They seem to make little difference on any given day, and yet the impact they deliver over months and years can be enormous.'),
  para('But it was raining that day and nobody went outside, so he stayed in.'),
  para('The most important lesson is simple: you should focus on systems instead of goals. Goals are about the results you want to achieve. Systems are about the processes that lead to those results. If you want better results, then forget about setting goals and focus on your system instead.'),
  para('Here are the four laws of behavior change:'),
  '• Make it obvious\n• Make it attractive\n• Make it easy\n• Make it satisfying',
  para('“You do not rise to the level of your goals. You fall to the level of your systems.” — James Clear'),
  para('Identity-based habits start with who you wish to become. Every action you take is a vote for the type of person you wish to become. No single instance will transform your beliefs, but as the votes build up, so does the evidence of your new identity and your habits.'),
].join('\n\n');
const chapter2 = Array.from({ length: 6 }, (_, i) =>
  `Environment design is the invisible hand that shapes behavior number ${i + 1}. You should make the cues of good habits obvious in your environment, because people often choose products not because of what they are but because of where they are. The key is to redesign your space so the right habit becomes the default habit.`,
).join('\n\n');

test('splitSentences keeps abbreviations together', () => {
  assert.deepEqual(splitSentences('Dr. Smith said hi. Then e.g. this works! Yes.'), ['Dr. Smith said hi.', 'Then e.g. this works!', 'Yes.']);
});

test('tokenize drops stop words and stems plurals', () => {
  assert.deepEqual(tokenize('The habits of successful people'), ['habit', 'successful']);
});

test('extractIdeas finds ideas, lists and quotes; skips front matter', () => {
  const ideas = extractIdeas([
    { title: 'Copyright', text: chapter1 },
    { title: 'The Surprising Power of Atomic Habits', text: chapter1 },
    { title: 'Design your environment', text: chapter2 },
  ]);
  assert.ok(ideas.length >= 3, `got ${ideas.length}`);
  assert.ok(ideas.every((i) => i.chapterIndex !== 0), 'copyright chapter skipped');
  assert.ok(ideas.some((i) => i.kind === 'list' && i.title === 'Here are the four laws of behavior change'));
  assert.ok(ideas.some((i) => i.kind === 'quote' && i.title === 'James Clear'));
  assert.ok(!ideas.some((i) => i.text.startsWith('But it was raining')));
  for (const i of ideas) {
    assert.ok(i.title.length > 0 && i.title.length <= 80);
    assert.ok(i.score >= 0 && i.score <= 1);
  }
  // near-duplicate paragraphs in chapter 2 collapse to one card
  assert.equal(ideas.filter((i) => i.chapterIndex === 2).length, 1);
  console.log(ideas.map((i) => `[${i.kind}] ${i.title} :: ${i.text.slice(0, 70)}`).join('\n'));
});

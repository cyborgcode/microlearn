import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanChapterTitle, extractIdeas, narrativeness, splitSentences, takeawayKind, tokenize } from '../src/extract.ts';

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

const agency = "In the spring of 2009, Maria Lopez walked into her manager's office with a resignation letter in her pocket. She had worked at the bank for eleven years. Her manager, a tall man named Peter, looked up and smiled. \"Sit down,\" he said. She sat. She remembered later that the room smelled of coffee and old paper.\n\nWhat Maria did not know was that her frustration had a name. Researchers call it learned helplessness, and it is one of the most common reasons capable people stop trying. Learned helplessness is the belief that your actions do not change outcomes. It forms when effort is repeatedly ignored, and once it forms, people stop noticing the moments when effort would work.\n\nThis is why motivation advice so often fails. Telling a helpless person to try harder misses the point, because the problem is not effort but the expectation that effort is pointless. The fix is to rebuild the link between action and result, one small win at a time.\n\nStart with a task so small that success is almost guaranteed. Write down the result the moment it happens. After a week, read the list back to yourself and notice how many outcomes you actually controlled.\n\nPeter, it turned out, had seen this before. He asked Maria to stay for one more month and to keep a log of every decision she made. She agreed, mostly out of politeness. By the end of the month she had torn up the letter.\n\nThe deeper lesson is that agency is a skill, not a personality trait. Like any skill, it grows with deliberate practice and fades with neglect. People who feel in control are not luckier; they have simply collected more evidence that their actions matter.\n\nSmall wins compound because each one updates your expectations. When you expect effort to pay off, you try more things, and trying more things produces more wins. The cycle that created helplessness can run in reverse.\n\nAsk yourself each evening which result today happened because of something you chose. If you cannot name one, choose something tomorrow that you can finish before lunch.";

test('narrativeness tells stories from claims', () => {
  assert.ok(narrativeness('She sat down. Her manager, a tall man named Peter, looked up and smiled. "Sit down," he said.') > 0.6);
  assert.ok(narrativeness('Learned helplessness is the belief that your actions do not change outcomes.') < 0.2);
});

test('takeawayKind spots advice and reasons', () => {
  assert.equal(takeawayKind('Start with a task so small that success is almost guaranteed.'), 'try');
  assert.equal(takeawayKind('Ask yourself which result today happened because of you.'), 'try');
  assert.equal(takeawayKind('Small wins compound because each one updates your expectations.'), 'why');
  assert.equal(takeawayKind('The room smelled of coffee.'), null);
});

test('cards skip the story, carry a takeaway, and the chapter opens with a summary', () => {
  const chapters = [
    { title: 'CHAPTER IV. THE HABIT OF AGENCY.', text: agency },
    { title: 'Other', text: agency.replace(/Maria/g, 'Ana').replace(/Peter/g, 'Paul') },
  ];
  const ideas = extractIdeas(chapters, { density: 'more' }).filter((d) => d.chapterIndex === 0);
  const cards = ideas.filter((d) => d.kind === 'idea');
  assert.ok(cards.length >= 2);
  // Paragraphs 0 and 4 are narration (names, dialogue, past tense): never a card.
  assert.ok(cards.every((d) => d.paragraph !== 0 && d.paragraph !== 4), JSON.stringify(cards.map((c) => c.paragraph)));
  assert.ok(cards.some((d) => d.takeaway && d.takeawayKind === 'try'), 'a card links to the advice next to it');
  for (const d of cards) if (d.takeaway) assert.ok(!d.text.includes(d.takeaway));
  const sum = ideas.find((d) => d.kind === 'summary');
  assert.ok(sum, 'summary card');
  assert.equal(sum.paragraph, -1);
  assert.equal(sum.title, 'The Habit of Agency');
  assert.equal(sum.text.split('\n').length, 3);
  assert.ok(sum.concepts && sum.concepts.length >= 2);
  assert.equal(ideas[0], sum, 'the summary comes first');
});

test('a card that opens mid-thought carries the sentence before it', () => {
  const text = [
    'Most students treat memory as a storage problem, as if the whole goal were to cram more facts into the head before the exam begins.',
    'This is the mistake that costs students years of effort, because memory is a retrieval problem and practising retrieval is what makes knowledge last for good.',
    'Spacing your practice over several days makes memory last much longer than cramming does, because forgetting a little between sessions makes each retrieval stronger.',
    'Testing yourself is the simplest form of retrieval practice. Close the book, write down what you remember, and only then check what you missed.',
    'Sleep consolidates what you practised during the day, so a short review before bed is worth more than an extra hour of rereading in the afternoon.',
  ].join('\n\n');
  const ideas = extractIdeas([{ title: 'Memory', text }, { title: 'B', text: 'Rivers and mountains shape the weather of every valley. '.repeat(30) }], { density: 'more' });
  const card = ideas.find((d) => d.chapterIndex === 0 && d.paragraph === 1);
  assert.ok(card, JSON.stringify(ideas.map((d) => [d.paragraph, d.title])));
  assert.match(card.context ?? '', /storage problem/);
});

test('cleanChapterTitle tidies numbered, shouting titles', () => {
  assert.equal(cleanChapterTitle('CHAPTER III. IS OPPORTUNITY MONOPOLIZED?'), 'Is Opportunity Monopolized?');
  assert.equal(cleanChapterTitle('Chapter 2: The Power of Habit'), 'The Power of Habit');
  assert.equal(cleanChapterTitle('3. Getting Started'), 'Getting Started');
});

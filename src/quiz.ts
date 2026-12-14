/** Fill-in-the-gap quizzes built from ideas you have already read. */
import type { Idea } from './types';

const SKIP = new Set(
  'about above after again against because before being below between could does doing during every first further having other ought should their there these those through under until which while would yourself really something anything everything nothing people things always never often since still where whose whom'.split(' '),
);

/** The most "answerable" word of an idea: a long content word, preferring one used in its title. */
export function clozeWord(idea: Idea): string | null {
  const words = idea.text.match(/[A-Za-z][a-z]{4,}/g) ?? [];
  const title = idea.title.toLowerCase();
  let best: string | null = null;
  let bestScore = 0;
  for (const w of words) {
    const lw = w.toLowerCase();
    if (SKIP.has(lw) || /ly$/.test(lw)) continue;
    const s = lw.length + (title.includes(lw) ? 6 : 0);
    if (s > bestScore) {
      bestScore = s;
      best = w;
    }
  }
  return best;
}

export interface Quiz {
  idea: Idea;
  before: string;
  after: string;
  answer: string;
  options: string[];
}

export function makeQuiz(idea: Idea, pool: Idea[], rnd: () => number = Math.random): Quiz | null {
  if (idea.kind === 'list' || idea.kind === 'summary') return null;
  const answer = clozeWord(idea);
  if (!answer) return null;
  // Show only the sentence that contains the answer, to keep it short.
  const sentences = idea.text.split(/(?<=[.!?])\s+/);
  const sentence = sentences.find((s) => new RegExp(`\\b${answer}\\b`).test(s)) ?? idea.text;
  const at = sentence.search(new RegExp(`\\b${answer}\\b`));
  if (at < 0) return null;

  const distractors = new Set<string>();
  const others = pool.filter((p) => p.id !== idea.id).sort(() => rnd() - 0.5);
  for (const o of others) {
    const w = clozeWord(o);
    if (w && w.toLowerCase() !== answer.toLowerCase() && !sentence.toLowerCase().includes(w.toLowerCase())) distractors.add(w.toLowerCase());
    if (distractors.size >= 2) break;
  }
  if (distractors.size < 2) return null;
  const options = [answer.toLowerCase(), ...distractors].sort(() => rnd() - 0.5);
  return { idea, before: sentence.slice(0, at), after: sentence.slice(at + answer.length), answer: answer.toLowerCase(), options };
}

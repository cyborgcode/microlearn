/**
 * On-device topic tagging for ideas: each topic has a small lexicon of word
 * stems; an idea gets the topic whose stems it mentions most (ties → book-level
 * topic, then "Mind"). No network, no model.
 */
export const TOPICS = ['Mind', 'Learning', 'Productivity', 'Health', 'Science', 'History', 'Money', 'Relationships'] as const;
export type Topic = (typeof TOPICS)[number];

const LEX: Record<Topic, string[]> = {
  Mind: ['mind', 'think', 'thought', 'emotion', 'feel', 'fear', 'anxi', 'happi', 'mindset', 'belief', 'identity', 'self', 'meaning', 'purpose', 'stoic', 'philosoph', 'conscious', 'psycholog', 'motivat', 'confiden', 'calm', 'stress', 'ego', 'gratitude', 'wisdom', 'virtue', 'percept', 'bias'],
  Learning: ['learn', 'study', 'memor', 'remember', 'recall', 'read', 'book', 'knowledge', 'skill', 'practice', 'teach', 'student', 'curio', 'understand', 'note', 'attention', 'focus', 'concept', 'educat', 'question', 'insight', 'retention', 'repetit'],
  Productivity: ['habit', 'goal', 'system', 'routine', 'time', 'work', 'task', 'productiv', 'discipline', 'procrastinat', 'deadline', 'priorit', 'plan', 'decision', 'distract', 'deep work', 'efficien', 'consisten', 'progress', 'action', 'project', 'schedul', 'output'],
  Health: ['health', 'sleep', 'exercis', 'diet', 'food', 'eat', 'body', 'brain', 'energy', 'fitness', 'disease', 'nutrition', 'walk', 'muscle', 'heart', 'medic', 'breath', 'weight', 'longevity', 'rest', 'hormone'],
  Science: ['science', 'research', 'study shows', 'experiment', 'evolution', 'physic', 'biolog', 'chemi', 'universe', 'gene', 'cell', 'species', 'data', 'theory', 'evidence', 'scientist', 'technolog', 'computer', 'algorithm', 'nature', 'climate', 'planet', 'atom'],
  History: ['history', 'histor', 'ancient', 'century', 'empire', 'war', 'king', 'queen', 'civiliz', 'revolution', 'roman', 'greek', 'medieval', 'dynasty', 'emperor', 'battle', 'colon', 'tradition', 'culture', 'past', 'era'],
  Money: ['money', 'wealth', 'invest', 'market', 'price', 'business', 'compan', 'economy', 'econom', 'financ', 'rich', 'income', 'debt', 'save', 'saving', 'profit', 'customer', 'startup', 'capital', 'stock', 'interest', 'risk', 'negotiat', 'sale'],
  Relationships: ['friend', 'love', 'relationship', 'partner', 'family', 'parent', 'child', 'people', 'social', 'trust', 'empathy', 'listen', 'conversation', 'team', 'leader', 'communicat', 'conflict', 'kind', 'respect', 'marriage', 'connect', 'communit', 'influence'],
};

export function scoreTopics(text: string): Record<Topic, number> {
  const t = ' ' + text.toLowerCase().replace(/[^a-z\s]/g, ' ') + ' ';
  const out = {} as Record<Topic, number>;
  for (const topic of TOPICS) {
    let n = 0;
    for (const stem of LEX[topic]) {
      let i = t.indexOf(' ' + stem);
      while (i !== -1) {
        n++;
        i = t.indexOf(' ' + stem, i + 1);
      }
    }
    out[topic] = n;
  }
  return out;
}

export function topicOf(text: string, bookBias?: Partial<Record<Topic, number>>): Topic {
  const s = scoreTopics(text);
  let best: Topic = 'Mind';
  let bestScore = -1;
  for (const topic of TOPICS) {
    const v = s[topic] + (bookBias?.[topic] ?? 0) * 0.15;
    if (v > bestScore) {
      bestScore = v;
      best = topic;
    }
  }
  return best;
}

/** Normalised topic distribution of a whole book, used to break ties for its ideas. */
export function bookBias(texts: string[]): Record<Topic, number> {
  const total = {} as Record<Topic, number>;
  for (const topic of TOPICS) total[topic] = 0;
  for (const tx of texts) {
    const s = scoreTopics(tx);
    for (const topic of TOPICS) total[topic] += s[topic];
  }
  const max = Math.max(1, ...Object.values(total));
  for (const topic of TOPICS) total[topic] = total[topic] / max;
  return total;
}

export const TOPIC_EMOJI: Record<Topic, string> = {
  Mind: '🧠',
  Learning: '📚',
  Productivity: '⚡',
  Health: '🌿',
  Science: '🔬',
  History: '🏛️',
  Money: '💰',
  Relationships: '🤝',
};

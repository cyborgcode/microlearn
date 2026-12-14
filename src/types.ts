export type Format = 'epub' | 'pdf' | 'txt' | 'md';

/** A chapter as produced by a parser. Paragraphs are separated by a blank line ("\n\n"). */
export interface Chapter {
  title: string;
  text: string;
}

export interface ParsedBook {
  title: string;
  author: string;
  cover?: Blob;
  chapters: Chapter[];
}

export interface Book {
  id: string;
  title: string;
  author: string;
  format: Format;
  fileName: string;
  cover?: Blob;
  hue: number;
  addedAt: number;
  chapterCount: number;
  wordCount: number;
  ideaCount: number;
  /** Version of the extractor that made this book's cards (missing = 1). */
  extractVersion?: number;
}

export interface ChapterRec {
  id: string; // `${bookId}:${index}`
  bookId: string;
  index: number;
  title: string;
  text: string;
}

/** 'summary' is a chapter's "In a nutshell" card that opens its series. */
export type IdeaKind = 'idea' | 'quote' | 'list' | 'summary';

/** What the extractor returns before ids are assigned. */
export interface IdeaDraft {
  chapterIndex: number;
  paragraph: number;
  title: string;
  text: string;
  kind: IdeaKind;
  score: number; // 0..1, higher = stronger
  /** The sentence that leads into the idea, when it starts mid-thought ("This is why…"). */
  context?: string;
  /** The most relevant advice or reason near the idea, and which of the two it is. */
  takeaway?: string;
  takeawayKind?: 'try' | 'why';
  /** The chapter's key concepts (on summary cards). */
  concepts?: string[];
}

export interface Idea extends IdeaDraft {
  id: string;
  bookId: string;
  chapterTitle: string;
  order: number;
  custom?: boolean;
  hidden?: boolean;
  topic?: string;
  /** Plain-language explanation written by Gemini (smarter cards). */
  gist?: string;
  /** Set once Gemini has rewritten this card; keeps the extractor's originals. */
  ai?: {
    v: number;
    /** Usefulness 1–5 as rated by Gemini; drives the Reed ranking. */
    score: number;
    origTitle: string;
    origText?: string;
    origTakeaway?: string;
    origTakeawayKind?: 'try' | 'why';
  };
}

export interface Stash {
  id: string;
  name: string;
  emoji: string;
  createdAt: number;
}

export interface Save {
  id: string; // `${stashId}:${ideaId}`
  stashId: string;
  ideaId: string;
  savedAt: number;
}

export interface Progress {
  ideaId: string;
  seenCount: number;
  lastSeen: number;
  liked: boolean;
  /** Spaced-review state, set once an idea is liked or saved. */
  due?: number;
  interval?: number; // days
  ease?: number;
}

export interface Activity {
  day: string; // YYYY-MM-DD (local)
  count: number; // ideas read
  full?: number; // passages opened in the reader
  reviews?: number; // review cards answered
  topics?: Record<string, number>; // ideas read per topic
}

export interface Settings {
  dailyGoal: number;
  fontScale: number;
  ideasPerChapter: 'fewer' | 'normal' | 'more';
}

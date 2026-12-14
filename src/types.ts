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
}

export interface ChapterRec {
  id: string; // `${bookId}:${index}`
  bookId: string;
  index: number;
  title: string;
  text: string;
}

export type IdeaKind = 'idea' | 'quote' | 'list';

/** What the extractor returns before ids are assigned. */
export interface IdeaDraft {
  chapterIndex: number;
  paragraph: number;
  title: string;
  text: string;
  kind: IdeaKind;
  score: number; // 0..1, higher = stronger
}

export interface Idea extends IdeaDraft {
  id: string;
  bookId: string;
  chapterTitle: string;
  order: number;
  custom?: boolean;
  hidden?: boolean;
  topic?: string;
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

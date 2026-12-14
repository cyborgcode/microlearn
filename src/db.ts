import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Activity, Book, ChapterRec, Idea, Progress, Save, Settings, Stash } from './types';

interface MLDB extends DBSchema {
  books: { key: string; value: Book };
  chapters: { key: string; value: ChapterRec; indexes: { byBook: string } };
  ideas: { key: string; value: Idea; indexes: { byBook: string } };
  stashes: { key: string; value: Stash };
  saves: { key: string; value: Save; indexes: { byStash: string; byIdea: string } };
  progress: { key: string; value: Progress };
  activity: { key: string; value: Activity };
  kv: { key: string; value: unknown };
}

let dbp: Promise<IDBPDatabase<MLDB>> | null = null;

export function db(): Promise<IDBPDatabase<MLDB>> {
  dbp ??= openDB<MLDB>('microlearn', 1, {
    upgrade(d) {
      d.createObjectStore('books', { keyPath: 'id' });
      d.createObjectStore('chapters', { keyPath: 'id' }).createIndex('byBook', 'bookId');
      d.createObjectStore('ideas', { keyPath: 'id' }).createIndex('byBook', 'bookId');
      d.createObjectStore('stashes', { keyPath: 'id' });
      const saves = d.createObjectStore('saves', { keyPath: 'id' });
      saves.createIndex('byStash', 'stashId');
      saves.createIndex('byIdea', 'ideaId');
      d.createObjectStore('progress', { keyPath: 'ideaId' });
      d.createObjectStore('activity', { keyPath: 'day' });
      d.createObjectStore('kv');
    },
  });
  return dbp;
}

export const uid = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2, 10);

export const today = (d = new Date()): string =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

/* ---------- books ---------- */

export async function addBook(book: Book, chapters: ChapterRec[], ideas: Idea[]): Promise<void> {
  const d = await db();
  const tx = d.transaction(['books', 'chapters', 'ideas'], 'readwrite');
  await Promise.all([
    tx.objectStore('books').put(book),
    ...chapters.map((c) => tx.objectStore('chapters').put(c)),
    ...ideas.map((i) => tx.objectStore('ideas').put(i)),
    tx.done,
  ]);
}

export async function listBooks(): Promise<Book[]> {
  return (await (await db()).getAll('books')).sort((a, b) => b.addedAt - a.addedAt);
}

export const getBook = async (id: string) => (await db()).get('books', id);

export async function updateBook(book: Book): Promise<void> {
  await (await db()).put('books', book);
}

export async function deleteBook(id: string): Promise<void> {
  const d = await db();
  const ideas = await d.getAllKeysFromIndex('ideas', 'byBook', id);
  const chapters = await d.getAllKeysFromIndex('chapters', 'byBook', id);
  const tx = d.transaction(['books', 'chapters', 'ideas', 'saves', 'progress'], 'readwrite');
  const saves = tx.objectStore('saves');
  const ops: Promise<unknown>[] = [tx.objectStore('books').delete(id)];
  for (const k of chapters) ops.push(tx.objectStore('chapters').delete(k));
  for (const k of ideas) {
    ops.push(tx.objectStore('ideas').delete(k));
    ops.push(tx.objectStore('progress').delete(k));
    ops.push(saves.index('byIdea').getAllKeys(k).then((ks) => Promise.all(ks.map((s) => saves.delete(s)))));
  }
  await Promise.all([...ops, tx.done]);
}

export const getChapter = async (bookId: string, index: number) => (await db()).get('chapters', `${bookId}:${index}`);

/* ---------- ideas ---------- */

export const allIdeas = async (): Promise<Idea[]> => (await db()).getAll('ideas');
export const ideasOfBook = async (bookId: string): Promise<Idea[]> =>
  (await (await db()).getAllFromIndex('ideas', 'byBook', bookId)).sort((a, b) => a.order - b.order);
export const getIdea = async (id: string) => (await db()).get('ideas', id);
export const putIdea = async (idea: Idea) => (await db()).put('ideas', idea);

export async function deleteIdea(id: string): Promise<void> {
  const d = await db();
  const saveKeys = await d.getAllKeysFromIndex('saves', 'byIdea', id);
  const tx = d.transaction(['ideas', 'saves', 'progress'], 'readwrite');
  await Promise.all([
    tx.objectStore('ideas').delete(id),
    tx.objectStore('progress').delete(id),
    ...saveKeys.map((k) => tx.objectStore('saves').delete(k)),
    tx.done,
  ]);
}

/** Swap a book's cards for a fresh extraction in one transaction. */
export async function replaceBookIdeas(book: Book, put: Idea[], remove: string[]): Promise<void> {
  const d = await db();
  const tx = d.transaction(['books', 'ideas', 'progress'], 'readwrite');
  await Promise.all([
    tx.objectStore('books').put(book),
    ...put.map((i) => tx.objectStore('ideas').put(i)),
    ...remove.flatMap((id) => [tx.objectStore('ideas').delete(id), tx.objectStore('progress').delete(id)]),
    tx.done,
  ]);
}

export const chaptersOfBook = async (bookId: string): Promise<ChapterRec[]> =>
  (await (await db()).getAllFromIndex('chapters', 'byBook', bookId)).sort((a, b) => a.index - b.index);

/* ---------- progress / spaced review ---------- */

export async function allProgress(): Promise<Map<string, Progress>> {
  const list = await (await db()).getAll('progress');
  return new Map(list.map((p) => [p.ideaId, p]));
}

const DAY = 86_400_000;

export async function getProgress(ideaId: string): Promise<Progress> {
  return (await (await db()).get('progress', ideaId)) ?? { ideaId, seenCount: 0, lastSeen: 0, liked: false };
}

async function bump(fn: (a: Activity) => void): Promise<void> {
  const d = await db();
  const day = today();
  const a = (await d.get('activity', day)) ?? { day, count: 0 };
  fn(a);
  await d.put('activity', a);
}

export async function markSeen(ideaId: string, topic?: string): Promise<Progress> {
  const p = await getProgress(ideaId);
  p.seenCount += 1;
  p.lastSeen = Date.now();
  await (await db()).put('progress', p);
  await bump((a) => {
    a.count += 1;
    if (topic) {
      a.topics ??= {};
      a.topics[topic] = (a.topics[topic] ?? 0) + 1;
    }
  });
  return p;
}

export const markFullRead = () => bump((a) => (a.full = (a.full ?? 0) + 1));
export const markReviewed = () => bump((a) => (a.reviews = (a.reviews ?? 0) + 1));

/** Put an idea into the review rotation (first review tomorrow). */
export function schedule(p: Progress): Progress {
  if (p.due === undefined) {
    p.interval = 1;
    p.ease = 2.5;
    p.due = Date.now() + DAY;
  }
  return p;
}

/** SM-2-style update after a review: remembered stretches the interval, forgot resets it. */
export function review(p: Progress, remembered: boolean): Progress {
  const ease = p.ease ?? 2.5;
  const interval = p.interval ?? 1;
  if (remembered) {
    p.interval = Math.min(365, Math.round(interval * ease));
    p.ease = Math.min(3, ease + 0.05);
  } else {
    p.interval = 1;
    p.ease = Math.max(1.3, ease - 0.2);
  }
  p.due = Date.now() + p.interval * DAY;
  return p;
}

export async function saveProgress(p: Progress): Promise<void> {
  await (await db()).put('progress', p);
}

export async function toggleLike(ideaId: string): Promise<boolean> {
  const p = await getProgress(ideaId);
  p.liked = !p.liked;
  if (p.liked) schedule(p);
  await saveProgress(p);
  return p.liked;
}

export async function activity(): Promise<Map<string, number>> {
  const list = await (await db()).getAll('activity');
  return new Map(list.map((a) => [a.day, a.count]));
}

export async function activityLog(): Promise<Activity[]> {
  return (await db()).getAll('activity');
}

/* ---------- stashes ---------- */

export async function listStashes(): Promise<Stash[]> {
  const d = await db();
  let list = await d.getAll('stashes');
  if (!list.length) {
    const s: Stash = { id: uid(), name: 'Saved', emoji: '🔖', createdAt: Date.now() };
    await d.put('stashes', s);
    list = [s];
  }
  return list.sort((a, b) => a.createdAt - b.createdAt);
}

export const getStash = async (id: string) => (await db()).get('stashes', id);
export const putStash = async (s: Stash) => (await db()).put('stashes', s);

export async function deleteStash(id: string): Promise<void> {
  const d = await db();
  const keys = await d.getAllKeysFromIndex('saves', 'byStash', id);
  const tx = d.transaction(['stashes', 'saves'], 'readwrite');
  await Promise.all([tx.objectStore('stashes').delete(id), ...keys.map((k) => tx.objectStore('saves').delete(k)), tx.done]);
}

export async function savesOfStash(stashId: string): Promise<Save[]> {
  return (await (await db()).getAllFromIndex('saves', 'byStash', stashId)).sort((a, b) => b.savedAt - a.savedAt);
}

export async function stashesOfIdea(ideaId: string): Promise<Set<string>> {
  const list = await (await db()).getAllFromIndex('saves', 'byIdea', ideaId);
  return new Set(list.map((s) => s.stashId));
}

export async function allSaves(): Promise<Save[]> {
  return (await db()).getAll('saves');
}

export async function setSaved(stashId: string, ideaId: string, on: boolean): Promise<void> {
  const d = await db();
  const id = `${stashId}:${ideaId}`;
  if (on) {
    await d.put('saves', { id, stashId, ideaId, savedAt: Date.now() });
    await saveProgress(schedule(await getProgress(ideaId)));
  } else await d.delete('saves', id);
}

/* ---------- settings ---------- */

export const DEFAULT_SETTINGS: Settings = { dailyGoal: 15, fontScale: 1, ideasPerChapter: 'normal' };

export async function getSettings(): Promise<Settings> {
  const s = (await (await db()).get('kv', 'settings')) as Partial<Settings> | undefined;
  return { ...DEFAULT_SETTINGS, ...s };
}

export async function setSettings(s: Settings): Promise<void> {
  await (await db()).put('kv', s, 'settings');
}

/* ---------- backup ---------- */

export async function exportBackup(): Promise<object> {
  const d = await db();
  return {
    app: 'microlearn',
    version: 1,
    exportedAt: new Date().toISOString(),
    stashes: await d.getAll('stashes'),
    saves: await d.getAll('saves'),
    progress: await d.getAll('progress'),
    activity: await d.getAll('activity'),
    customIdeas: (await d.getAll('ideas')).filter((i) => i.custom),
    settings: await getSettings(),
    game: await d.get('kv', 'game'),
  };
}

export async function importBackup(data: any): Promise<void> {
  if (data?.app !== 'microlearn') throw new Error('Not a Microlearn backup file');
  const d = await db();
  const tx = d.transaction(['stashes', 'saves', 'progress', 'activity', 'ideas', 'kv'], 'readwrite');
  const ops: Promise<unknown>[] = [];
  for (const s of data.stashes ?? []) ops.push(tx.objectStore('stashes').put(s));
  for (const s of data.saves ?? []) ops.push(tx.objectStore('saves').put(s));
  for (const p of data.progress ?? []) ops.push(tx.objectStore('progress').put(p));
  for (const a of data.activity ?? []) ops.push(tx.objectStore('activity').put(a));
  for (const i of data.customIdeas ?? []) ops.push(tx.objectStore('ideas').put(i));
  if (data.settings) ops.push(tx.objectStore('kv').put(data.settings, 'settings'));
  if (data.game) ops.push(tx.objectStore('kv').put(data.game, 'game'));
  await Promise.all([...ops, tx.done]);
}

export async function wipeAll(): Promise<void> {
  const d = await db();
  d.close();
  dbp = null;
  await new Promise<void>((res, rej) => {
    const r = indexedDB.deleteDatabase('microlearn');
    r.onsuccess = () => res();
    r.onerror = () => rej(r.error);
    r.onblocked = () => res();
  });
}

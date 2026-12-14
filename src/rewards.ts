/**
 * Game layer: XP, levels, combos, golden ideas, badges, streak freezes,
 * plus the feedback effects (floating XP, confetti, haptics).
 *
 * Level thresholds: reaching level L+1 needs T(L) = 25·L·(L+1) XP in total
 * (50, 150, 300, 500, …), so each level takes a little longer than the last.
 */
import * as db from './db';
import { GALLERY_KEYS, type SceneInfo } from './art';
import { hash } from './importer';
import { h, toast } from './ui';

export interface Game {
  xp: number;
  reads: number;
  fullReads: number;
  reviews: number;
  quizRight: number;
  golden: number;
  saves: number;
  bestCombo: number;
  badges: string[];
  freezes: number;
  frozenDays: string[];
  freezeAwardedAt: number; // streak length at which the last freeze was given
  gallery: string[]; // collected scene keys, e.g. "peaks" or "peaks:aurora"
}

const EMPTY: Game = { xp: 0, reads: 0, fullReads: 0, reviews: 0, quizRight: 0, golden: 0, saves: 0, bestCombo: 0, badges: [], freezes: 0, frozenDays: [], freezeAwardedAt: 0, gallery: [] };

let cache: Game | null = null;

export async function game(): Promise<Game> {
  if (!cache) cache = { ...EMPTY, ...((await (await db.db()).get('kv', 'game')) as Partial<Game> | undefined) };
  return cache;
}

async function persist(): Promise<void> {
  if (cache) await (await db.db()).put('kv', cache, 'game');
}

/* ---------- levels ---------- */

import { levelOf } from './levels';
export { levelOf, threshold } from './levels';

/* ---------- golden ideas: rare, deterministic (≈1 in 12) ---------- */

export const isGolden = (ideaId: string) => parseInt(hash('gold:' + ideaId).slice(0, 6), 16) % 12 === 0;

/* ---------- combo: consecutive reads, each within 25s of the last ---------- */

let combo = 0;
let lastRead = 0;
export const comboMultiplier = () => Math.min(3, 1 + Math.floor(combo / 5) * 0.5);
export const currentCombo = () => combo;

/* ---------- badges ---------- */

export interface Badge {
  id: string;
  emoji: string;
  name: string;
  hint: string;
  test: (g: Game, s: { streak: number; books: number }) => boolean;
}

export const BADGES: Badge[] = [
  { id: 'first', emoji: '🌱', name: 'First idea', hint: 'Read your first idea', test: (g) => g.reads >= 1 },
  { id: 'reads50', emoji: '📖', name: 'Curious', hint: 'Read 50 ideas', test: (g) => g.reads >= 50 },
  { id: 'reads250', emoji: '🧠', name: 'Big brain', hint: 'Read 250 ideas', test: (g) => g.reads >= 250 },
  { id: 'reads1000', emoji: '🏆', name: 'Scholar', hint: 'Read 1,000 ideas', test: (g) => g.reads >= 1000 },
  { id: 'streak3', emoji: '🔥', name: 'On fire', hint: '3-day streak', test: (_, s) => s.streak >= 3 },
  { id: 'streak7', emoji: '⚡', name: 'Unstoppable', hint: '7-day streak', test: (_, s) => s.streak >= 7 },
  { id: 'streak30', emoji: '👑', name: 'Legend', hint: '30-day streak', test: (_, s) => s.streak >= 30 },
  { id: 'combo10', emoji: '💥', name: 'Combo x10', hint: 'Read 10 ideas in a row', test: (g) => g.bestCombo >= 10 },
  { id: 'golden', emoji: '✨', name: 'Gold digger', hint: 'Find a golden idea', test: (g) => g.golden >= 1 },
  { id: 'quiz10', emoji: '🧩', name: 'Sharp', hint: 'Answer 10 quizzes right', test: (g) => g.quizRight >= 10 },
  { id: 'deep10', emoji: '🔎', name: 'Deep diver', hint: 'Open 10 full passages', test: (g) => g.fullReads >= 10 },
  { id: 'review10', emoji: '🔁', name: 'Memory keeper', hint: 'Do 10 reviews', test: (g) => g.reviews >= 10 },
  { id: 'saves10', emoji: '🔖', name: 'Collector', hint: 'Save 10 ideas', test: (g) => g.saves >= 10 },
  { id: 'rare1', emoji: '🌌', name: 'Rare find', hint: 'Find a rare scene', test: (g) => g.gallery.some((k) => k.includes(':')) },
  { id: 'gallery15', emoji: '🖼️', name: 'Art collector', hint: 'Collect 15 scenes', test: (g) => g.gallery.length >= 15 },
  { id: 'books3', emoji: '📚', name: 'Bookworm', hint: 'Add 3 books', test: (_, s) => s.books >= 3 },
];

/* ---------- streak freezes ---------- */

/**
 * Called on startup: if yesterday had no activity but the day before did,
 * spend a freeze so the streak survives. Earn one freeze per 7 streak days (max 2).
 */
export async function maintainStreak(): Promise<void> {
  const g = await game();
  const act = await db.activity();
  const day = (offset: number) => {
    const d = new Date();
    d.setDate(d.getDate() - offset);
    return db.today(d);
  };
  const active = (k: string) => (act.get(k) ?? 0) > 0 || g.frozenDays.includes(k);
  if (!active(day(1)) && active(day(2)) && g.freezes > 0) {
    g.freezes--;
    g.frozenDays = [...g.frozenDays.slice(-30), day(1)];
    await persist();
    setTimeout(() => toast('🧊 A streak freeze saved your streak yesterday'), 800);
  }
}

export async function streakNow(): Promise<number> {
  const g = await game();
  const act = await db.activity();
  const d = new Date();
  const on = (k: string) => (act.get(k) ?? 0) > 0 || g.frozenDays.includes(k);
  if (!on(db.today(d))) d.setDate(d.getDate() - 1);
  let n = 0;
  while (on(db.today(d))) {
    n++;
    d.setDate(d.getDate() - 1);
  }
  return n;
}

/* ---------- awarding ---------- */

export type Action = 'read' | 'full' | 'review' | 'quiz' | 'save' | 'goal' | 'scene';
const BASE: Record<Action, number> = { read: 10, full: 15, review: 20, quiz: 20, save: 5, goal: 50, scene: 25 };

/**
 * Add an idea's picture to the gallery. A new rare scene is a celebrated find
 * (+25 XP, haptic, toast); a new plain scene is added quietly.
 */
export async function collectScene(info: SceneInfo): Promise<void> {
  const g = await game();
  if (g.gallery.includes(info.key) || !GALLERY_KEYS.includes(info.key)) return;
  g.gallery.push(info.key);
  await persist();
  if (!info.rare) return;
  haptic([10, 40, 10, 40, 20]);
  setTimeout(() => toast(`🌌 New rare scene: ${info.name} (${g.gallery.length}/${GALLERY_KEYS.length})`, 2800), 500);
  await award('scene');
}

export async function award(action: Action, opts: { golden?: boolean; silent?: boolean } = {}): Promise<number> {
  const g = await game();
  const before = levelOf(g.xp).level;
  let mult = 1;
  if (action === 'read') {
    const now = Date.now();
    combo = now - lastRead < 25_000 ? combo + 1 : 1;
    lastRead = now;
    g.bestCombo = Math.max(g.bestCombo, combo);
    mult = comboMultiplier();
    g.reads++;
  }
  if (action === 'full') g.fullReads++;
  if (action === 'review') g.reviews++;
  if (action === 'quiz') g.quizRight++;
  if (action === 'save') g.saves++;
  if (opts.golden) {
    mult *= 2;
    g.golden++;
  }
  const gained = Math.round(BASE[action] * mult);
  g.xp += gained;

  // Streak freeze reward
  const s = await streakNow();
  if (s > 0 && s % 7 === 0 && g.freezeAwardedAt !== s && g.freezes < 2) {
    g.freezes++;
    g.freezeAwardedAt = s;
    setTimeout(() => toast('🧊 You earned a streak freeze!'), 1400);
  }

  // Badges
  const books = (await db.listBooks()).length;
  const fresh = BADGES.filter((b) => !g.badges.includes(b.id) && b.test(g, { streak: s, books }));
  for (const b of fresh) g.badges.push(b.id);
  await persist();

  if (!opts.silent) floatXP(gained, mult > 1 ? `x${mult}` : '');
  const after = levelOf(g.xp).level;
  if (after > before) {
    haptic([20, 40, 20]);
    confetti();
    setTimeout(() => toast(`⬆️ Level ${after}!`), 300);
  }
  fresh.forEach((b, i) =>
    setTimeout(() => {
      haptic(15);
      toast(`${b.emoji} Badge unlocked: ${b.name}`, 2800);
      if (i === 0 && after === before) confetti(60);
    }, 900 + i * 2900),
  );
  document.dispatchEvent(new CustomEvent('ml:xp'));
  return gained;
}

/* ---------- effects ---------- */

export function haptic(pattern: number | number[] = 10): void {
  try {
    navigator.vibrate?.(pattern);
  } catch {
    /* unsupported */
  }
}

export function floatXP(n: number, tag = ''): void {
  const el = h('div', { class: 'xpfloat' }, `+${n} XP`, tag ? h('small', {}, tag) : null);
  document.body.append(el);
  setTimeout(() => el.remove(), 1200);
}

export function confetti(count = 140): void {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const c = h('canvas', { class: 'confetti' });
  document.body.append(c);
  const dpr = Math.min(2, devicePixelRatio || 1);
  c.width = innerWidth * dpr;
  c.height = innerHeight * dpr;
  const ctx = c.getContext('2d')!;
  ctx.scale(dpr, dpr);
  const colors = ['#ec7a5c', '#f2c14e', '#8fcf8a', '#86b6c8', '#f5f0e7', '#d9826b'];
  const parts = Array.from({ length: count }, () => ({
    x: innerWidth / 2 + (Math.random() - 0.5) * 80,
    y: innerHeight * 0.45,
    vx: (Math.random() - 0.5) * 14,
    vy: -6 - Math.random() * 10,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.4,
    w: 6 + Math.random() * 6,
    hgt: 8 + Math.random() * 8,
    c: colors[Math.floor(Math.random() * colors.length)],
  }));
  const start = performance.now();
  const tick = (t: number) => {
    const age = t - start;
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    for (const p of parts) {
      p.vy += 0.35;
      p.vx *= 0.99;
      p.x += p.vx;
      p.y += p.vy;
      p.r += p.vr;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - age / 1800);
      ctx.translate(p.x, p.y);
      ctx.rotate(p.r);
      ctx.fillStyle = p.c;
      ctx.fillRect(-p.w / 2, -p.hgt / 2, p.w, p.hgt);
      ctx.restore();
    }
    if (age < 1800) requestAnimationFrame(tick);
    else c.remove();
  };
  requestAnimationFrame(tick);
}

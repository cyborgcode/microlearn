/**
 * Generated poster-style illustrations for idea cards. Every idea gets its own
 * scene, seeded by its id (same idea → same picture), with a scene family and
 * palette chosen by topic. Pure SVG, made on device: no image files, no network.
 *
 * Three layers make the pictures pull you in:
 *  - a constellation "motif" in the sky that matches what the idea is about
 *    (a lightbulb for insight, an hourglass for time, a heart for relationships…),
 *    so the picture and the words point at the same thing;
 *  - gentle motion (twinkling stars, drifting clouds, a breathing sun) that
 *    CSS only runs while the picture is on screen;
 *  - rare scenes (aurora, comet, rainbow or nebula, lanterns) at about 1 in 9,
 *    which you collect in the Profile gallery.
 */
import type { Topic } from './topics';

function rng(seed: string): () => number {
  let a = 2166136261;
  for (let i = 0; i < seed.length; i++) a = Math.imul(a ^ seed.charCodeAt(i), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Scene = 'hills' | 'sea' | 'peaks' | 'orbit' | 'dunes' | 'columns' | 'forest';

const SCENES: Record<Topic, Scene[]> = {
  Mind: ['sea', 'peaks', 'hills'],
  Learning: ['hills', 'peaks', 'orbit'],
  Productivity: ['peaks', 'dunes', 'hills'],
  Health: ['forest', 'hills', 'sea'],
  Science: ['orbit', 'peaks', 'sea'],
  History: ['columns', 'dunes'],
  Money: ['dunes', 'columns', 'hills'],
  Relationships: ['sea', 'hills', 'forest'],
};

export const SCENE_NAMES: Record<Scene, string> = {
  hills: 'Rolling Hills',
  sea: 'Quiet Sea',
  peaks: 'High Peaks',
  orbit: 'Far Orbit',
  dunes: 'Golden Dunes',
  columns: 'Old Temple',
  forest: 'Deep Forest',
};
export const SCENE_LIST = Object.keys(SCENE_NAMES) as Scene[];

export type Rare = 'aurora' | 'comet' | 'rainbow' | 'lanterns';
export const RARES: Rare[] = ['aurora', 'comet', 'rainbow', 'lanterns'];
const RARE_NAMES: Record<Rare, string> = { aurora: 'Aurora', comet: 'Comet', rainbow: 'Rainbow', lanterns: 'Lanterns' };
/** Chance that an idea's picture is a rare scene. */
export const RARE_ODDS = 1 / 9;

/* ---------- motifs: constellations that match the idea ---------- */

export type Motif =
  | 'bulb' | 'hourglass' | 'target' | 'flag' | 'heart' | 'book' | 'gem'
  | 'leaf' | 'eye' | 'key' | 'star' | 'network' | 'crown' | 'cycle';

/** Word stems that point to each motif. Title words count double. */
const MOTIF_WORDS: Record<Motif, string[]> = {
  bulb: ['idea', 'insight', 'creativ', 'imagin', 'invent', 'innovat', 'curios', 'question', 'wonder'],
  hourglass: ['time', 'minute', 'hour', 'day', 'week', 'year', 'deadline', 'wait', 'patien', 'delay', 'moment', 'schedul', 'later'],
  target: ['goal', 'focus', 'attention', 'concentrat', 'aim', 'priorit', 'distract', 'deep', 'intent'],
  flag: ['progress', 'achiev', 'success', 'challeng', 'climb', 'improv', 'master', 'effort', 'practic', 'skill', 'win'],
  heart: ['love', 'friend', 'relationship', 'care', 'kind', 'emotion', 'feel', 'trust', 'partner', 'famil', 'compassion'],
  book: ['book', 'read', 'learn', 'study', 'page', 'write', 'writing', 'word', 'knowledge', 'student', 'teach', 'school', 'note'],
  gem: ['money', 'wealth', 'invest', 'price', 'cost', 'value', 'rich', 'income', 'saving', 'spend', 'financ', 'compound', 'interest'],
  leaf: ['health', 'sleep', 'body', 'exercis', 'food', 'nature', 'breath', 'calm', 'rest', 'energy', 'grow', 'walk'],
  eye: ['see', 'notic', 'observ', 'perspect', 'view', 'aware', 'perceiv', 'look', 'watch'],
  key: ['secret', 'unlock', 'solution', 'answer', 'discover', 'understand', 'key', 'clue'],
  star: ['purpose', 'meaning', 'direction', 'decision', 'decid', 'choos', 'choice', 'path', 'vision', 'dream'],
  network: ['brain', 'neuron', 'mind', 'think', 'thought', 'connect', 'network', 'system', 'link', 'communit', 'social', 'team'],
  crown: ['power', 'leader', 'king', 'queen', 'empire', 'histor', 'war', 'ancient', 'rule', 'influence'],
  cycle: ['habit', 'repeat', 'review', 'routine', 'cycle', 'change', 'again', 'spac', 'revisit', 'remember', 'memory', 'forget', 'recall'],
};

const TOPIC_MOTIF: Record<Topic, Motif> = {
  Mind: 'network',
  Learning: 'book',
  Productivity: 'target',
  Health: 'leaf',
  Science: 'eye',
  History: 'crown',
  Money: 'gem',
  Relationships: 'heart',
};

/** Pick the motif whose words appear most in the text (title counted twice). */
export function motifFor(text: string, topic: Topic, title = ''): Motif {
  const words = (s: string) => s.toLowerCase().split(/[^a-z]+/).filter((w) => w.length > 2);
  const all = [...words(title), ...words(title), ...words(text)];
  let best: Motif = TOPIC_MOTIF[topic] ?? 'bulb';
  let bestN = 0;
  for (const [m, stems] of Object.entries(MOTIF_WORDS) as [Motif, string[]][]) {
    let n = 0;
    for (const w of all) if (stems.some((st) => w.startsWith(st))) n++;
    if (n > bestN) {
      best = m;
      bestN = n;
    }
  }
  return best;
}

type Pt = [number, number];
const ring = (cx: number, cy: number, rad: number, n: number, from = 0, to = Math.PI * 2): Pt[] =>
  Array.from({ length: n }, (_, i) => {
    const a = from + ((to - from) * i) / (to - from >= Math.PI * 2 ? n : n - 1);
    return [cx + Math.cos(a) * rad, cy + Math.sin(a) * rad] as Pt;
  });
const closed = (p: Pt[]): Pt[] => [...p, p[0]];

/** Each motif is a few polylines in a 40×40 box; their corners become stars. */
const MOTIFS: Record<Motif, Pt[][]> = {
  bulb: [[[14, 26], [10, 19], [10, 12], [14, 6], [20, 4], [26, 6], [30, 12], [30, 19], [26, 26], [14, 26]], [[15, 30], [25, 30]], [[16, 34], [24, 34]], [[17, 18], [20, 22], [23, 18]]],
  hourglass: [[[10, 4], [30, 4], [20, 20], [30, 36], [10, 36], [20, 20], [10, 4]]],
  target: [closed(ring(20, 20, 16, 9)), closed(ring(20, 20, 7, 5)), [[20, 20]]],
  flag: [[[2, 36], [14, 16], [20, 24], [28, 10], [38, 36]], [[28, 10], [28, 0], [36, 3], [28, 6]]],
  heart: [[[20, 36], [6, 22], [4, 14], [8, 7], [14, 6], [20, 12], [26, 6], [32, 7], [36, 14], [34, 22], [20, 36]]],
  book: [[[2, 10], [11, 7], [20, 11], [29, 7], [38, 10], [38, 32], [29, 29], [20, 33], [11, 29], [2, 32], [2, 10]], [[20, 11], [20, 33]]],
  gem: [[[8, 14], [14, 6], [26, 6], [32, 14], [20, 34], [8, 14], [32, 14]], [[14, 6], [17, 14], [20, 34]], [[26, 6], [23, 14]]],
  leaf: [[[6, 34], [10, 18], [20, 8], [34, 6], [32, 20], [22, 30], [6, 34]], [[6, 34], [26, 14]]],
  eye: [[[2, 20], [11, 12], [20, 10], [29, 12], [38, 20], [29, 28], [20, 30], [11, 28], [2, 20]], closed(ring(20, 20, 5, 5))],
  key: [closed(ring(10, 20, 7, 6)), [[17, 20], [38, 20]], [[30, 20], [30, 27]], [[35, 20], [35, 26]]],
  star: [[[20, 0], [24, 16], [40, 20], [24, 24], [20, 40], [16, 24], [0, 20], [16, 16], [20, 0]]],
  network: [[[6, 8], [20, 20], [34, 6]], [[8, 34], [20, 20], [34, 32]], [[6, 8], [8, 34], [34, 32], [34, 6], [6, 8]]],
  crown: [[[4, 32], [4, 12], [13, 22], [20, 6], [27, 22], [36, 12], [36, 32], [4, 32]]],
  cycle: [ring(20, 20, 15, 9, -Math.PI / 2, Math.PI * 1.45), [[10, 6], [16, 5], [13, 11]]],
};

function motifSvg(m: Motif, x: number, y: number, k: number, r: () => number): string {
  const P = (p: Pt) => `${f(x + p[0] * k)} ${f(y + p[1] * k)}`;
  const seen = new Set<string>();
  let lines = '';
  let stars = '';
  for (const line of MOTIFS[m]) {
    if (line.length > 1) lines += `<polyline points="${line.map(P).join(' ')}"/>`;
    for (const p of line) {
      const key = P(p);
      if (seen.has(key)) continue;
      seen.add(key);
      const [cx, cy] = key.split(' ');
      const big = r() > 0.7;
      stars += `<circle class="a-tw" style="animation-delay:-${f(r() * 4)}s" cx="${cx}" cy="${cy}" r="${big ? 2.1 : 1.4}"/>`;
      if (big) stars += `<circle cx="${cx}" cy="${cy}" r="5" opacity=".18"/>`;
    }
  }
  return `<g class="a-mo"><g fill="none" stroke="#1a1714" stroke-width="2.6" stroke-linejoin="round" opacity=".22">${lines}</g><g fill="none" stroke="#fff6e8" stroke-width="1" stroke-linejoin="round" opacity=".5">${lines}</g><g fill="#fff6e8">${stars}</g></g>`;
}

/** The motif alone, as its own SVG, for tall pictures where the sky's edges are cropped. */
export function motifOverlay(seed: string, motif: Motif): string {
  return `<svg class="motif-overlay" viewBox="-6 -6 52 52" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${motifSvg(motif, 0, 0, 1, rng(seed + '#motif'))}</svg>`;
}

/* ---------- rare layers ---------- */

function twinkles(r: () => number, n: number, maxY: number): string {
  let s = '';
  for (let i = 0; i < n; i++) {
    const tw = r() > 0.5 ? ` class="a-tw" style="animation-delay:-${f(r() * 4)}s"` : '';
    s += `<circle${tw} cx="${f(r() * 400)}" cy="${f(r() * maxY)}" r="${f(0.4 + r() * 1.1)}" fill="#fff6e8" opacity="${f(0.4 + r() * 0.6)}"/>`;
  }
  return s;
}

function rareSvg(kind: Rare, scene: Scene, r: () => number, id: string, sun: string, accent: string): string {
  const night = scene === 'orbit' ? '' : `<rect width="400" height="240" fill="#141a2e" opacity=".62"/>`;
  switch (kind) {
    case 'aurora': {
      let bands = '';
      for (let i = 0; i < 3; i++) {
        const y = 40 + i * 22 + r() * 10;
        bands += `<path class="a-au" style="animation-delay:-${i * 2}s" d="M-20 ${f(y + 30)} C80 ${f(y - 30 - r() * 20)} 160 ${f(y + 40)} 240 ${f(y)} S380 ${f(y - 20)} 420 ${f(y + 10)} L420 ${f(y + 70)} C300 ${f(y + 40)} 200 ${f(y + 90)} 100 ${f(y + 60)} S0 ${f(y + 80)} -20 ${f(y + 90)}Z" fill="url(#${id}a)" opacity="${f(0.45 - i * 0.1)}"/>`;
      }
      return night + twinkles(r, 30, 140) + bands;
    }
    case 'comet': {
      const x = 80 + r() * 200;
      const y = 30 + r() * 40;
      return night + twinkles(r, 36, 150) +
        `<g class="a-cm"><path d="M${f(x)} ${f(y)} L${f(x - 130)} ${f(y - 46)} L${f(x - 124)} ${f(y - 38)}Z" fill="url(#${id}c)"/><path d="M${f(x)} ${f(y)} L${f(x - 90)} ${f(y - 16)} L${f(x - 88)} ${f(y - 10)}Z" fill="url(#${id}c)" opacity=".6"/><circle cx="${f(x)}" cy="${f(y)}" r="9" fill="#fff6e8" opacity=".25"/><circle cx="${f(x)}" cy="${f(y)}" r="3.6" fill="#fff6e8"/></g>`;
    }
    case 'rainbow': {
      if (scene === 'orbit') {
        // a nebula in space instead of a rainbow
        let s = '';
        for (let i = 0; i < 4; i++) s += `<ellipse class="a-au" style="animation-delay:-${i * 2}s" cx="${f(60 + r() * 280)}" cy="${f(40 + r() * 120)}" rx="${f(70 + r() * 60)}" ry="${f(30 + r() * 30)}" fill="url(#${id}n)" opacity=".55"/>`;
        return s;
      }
      const cx = 100 + r() * 200;
      const cols = ['#e8735a', '#f2b46b', '#f6e3a1', '#8fbf7f', '#6fa3c8', '#9a7fc0'];
      return `<g class="a-rb" fill="none" stroke-width="7" opacity=".5">${cols.map((c, i) => `<path d="M${f(cx - 150 + i * 7)} 240 A${f(150 - i * 7)} ${f(150 - i * 7)} 0 0 1 ${f(cx + 150 - i * 7)} 240" stroke="${c}"/>`).join('')}</g>`;
    }
    case 'lanterns': {
      let s = night;
      const n = 7 + Math.floor(r() * 5);
      for (let i = 0; i < n; i++) {
        const x = r() * 400;
        const y = 25 + r() * 120;
        const k = 0.6 + r() * 0.8;
        s += `<g class="a-ln" style="animation-delay:-${f(r() * 6)}s"><circle cx="${f(x)}" cy="${f(y)}" r="${f(12 * k)}" fill="${sun}" opacity=".18"/><rect x="${f(x - 4 * k)}" y="${f(y - 6 * k)}" width="${f(8 * k)}" height="${f(11 * k)}" rx="${f(3 * k)}" fill="${accent}"/><rect x="${f(x - 2.5 * k)}" y="${f(y - 3 * k)}" width="${f(5 * k)}" height="${f(6 * k)}" rx="${f(2 * k)}" fill="${sun}"/></g>`;
      }
      return s;
    }
  }
}

export interface SceneInfo {
  scene: Scene;
  rare: Rare | null;
  motif: Motif;
  /** Gallery key, e.g. "peaks" or "peaks:aurora". */
  key: string;
  name: string;
}

export function sceneName(scene: Scene, rare: Rare | null): string {
  if (!rare) return SCENE_NAMES[scene];
  const label = rare === 'rainbow' && scene === 'orbit' ? 'Nebula' : RARE_NAMES[rare];
  return `${label} · ${SCENE_NAMES[scene]}`;
}

/** Everything about an idea's picture, without drawing it. */
export function sceneInfo(seed: string, topic: Topic, text = '', title = ''): SceneInfo {
  const r = rng(seed);
  const list = SCENES[topic] ?? SCENES.Mind;
  const scene = list[Math.floor(r() * list.length)];
  const r2 = rng(seed + '#rare');
  const rare = r2() < RARE_ODDS ? RARES[Math.floor(r2() * RARES.length)] : null;
  return { scene, rare, motif: motifFor(text, topic, title), key: rare ? `${scene}:${rare}` : scene, name: sceneName(scene, rare) };
}

/** All collectible gallery keys: every scene, plain and with each rare layer. */
export const GALLERY_KEYS: string[] = SCENE_LIST.flatMap((sc) => [sc, ...RARES.map((ra) => `${sc}:${ra}`)]);

/** Warm retro palettes: [sky top, sky bottom, sun, far, mid, near, accent]. */
const PALETTES: string[][] = [
  ['#2f6f86', '#f2b46b', '#ffd98a', '#7a8f6a', '#4f6b45', '#2f4a33', '#e8735a'],
  ['#1f3b57', '#e87a5d', '#ffcf7a', '#8a5a6b', '#5b3a52', '#2e2238', '#f2c14e'],
  ['#86b6c8', '#f3e1b6', '#fff2c4', '#9fb38a', '#6e8a5c', '#3f5a3a', '#d9643a'],
  ['#3a2f55', '#d9826b', '#ffd27f', '#6d5a7d', '#4a3c5c', '#2a2236', '#f08a5d'],
  ['#5c8aa0', '#f0c08a', '#fff0b8', '#c98a5a', '#a4623e', '#6b3a26', '#2f6f86'],
  ['#163a3a', '#4f8f7f', '#f6e3a1', '#2f6b5d', '#22504a', '#123533', '#e3a04f'],
  ['#5a3e5d', '#f29f7a', '#ffe0a3', '#c06e6e', '#8c4a5a', '#4a2a3a', '#ffd27f'],
];

const f = (n: number) => n.toFixed(1);

function ridge(r: () => number, y: number, amp: number, steps: number, w = 400, h = 240): string {
  let d = `M0 ${f(y + (r() - 0.5) * amp)}`;
  const dx = w / steps;
  for (let i = 1; i <= steps; i++) {
    const x = i * dx;
    const cy = y + (r() - 0.5) * amp;
    d += ` Q${f(x - dx / 2)} ${f(y + (r() - 0.5) * amp * 1.6)} ${f(x)} ${f(cy)}`;
  }
  return `${d} L${w} ${h} L0 ${h}Z`;
}

function peaks(r: () => number, y: number, height: number, n: number): { body: string; snow: string } {
  let d = `M0 ${f(y)}`;
  let snow = '';
  const dx = 400 / n;
  for (let i = 0; i < n; i++) {
    const x0 = i * dx;
    const px = x0 + dx * (0.3 + r() * 0.4);
    const py = y - height * (0.5 + r() * 0.5);
    d += ` L${f(px)} ${f(py)} L${f(x0 + dx)} ${f(y + (r() - 0.5) * 10)}`;
    const s = (y - py) * 0.22;
    snow += `<path d="M${f(px)} ${f(py)} L${f(px - s * 0.8)} ${f(py + s)} L${f(px - s * 0.2)} ${f(py + s * 0.8)} L${f(px + s * 0.3)} ${f(py + s * 1.1)} L${f(px + s * 0.8)} ${f(py + s)}Z" fill="#fff6e8" opacity=".85"/>`;
  }
  return { body: `${d} L400 240 L0 240Z`, snow };
}

function clouds(r: () => number, n: number, color: string): string {
  let s = '<g class="a-cl">';
  for (let i = 0; i < n; i++) {
    const x = r() * 400;
    const y = 20 + r() * 70;
    const w = 40 + r() * 70;
    s += `<g fill="${color}" opacity="${f(0.55 + r() * 0.35)}"><ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(w / 2)}" ry="${f(w / 7)}"/><ellipse cx="${f(x - w / 6)}" cy="${f(y - w / 10)}" rx="${f(w / 4)}" ry="${f(w / 7)}"/><ellipse cx="${f(x + w / 7)}" cy="${f(y - w / 12)}" rx="${f(w / 5)}" ry="${f(w / 8)}"/></g>`;
  }
  return s + '</g>';
}

function trees(r: () => number, n: number, baseY: number, color: string, scale = 1): string {
  let s = '';
  for (let i = 0; i < n; i++) {
    const x = r() * 400;
    const hgt = (18 + r() * 26) * scale;
    const w = hgt * (0.22 + r() * 0.12);
    const y = baseY + r() * 14 * scale;
    s += `<path d="M${f(x)} ${f(y - hgt)} C${f(x + w)} ${f(y - hgt * 0.6)} ${f(x + w)} ${f(y - hgt * 0.1)} ${f(x)} ${f(y)} C${f(x - w)} ${f(y - hgt * 0.1)} ${f(x - w)} ${f(y - hgt * 0.6)} ${f(x)} ${f(y - hgt)}Z" fill="${color}"/>`;
  }
  return s;
}

export interface DrawOpts {
  /** Idea text and title, used to choose the motif. */
  text?: string;
  title?: string;
  /** Force a scene and rare layer (for the gallery). */
  scene?: Scene;
  rare?: Rare | null;
  /** Draw the constellation motif in the sky (off by default: plain scenes read better behind text). */
  motif?: boolean;
}

export function illustration(seed: string, topic: Topic, opts: DrawOpts = {}): string {
  const info = sceneInfo(seed, topic, opts.text ?? '', opts.title ?? '');
  const r = rng(seed);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  pick(SCENES[topic] ?? SCENES.Mind); // keep the random sequence the same as before
  const scene = opts.scene ?? info.scene;
  const rare = opts.rare !== undefined ? opts.rare : info.rare;
  const [skyT, skyB, sun, far, mid, near, accent] = pick(PALETTES);
  const id = 'a' + Math.floor(r() * 1e9).toString(36);
  const sunX = 60 + r() * 280;
  const sunY = 70 + r() * 60;
  const sunR = 22 + r() * 26;
  let body = '';
  const sky = `<rect width="400" height="240" fill="url(#${id}s)"/>`;

  const r2 = rng(seed + '#layers');
  // Night rares hide the sun; the motif sits in the half of the sky away from it.
  const nightRare = rare === 'aurora' || rare === 'comet' || rare === 'lanterns';
  const sunEl = nightRare && scene !== 'orbit'
    ? `<circle cx="${f(sunX)}" cy="${f(sunY)}" r="${f(sunR * 0.55)}" fill="#fff3df" opacity=".9"/>`
    : `<circle class="a-sn" cx="${f(sunX)}" cy="${f(sunY)}" r="${f(sunR * 1.9)}" fill="${sun}" opacity=".18"/><circle cx="${f(sunX)}" cy="${f(sunY)}" r="${f(sunR)}" fill="${sun}"/>`;
  const k = 1.5 + r2() * 0.4;
  const mx = sunX < 200 ? 230 + r2() * (150 - 40 * k) : 20 + r2() * (150 - 40 * k);
  const my = 14 + r2() * 20;
  const rareLayer = rare ? rareSvg(rare, scene, r2, id, sun, accent) : '';
  const motifLayer = opts.motif ? motifSvg(info.motif, mx, my, k, r2) : '';
  const cloudC = nightRare ? '#7d7f96' : '#fff3df';

  switch (scene) {
    case 'hills':
      body = sky + rareLayer + sunEl + clouds(r, 3, cloudC) + motifLayer +
        `<path d="${ridge(r, 150, 30, 3)}" fill="${far}"/>` +
        `<path d="${ridge(r, 175, 26, 3)}" fill="${mid}"/>` +
        trees(r, 5, 178, near, 0.8) +
        `<path d="${ridge(r, 205, 18, 2)}" fill="${near}"/>`;
      break;
    case 'forest':
      body = sky + rareLayer + sunEl + motifLayer +
        `<path d="${ridge(r, 160, 20, 3)}" fill="${far}"/>` + trees(r, 14, 165, mid, 1) +
        `<path d="${ridge(r, 190, 12, 2)}" fill="${mid}"/>` + trees(r, 9, 200, near, 1.6) +
        `<path d="${ridge(r, 220, 8, 2)}" fill="${near}"/>`;
      break;
    case 'sea': {
      let waves = '';
      for (let i = 0; i < 5; i++) {
        const y = 150 + i * 20;
        const c = [far, mid, mid, near, near][i];
        let d = `M0 ${y}`;
        for (let x = 0; x <= 400; x += 50) d += ` q12.5 ${f(-6 - r() * 6)} 25 0 t25 0`;
        waves += `<path class="a-wv" style="animation-delay:-${i * 0.8}s" d="${d} L400 240 L0 240Z" fill="${c}" opacity="${0.75 + i * 0.05}"/>`;
      }
      const reflection = `<rect x="${f(sunX - sunR)}" y="150" width="${f(sunR * 2)}" height="4" fill="${sun}" opacity=".6"/><rect x="${f(sunX - sunR * 0.6)}" y="162" width="${f(sunR * 1.2)}" height="3" fill="${sun}" opacity=".5"/>`;
      const boat = r() > 0.4 ? `<g transform="translate(${f(40 + r() * 300)} 150)"><path d="M-14 0 L14 0 L9 6 L-9 6Z" fill="${near}"/><path d="M0 0 L0 -22 L12 -2Z" fill="#fff3df"/></g>` : '';
      body = sky + rareLayer + sunEl + clouds(r, 2, cloudC) + motifLayer + `<rect y="148" width="400" height="92" fill="${far}"/>` + reflection + boat + waves;
      break;
    }
    case 'peaks': {
      const a = peaks(r, 185, 110, 3);
      const b = peaks(r, 210, 70, 4);
      body = sky + rareLayer + sunEl + clouds(r, 3, cloudC) + motifLayer + `<path d="${a.body}" fill="${far}"/>` + a.snow + `<path d="${b.body}" fill="${mid}"/>` + `<path d="${ridge(r, 222, 10, 2)}" fill="${near}"/>`;
      break;
    }
    case 'orbit': {
      let stars = '';
      for (let i = 0; i < 40; i++) stars += `<circle${i % 3 ? '' : ` class="a-tw" style="animation-delay:-${f(r2() * 4)}s"`} cx="${f(r() * 400)}" cy="${f(r() * 240)}" r="${f(0.4 + r() * 1.2)}" fill="#fff6e8" opacity="${f(0.4 + r() * 0.6)}"/>`;
      const px = 120 + r() * 160;
      const py = 100 + r() * 40;
      const pr = 40 + r() * 25;
      body = `<rect width="400" height="240" fill="${near}"/><rect width="400" height="240" fill="url(#${id}s)" opacity=".45"/>` + stars + rareLayer + motifLayer +
        `<circle cx="${f(px)}" cy="${f(py)}" r="${f(pr)}" fill="url(#${id}p)"/>` +
        `<ellipse cx="${f(px)}" cy="${f(py)}" rx="${f(pr * 1.9)}" ry="${f(pr * 0.38)}" fill="none" stroke="${sun}" stroke-width="5" opacity=".85" transform="rotate(-16 ${f(px)} ${f(py)})"/>` +
        `<circle cx="${f(px + pr * 2.4)}" cy="${f(py - pr)}" r="${f(pr * 0.18)}" fill="${accent}"/>` +
        `<path d="${ridge(r, 220, 14, 3)}" fill="${mid}"/>`;
      break;
    }
    case 'dunes':
      body = sky + rareLayer + sunEl + motifLayer +
        `<path d="${ridge(r, 165, 40, 2)}" fill="${far}"/>` +
        `<path d="${ridge(r, 190, 34, 2)}" fill="${mid}"/>` +
        (r() > 0.5 ? `<g transform="translate(${f(60 + r() * 260)} 150)" fill="${near}"><rect x="-18" y="-40" width="9" height="40"/><rect x="9" y="-40" width="9" height="40"/><path d="M-22 -40 L22 -40 L22 -48 L-22 -48Z"/></g>` : '') +
        `<path d="${ridge(r, 214, 20, 2)}" fill="${near}"/>`;
      break;
    case 'columns': {
      let cols = '';
      const n = 4 + Math.floor(r() * 3);
      const gap = 300 / n;
      for (let i = 0; i < n; i++) {
        const x = 50 + i * gap + gap / 2;
        const broken = r() > 0.75;
        const top = broken ? 110 + r() * 30 : 92;
        cols += `<rect x="${f(x - 9)}" y="${f(top)}" width="18" height="${f(196 - top)}" fill="#efe2c8"/><rect x="${f(x - 4)}" y="${f(top)}" width="3" height="${f(196 - top)}" fill="#d6c6a6"/>${broken ? '' : `<rect x="${f(x - 13)}" y="86" width="26" height="7" fill="#efe2c8"/>`}`;
      }
      body = sky + rareLayer + sunEl + clouds(r, 2, cloudC) + motifLayer + `<path d="${ridge(r, 175, 20, 2)}" fill="${far}"/>` +
        `<path d="M40 86 L360 86 L360 78 L200 52 L40 78Z" fill="#efe2c8" opacity="${r() > 0.5 ? 1 : 0}"/>` + cols +
        `<rect x="30" y="194" width="340" height="10" fill="#d6c6a6"/><path d="${ridge(r, 212, 8, 2)}" fill="${near}"/>`;
      break;
    }
  }

  return `<svg viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<defs>
<linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${skyT}"/><stop offset="1" stop-color="${skyB}"/></linearGradient>
<radialGradient id="${id}p" cx=".35" cy=".35"><stop offset="0" stop-color="${sun}"/><stop offset="1" stop-color="${accent}"/></radialGradient>
<linearGradient id="${id}a" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7ff0c0" stop-opacity="0"/><stop offset=".5" stop-color="#7ff0c0"/><stop offset="1" stop-color="#9a7fe0" stop-opacity="0"/></linearGradient>
<linearGradient id="${id}c" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#fff6e8"/><stop offset="1" stop-color="#fff6e8" stop-opacity="0"/></linearGradient>
<radialGradient id="${id}n"><stop offset="0" stop-color="${accent}" stop-opacity=".9"/><stop offset=".6" stop-color="#9a7fe0" stop-opacity=".35"/><stop offset="1" stop-color="#9a7fe0" stop-opacity="0"/></radialGradient>
</defs>${body}</svg>`;
}

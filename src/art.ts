/**
 * Generated poster-style illustrations for idea cards. Every idea gets its own
 * scene, seeded by its id (same idea → same picture), with a scene family and
 * palette chosen by topic. Pure SVG, made on device: no image files, no network.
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

type Scene = 'hills' | 'sea' | 'peaks' | 'orbit' | 'dunes' | 'columns' | 'forest';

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
  let s = '';
  for (let i = 0; i < n; i++) {
    const x = r() * 400;
    const y = 20 + r() * 70;
    const w = 40 + r() * 70;
    s += `<g fill="${color}" opacity="${f(0.55 + r() * 0.35)}"><ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(w / 2)}" ry="${f(w / 7)}"/><ellipse cx="${f(x - w / 6)}" cy="${f(y - w / 10)}" rx="${f(w / 4)}" ry="${f(w / 7)}"/><ellipse cx="${f(x + w / 7)}" cy="${f(y - w / 12)}" rx="${f(w / 5)}" ry="${f(w / 8)}"/></g>`;
  }
  return s;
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

export function illustration(seed: string, topic: Topic): string {
  const r = rng(seed);
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)];
  const scene = pick(SCENES[topic] ?? SCENES.Mind);
  const [skyT, skyB, sun, far, mid, near, accent] = pick(PALETTES);
  const id = 'a' + Math.floor(r() * 1e9).toString(36);
  const sunX = 60 + r() * 280;
  const sunY = 70 + r() * 60;
  const sunR = 22 + r() * 26;
  let body = '';

  const sky = `<rect width="400" height="240" fill="url(#${id}s)"/>`;
  const sunEl = `<circle cx="${f(sunX)}" cy="${f(sunY)}" r="${f(sunR * 1.9)}" fill="${sun}" opacity=".18"/><circle cx="${f(sunX)}" cy="${f(sunY)}" r="${f(sunR)}" fill="${sun}"/>`;

  switch (scene) {
    case 'hills':
      body = sky + sunEl + clouds(r, 3, '#fff3df') +
        `<path d="${ridge(r, 150, 30, 3)}" fill="${far}"/>` +
        `<path d="${ridge(r, 175, 26, 3)}" fill="${mid}"/>` +
        trees(r, 5, 178, near, 0.8) +
        `<path d="${ridge(r, 205, 18, 2)}" fill="${near}"/>`;
      break;
    case 'forest':
      body = sky + sunEl +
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
        waves += `<path d="${d} L400 240 L0 240Z" fill="${c}" opacity="${0.75 + i * 0.05}"/>`;
      }
      const reflection = `<rect x="${f(sunX - sunR)}" y="150" width="${f(sunR * 2)}" height="4" fill="${sun}" opacity=".6"/><rect x="${f(sunX - sunR * 0.6)}" y="162" width="${f(sunR * 1.2)}" height="3" fill="${sun}" opacity=".5"/>`;
      const boat = r() > 0.4 ? `<g transform="translate(${f(40 + r() * 300)} 150)"><path d="M-14 0 L14 0 L9 6 L-9 6Z" fill="${near}"/><path d="M0 0 L0 -22 L12 -2Z" fill="#fff3df"/></g>` : '';
      body = sky + sunEl + clouds(r, 2, '#fff3df') + `<rect y="148" width="400" height="92" fill="${far}"/>` + reflection + boat + waves;
      break;
    }
    case 'peaks': {
      const a = peaks(r, 185, 110, 3);
      const b = peaks(r, 210, 70, 4);
      body = sky + sunEl + clouds(r, 3, '#fff3df') + `<path d="${a.body}" fill="${far}"/>` + a.snow + `<path d="${b.body}" fill="${mid}"/>` + `<path d="${ridge(r, 222, 10, 2)}" fill="${near}"/>`;
      break;
    }
    case 'orbit': {
      let stars = '';
      for (let i = 0; i < 40; i++) stars += `<circle cx="${f(r() * 400)}" cy="${f(r() * 240)}" r="${f(0.4 + r() * 1.2)}" fill="#fff6e8" opacity="${f(0.4 + r() * 0.6)}"/>`;
      const px = 120 + r() * 160;
      const py = 100 + r() * 40;
      const pr = 40 + r() * 25;
      body = `<rect width="400" height="240" fill="${near}"/><rect width="400" height="240" fill="url(#${id}s)" opacity=".45"/>` + stars +
        `<circle cx="${f(px)}" cy="${f(py)}" r="${f(pr)}" fill="url(#${id}p)"/>` +
        `<ellipse cx="${f(px)}" cy="${f(py)}" rx="${f(pr * 1.9)}" ry="${f(pr * 0.38)}" fill="none" stroke="${sun}" stroke-width="5" opacity=".85" transform="rotate(-16 ${f(px)} ${f(py)})"/>` +
        `<circle cx="${f(px + pr * 2.4)}" cy="${f(py - pr)}" r="${f(pr * 0.18)}" fill="${accent}"/>` +
        `<path d="${ridge(r, 220, 14, 3)}" fill="${mid}"/>`;
      break;
    }
    case 'dunes':
      body = sky + sunEl +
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
      body = sky + sunEl + clouds(r, 2, '#fff3df') + `<path d="${ridge(r, 175, 20, 2)}" fill="${far}"/>` +
        `<path d="M40 86 L360 86 L360 78 L200 52 L40 78Z" fill="#efe2c8" opacity="${r() > 0.5 ? 1 : 0}"/>` + cols +
        `<rect x="30" y="194" width="340" height="10" fill="#d6c6a6"/><path d="${ridge(r, 212, 8, 2)}" fill="${near}"/>`;
      break;
    }
  }

  return `<svg viewBox="0 0 400 240" preserveAspectRatio="xMidYMid slice" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
<defs>
<linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${skyT}"/><stop offset="1" stop-color="${skyB}"/></linearGradient>
<radialGradient id="${id}p" cx=".35" cy=".35"><stop offset="0" stop-color="${sun}"/><stop offset="1" stop-color="${accent}"/></radialGradient>
<filter id="${id}g"><feTurbulence type="fractalNoise" baseFrequency=".9" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 .5 0"/></filter>
</defs>${body}<rect width="400" height="240" filter="url(#${id}g)" opacity=".22"/></svg>`;
}

// Draws the logo options sheet. Each logo is a 512×512 SVG.
const fs = require('fs');
const C = { ink: '#17130f', ink2: '#221c16', cream: '#f6efe3', coral: '#ff7a59', gold: '#ffc861', mint: '#8fe3c0', violet: '#7c5cff', pink: '#ff5c8a', teal: '#123b3a', night: '#131a33' };
const sq = (fill, inner) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><defs>
<linearGradient id="sun" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.gold}"/><stop offset="1" stop-color="${C.coral}"/></linearGradient>
<linearGradient id="dusk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2b2350"/><stop offset=".6" stop-color="#7a3b55"/><stop offset="1" stop-color="#ff7a59"/></linearGradient>
<linearGradient id="vp" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${C.violet}"/><stop offset="1" stop-color="${C.pink}"/></linearGradient>
<linearGradient id="sea" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#1d5b57"/><stop offset="1" stop-color="#0c2423"/></linearGradient>
<radialGradient id="glow" cx=".5" cy=".42" r=".5"><stop offset="0" stop-color="${C.gold}" stop-opacity=".55"/><stop offset="1" stop-color="${C.gold}" stop-opacity="0"/></radialGradient>
<clipPath id="sq"><rect width="512" height="512" rx="112"/></clipPath></defs><g clip-path="url(#sq)"><rect width="512" height="512" fill="${fill}"/>${inner}</g></svg>`;
const bookL = (y = 0, s = 1) => `M256 ${340 + y} C${256 - 46 * s} ${308 + y} ${256 - 106 * s} ${302 + y} ${256 - 152 * s} ${316 + y} L${256 - 152 * s} ${196 + y} C${256 - 106 * s} ${182 + y} ${256 - 46 * s} ${188 + y} 256 ${220 + y} Z`;
const bookR = (y = 0, s = 1) => `M256 ${340 + y} C${256 + 46 * s} ${308 + y} ${256 + 106 * s} ${302 + y} ${256 + 152 * s} ${316 + y} L${256 + 152 * s} ${196 + y} C${256 + 106 * s} ${182 + y} ${256 + 46 * s} ${188 + y} 256 ${220 + y} Z`;
const spark = (x, y, r, fill) => `<path d="M${x} ${y - r} C${x + r * 0.14} ${y - r * 0.14} ${x + r * 0.14} ${y - r * 0.14} ${x + r} ${y} C${x + r * 0.14} ${y + r * 0.14} ${x + r * 0.14} ${y + r * 0.14} ${x} ${y + r} C${x - r * 0.14} ${y + r * 0.14} ${x - r * 0.14} ${y + r * 0.14} ${x - r} ${y} C${x - r * 0.14} ${y - r * 0.14} ${x - r * 0.14} ${y - r * 0.14} ${x} ${y - r} Z" fill="${fill}"/>`;

const logos = [
  ['Bright Book', 'A light bulb whose glass is an open book', sq(C.ink, `<circle cx="256" cy="220" r="190" fill="url(#glow)"/>
    <path d="M256 84a132 132 0 0 0-78 238c14 11 22 26 22 42v14h112v-14c0-16 8-31 22-42A132 132 0 0 0 256 84z" fill="${C.gold}"/>
    <path d="M256 296c-20-16-48-22-78-18v-86c30-4 58 2 78 18 20-16 48-22 78-18v86c-30-4-58 2-78 18z" fill="${C.ink}"/>
    <rect x="200" y="392" width="112" height="22" rx="11" fill="${C.cream}"/><rect x="216" y="424" width="80" height="20" rx="10" fill="${C.cream}" opacity=".7"/>`)],
  ['Sunrise Read', 'An open book as the horizon, the sun rising behind it', sq('url(#dusk)', `<circle cx="256" cy="246" r="96" fill="${C.gold}"/>
    ${[...Array(7)].map((_, i) => { const a = Math.PI * (0.1 + i * 0.8 / 6) ; return `<rect x="250" y="94" width="12" height="40" rx="6" fill="${C.gold}" opacity=".8" transform="rotate(${(a * 180) / Math.PI - 90} 256 246)"/>`; }).join('')}
    <path d="${bookL(10)}" fill="${C.cream}"/><path d="${bookR(10)}" fill="#e9dfcf"/>`)],
  ['Reel Stack', 'Three cards stacked like a swipe feed', sq('url(#vp)', `<rect x="150" y="86" width="212" height="120" rx="26" fill="#fff" opacity=".35"/>
    <rect x="128" y="132" width="256" height="150" rx="30" fill="#fff" opacity=".6"/>
    <rect x="104" y="190" width="304" height="236" rx="36" fill="#fff"/>
    <rect x="140" y="236" width="170" height="24" rx="12" fill="${C.violet}"/><rect x="140" y="280" width="220" height="16" rx="8" fill="#d9d2f2"/><rect x="140" y="310" width="190" height="16" rx="8" fill="#d9d2f2"/><rect x="140" y="340" width="130" height="16" rx="8" fill="#d9d2f2"/>`)],
  ['Spark Mark', 'A bookmark ribbon with a sparkle cut into it', sq(C.ink, `<path d="M156 76h200a16 16 0 0 1 16 16v342l-116-74-116 74V92a16 16 0 0 1 16-16z" fill="url(#sun)"/>
    ${spark(256, 210, 74, C.ink)}`)],
  ['Bold R', 'A bold R for Reed, simple and easy to spot', sq(C.coral, `<path d="M150 96h120c64 0 104 36 104 92 0 42-22 72-60 86l70 142h-84l-60-130h-14v130h-76z" fill="${C.cream}"/>
    <path d="M226 160h38c26 0 40 12 40 32s-14 32-40 32h-38z" fill="${C.coral}"/>
    <path d="M150 96h-0v0" fill="none"/>`)],
  ['Sprout Book', 'Ideas growing out of an open book', sq(C.teal, `<path d="${bookL(30)}" fill="${C.cream}"/><path d="${bookR(30)}" fill="#e6dccb"/>
    <path d="M256 250V150" stroke="${C.mint}" stroke-width="16" stroke-linecap="round"/>
    <path d="M256 178c-8-46-46-70-96-66 4 50 40 78 96 66z" fill="${C.mint}"/><path d="M256 150c10-46 50-68 100-62-6 50-44 76-100 62z" fill="#b8f0d6"/>`)],
  ['Endless Pages', 'An infinity loop drawn as two turning pages', sq(C.night, `<path d="M256 256c-40-52-80-84-124-84-48 0-80 36-80 84s32 84 80 84c44 0 84-32 124-84zm0 0c40 52 80 84 124 84 48 0 80-36 80-84s-32-84-80-84c-44 0-84 32-124 84z" fill="none" stroke="url(#sun)" stroke-width="44" stroke-linejoin="round"/>
    ${spark(392, 128, 26, C.cream)}`)],
  ['Night Reader', 'A crescent moon with a star, for late-night reading', sq(C.night, `<circle cx="300" cy="140" r="210" fill="${C.violet}" opacity=".12"/>
    <path d="M300 96a170 170 0 1 0 116 270A140 140 0 0 1 300 96z" fill="${C.cream}"/>
    ${spark(350, 170, 46, C.gold)}${spark(410, 250, 20, C.gold)}`)],
  ['Lantern', 'A small glowing lantern, a light for focus', sq(C.ink, `<circle cx="256" cy="282" r="200" fill="url(#glow)"/>
    <path d="M216 96a40 40 0 0 1 80 0" fill="none" stroke="${C.cream}" stroke-width="16" stroke-linecap="round"/>
    <rect x="186" y="110" width="140" height="34" rx="14" fill="${C.cream}"/>
    <path d="M190 150h132c16 60 16 160 0 220H190c-16-60-16-160 0-220z" fill="url(#sun)"/>
    <path d="M256 210c24 30 30 56 0 96-30-40-24-66 0-96z" fill="${C.cream}"/>
    <rect x="176" y="372" width="160" height="34" rx="14" fill="${C.cream}"/>`)],
  ['Swipe Up', 'A phone screen with lines of text and an up arrow', sq('url(#sun)', `<rect x="146" y="64" width="220" height="384" rx="44" fill="${C.ink}"/>
    <rect x="182" y="232" width="148" height="20" rx="10" fill="${C.cream}"/><rect x="182" y="266" width="120" height="14" rx="7" fill="${C.cream}" opacity=".6"/><rect x="182" y="292" width="136" height="14" rx="7" fill="${C.cream}" opacity=".6"/>
    <path d="M216 170l40-44 40 44" fill="none" stroke="${C.gold}" stroke-width="20" stroke-linecap="round" stroke-linejoin="round"/>
    <rect x="226" y="410" width="60" height="10" rx="5" fill="${C.cream}" opacity=".5"/>`)],
  ['Quote Glow', 'Two quote marks, the shape of a key idea', sq(C.ink2, `<circle cx="256" cy="256" r="190" fill="url(#glow)"/>
    <path d="M132 330c0-90 40-150 110-176l14 34c-36 18-56 46-58 80 34 2 56 24 56 58 0 34-26 58-60 58-38 0-62-22-62-54zm150 0c0-90 40-150 110-176l14 34c-36 18-56 46-58 80 34 2 56 24 56 58 0 34-26 58-60 58-38 0-62-22-62-54z" fill="url(#sun)"/>`)],
  ['Focus Eye', 'An eye with a glowing pupil, for focus', sq(C.cream, `<path d="M60 256c56-84 120-126 196-126s140 42 196 126c-56 84-120 126-196 126S116 340 60 256z" fill="${C.ink}"/>
    <circle cx="256" cy="256" r="76" fill="url(#sun)"/><circle cx="256" cy="256" r="30" fill="${C.ink}"/><circle cx="280" cy="232" r="12" fill="${C.cream}"/>`)],
  ['Little Peak', 'A card with a mountain and sun, like the pictures in the app', sq(C.ink, `<rect x="86" y="96" width="340" height="320" rx="44" fill="url(#dusk)"/>
    <circle cx="322" cy="196" r="44" fill="${C.gold}"/>
    <path d="M86 340l92-110 60 66 54-58 134 126v8a44 44 0 0 1-44 44H130a44 44 0 0 1-44-44z" fill="${C.ink2}"/>
    <path d="M86 372l120-90 80 70 140-60v64a44 44 0 0 1-44 44H130a44 44 0 0 1-44-44z" fill="#0d0b09"/>`)],
  ['Ink Drop', 'A drop of ink with a sparkle, a thought taking shape', sq(C.violet, `<path d="M256 72c70 92 130 168 130 236a130 130 0 0 1-260 0c0-68 60-144 130-236z" fill="${C.cream}"/>
    ${spark(256, 300, 70, C.violet)}`)],
  ['Lowercase r', 'A friendly lowercase r with a glowing dot', sq(C.ink, `<path d="M176 410V196h70v34c20-28 50-42 90-42v76c-52 0-90 18-90 72v74z" fill="${C.cream}"/>
    <circle cx="356" cy="372" r="40" fill="url(#sun)"/>`)],
  ['Open Door', 'A book opening like a door with light pouring out', sq(C.night, `<path d="M156 90h200v332H156z" fill="url(#sun)"/>
    <path d="M156 90l120 40v332l-120-40z" fill="${C.cream}"/><circle cx="250" cy="280" r="10" fill="${C.night}"/>
    <path d="M356 90l80-20M356 256h90M356 422l80 20" stroke="${C.gold}" stroke-width="12" stroke-linecap="round" opacity=".7"/>`)],
];

for (const [name, , svg] of logos) fs.writeFileSync(`${String(logos.findIndex((l) => l[0] === name) + 1).padStart(2, '0')}-${name.toLowerCase().replace(/\s+/g, '-')}.svg`, svg);
const cell = (svg, i, name, desc) => `<figure><div class="big">${svg}</div><div class="small">${svg}${svg}</div><figcaption><b>${i + 1}. ${name}</b><span>${desc}</span></figcaption></figure>`;
fs.writeFileSync('sheet.html', `<!doctype html><meta charset="utf-8"><style>
body{margin:0;padding:36px;background:#0f0c09;color:#f6efe3;font:15px/1.35 system-ui,sans-serif}
h1{margin:0 0 6px;font-size:28px}p{margin:0 0 26px;color:#b9b1a4}
.grid{display:grid;grid-template-columns:repeat(4,1fr);gap:28px}
figure{margin:0;background:#1b1612;border-radius:22px;padding:18px}
.big svg{width:100%;height:auto;display:block;filter:drop-shadow(0 6px 16px rgba(0,0,0,.4))}
.small{display:flex;gap:12px;align-items:center;margin-top:12px}.small svg{width:48px;height:48px}.small svg+svg{width:28px;height:28px}
figcaption{margin-top:10px}figcaption b{display:block;font-size:17px}figcaption span{color:#b9b1a4;font-size:13px}
</style><h1>App icon options</h1><p>Each shown large, then at home-screen size (48 px) and tab size (28 px).</p><div class="grid">${logos.map((l, i) => cell(l[2], i, l[0], l[1])).join('')}</div>`);
console.log(logos.length, 'logos');

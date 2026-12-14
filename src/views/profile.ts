import { aiStatus, connectAi, disconnectAi, getAi, runAi } from '../ai';
import * as db from '../db';
import { GALLERY_KEYS, illustration, sceneName, type Rare, type Scene } from '../art';
import { TOPICS } from '../topics';
import type { Activity, Settings } from '../types';
import { confirmSheet, download, h, icon, sheet, toast } from '../ui';
import { pageHeader } from './feed';
import { BADGES, game, levelOf, streakNow } from '../rewards';

let installPrompt: (Event & { prompt: () => Promise<void> }) | null = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e as typeof installPrompt;
});

type Period = 'today' | '7' | '30' | 'all';

function inPeriod(a: Activity, p: Period): boolean {
  if (p === 'all') return true;
  const days = p === 'today' ? 1 : Number(p);
  const from = new Date();
  from.setDate(from.getDate() - (days - 1));
  return a.day >= db.today(from);
}

/** Radar chart: one axis per topic, radius = ideas read in that topic relative to the busiest topic. */
function radar(values: number[]): SVGSVGElement {
  const n = TOPICS.length;
  const cx = 160;
  const cy = 150;
  const R = 105;
  const pt = (k: number, r: number) => {
    const a = -Math.PI / 2 + (k * 2 * Math.PI) / n;
    return [cx + r * Math.cos(a), cy + r * Math.sin(a)];
  };
  const poly = (r: (k: number) => number) => Array.from({ length: n }, (_, k) => pt(k, r(k)).map((x) => x.toFixed(1)).join(',')).join(' ');
  const max = Math.max(...values);
  let svg = `<svg viewBox="-70 0 460 300" class="radar" role="img" aria-label="Learning map: ideas read per topic">`;
  svg += `<polygon points="${poly(() => R)}" class="r-bg"/>`;
  for (const f of [0.33, 0.66]) svg += `<polygon points="${poly(() => R * f)}" class="r-ring"/>`;
  for (let k = 0; k < n; k++) {
    const [x, y] = pt(k, R);
    svg += `<line x1="${cx}" y1="${cy}" x2="${x.toFixed(1)}" y2="${y.toFixed(1)}" class="r-spoke"/><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="2.5" class="r-node"/>`;
    const [lx, ly] = pt(k, R + 20);
    const anchor = Math.abs(lx - cx) < 8 ? 'middle' : lx > cx ? 'start' : 'end';
    svg += `<text x="${lx.toFixed(1)}" y="${(ly + 4).toFixed(1)}" text-anchor="${anchor}" class="r-label">${TOPICS[k]}</text>`;
  }
  if (max > 0) {
    svg += `<polygon points="${poly((k) => R * Math.max(0.06, values[k] / max))}" class="r-data"/>`;
    for (let k = 0; k < n; k++) {
      if (!values[k]) continue;
      const [x, y] = pt(k, R * Math.max(0.06, values[k] / max));
      svg += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4" class="r-dot"/>`;
    }
  }
  svg += `<circle cx="${cx}" cy="${cy}" r="9" class="r-center"/><circle cx="${cx}" cy="${cy}" r="3.5" class="r-core"/></svg>`;
  const wrap = document.createElement('div');
  wrap.innerHTML = svg;
  return wrap.firstElementChild as SVGSVGElement;
}

/** Settings block for smarter cards with the reader's own Gemini key. */
function aiSection(): HTMLElement {
  const box = h('div', { class: 'ai-set' });
  const render = async () => {
    const cfg = await getAi();
    const st = aiStatus();
    box.replaceChildren(
      h('h3', {}, '✨ Smarter cards with Gemini'),
      h(
        'p',
        { class: 'muted small' },
        'Gemini reads each chapter and gives every card a clear headline, a plain-language explanation and a takeaway, and keeps meaningless chunks out of Reed. ',
        h('b', {}, 'Chapter text is sent to Google’s Gemini API'),
        ' using your own key, which is stored only in this browser and is not included in backups.',
      ),
    );
    if (!cfg) {
      const input = h('input', { type: 'password', placeholder: 'Paste your Gemini API key', autocomplete: 'off', spellcheck: 'false', class: 'ai-key' }) as HTMLInputElement;
      const btn = h('button', { class: 'pillbtn solid' }, 'Connect') as HTMLButtonElement;
      btn.onclick = async () => {
        btn.disabled = true;
        btn.textContent = 'Checking…';
        try {
          const c = await connectAi(input.value);
          toast(`Connected · ${c.model}`);
          void runAi();
          await render();
        } catch (e) {
          toast((e as Error).message, 4000);
          btn.disabled = false;
          btn.textContent = 'Connect';
        }
      };
      box.append(h('div', { class: 'row' }, input, btn), h('p', { class: 'muted small' }, 'Get a free key at aistudio.google.com → Get API key.'));
      return;
    }
    const line = cfg.error
      ? `⚠️ ${cfg.error}`
      : st.running
        ? `Upgrading cards… ${st.done}/${st.total}${st.lite ? ' · Flash limit reached, using Flash-Lite' : ''}`
        : `Connected · ${cfg.model ?? 'Gemini'} · ${st.total && st.done >= st.total ? 'all cards upgraded' : 'cards upgrade in the background'}`;
    const parts: (Node | null)[] = [
      h('p', { class: `small${cfg.error ? ' danger-text' : ''}` }, line),
      st.running && st.note ? h('p', { class: 'muted small' }, st.note) : null,
      !st.running && st.error && !cfg.error ? h('p', { class: 'small danger-text' }, `⚠️ ${st.error}`) : null,
      st.running ? h('p', { class: 'muted small' }, 'No need to wait here: cards you’re about to see in Reed are upgraded first, and the rest continues whenever Reed is open.') : null,
      h(
        'div',
        { class: 'row wrap' },
        h('button', { class: 'pillbtn', onclick: () => { void runAi(); toast('Checking for cards to upgrade'); } }, 'Upgrade now'),
        h('button', { class: 'pillbtn danger', onclick: async () => { await disconnectAi(); toast('Key removed'); await render(); } }, 'Remove key'),
      ),
    ];
    box.append(...parts.filter((p): p is Node => !!p));
  };
  const onProgress = () => (box.isConnected ? render() : window.removeEventListener('ai-progress', onProgress));
  window.addEventListener('ai-progress', onProgress);
  void render();
  return box;
}

function openSettings(settings: Settings, rerender: () => void): void {
  const save = async (patch: Partial<Settings>) => {
    Object.assign(settings, patch);
    await db.setSettings(settings);
    toast('Saved');
  };
  const goal = h(
    'select',
    { onchange: (e: Event) => save({ dailyGoal: Number((e.target as HTMLSelectElement).value) }) },
    ...[5, 10, 15, 20, 30, 50].map((n) => h('option', { value: String(n), selected: n === settings.dailyGoal }, `${n} a day`)),
  );
  const size = h('input', { type: 'range', min: '0.85', max: '1.3', step: '0.05', value: String(settings.fontScale), onchange: (e: Event) => save({ fontScale: Number((e.target as HTMLInputElement).value) }) });
  const density = h(
    'select',
    { onchange: (e: Event) => save({ ideasPerChapter: (e.target as HTMLSelectElement).value as Settings['ideasPerChapter'] }) },
    ...(['fewer', 'normal', 'more'] as const).map((v) => h('option', { value: v, selected: v === settings.ideasPerChapter }, v[0].toUpperCase() + v.slice(1))),
  );
  const storage = h('small', { class: 'muted' }, '…');
  navigator.storage?.estimate?.().then(async (e) => {
    const persisted = await navigator.storage.persisted?.();
    storage.textContent = `${((e.usage ?? 0) / 1048576).toFixed(1)} MB used${persisted ? ' · protected from cleanup' : ''}`;
  });
  const restore = () => {
    const input = h('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
    input.addEventListener('change', async () => {
      const f = input.files?.[0];
      input.remove();
      if (!f) return;
      try {
        await db.importBackup(JSON.parse(await f.text()));
        toast('Backup restored');
        close();
        rerender();
      } catch (e) {
        toast(`Could not restore: ${(e as Error).message}`, 4000);
      }
    });
    document.body.append(input);
    input.click();
  };

  const close = sheet(
    'Settings',
    h(
      'div',
      { class: 'settings' },
      h('label', { class: 'set' }, h('span', {}, 'Daily goal'), goal),
      h('label', { class: 'set' }, h('span', {}, 'Card text size'), size),
      h('label', { class: 'set' }, h('span', {}, 'Ideas per chapter', h('small', { class: 'muted block' }, 'For books you add next')), density),
      aiSection(),
      h('h3', {}, 'Your data'),
      h('p', { class: 'muted small' }, '🔒 Books, ideas and stashes are stored only in this browser. Without a Gemini key, nothing is uploaded.'),
      storage,
      h(
        'div',
        { class: 'row wrap' },
        installPrompt ? h('button', { class: 'pillbtn solid', onclick: async () => { await installPrompt?.prompt(); installPrompt = null; } }, icon('download'), ' Install app') : null,
        h('button', {
          class: 'pillbtn',
          onclick: async () => {
            const ok = await navigator.storage?.persist?.();
            toast(ok ? 'Storage protected from automatic cleanup' : 'The browser declined. Installing the app helps keep data safe.');
          },
        }, 'Protect storage'),
        h('button', { class: 'pillbtn', onclick: async () => download(`reed-backup-${db.today()}.json`, JSON.stringify(await db.exportBackup()), 'application/json') }, icon('download'), ' Backup'),
        h('button', { class: 'pillbtn', onclick: restore }, icon('upload'), ' Restore'),
        h('button', {
          class: 'pillbtn danger',
          onclick: async () => {
            if (!(await confirmSheet('Erase everything?', 'All books, ideas, stashes and progress will be deleted from this device.', 'Erase'))) return;
            await db.wipeAll();
            location.hash = '#/today';
            location.reload();
          },
        }, icon('trash'), ' Erase all'),
      ),
      h('p', { class: 'muted small' }, 'Backups hold stashes, likes, review schedule, your own ideas and settings, not the ebook files. Re-add the same books before restoring.'),
    ),
    { tall: true },
  );
}

export async function renderProfile(root: HTMLElement): Promise<() => void> {
  const [log, books, ideas, progress, saves, settings] = await Promise.all([db.activityLog(), db.listBooks(), db.allIdeas(), db.allProgress(), db.allSaves(), db.getSettings()]);
  const rerender = () => window.dispatchEvent(new HashChangeEvent('hashchange'));
  const act = new Map(log.map((a) => [a.day, a.count]));
  let period: Period = 'today';

  const mapBox = h('div', { class: 'radar-box' });
  const statsBox = h('div', { class: 'statbar' });
  const seg = h('div', { class: 'seg', role: 'tablist' });
  const periods: [Period, string][] = [['today', 'Today'], ['7', 'Last 7 days'], ['30', '30 days'], ['all', 'All']];

  const draw = () => {
    const rows = log.filter((a) => inPeriod(a, period));
    const per = TOPICS.map((t) => rows.reduce((n, a) => n + (a.topics?.[t] ?? 0), 0));
    mapBox.replaceChildren(radar(per));
    const sum = (f: (a: Activity) => number) => rows.reduce((n, a) => n + f(a), 0);
    const stat = (ic: string, n: number, label: string) => h('div', { class: 'statcell' }, icon(ic), h('b', {}, String(n)), h('span', {}, label));
    statsBox.replaceChildren(stat('bulb', sum((a) => a.count), 'Ideas read'), stat('book', sum((a) => a.full ?? 0), 'Full reads'), stat('check', sum((a) => a.reviews ?? 0), 'Reviews'));
    seg.querySelectorAll('button').forEach((b) => {
      const on = b.dataset.p === period;
      b.classList.toggle('on', on);
      b.setAttribute('aria-selected', String(on));
    });
  };
  for (const [p, label] of periods) seg.append(h('button', { role: 'tab', 'data-p': p, onclick: () => { period = p; draw(); } }, label));
  draw();

  // 14-day bars
  const days: { key: string; label: string; n: number }[] = [];
  for (let i = 13; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    days.push({ key: db.today(d), label: d.toLocaleDateString(undefined, { weekday: 'narrow' }), n: act.get(db.today(d)) ?? 0 });
  }
  const max = Math.max(settings.dailyGoal, ...days.map((d) => d.n));
  const bars = h(
    'div',
    { class: 'bars', role: 'img', 'aria-label': 'Ideas read in the last 14 days' },
    ...days.map((d) => h('div', { class: 'bar-col', title: `${d.key}: ${d.n}` }, h('i', { style: `height:${Math.max(2, (d.n / max) * 100)}%`, class: d.n >= settings.dailyGoal ? 'met' : d.n ? 'some' : '' }), h('small', {}, d.label))),
  );

  const visible = ideas.filter((i) => !i.hidden).length;
  const read = [...progress.values()].filter((p) => p.seenCount > 0).length;
  const [g, s] = await Promise.all([game(), streakNow()]);
  const lv = levelOf(g.xp);
  const levelCard = h(
    'div',
    { class: 'panel level' },
    h('div', { class: 'lvl-badge' }, h('small', {}, 'LEVEL'), h('b', {}, String(lv.level))),
    h(
      'div',
      { class: 'grow' },
      h('b', {}, `${g.xp.toLocaleString()} XP`),
      h('div', { class: 'bar' }, h('i', { style: `width:${Math.round((lv.into / lv.need) * 100)}%` })),
      h('small', { class: 'muted block' }, `${(lv.need - lv.into).toLocaleString()} XP to level ${lv.level + 1} · best combo x${g.bestCombo}`),
    ),
  );
  const badges = h(
    'div',
    { class: 'badges' },
    ...BADGES.map((b) => {
      const got = g.badges.includes(b.id);
      return h('div', { class: `badge${got ? ' got' : ''}`, title: b.hint }, h('span', { class: 'emo' }, got ? b.emoji : '🔒'), h('b', {}, b.name), h('small', {}, b.hint));
    }),
  );
  const gallery = h(
    'div',
    { class: 'gallery' },
    ...GALLERY_KEYS.map((key) => {
      const [scene, rare] = key.split(':') as [Scene, Rare | undefined];
      if (!g.gallery.includes(key))
        return h(
          'button',
          { class: `gtile locked${rare ? ' rare' : ''}`, 'aria-label': 'Not found yet', onclick: () => toast(rare ? '✦ A rare scene. Keep reading to find it.' : 'Keep reading to find this scene.') },
          h('span', {}, '?'),
        );
      const name = sceneName(scene, rare ?? null);
      return h(
        'button',
        { class: `gtile${rare ? ' rare' : ''}`, 'aria-label': name, title: name, onclick: () => toast(rare ? `✦ ${name}` : name) },
        h('div', { class: 'art', html: illustration(`gallery-${key}`, 'Mind', { scene, rare: rare ?? null, motif: false }) }),
      );
    }),
  );
  const small = (n: number | string, label: string) => h('div', { class: 'mini' }, h('b', {}, String(n)), h('small', {}, label));

  root.append(
    h(
      'div',
      { class: 'page' },
      pageHeader('Profile', h('button', { class: 'roundbtn', 'aria-label': 'Settings', onclick: () => openSettings(settings, rerender) }, icon('gear'))),
      levelCard,
      h('h2', { class: 'big-title' }, 'Learning Map'),
      mapBox,
      seg,
      h('h2', { class: 'big-title' }, 'Stats'),
      statsBox,
      h(
        'div',
        { class: 'panel streak-row' },
        h('div', { class: 'goal-fire big' }, icon('fire', true), h('b', {}, String(s))),
        h('div', { class: 'grow' }, h('b', {}, `${s}-day streak`), h('small', { class: 'muted block' }, `Goal: ${settings.dailyGoal} ideas a day`)),
        h('div', { class: 'freeze', title: 'Streak freezes protect your streak if you miss a day. You earn one every 7 days (max 2).' }, h('span', {}, '🧊'), h('b', {}, `${g.freezes}`), h('small', {}, 'freezes')),
      ),
      h('div', { class: 'panel' }, h('h3', {}, 'Last 14 days'), bars),
      h('h2', { class: 'big-title' }, `Badges ${g.badges.length}/${BADGES.length}`),
      badges,
      h('h2', { class: 'big-title' }, `Gallery ${g.gallery.length}/${GALLERY_KEYS.length}`),
      h('p', { class: 'muted gallery-sub' }, 'Every idea has its own picture. About 1 in 9 is a rare scene ✦ (aurora, comet, rainbow, lanterns). Read to collect them all.'),
      gallery,
      h('div', { class: 'minis' }, small(books.length, 'Books'), small(visible, 'Ideas'), small(saves.length, 'Saved'), small(visible ? `${Math.round((read / visible) * 100)}%` : '0%', 'Explored')),
    ),
  );
  return () => {};
}

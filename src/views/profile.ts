import * as db from '../db';
import { streak } from '../feed';
import { confirmSheet, download, h, icon, toast } from '../ui';
import type { Settings } from '../types';

let installPrompt: (Event & { prompt: () => Promise<void> }) | null = null;
window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  installPrompt = e as typeof installPrompt;
});

export async function renderProfile(root: HTMLElement): Promise<() => void> {
  const [act, books, ideas, progress, saves, settings] = await Promise.all([
    db.activity(),
    db.listBooks(),
    db.allIdeas(),
    db.allProgress(),
    db.allSaves(),
    db.getSettings(),
  ]);
  const todayCount = act.get(db.today()) ?? 0;
  const s = streak(act, db.today);
  const readTotal = [...progress.values()].filter((p) => p.seenCount > 0).length;
  const liked = [...progress.values()].filter((p) => p.liked).length;
  const visibleIdeas = ideas.filter((i) => !i.hidden).length;

  // Goal ring: stroke-dasharray on a circle with r = 52 → circumference 2πr.
  const C = 2 * Math.PI * 52;
  const frac = Math.min(1, todayCount / settings.dailyGoal);
  const ring = h('div', {
    class: 'ring',
    html: `<svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="track"/><circle cx="60" cy="60" r="52" class="fill" stroke-dasharray="${C}" stroke-dashoffset="${C * (1 - frac)}"/></svg><div><b>${todayCount}</b><small>of ${settings.dailyGoal} today</small></div>`,
  });

  // Last 14 days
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
    ...days.map((d) =>
      h('div', { class: 'bar-col', title: `${d.key}: ${d.n}` }, h('i', { style: `height:${(d.n / max) * 100}%`, class: d.n >= settings.dailyGoal ? 'met' : '' }), h('small', {}, d.label)),
    ),
  );

  const stat = (n: number | string, label: string) => h('div', { class: 'stat' }, h('b', {}, String(n)), h('small', {}, label));

  const save = async (patch: Partial<Settings>) => {
    Object.assign(settings, patch);
    await db.setSettings(settings);
    toast('Saved');
  };

  const goal = h(
    'select',
    { onchange: (e: Event) => save({ dailyGoal: Number((e.target as HTMLSelectElement).value) }) },
    ...[5, 10, 15, 20, 30, 50].map((n) => h('option', { value: String(n), selected: n === settings.dailyGoal }, `${n} ideas a day`)),
  );
  const size = h('input', {
    type: 'range',
    min: '0.85',
    max: '1.3',
    step: '0.05',
    value: String(settings.fontScale),
    onchange: (e: Event) => save({ fontScale: Number((e.target as HTMLInputElement).value) }),
  });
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

  const importBackup = () => {
    const input = h('input', { type: 'file', accept: '.json,application/json', style: 'display:none' });
    input.addEventListener('change', async () => {
      const f = input.files?.[0];
      input.remove();
      if (!f) return;
      try {
        await db.importBackup(JSON.parse(await f.text()));
        toast('Backup restored');
        root.replaceChildren();
        renderProfile(root);
      } catch (e) {
        toast(`Could not restore: ${(e as Error).message}`, 4000);
      }
    });
    document.body.append(input);
    input.click();
  };

  root.append(
    h(
      'div',
      { class: 'page' },
      h('header', { class: 'page-head' }, h('h1', {}, 'You')),
      h('section', { class: 'card-panel hero' }, ring, h('div', { class: 'streak' }, icon('fire', true), h('b', {}, String(s)), h('small', {}, `day${s === 1 ? '' : 's'} streak`))),
      h('section', { class: 'card-panel' }, h('h3', {}, 'Last 14 days'), bars),
      h(
        'section',
        { class: 'stats' },
        stat(books.length, 'books'),
        stat(visibleIdeas, 'ideas'),
        stat(readTotal, 'read'),
        stat(saves.length, 'saved'),
        stat(liked, 'liked'),
        stat(visibleIdeas ? `${Math.round((readTotal / visibleIdeas) * 100)}%` : '0%', 'explored'),
      ),
      h(
        'section',
        { class: 'card-panel settings' },
        h('h3', {}, 'Settings'),
        h('label', { class: 'set' }, h('span', {}, 'Daily goal'), goal),
        h('label', { class: 'set' }, h('span', {}, 'Card text size'), size),
        h('label', { class: 'set' }, h('span', {}, 'Ideas per chapter', h('small', { class: 'muted block' }, 'Applies to books you add next')), density),
      ),
      h(
        'section',
        { class: 'card-panel settings' },
        h('h3', {}, 'Data'),
        h('p', { class: 'muted small' }, '🔒 Everything — books, ideas, stashes — is stored only in this browser. Nothing is uploaded.'),
        storage,
        h(
          'div',
          { class: 'row wrap' },
          installPrompt
            ? h('button', { class: 'btn primary', onclick: async () => { await installPrompt?.prompt(); installPrompt = null; } }, icon('download'), ' Install app')
            : null,
          h(
            'button',
            {
              class: 'btn',
              onclick: async () => {
                const ok = await navigator.storage?.persist?.();
                toast(ok ? 'Storage protected from automatic cleanup' : 'The browser declined — install the app to keep data safe');
              },
            },
            'Protect storage',
          ),
          h('button', { class: 'btn', onclick: async () => download(`microlearn-backup-${db.today()}.json`, JSON.stringify(await db.exportBackup()), 'application/json') }, icon('download'), ' Backup'),
          h('button', { class: 'btn', onclick: importBackup }, icon('upload'), ' Restore'),
          h(
            'button',
            {
              class: 'btn danger',
              onclick: async () => {
                if (!(await confirmSheet('Erase everything?', 'All books, ideas, stashes and progress will be deleted from this device.', 'Erase'))) return;
                await db.wipeAll();
                location.hash = '#/feed';
                location.reload();
              },
            },
            icon('trash'),
            ' Erase all',
          ),
        ),
        h('p', { class: 'muted small' }, 'Backups include stashes, likes, review schedule, your own ideas and settings — not the ebook files. Re-add the same books before restoring so saved ideas match.'),
      ),
    ),
  );
  return () => {};
}

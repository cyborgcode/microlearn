import '@fontsource/bricolage-grotesque/latin-800.css';
import '@fontsource/bricolage-grotesque/latin-700.css';
import '@fontsource/nunito/latin-400.css';
import '@fontsource/nunito/latin-600.css';
import '@fontsource/nunito/latin-700.css';
import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { h, icon } from './ui';
import { renderToday } from './views/today';
import { renderExplore } from './views/explore';
import { renderReels } from './views/reels';
import { maintainStreak } from './rewards';
import { upgradeLibrary } from './importer';
import { runAi } from './ai';
import { closeReader } from './card';
import { importMany, renderBook, renderLibrary } from './views/library';
import { renderStash, renderStashes } from './views/stashes';
import { renderProfile } from './views/profile';

type Cleanup = () => void;

const view = h('main', { id: 'view' });
const tab = (href: string, name: string, label: string) => h('a', { href, 'data-tab': href.slice(2) }, icon(name), h('span', {}, label));
const tabbar = h(
  'nav',
  { class: 'tabbar', 'aria-label': 'Main' },
  tab('#/today', 'home', 'Today'),
  tab('#/reed', 'bulb', 'Reed'),
  tab('#/explore', 'compass', 'Explore'),
  tab('#/library', 'shelf', 'Library'),
  tab('#/profile', 'profile', 'Profile'),
);
document.getElementById('app')!.append(view, tabbar);

let cleanup: Cleanup | null = null;
let seq = 0;
let lastHash = location.hash;

async function route(): Promise<void> {
  const my = ++seq;
  const [path, query = ''] = (location.hash.slice(1) || '/today').split('?');
  const parts = path.split('/').filter(Boolean);
  const params = new URLSearchParams(query);
  cleanup?.();
  cleanup = null;
  // Close open sheets when navigating to another screen (not on a same-screen refresh).
  if (location.hash !== lastHash) {
    document.querySelectorAll('.backdrop').forEach((b) => b.remove());
    closeReader();
  }
  lastHash = location.hash;

  const root = h('div', { class: 'view-root' });
  view.replaceChildren(root);
  let section = parts[0] ?? 'today';
  if (section === 'stashes') section = 'library';
  if (section === 'you') section = 'profile';
  if (section === 'feed' || section === 'play' || section === 'reels') section = 'reed'; // old links
  if (section === 'library' && (params.get('tab') === 'stashes' || parts[0] === 'stashes')) params.set('tab', 'stashes');
  document.body.dataset.view = section;
  for (const a of tabbar.querySelectorAll('a')) {
    const t = a.getAttribute('data-tab');
    const active = t === section || (t === 'library' && (section === 'book' || section === 'stash'));
    a.classList.toggle('on', active);
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }

  let c: Cleanup;
  try {
    if (section === 'library') c = params.get('tab') === 'stashes' ? await renderStashes(root) : await renderLibrary(root);
    else if (section === 'book') c = await renderBook(root, parts[1]);
    else if (section === 'stash') c = await renderStash(root, parts[1]);
    else if (section === 'profile') c = await renderProfile(root);
    else if (section === 'explore') c = await renderExplore(root);
    else if (section === 'reed') c = await renderReels(root, params);
    else c = await renderToday(root);
    window.scrollTo(0, 0);
  } catch (e) {
    console.error(e);
    root.append(h('div', { class: 'page' }, h('p', { class: 'empty' }, `Something went wrong: ${(e as Error).message}`)));
    c = () => {};
  }
  if (my !== seq) c();
  else cleanup = c;
}

window.addEventListener('hashchange', route);
// Books added with an older extractor get the new cards (context, takeaways, chapter summaries) once.
upgradeLibrary()
  .catch((e) => console.warn('upgrade', e))
  .then(() => maintainStreak())
  .finally(() => {
    route();
    void runAi(); // smarter cards, if a Gemini key is set
  });

// Opening .epub/.pdf files with the installed app (File Handling API).
const lq = (window as any).launchQueue;
if (lq?.setConsumer) {
  lq.setConsumer(async (params: { files?: { getFile(): Promise<File> }[] }) => {
    if (!params.files?.length) return;
    const files = await Promise.all(params.files.map((f) => f.getFile()));
    await importMany(files);
    location.hash = '#/library';
    route();
  });
}

registerSW({ immediate: true });

import './style.css';
import { registerSW } from 'virtual:pwa-register';
import { h, icon } from './ui';
import { renderFeed } from './views/feed';
import { importMany, renderBook, renderLibrary } from './views/library';
import { renderStash, renderStashes } from './views/stashes';
import { renderProfile } from './views/profile';

type Cleanup = () => void;

const view = h('main', { id: 'view' });
const tab = (href: string, name: string, label: string) => h('a', { href, 'data-tab': href.slice(2) }, icon(name), h('span', {}, label));
const tabbar = h(
  'nav',
  { class: 'tabbar', 'aria-label': 'Main' },
  tab('#/feed', 'home', 'Feed'),
  tab('#/library', 'library', 'Library'),
  tab('#/stashes', 'layers', 'Stashes'),
  tab('#/you', 'user', 'You'),
);
document.getElementById('app')!.append(view, tabbar);

let cleanup: Cleanup | null = null;
let seq = 0;
let lastHash = location.hash;

async function route(): Promise<void> {
  const my = ++seq;
  const [path, query = ''] = (location.hash.slice(1) || '/feed').split('?');
  const parts = path.split('/').filter(Boolean);
  const params = new URLSearchParams(query);
  cleanup?.();
  cleanup = null;
  // Close open sheets when navigating to another screen (not on a same-screen refresh).
  if (location.hash !== lastHash) document.querySelectorAll('.backdrop').forEach((b) => b.remove());
  lastHash = location.hash;

  const root = h('div', { class: 'view-root' });
  view.replaceChildren(root);
  const section = parts[0] ?? 'feed';
  document.body.dataset.view = section;
  for (const a of tabbar.querySelectorAll('a')) {
    const t = a.getAttribute('data-tab');
    const active = t === section || (t === 'library' && section === 'book') || (t === 'stashes' && section === 'stash');
    a.classList.toggle('on', active);
    if (active) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }

  let c: Cleanup;
  try {
    if (section === 'library') c = await renderLibrary(root);
    else if (section === 'book') c = await renderBook(root, parts[1]);
    else if (section === 'stashes') c = await renderStashes(root);
    else if (section === 'stash') c = await renderStash(root, parts[1]);
    else if (section === 'you') c = await renderProfile(root);
    else c = await renderFeed(root, params);
  } catch (e) {
    console.error(e);
    root.append(h('div', { class: 'page' }, h('p', { class: 'empty' }, `Something went wrong: ${(e as Error).message}`)));
    c = () => {};
  }
  if (my !== seq) c();
  else cleanup = c;
}

window.addEventListener('hashchange', route);
route();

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

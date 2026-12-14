/** Shared page pieces: the page header and the "add your first ebook" welcome. */
import { h, icon } from '../ui';
import { pickAndImport } from './library';

const rerender = () => window.dispatchEvent(new HashChangeEvent('hashchange'));

export function pageHeader(title: string, action?: HTMLElement | null, sub?: string): HTMLElement {
  return h('header', { class: 'top' }, h('div', {}, h('h1', {}, title), sub ? h('p', { class: 'sub' }, sub) : null), action ?? null);
}

export function emptyLibrary(): HTMLElement {
  return h(
    'div',
    { class: 'welcome' },
    h('h2', {}, 'Learn from your own books'),
    h('p', {}, 'Add EPUB, PDF, TXT or Markdown ebooks. Microlearn turns them into bite-sized idea cards you can scroll, save and review.'),
    h('p', { class: 'note' }, '🔒 Files are processed on this device and never uploaded.'),
    h('button', { class: 'pillbtn solid big', onclick: () => pickAndImport(rerender) }, icon('upload'), ' Add ebooks'),
  );
}

import { game, levelOf, streakNow, currentCombo, comboMultiplier } from './rewards';
import { h, icon } from './ui';

/** Header chip: streak flame, level ring and live combo. Updates whenever XP changes. */
export function statusChip(): HTMLElement {
  const el = h('a', { class: 'status', href: '#/profile', 'aria-label': 'Your streak and level' });
  const draw = async () => {
    const [g, s] = await Promise.all([game(), streakNow()]);
    const lv = levelOf(g.xp);
    const C = 2 * Math.PI * 15;
    const ring = h('span', {
      class: 'lvl',
      html: `<svg viewBox="0 0 36 36"><circle cx="18" cy="18" r="15" class="t"/><circle cx="18" cy="18" r="15" class="f" stroke-dasharray="${C.toFixed(1)}" stroke-dashoffset="${(C * (1 - lv.into / lv.need)).toFixed(1)}"/></svg><b>${lv.level}</b>`,
    });
    const combo = currentCombo();
    el.replaceChildren(
      h('span', { class: 'flame' }, icon('fire', true), h('b', {}, String(s))),
      combo >= 5 ? h('span', { class: 'combo' }, `x${comboMultiplier()}`) : '',
      ring,
    );
  };
  draw();
  const onXP = () => {
    if (!el.isConnected) return document.removeEventListener('ml:xp', onXP);
    draw();
    el.classList.remove('bump');
    void el.offsetWidth;
    el.classList.add('bump');
  };
  document.addEventListener('ml:xp', onXP);
  return el;
}

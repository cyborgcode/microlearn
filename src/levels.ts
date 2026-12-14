/** Reaching level L+1 needs T(L) = 25·L·(L+1) XP in total: 50, 150, 300, 500, … */
export const threshold = (level: number): number => 25 * level * (level + 1);

export function levelOf(xp: number): { level: number; into: number; need: number } {
  let l = 0;
  while (xp >= threshold(l + 1)) l++;
  return { level: l + 1, into: xp - threshold(l), need: threshold(l + 1) - threshold(l) };
}

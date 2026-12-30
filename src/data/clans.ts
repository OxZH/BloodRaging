import type { ClanId, StatId } from '../engine/types';

export interface ClanInfo {
  id: ClanId;
  name: string;
  zh: string;
  colorName: string;
  /** Primary UI colour. */
  color: string;
  /** Darker rim colour. */
  dark: string;
}

export const CLANS: Record<ClanId, ClanInfo> = {
  wolf: { id: 'wolf', name: 'Wolf', zh: '狼', colorName: 'red', color: '#d64541', dark: '#7a1f1d' },
  bear: { id: 'bear', name: 'Bear', zh: '熊', colorName: 'brown', color: '#a8713a', dark: '#523518' },
  raven: { id: 'raven', name: 'Raven', zh: '渡鸦', colorName: 'blue', color: '#3b8fe0', dark: '#173f6e' },
  serpent: { id: 'serpent', name: 'Serpent', zh: '蛇', colorName: 'yellow', color: '#e6b422', dark: '#7a5a07' },
};

/** Stat tracks: index 0 is the starting step. */
export const STAT_TRACKS: Record<StatId, readonly number[]> = {
  rage: [6, 7, 8, 9, 12, 12],
  // VERIFY: the last Axes step is 8 or 9 on the printed clan sheet. Change here if needed.
  axes: [3, 4, 5, 6, 8, 9],
  horns: [4, 5, 6, 7, 10, 10],
};

export const MAX_STEP = 5;

/** End-of-game legendary glory: steps 4 and 5 (index 3/4) = +10, last step (index 5) = +20. Not cumulative. */
export function legendaryBonus(stepIndex: number): number {
  if (stepIndex >= 5) return 20;
  if (stepIndex >= 3) return 10;
  return 0;
}

export const START_RESERVE = { warrior: 8, leader: 1, ship: 1 } as const;
export const MAX_RAGE = 12;

import type { PillageReward } from '../engine/types';

/** The green-bordered Yggdrasil token: +1 Rage, +1 Axes, +1 Horns. Always fixed on Yggdrasil. */
export const YGGDRASIL_PILLAGE: PillageReward = { kind: 'all' };

/**
 * VERIFY: default distribution of the 8 outer tokens, matching the board art:
 * 3 x Rage, 2 x Axes, 2 x Horns, 1 x +5 Glory. Reshuffled onto the 8 outer provinces for every new game.
 */
export const OUTER_PILLAGE_TOKENS: readonly PillageReward[] = [
  { kind: 'stat', stat: 'rage' },
  { kind: 'stat', stat: 'rage' },
  { kind: 'stat', stat: 'rage' },
  { kind: 'stat', stat: 'axes' },
  { kind: 'stat', stat: 'axes' },
  { kind: 'stat', stat: 'horns' },
  { kind: 'stat', stat: 'horns' },
  { kind: 'glory', amount: 5 },
];

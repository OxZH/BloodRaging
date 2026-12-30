import type { CardDef } from '../engine/types';

/**
 * Optional expansion stub (Mystics, Kickstarter monsters K1/K2).
 * Disabled by default (`includeExpansions: false`) so the base deck stays exactly 3 x 34 = 102.
 * Effects are flagged `implemented: false` in effectRegistry.ts: the cards are drafted and counted correctly,
 * but cannot be played as upgrades (they can still be used as 0-STR cards in battle).
 */
export const EXPANSION_CARDS: CardDef[] = [
  // Age I (+5)
  { id: 'x1-friggas-chosen', name: "Frigga's Chosen (M)", zh: '弗丽嘉的选民（秘术师）', age: 1, type: 'clan', copies: 2, cost: 0, effect: 'frigga_chosen', expansion: true },
  { id: 'x1-fenrir', name: 'Fenrir (K1)', zh: '芬里尔 (K1)', age: 1, type: 'unit', copies: 1, slot: 'monster', str: 2, cost: 2, effect: 'fenrir', expansion: true },
  { id: 'x1-hildisvini', name: 'Hildisvini (K2)', zh: '希尔迪斯维尼 (K2)', age: 1, type: 'unit', copies: 1, slot: 'monster', str: 1, cost: 1, effect: 'hildisvini', expansion: true },
  { id: 'x1-mountain-giant', name: 'Mountain Giant (K1)', zh: '山巨人 (K1)', age: 1, type: 'unit', copies: 1, slot: 'monster', str: 3, cost: 3, effect: 'mountain_giant', expansion: true },
  // Age II (+4)
  { id: 'x2-odins-chosen', name: "Odin's Chosen (M)", zh: '奥丁的选民（秘术师）', age: 2, type: 'clan', copies: 2, cost: 0, effect: 'odin_chosen', expansion: true },
  { id: 'x2-nidhoggr', name: 'Nidhöggr (K2)', zh: '尼德霍格 (K2)', age: 2, type: 'unit', copies: 1, slot: 'monster', str: 2, cost: 2, effect: 'nidhoggr', expansion: true },
  { id: 'x2-wolfman', name: 'Wolfman (K1)', zh: '狼人 (K1)', age: 2, type: 'unit', copies: 1, slot: 'monster', str: 3, cost: 3, effect: 'wolfman', expansion: true },
  // Age III (+4)
  { id: 'x3-thors-chosen', name: "Thor's Chosen (M)", zh: '索尔的选民（秘术师）', age: 3, type: 'clan', copies: 2, cost: 0, effect: 'thor_chosen', expansion: true },
  { id: 'x3-mystic-troll', name: 'Mystic Troll (K1)', zh: '神秘巨魔 (K1)', age: 3, type: 'unit', copies: 1, slot: 'monster', str: 2, cost: 2, effect: 'mystic_troll', expansion: true },
  { id: 'x3-ymir', name: 'Ymir (K2)', zh: '伊米尔 (K2)', age: 3, type: 'unit', copies: 1, slot: 'monster', str: 0, cost: 0, effect: 'ymir', expansion: true },
];

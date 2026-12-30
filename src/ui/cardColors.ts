import type { CardDef } from '../engine/types';

export interface CardTheme {
  color: string;
  /** Readable text colour on top of `color`. */
  text: string;
}

/** Slot colours (also used to tint the empty upgrade slots). */
export const SLOT_COLOR = {
  warrior: '#e07b22',
  leader: '#8b5cf6',
  ship: '#2f7fd6',
  monster: '#1fa6a0',
  clan: '#e0b22a',
} as const;

export type SlotColorKey = keyof typeof SLOT_COLOR;

/** Battle = red, Quest = green, Clan upgrade = yellow, Unit upgrades by slot (warrior orange, leader purple, ship blue, monster teal). */
export function cardTheme(def: CardDef): CardTheme {
  switch (def.type) {
    case 'battle':
      return { color: '#c0392b', text: '#ffffff' };
    case 'quest':
      return { color: '#2f9e4f', text: '#ffffff' };
    case 'clan':
      return { color: SLOT_COLOR.clan, text: '#1a1405' };
    case 'unit':
      return { color: SLOT_COLOR[def.slot ?? 'monster'], text: '#ffffff' };
  }
}

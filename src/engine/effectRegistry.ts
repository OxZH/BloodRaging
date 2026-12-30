import { BASE_CARDS } from '../data/cards';
import { EXPANSION_CARDS } from '../data/expansionCards';
import type { Age, CardDef, CardInstance, EffectId, Region } from './types';

/**
 * Typed effect registry. The engine never branches on card names or text: it looks up an `EffectId`
 * here and reads declarative metadata (or switches on the typed id inside the resolvers).
 */

export type QuestRule =
  | { kind: 'region'; region: Exclude<Region, 'center'> }
  | { kind: 'yggdrasil' }
  | { kind: 'death' };

export interface EffectMeta {
  /** False for expansion cards whose rules are not implemented (they cannot be played as upgrades). */
  implemented: boolean;
  /** Battle card that may be played after all cards are revealed (Heimdall's Eye / Gaze). */
  postReveal?: boolean;
  /** Glory gained when a ship of yours is destroyed (Dragons). */
  shipGlory?: number;
  /** Glory per figure released from Valhalla. */
  releaseGlory?: number;
  /** A revealed Quest card counts as a battle card of this STR. */
  questAsBattle?: number;
  /** Warrior upgrade: per-warrior STR, and the total STR of each *pair* of warriors in a province. */
  warrior?: { str: number; pair?: number };
  /** Monster upgrade traits. */
  monster?: {
    /** Counts as a ship: invades fjords only, cannot march, triggers ship glory. */
    ship?: boolean;
    /** Costs no Rage to upgrade or invade. */
    free?: boolean;
    /** May invade Yggdrasil directly, and its STR there. */
    yggdrasilStr?: number;
    /** Invade effect: destroy enemy figures in the province. */
    onInvade?: 'warriors' | 'nonMonsters';
    /** Gains pillage reward twice. */
    doubleReward?: boolean;
    /** Glory per enemy figure destroyed in a battle with this monster. */
    valkyrie?: boolean;
    /** Retreats to Yggdrasil instead of being destroyed (from outer provinces). */
    retreat?: boolean;
  };
  /** Leader upgrade pillage bonus. */
  leader?: 'move' | 'stat' | 'allStats';
  quest?: QuestRule;
}

const M = (monster: NonNullable<EffectMeta['monster']>): EffectMeta => ({ implemented: true, monster });
const OK: EffectMeta = { implemented: true };
const NO: EffectMeta = { implemented: false };

export const EFFECTS: Record<EffectId, EffectMeta> = {
  // Battle
  vanilla: OK,
  frigga_grace: OK,
  heimdall_sight: OK,
  loki_trickery: OK,
  odin_smite: OK,
  thor_hammer: OK,
  heimdall_eye: { implemented: true, postReveal: true },
  heimdall_watch: OK,
  loki_backstab: OK,
  odin_tide: OK,
  thor_oath: OK,
  heimdall_gaze: { implemented: true, postReveal: true },
  loki_poison: OK,
  odin_judgement: OK,
  thor_ascension: OK,
  thor_primacy: OK,
  // Clan
  frigga_charm: OK,
  frigga_succor: OK,
  loki_blessing: OK,
  loki_domain: { implemented: true, releaseGlory: 1 },
  thor_glory: OK,
  tyr_domain: { implemented: true, questAsBattle: 3 },
  frigga_protection: OK,
  loki_eminence: { implemented: true, releaseGlory: 2 },
  odin_inspiration: OK,
  thor_domain: OK,
  tyr_challenge: OK,
  tyr_prowess: OK,
  frigga_domain: OK,
  frigga_sacrifice: OK,
  loki_wrath: { implemented: true, releaseGlory: 3 },
  odin_throne: OK,
  thor_conquest: OK,
  tyr_wrath: { implemented: true, questAsBattle: 5 },
  // Units
  dwarf_chieftain: M({ free: true }),
  sea_serpent: M({ ship: true }),
  troll: M({ onInvade: 'warriors' }),
  loki_dragons: { implemented: true, shipGlory: 4 },
  brothers_in_arms: { implemented: true, warrior: { str: 1, pair: 3 } },
  lord_hammers: { implemented: true, leader: 'move' },
  dark_elf: M({ yggdrasilStr: 3 }),
  fire_giant: M({ onInvade: 'nonMonsters' }),
  valkyrie: M({ valkyrie: true }),
  fire_dragons: { implemented: true, shipGlory: 8 },
  experts_in_arms: { implemented: true, warrior: { str: 2 } },
  lord_axes: { implemented: true, leader: 'stat' },
  frost_giant: M({ doubleReward: true }),
  soldier_hel: M({ free: true }),
  volur_witch: M({ retreat: true }),
  eternal_dragons: { implemented: true, shipGlory: 12 },
  masters_in_arms: { implemented: true, warrior: { str: 2, pair: 6 } },
  lord_spears: { implemented: true, leader: 'allStats' },
  // Quests
  quest_alfheim: { implemented: true, quest: { kind: 'region', region: 'alfheim' } },
  quest_death: { implemented: true, quest: { kind: 'death' } },
  quest_jotunheim: { implemented: true, quest: { kind: 'region', region: 'jotunheim' } },
  quest_manheim: { implemented: true, quest: { kind: 'region', region: 'manheim' } },
  quest_yggdrasil: { implemented: true, quest: { kind: 'yggdrasil' } },
  // Expansion (not implemented)
  frigga_chosen: NO,
  fenrir: NO,
  hildisvini: NO,
  mountain_giant: NO,
  odin_chosen: NO,
  nidhoggr: NO,
  wolfman: NO,
  thor_chosen: NO,
  mystic_troll: NO,
  ymir: NO,
};

export const ALL_CARDS: CardDef[] = [...BASE_CARDS, ...EXPANSION_CARDS];
const DEF_MAP: Map<string, CardDef> = new Map(ALL_CARDS.map((c) => [c.id, c]));

export function cardDef(defId: string): CardDef {
  const d = DEF_MAP.get(defId);
  if (!d) throw new Error(`Unknown card def: ${defId}`);
  return d;
}

export function defOf(card: CardInstance): CardDef {
  return cardDef(card.defId);
}

export function meta(def: CardDef): EffectMeta {
  return EFFECTS[def.effect];
}

export function isPlayableUpgrade(def: CardDef): boolean {
  return (def.type === 'clan' || def.type === 'unit') && EFFECTS[def.effect].implemented;
}

/** All card defs for an Age (4-player counts). */
export function ageDefs(age: Age, includeExpansions: boolean): CardDef[] {
  return ALL_CARDS.filter((c) => c.age === age && (includeExpansions || !c.expansion));
}

/** Build the un-shuffled deck for an Age. */
export function buildDeck(age: Age, includeExpansions: boolean): CardInstance[] {
  const out: CardInstance[] = [];
  for (const def of ageDefs(age, includeExpansions)) {
    for (let i = 0; i < def.copies; i++) out.push({ uid: `${def.id}#${i + 1}`, defId: def.id });
  }
  return out;
}

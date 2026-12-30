// Core type definitions for the Blood Rage engine. The engine is a pure, serialisable state machine.

export type ClanId = 'wolf' | 'bear' | 'raven' | 'serpent';
export const CLAN_IDS: readonly ClanId[] = ['wolf', 'bear', 'raven', 'serpent'] as const;

export type Age = 1 | 2 | 3;
export type FigureKind = 'warrior' | 'leader' | 'ship' | 'monster';
export type StatId = 'rage' | 'axes' | 'horns';
export const STAT_IDS: readonly StatId[] = ['rage', 'axes', 'horns'] as const;
export type Phase = 'lobby' | 'gods' | 'action' | 'discard' | 'quest' | 'ragnarok' | 'release' | 'gameover';
export type Control = 'human' | 'ai';

export type ProvinceId =
  | 'myrkulor'
  | 'elvagar'
  | 'angerboda'
  | 'muspelheim'
  | 'horgr'
  | 'utgard'
  | 'andlang'
  | 'gimle'
  | 'yggdrasil';
export type OuterProvinceId = Exclude<ProvinceId, 'yggdrasil'>;
export type FjordId = 'fjord_west' | 'fjord_north' | 'fjord_sw' | 'fjord_se';
export type PlaceId = ProvinceId | FjordId;
export type Region = 'manheim' | 'jotunheim' | 'alfheim' | 'center';

// ---------------------------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------------------------

export type CardType = 'battle' | 'clan' | 'unit' | 'quest';
export type UnitSlot = 'warrior' | 'leader' | 'ship' | 'monster';

export type EffectId =
  // Battle cards
  | 'vanilla'
  | 'frigga_grace'
  | 'heimdall_sight'
  | 'loki_trickery'
  | 'odin_smite'
  | 'thor_hammer'
  | 'heimdall_eye'
  | 'heimdall_watch'
  | 'loki_backstab'
  | 'odin_tide'
  | 'thor_oath'
  | 'heimdall_gaze'
  | 'loki_poison'
  | 'odin_judgement'
  | 'thor_ascension'
  | 'thor_primacy'
  // Clan upgrades
  | 'frigga_charm'
  | 'frigga_succor'
  | 'loki_blessing'
  | 'loki_domain'
  | 'thor_glory'
  | 'tyr_domain'
  | 'frigga_protection'
  | 'loki_eminence'
  | 'odin_inspiration'
  | 'thor_domain'
  | 'tyr_challenge'
  | 'tyr_prowess'
  | 'frigga_domain'
  | 'frigga_sacrifice'
  | 'loki_wrath'
  | 'odin_throne'
  | 'thor_conquest'
  | 'tyr_wrath'
  // Unit upgrades
  | 'dwarf_chieftain'
  | 'sea_serpent'
  | 'troll'
  | 'loki_dragons'
  | 'brothers_in_arms'
  | 'lord_hammers'
  | 'dark_elf'
  | 'fire_giant'
  | 'valkyrie'
  | 'fire_dragons'
  | 'experts_in_arms'
  | 'lord_axes'
  | 'frost_giant'
  | 'soldier_hel'
  | 'volur_witch'
  | 'eternal_dragons'
  | 'masters_in_arms'
  | 'lord_spears'
  // Quests
  | 'quest_alfheim'
  | 'quest_death'
  | 'quest_jotunheim'
  | 'quest_manheim'
  | 'quest_yggdrasil'
  // Expansion (Mystic / Kickstarter monsters) - data only, effects are flagged unimplemented
  | 'frigga_chosen'
  | 'fenrir'
  | 'hildisvini'
  | 'mountain_giant'
  | 'odin_chosen'
  | 'nidhoggr'
  | 'wolfman'
  | 'thor_chosen'
  | 'mystic_troll'
  | 'ymir';

export interface CardDef {
  id: string;
  name: string;
  zh: string;
  age: Age;
  type: CardType;
  /** Number of copies in the 4-player game. */
  copies: number;
  /** Battle STR bonus, or unit STR (display / combat). 'X' = Heimdall's Sight. */
  str?: number | 'X';
  /** Rage paid to play the upgrade card (before Frigga's Charm). */
  cost?: number;
  /** Quest glory. */
  glory?: number;
  slot?: UnitSlot;
  effect: EffectId;
  expansion?: boolean;
}

export interface CardInstance {
  uid: string;
  defId: string;
}

// ---------------------------------------------------------------------------------------------
// Board / figures
// ---------------------------------------------------------------------------------------------

export type Location =
  | { t: 'reserve' }
  | { t: 'place'; id: PlaceId }
  | { t: 'valhalla' }
  | { t: 'box' };

export interface Figure {
  id: string;
  owner: ClanId;
  kind: FigureKind;
  /** Card def id for monsters. */
  cardDefId?: string;
  loc: Location;
}

export type PillageReward =
  | { kind: 'stat'; stat: StatId }
  | { kind: 'glory'; amount: number }
  | { kind: 'all' };

export interface PillageState {
  reward: PillageReward;
  pillaged: boolean;
}

// ---------------------------------------------------------------------------------------------
// Players
// ---------------------------------------------------------------------------------------------

export interface Slots {
  warrior: CardInstance | null;
  leader: CardInstance | null;
  ship: CardInstance | null;
  monster: [CardInstance | null, CardInstance | null];
  clan: [CardInstance | null, CardInstance | null, CardInstance | null];
}

export interface PlayerState {
  clan: ClanId;
  control: Control;
  glory: number;
  rage: number;
  /** Index into STAT_TRACKS (0..5). */
  steps: Record<StatId, number>;
  hand: CardInstance[];
  /** Quests committed face-down this Age. */
  quests: CardInstance[];
  slots: Slots;
}

// ---------------------------------------------------------------------------------------------
// Config / log
// ---------------------------------------------------------------------------------------------

export interface GameConfig {
  seed: number;
  controllers: Record<ClanId, Control>;
  firstPlayer: ClanId | 'random';
  includeExpansions: boolean;
  /** Optional village-capacity overrides from board calibration. */
  villageCaps?: Partial<Record<OuterProvinceId, number>>;
}

export interface LogEntry {
  id: number;
  key: string;
  params: Record<string, string | number>;
}

// ---------------------------------------------------------------------------------------------
// Destruction pipeline, steps, pending prompts
// ---------------------------------------------------------------------------------------------

export type DestroyCause =
  | 'battle_loss'
  | 'smite'
  | 'tide'
  | 'troll'
  | 'fire_giant'
  | 'sacrifice'
  | 'ragnarok';

export type StatReason =
  | 'quest'
  | 'frigga_grace'
  | 'thor_oath'
  | 'lord_axes'
  | 'sacrifice';

export type Step =
  | { k: 'endTurn' }
  | { k: 'invadeEffects'; clan: ClanId; figureId: string; place: PlaceId; stage: 0 | 1 | 2 }
  | { k: 'destroy'; ids: string[]; cause: DestroyCause; stage: 'protect' | 'retreat' | 'apply'; asked: string[] }
  | { k: 'battle' }
  | { k: 'bSmite' }
  | { k: 'bTide' }
  | { k: 'bCompare' }
  | { k: 'bLosers' }
  | { k: 'bBlessing' }
  | { k: 'bRewards' }
  | { k: 'bGlory' }
  | { k: 'bCards' }
  | { k: 'bEnd' }
  | { k: 'statChoice'; clan: ClanId; reason: StatReason; exclude?: StatId[] }
  | { k: 'quest' }
  | { k: 'conquest' }
  | { k: 'doom' }
  | { k: 'wipe' }
  | { k: 'release' }
  | { k: 'endAge' }
  | { k: 'toQuest' }
  | { k: 'toRagnarok' }
  | { k: 'toRelease' };

export type Pending =
  | { t: 'draft'; clan: ClanId }
  | { t: 'action'; clan: ClanId }
  | { t: 'discard'; clan: ClanId }
  | { t: 'freeInvade'; clan: ClanId; kind: FigureKind; figureId: string }
  | { t: 'succor'; clan: ClanId; place: ProvinceId }
  | { t: 'thorsDomain'; clan: ClanId; place: ProvinceId }
  | { t: 'callToBattle'; clan: ClanId }
  | { t: 'battleCard'; clan: ClanId }
  | { t: 'postReveal'; clan: ClanId }
  | { t: 'protect'; clan: ClanId; ids: string[]; cause: DestroyCause }
  | { t: 'retreat'; clan: ClanId; figureId: string }
  | { t: 'odinsTide'; clan: ClanId; ids: string[] }
  | { t: 'statChoice'; clan: ClanId; reason: StatReason; options: StatId[] }
  | { t: 'keepCards'; clan: ClanId; uids: string[] }
  | { t: 'lokiBlessing'; clan: ClanId; place: ProvinceId }
  | { t: 'moveLeader'; clan: ClanId; figureId: string; options: ProvinceId[] };

export type PendingType = Pending['t'];

// ---------------------------------------------------------------------------------------------
// Battle
// ---------------------------------------------------------------------------------------------

export interface StrengthBreakdown {
  units: number;
  card: number;
  total: number;
}

export interface BattleState {
  place: ProvinceId;
  pillager: ClanId;
  /** Tyr's Challenge re-pillage. */
  challenge: boolean;
  stage: 'call' | 'cards' | 'post' | 'resolve';
  callOrder: ClanId[];
  callCursor: number;
  callPasses: number;
  participants: ClanId[];
  order: ClanId[];
  cursor: number;
  postPasses: number;
  played: Partial<Record<ClanId, CardInstance[]>>;
  revealed: boolean;
  canceled: Partial<Record<ClanId, boolean>>;
  tideDone: ClanId[];
  blessingDone: ClanId[];
  destroyedIds: string[];
  winner: ClanId | null | undefined;
  strength: Partial<Record<ClanId, StrengthBreakdown>>;
  /** Figure ids per clan taking part at the moment of comparison. */
  unitsAtCompare: Partial<Record<ClanId, string[]>>;
  /** Card def ids each clan had revealed at comparison (for the battle stage UI / report). */
  revealedSnapshot?: Partial<Record<ClanId, string[]>>;
  pillageSuccess: boolean;
  /** No enemy figures present after Call to Battle: automatic pillage, no battle glory. */
  noContest: boolean;
  /** Event notes for the battle stage UI (keys + params). */
  notes: LogEntry[];
}

export interface BattleReport {
  id: number;
  place: ProvinceId;
  pillager: ClanId;
  participants: ClanId[];
  played: Partial<Record<ClanId, string[]>>;
  strength: Partial<Record<ClanId, StrengthBreakdown>>;
  winner: ClanId | null;
  destroyed: string[];
  pillageSuccess: boolean;
  noContest: boolean;
}

export interface DraftState {
  round: number;
  packs: Record<ClanId, CardInstance[]>;
  /** Card each clan has marked this round. Private until the round resolves; may be changed until Ready. */
  chosen: Partial<Record<ClanId, string>>;
  /** Clans that pressed Ready this round. When everyone is ready the picks resolve and the packs pass left. */
  ready: ClanId[];
}

export interface GameState {
  version: 1;
  config: GameConfig;
  rng: number;
  actionSeq: number;
  age: Age;
  phase: Phase;
  seats: ClanId[];
  firstPlayer: ClanId;
  players: Record<ClanId, PlayerState>;
  figures: Record<string, Figure>;
  decks: Record<Age, CardInstance[]>;
  /** Public discard pile (face-up). */
  discard: CardInstance[];
  /** Cards discarded unrevealed at the end of each draft. */
  hiddenDiscard: CardInstance[];
  pillage: Record<ProvinceId, PillageState>;
  ragnarok: {
    /** Provinces doomed in Age I, II, III. */
    sequence: [OuterProvinceId, OuterProvinceId, OuterProvinceId];
    /** Provinces destroyed so far (including the one destroyed at setup). */
    destroyed: OuterProvinceId[];
    /** Unused Ragnarök tokens. */
    unused: OuterProvinceId[];
  };
  doom: OuterProvinceId | null;
  draft: DraftState | null;
  turn: ClanId | null;
  battle: BattleState | null;
  lastBattle: BattleReport | null;
  questQueue: { clan: ClanId; uid: string }[];
  /** Quests revealed this Quest phase (for UI). */
  revealedQuests: { clan: ClanId; defId: string; success: boolean }[];
  pending: Pending | null;
  queue: Step[];
  log: LogEntry[];
  logSeq: number;
  /** Incremented whenever hidden information is disclosed (disables Undo). */
  revealSeq: number;
  winner: ClanId | null;
  finalScores: Record<ClanId, { glory: number; bonus: number; total: number }> | null;
}

// ---------------------------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------------------------

export type Action =
  | { type: 'DRAFT_PICK'; clan: ClanId; uid: string }
  | { type: 'DRAFT_READY'; clan: ClanId }
  | { type: 'DRAFT_UNREADY'; clan: ClanId }
  | { type: 'INVADE'; clan: ClanId; figureId: string; place: PlaceId }
  | { type: 'MARCH'; clan: ClanId; from: ProvinceId; figureIds: string[]; to: ProvinceId }
  | { type: 'UPGRADE'; clan: ClanId; uid: string; replaceIndex?: number }
  | { type: 'COMMIT_QUEST'; clan: ClanId; uid: string }
  | { type: 'PILLAGE'; clan: ClanId; place: ProvinceId; challenge?: boolean }
  | { type: 'SACRIFICE'; clan: ClanId; figureIds: [string, string]; stat: StatId }
  | { type: 'PASS'; clan: ClanId }
  | { type: 'DISCARD_KEEP'; clan: ClanId; uid: string | null }
  | { type: 'FREE_INVADE'; clan: ClanId; place: PlaceId | null }
  | { type: 'SUCCOR'; clan: ClanId; accept: boolean }
  | { type: 'THORS_DOMAIN'; clan: ClanId; accept: boolean }
  | { type: 'CALL_MOVE'; clan: ClanId; figureId: string | null }
  | { type: 'BATTLE_CARD'; clan: ClanId; uid: string | null }
  | { type: 'POST_REVEAL'; clan: ClanId; uid: string | null }
  | { type: 'PROTECT'; clan: ClanId; ids: string[] }
  | { type: 'RETREAT'; clan: ClanId; accept: boolean }
  | { type: 'TIDE_KEEP'; clan: ClanId; keepId: string }
  | { type: 'STAT_CHOICE'; clan: ClanId; stat: StatId }
  | { type: 'KEEP_CARDS'; clan: ClanId; uids: string[] }
  | { type: 'LOKI_BLESSING'; clan: ClanId; accept: boolean }
  | { type: 'MOVE_LEADER'; clan: ClanId; place: ProvinceId | null };

export type ActionType = Action['type'];

export interface ReduceResult {
  state: GameState;
  error: string | null;
}

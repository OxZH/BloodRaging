import { OUTER_PILLAGE_TOKENS, YGGDRASIL_PILLAGE } from '../data/pillageTokens';
import { OUTER_PROVINCES } from '../data/map';
import { START_RESERVE, STAT_TRACKS } from '../data/clans';
import { buildDeck } from './effectRegistry';
import { addLog } from './mutators';
import { enterGods } from './phases';
import { randInt, shuffle } from './rng';
import { runQueue } from './steps';
import type {
  Age,
  ClanId,
  Figure,
  GameConfig,
  GameState,
  OuterProvinceId,
  PillageState,
  PlayerState,
  ProvinceId,
} from './types';
import { CLAN_IDS } from './types';

export function defaultConfig(seed = 1): GameConfig {
  return {
    seed,
    controllers: { wolf: 'human', bear: 'ai', raven: 'ai', serpent: 'ai' },
    firstPlayer: 'random',
    includeExpansions: false,
  };
}

function newPlayer(clan: ClanId, config: GameConfig): PlayerState {
  return {
    clan,
    control: config.controllers[clan],
    glory: 0,
    rage: STAT_TRACKS.rage[0],
    steps: { rage: 0, axes: 0, horns: 0 },
    hand: [],
    quests: [],
    slots: { warrior: null, leader: null, ship: null, monster: [null, null], clan: [null, null, null] },
  };
}

/**
 * Create a fresh game. EVERYTHING random is drawn from the seed: Pillage tokens, Ragnarök tokens (destroyed
 * province and the Age I-III doom order), all three decks and the starting First Player.
 */
export function createGame(config: GameConfig): GameState {
  const seats: ClanId[] = [...CLAN_IDS];
  const holder = { rng: config.seed >>> 0 };

  const players = {} as Record<ClanId, PlayerState>;
  const figures: Record<string, Figure> = {};
  for (const clan of seats) {
    players[clan] = newPlayer(clan, config);
    for (let i = 1; i <= START_RESERVE.warrior; i++) {
      figures[`${clan}:w${i}`] = { id: `${clan}:w${i}`, owner: clan, kind: 'warrior', loc: { t: 'reserve' } };
    }
    figures[`${clan}:L`] = { id: `${clan}:L`, owner: clan, kind: 'leader', loc: { t: 'reserve' } };
    figures[`${clan}:S`] = { id: `${clan}:S`, owner: clan, kind: 'ship', loc: { t: 'reserve' } };
  }

  const decks = {} as Record<Age, ReturnType<typeof buildDeck>>;
  for (const age of [1, 2, 3] as Age[]) decks[age] = shuffle(holder, buildDeck(age, config.includeExpansions));

  const tokens = shuffle(holder, [...OUTER_PILLAGE_TOKENS]);
  const pillage = {} as Record<ProvinceId, PillageState>;
  OUTER_PROVINCES.forEach((p, i) => {
    pillage[p] = { reward: tokens[i], pillaged: false };
  });
  pillage.yggdrasil = { reward: YGGDRASIL_PILLAGE, pillaged: false };

  // 4-player game: 1 province destroyed at setup, 3 Ragnarök tokens on the Age Track, 4 unused.
  const order = shuffle(holder, [...OUTER_PROVINCES]) as OuterProvinceId[];
  const [pre, a1, a2, a3, ...unused] = order;

  const firstPlayer: ClanId =
    config.firstPlayer === 'random' ? seats[randInt(holder, seats.length)] : config.firstPlayer;

  const s: GameState = {
    version: 1,
    config,
    rng: holder.rng,
    actionSeq: 0,
    age: 1,
    phase: 'lobby',
    seats,
    firstPlayer,
    players,
    figures,
    decks,
    discard: [],
    hiddenDiscard: [],
    pillage,
    ragnarok: { sequence: [a1, a2, a3], destroyed: [pre], unused },
    doom: a1,
    draft: null,
    turn: null,
    battle: null,
    lastBattle: null,
    questQueue: [],
    revealedQuests: [],
    pending: null,
    queue: [],
    log: [],
    logSeq: 0,
    revealSeq: 0,
    winner: null,
    finalScores: null,
  };

  addLog(s, 'log.newGame');
  enterGods(s);
  runQueue(s);
  return s;
}

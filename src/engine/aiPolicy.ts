import { MAX_STEP, STAT_TRACKS, legendaryBonus } from '../data/clans';
import { ALL_PROVINCES, REGION_PROVINCES } from '../data/map';
import { playedStrength, postRevealCards, rawCardValue } from './battle';
import { cardDef, defOf, isPlayableUpgrade, meta } from './effectRegistry';
import { ragnarokGlory } from './phases';
import {
  callMovers,
  clanStrengthIn,
  eligibleReserve,
  emptyVillages,
  figuresInProvinceArea,
  hasEffect,
  invadeCost,
  invadePlaces,
  isHornsFull,
  livingProvinces,
  marchableFigures,
  onBoardCount,
  onBoardFigures,
  reserveFigures,
  upgradeCost,
  valhallaFigures,
} from './selectors';
import { validate } from './validators';
import type {
  Action,
  Age,
  CardDef,
  CardInstance,
  ClanId,
  EffectId,
  Figure,
  GameState,
  PillageReward,
  ProvinceId,
  StatId,
} from './types';
import { STAT_IDS } from './types';

/**
 * One balanced heuristic policy shared by every AI clan. Every pending prompt has a handler; the result is
 * always validated against the engine and falls back to a guaranteed-legal answer, so the AI can never
 * stall a game.
 */

// ---------------------------------------------------------------------------------------------
// Tunables (glory-equivalent units)
// ---------------------------------------------------------------------------------------------

/** Value of one Rage point during the Action phase. */
const RHO = 0.5;
const AGE_SCALE: Record<Age, number> = { 1: 1, 2: 0.7, 3: 0.4 };

const UPGRADE_WORTH: Partial<Record<EffectId, number>> = {
  frigga_charm: 4,
  frigga_succor: 5,
  loki_blessing: 3.5,
  loki_domain: 3,
  thor_glory: 4,
  tyr_domain: 2,
  frigga_protection: 4,
  loki_eminence: 4.5,
  odin_inspiration: 6,
  thor_domain: 4.5,
  tyr_challenge: 3,
  tyr_prowess: 3,
  frigga_domain: 3.5,
  frigga_sacrifice: 3.5,
  loki_wrath: 5,
  odin_throne: 3,
  thor_conquest: 1,
  tyr_wrath: 3,
  dwarf_chieftain: 4,
  sea_serpent: 4,
  troll: 5,
  loki_dragons: 4,
  brothers_in_arms: 4,
  lord_hammers: 4,
  dark_elf: 4,
  fire_giant: 6,
  valkyrie: 4.5,
  fire_dragons: 5,
  experts_in_arms: 5,
  lord_axes: 5,
  frost_giant: 5.5,
  soldier_hel: 4.5,
  volur_witch: 4.5,
  eternal_dragons: 5,
  masters_in_arms: 7,
  lord_spears: 6,
};

const BATTLE_BONUS: Partial<Record<EffectId, number>> = {
  frigga_grace: 1.5,
  heimdall_sight: 0.5,
  loki_trickery: 0.8,
  odin_smite: 1.8,
  thor_hammer: 2,
  heimdall_eye: 1.2,
  heimdall_watch: -0.5,
  loki_backstab: 0.5,
  odin_tide: 0.3,
  thor_oath: 1.5,
  heimdall_gaze: 1.2,
  loki_poison: 0.8,
  odin_judgement: 1,
  thor_ascension: 2.5,
  thor_primacy: 1,
};

// ---------------------------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------------------------

/** Deterministic tie-breaking noise derived from the game state (no hidden RNG consumption). */
function noise(s: GameState, salt: number): number {
  let x = (s.rng ^ Math.imul(s.actionSeq + 1, 2654435761) ^ Math.imul(salt + 1, 40503)) >>> 0;
  x = Math.imul(x ^ (x >>> 15), 2246822519) >>> 0;
  x = Math.imul(x ^ (x >>> 13), 3266489917) >>> 0;
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
}

function pWin(margin: number): number {
  return 1 / (1 + Math.exp(-0.9 * (margin - 0.5)));
}

function otherClans(s: GameState, me: ClanId): ClanId[] {
  return s.seats.filter((c) => c !== me);
}

function battleStr(def: CardDef): number {
  return typeof def.str === 'number' ? def.str : 3;
}

function battleCardWorth(def: CardDef): number {
  return battleStr(def) * 0.75 + (BATTLE_BONUS[def.effect] ?? 0);
}

function upgradeWorthOf(def: CardDef, age: Age): number {
  const base = UPGRADE_WORTH[def.effect] ?? 3;
  const strBonus = def.slot === 'monster' && typeof def.str === 'number' ? def.str * 0.3 : 0;
  return (base + strBonus) * AGE_SCALE[age];
}

function questGlory(def: CardDef): number {
  return def.glory ?? 0;
}

/** How valuable a held card is, for discards and for deciding which battle card to risk. */
function heldCardWorth(s: GameState, card: CardInstance): number {
  const def = defOf(card);
  if (def.type === 'battle') return battleCardWorth(def);
  if (def.type === 'quest') return 1.5 + questGlory(def) * 0.3;
  if (!isPlayableUpgrade(def)) return 0;
  return upgradeWorthOf(def, Math.min(3, s.age + 1) as Age) + 1;
}

function expectedEnemyCard(s: GameState, clan: ClanId): number {
  const n = s.players[clan].hand.length;
  return n === 0 ? 0 : n === 1 ? 2.2 : 3.2;
}

function bestOwnCard(s: GameState, clan: ClanId): number {
  let best = 0;
  for (const c of s.players[clan].hand) {
    const def = defOf(c);
    const v = def.type === 'battle' ? battleStr(def) : rawCardValue(s, clan, c);
    best = Math.max(best, v);
  }
  return best;
}

// ---------------------------------------------------------------------------------------------
// Static evaluation
// ---------------------------------------------------------------------------------------------

function statWorth(s: GameState, stat: StatId, idx: number): number {
  const left = Math.max(0.3, 3.5 - s.age);
  const k = stat === 'rage' ? 0.8 : stat === 'axes' ? 1.3 : 0.5;
  return STAT_TRACKS[stat][idx] * k * left + legendaryBonus(idx);
}

function statGain(s: GameState, clan: ClanId, stat: StatId): number {
  const idx = s.players[clan].steps[stat];
  if (idx >= MAX_STEP) return -1;
  return statWorth(s, stat, idx + 1) - statWorth(s, stat, idx);
}

function bestStat(s: GameState, clan: ClanId, options: StatId[]): StatId {
  let best = options[0];
  let bestV = -Infinity;
  for (const st of options) {
    const v = statGain(s, clan, st) + noise(s, 7) * 0.01;
    if (v > bestV) {
      bestV = v;
      best = st;
    }
  }
  return best;
}

function rewardValue(s: GameState, clan: ClanId, reward: PillageReward): number {
  if (reward.kind === 'glory') return reward.amount;
  const stats = reward.kind === 'stat' ? [reward.stat] : STAT_IDS;
  let v = 0;
  for (const st of stats) v += Math.max(0, statGain(s, clan, st));
  return v;
}

function figWorth(s: GameState, f: Figure): number {
  return 0.6 + 0.5 * invadeCost(s, f);
}

function questProb(s: GameState, clan: ClanId, defId: string): number {
  const rule = meta(cardDef(defId)).quest;
  if (!rule) return 0;
  if (rule.kind === 'death') {
    const n = valhallaFigures(s, clan).length;
    return n >= 4 ? 0.85 : 0.12 * n;
  }
  const provinces: ProvinceId[] = rule.kind === 'yggdrasil' ? ['yggdrasil'] : REGION_PROVINCES[rule.region];
  let best = 0.05;
  for (const p of provinces) {
    const mine = clanStrengthIn(s, clan, p);
    if (mine <= 0) continue;
    let enemy = 0;
    for (const o of otherClans(s, clan)) enemy = Math.max(enemy, clanStrengthIn(s, o, p));
    const margin = mine - enemy;
    const prob = margin >= 3 ? 0.85 : margin >= 1 ? 0.65 : margin === 0 ? 0.3 : Math.max(0.1, 0.35 + 0.1 * margin);
    best = Math.max(best, prob);
  }
  return best;
}

function questWorth(s: GameState, clan: ClanId): number {
  const mult = hasEffect(s, clan, 'odin_throne') ? 2 : 1;
  let v = 0;
  for (const c of s.players[clan].quests) {
    const d = defOf(c);
    v += questProb(s, clan, d.id) * (questGlory(d) * mult + 2.5);
  }
  return v;
}

function upgradesWorth(s: GameState, clan: ClanId): number {
  const { slots } = s.players[clan];
  let v = 0;
  for (const c of [slots.warrior, slots.leader, slots.ship, ...slots.monster, ...slots.clan]) {
    if (c) v += upgradeWorthOf(defOf(c), s.age);
  }
  return v;
}

interface Ctx {
  /** Per province: best opposing strength (incl. an expected battle card) and whether enemies are present. */
  enemy: Record<string, { total: number; present: boolean }>;
  myCard: number;
}

function makeCtx(s: GameState, me: ClanId): Ctx {
  const enemy: Ctx['enemy'] = {};
  for (const prov of ALL_PROVINCES) {
    let total = 0;
    let present = false;
    for (const o of otherClans(s, me)) {
      const str = clanStrengthIn(s, o, prov);
      if (str > 0) {
        present = true;
        total = Math.max(total, str + expectedEnemyCard(s, o));
      } else {
        const movers = callMovers(s, o, prov);
        if (movers.length) total = Math.max(total, 0.5 * Math.max(...movers.map((f) => f.kind === 'warrior' ? 1 : 3)));
      }
    }
    enemy[prov] = { total, present };
  }
  return { enemy, myCard: bestOwnCard(s, me) };
}

function boardWorth(s: GameState, me: ClanId, ctx: Ctx): number {
  const p = s.players[me];
  const canPillage = p.rage > 0;
  const odin = hasEffect(s, me, 'odin_inspiration') ? 2 : 1;
  const axes = STAT_TRACKS.axes[p.steps.axes];
  let v = 0;
  for (const prov of livingProvinces(s)) {
    const figs = figuresInProvinceArea(s, prov).filter((f) => f.owner === me);
    if (!figs.length) continue;
    const mine = clanStrengthIn(s, me, prov);
    const enemy = ctx.enemy[prov];
    const pw = enemy.total <= 0 ? 0.97 : pWin(mine + ctx.myCard - enemy.total);
    const pill = s.pillage[prov];
    let worth = 0;
    for (const f of figs) worth += figWorth(s, f);
    if (prov === s.doom) v += figs.length * ragnarokGlory(s.age) * odin * 0.8;
    if (!pill.pillaged) {
      const reward = rewardValue(s, me, pill.reward);
      v += pw * (reward + (enemy.present ? axes : 0)) * (canPillage ? 0.8 : 0.15);
      if (enemy.present) v -= (1 - pw) * 0.4 * worth;
    } else if (enemy.present) {
      v -= (1 - pw) * 0.15 * worth;
    }
    v += 0.1 * mine;
  }
  if (hasEffect(s, me, 'thor_conquest')) v += 3 * onBoardCount(s, me) * (s.age === 3 ? 0.9 : 0.2);
  return v;
}

function evalFor(s: GameState, me: ClanId, ctx: Ctx): number {
  const p = s.players[me];
  let v = p.glory + RHO * p.rage;
  for (const st of STAT_IDS) v += statWorth(s, st, p.steps[st]);
  return v + upgradesWorth(s, me) + questWorth(s, me) + boardWorth(s, me, ctx);
}

// ---------------------------------------------------------------------------------------------
// Pillage expected value
// ---------------------------------------------------------------------------------------------

function pillageEV(s: GameState, me: ClanId, prov: ProvinceId): number {
  const mine = clanStrengthIn(s, me, prov);
  const myFigs = figuresInProvinceArea(s, prov).filter((f) => f.owner === me);
  const myTotal = mine + bestOwnCard(s, me);
  let pAll = 1;
  let anyEnemy = false;
  let enemyFigs = 0;
  for (const o of otherClans(s, me)) {
    const es = clanStrengthIn(s, o, prov);
    let join = 0;
    let total = 0;
    if (es > 0) {
      join = 1;
      total = es + expectedEnemyCard(s, o);
      anyEnemy = true;
      enemyFigs += figuresInProvinceArea(s, prov).filter((f) => f.owner === o).length;
    } else {
      const movers = callMovers(s, o, prov);
      if (movers.length) {
        join = 0.4;
        total = Math.max(...movers.map((f) => (f.kind === 'warrior' ? 1 : 3))) + expectedEnemyCard(s, o);
      }
    }
    if (join === 0) continue;
    pAll *= 1 - join * (1 - pWin(myTotal - total));
  }
  const reward = rewardValue(s, me, s.pillage[prov].reward);
  const axes = STAT_TRACKS.axes[s.players[me].steps.axes];
  const cardCost = anyEnemy ? 0.3 * bestOwnCard(s, me) : 0;
  const win = reward + (anyEnemy ? axes : 0) + 0.2 * enemyFigs - cardCost;
  let lose = 0;
  for (const f of myFigs) lose += figWorth(s, f);
  return pAll * win - (1 - pAll) * 0.6 * lose;
}

// ---------------------------------------------------------------------------------------------
// Draft
// ---------------------------------------------------------------------------------------------

function draftScore(s: GameState, clan: ClanId, card: CardInstance, round: number): number {
  const def = defOf(card);
  const hand = s.players[clan].hand;
  const types = { battle: 0, quest: 0, upgrade: 0 };
  for (const c of hand) {
    const t = defOf(c).type;
    if (t === 'battle') types.battle += 1;
    else if (t === 'quest') types.quest += 1;
    else types.upgrade += 1;
  }
  const scale = s.age === 1 ? 1 : s.age === 2 ? 0.85 : 0.55;
  let v: number;
  if (def.type === 'battle') {
    v = battleCardWorth(def);
    if (types.battle < 3) v += (3 - types.battle) * 1.3;
    if (types.battle >= 5) v -= 2;
  } else if (def.type === 'quest') {
    v = 1.5 + questGlory(def) * 0.3 - types.quest * 2.2;
  } else if (!isPlayableUpgrade(def)) {
    v = -5;
  } else {
    v = (UPGRADE_WORTH[def.effect] ?? 3) * scale + 1;
    if (def.effect === 'thor_conquest') v += s.age === 3 ? 6 : 3;
    if (types.upgrade >= 4) v -= 1.5;
    if (round < 3) v += 0.5;
  }
  return v + noise(s, card.uid.length + round) * 0.2;
}

function chooseDraft(s: GameState, clan: ClanId): Action {
  // A human seat driven by the AI (tests, autoplay) first marks a card, then presses Ready.
  if (s.draft!.chosen[clan] !== undefined) return { type: 'DRAFT_READY', clan };
  const pack = s.draft!.packs[clan];
  let best = pack[0];
  let bestV = -Infinity;
  for (const c of pack) {
    // A small hate-draft term keeps strong upgrades away from the next player.
    const v = draftScore(s, clan, c, s.draft!.round) + 0.1 * (UPGRADE_WORTH[defOf(c).effect] ?? 0);
    if (v > bestV) {
      bestV = v;
      best = c;
    }
  }
  return { type: 'DRAFT_PICK', clan, uid: best.uid };
}

// ---------------------------------------------------------------------------------------------
// Action phase
// ---------------------------------------------------------------------------------------------

interface Cand {
  action: Action;
  score: number;
}

function chooseTurn(s: GameState, me: ClanId): Action {
  const w = structuredClone(s);
  const p = w.players[me];
  const ctx = makeCtx(w, me);
  const base = evalFor(w, me, ctx);
  const cands: Cand[] = [];
  const add = (action: Action, score: number) => {
    if (validate(s, action) === null) cands.push({ action, score: score + noise(s, cands.length) * 0.05 });
  };

  // Pass baseline: all remaining Rage is forfeited.
  const rageBefore = p.rage;
  p.rage = 0;
  add({ type: 'PASS', clan: me }, evalFor(w, me, ctx) - base);
  p.rage = rageBefore;

  // Invade
  const hornsFull = isHornsFull(w, me);
  if (!hornsFull) {
    const seen = new Set<string>();
    const figures: Figure[] = [];
    for (const f of reserveFigures(w, me)) {
      const key = f.kind === 'monster' ? f.id : f.kind;
      if (!seen.has(key)) {
        seen.add(key);
        figures.push(f);
      }
    }
    if (hasEffect(w, me, 'frigga_domain')) {
      const v = valhallaFigures(w, me)[0];
      if (v) figures.push(v);
    }
    for (const f of figures) {
      const fromValhalla = f.loc.t === 'valhalla';
      const cost = fromValhalla ? 1 : invadeCost(w, f);
      if (cost > p.rage) continue;
      const old = f.loc;
      for (const place of invadePlaces(w, f)) {
        f.loc = { t: 'place', id: place };
        p.rage -= cost;
        const gain = evalFor(w, me, ctx) - base;
        p.rage += cost;
        f.loc = old;
        const positional = gain + RHO * cost;
        if (positional < 0.1) continue;
        add({ type: 'INVADE', clan: me, figureId: f.id, place }, gain);
      }
    }
  }

  // March (any number of land figures from one province to any other)
  if (p.rage >= 1) {
    for (const from of ALL_PROVINCES) {
      const movers = marchableFigures(w, me, from).sort((a, b) => invadeCost(w, b) - invadeCost(w, a));
      if (!movers.length) continue;
      for (const to of livingProvinces(w)) {
        if (to === from) continue;
        const room = emptyVillages(w, to);
        if (room < 1) continue;
        const sizes = new Set([1, Math.min(2, movers.length), movers.length]);
        for (const n of sizes) {
          const k = Math.min(n, room);
          const group = movers.slice(0, k);
          for (const f of group) f.loc = { t: 'place', id: to };
          p.rage -= 1;
          const gain = evalFor(w, me, ctx) - base;
          p.rage += 1;
          for (const f of group) f.loc = { t: 'place', id: from };
          if (gain + RHO < 0.15) continue;
          add({ type: 'MARCH', clan: me, from, figureIds: group.map((f) => f.id), to }, gain - 0.15);
        }
      }
    }
  }

  // Upgrades
  for (const card of p.hand) {
    const def = defOf(card);
    if (!isPlayableUpgrade(def)) continue;
    const cost = upgradeCost(w, me, def);
    if (cost > p.rage) continue;
    const list = def.type === 'clan' ? p.slots.clan : def.slot === 'monster' ? p.slots.monster : null;
    const options: (number | undefined)[] = [];
    if (list) {
      const free = list.findIndex((c) => c === null);
      if (free >= 0) options.push(undefined);
      else list.forEach((_, i) => options.push(i));
    } else options.push(undefined);
    for (const replaceIndex of options) {
      const worth = upgradeWorthOf(def, s.age);
      let replaced = 0;
      if (list) {
        const old = replaceIndex === undefined ? null : list[replaceIndex];
        if (old) replaced = upgradeWorthOf(defOf(old), s.age);
      } else {
        const slot = def.slot as 'warrior' | 'leader' | 'ship';
        const old = p.slots[slot];
        if (old) replaced = upgradeWorthOf(defOf(old), s.age);
      }
      let score = worth - replaced - RHO * cost;
      if (def.effect === 'thor_conquest') score += 3 * onBoardCount(w, me) * (s.age === 3 ? 0.9 : 0.2);
      if (def.type === 'unit' && !isHornsFull(w, me) && eligibleReserve(w, me, def.slot as Figure['kind'])) score += 0.8;
      if (def.slot === 'monster') score += 0.4 * (typeof def.str === 'number' ? def.str : 0);
      add({ type: 'UPGRADE', clan: me, uid: card.uid, ...(replaceIndex === undefined ? {} : { replaceIndex }) }, score);
    }
  }

  // Quests (free; commit while Rage remains because Rage 0 can no longer initiate anything)
  const committed = p.quests.length;
  for (const card of p.hand) {
    const def = defOf(card);
    if (def.type !== 'quest' || committed >= 2) continue;
    const prob = questProb(w, me, def.id);
    const mult = hasEffect(w, me, 'odin_throne') ? 2 : 1;
    const value = prob * (questGlory(def) * mult + 2.5);
    if (prob >= 0.25 || p.rage <= 2) add({ type: 'COMMIT_QUEST', clan: me, uid: card.uid }, value);
  }

  // Pillage
  for (const prov of livingProvinces(w)) {
    if (!figuresInProvinceArea(w, prov).some((f) => f.owner === me)) continue;
    if (!w.pillage[prov].pillaged) {
      const ev = pillageEV(w, me, prov);
      const left = livingProvinces(w).filter((q) => !w.pillage[q].pillaged).length;
      const endPenalty = left === 1 ? 0.3 * Math.max(0, p.rage - 1) : 0;
      add({ type: 'PILLAGE', clan: me, place: prov }, ev * 0.9 - 0.2 - endPenalty);
    } else if (hasEffect(w, me, 'tyr_challenge') && p.rage >= 2) {
      const reward = rewardValue(w, me, w.pillage[prov].reward);
      const saved = w.pillage[prov].pillaged;
      w.pillage[prov].pillaged = false;
      const ev = pillageEV(w, me, prov);
      w.pillage[prov].pillaged = saved;
      add({ type: 'PILLAGE', clan: me, place: prov, challenge: true }, ev * 0.9 - 2 * RHO - 0.2);
    }
  }

  // Frigga's Sacrifice
  if (hasEffect(w, me, 'frigga_sacrifice') && p.rage >= 1) {
    const figs = onBoardFigures(w, me)
      .filter((f) => f.kind === 'warrior' && !(f.loc.t === 'place' && f.loc.id === w.doom))
      .slice(0, 2);
    if (figs.length === 2) {
      const stat = bestStat(w, me, STAT_IDS.filter((st) => statGain(w, me, st) > 0));
      const gain = statGain(w, me, stat);
      if (gain > 0) add({ type: 'SACRIFICE', clan: me, figureIds: [figs[0].id, figs[1].id], stat }, gain - 2.2);
    }
  }

  cands.sort((a, b) => b.score - a.score);
  return cands[0]?.action ?? { type: 'PASS', clan: me };
}

// ---------------------------------------------------------------------------------------------
// Prompts
// ---------------------------------------------------------------------------------------------

function chooseDiscard(s: GameState, clan: ClanId): Action {
  const hand = s.players[clan].hand;
  let best = hand[0];
  let bestV = -Infinity;
  for (const c of hand) {
    const v = heldCardWorth(s, c) + noise(s, c.uid.length) * 0.1;
    if (v > bestV) {
      bestV = v;
      best = c;
    }
  }
  return { type: 'DISCARD_KEEP', clan, uid: best.uid };
}

function placeGain(s: GameState, me: ClanId, f: Figure, place: Figure['loc']): number {
  const w = structuredClone(s);
  const ctx = makeCtx(w, me);
  const before = evalFor(w, me, ctx);
  w.figures[f.id].loc = place;
  return evalFor(w, me, ctx) - before;
}

function chooseFreeInvade(s: GameState, clan: ClanId, figureId: string): Action {
  const f = s.figures[figureId];
  let best: Action = { type: 'FREE_INVADE', clan, place: null };
  let bestV = -0.05;
  for (const place of invadePlaces(s, f)) {
    const v = placeGain(s, clan, f, { t: 'place', id: place }) + noise(s, place.length) * 0.02;
    if (v > bestV) {
      bestV = v;
      best = { type: 'FREE_INVADE', clan, place };
    }
  }
  return best;
}

function chooseCall(s: GameState, me: ClanId): Action {
  const b = s.battle!;
  const movers = callMovers(s, me, b.place);
  const pass: Action = { type: 'CALL_MOVE', clan: me, figureId: null };
  if (!movers.length) return pass;

  const mineNow = clanStrengthIn(s, me, b.place);
  const myCard = bestOwnCard(s, me);
  let theirs = 0;
  let enemyFigs = 0;
  for (const o of s.seats) {
    if (o === me) continue;
    const str = clanStrengthIn(s, o, b.place);
    if (str > 0) {
      theirs = Math.max(theirs, str + expectedEnemyCard(s, o));
      enemyFigs += figuresInProvinceArea(s, b.place).filter((f) => f.owner === o).length;
    }
  }
  const axes = STAT_TRACKS.axes[s.players[me].steps.axes];
  const denial = 0.5 * rewardValue(s, b.pillager, s.pillage[b.place].reward);
  const ev = (str: number, figsWorth: number) => {
    if (str <= 0) return 0;
    const pw = theirs <= 0 ? 0.95 : pWin(str + myCard - theirs);
    return pw * (axes + denial + 0.2 * enemyFigs) - (1 - pw) * 0.7 * figsWorth;
  };
  let worthNow = 0;
  for (const f of figuresInProvinceArea(s, b.place)) if (f.owner === me) worthNow += figWorth(s, f);

  let best = pass;
  let bestGain = 0.25;
  const before = ev(mineNow, worthNow);
  for (const f of movers) {
    const w = structuredClone(s);
    w.figures[f.id].loc = { t: 'place', id: b.place };
    const after = clanStrengthIn(w, me, b.place);
    const gain = ev(after, worthNow + figWorth(s, f)) - before;
    if (gain > bestGain) {
      bestGain = gain;
      best = { type: 'CALL_MOVE', clan: me, figureId: f.id };
    }
  }
  return best;
}

function chooseBattleCard(s: GameState, me: ClanId): Action {
  const b = s.battle!;
  const hand = s.players[me].hand;
  const mine = clanStrengthIn(s, me, b.place);
  let theirs = 0;
  let enemyWarriors = 0;
  for (const o of b.participants) {
    if (o === me) continue;
    theirs = Math.max(theirs, clanStrengthIn(s, o, b.place) + expectedEnemyCard(s, o));
    enemyWarriors += figuresInProvinceArea(s, b.place).filter((f) => f.owner === o && f.kind === 'warrior').length;
  }
  const axes = STAT_TRACKS.axes[s.players[me].steps.axes];
  const isPillager = b.pillager === me;
  const reward = isPillager ? rewardValue(s, me, s.pillage[b.place].reward) : 0.5 * rewardValue(s, b.pillager, s.pillage[b.place].reward);
  let lossWorth = 0;
  for (const f of figuresInProvinceArea(s, b.place)) if (f.owner === me) lossWorth += figWorth(s, f);

  let best = hand[0];
  let bestV = -Infinity;
  for (const c of hand) {
    const def = defOf(c);
    let v = def.type === 'battle' ? battleStr(def) : rawCardValue(s, me, c);
    if (def.effect === 'heimdall_watch') v = 0;
    const pw = pWin(mine + v - theirs);
    let winExtra = 0;
    let loseExtra = 0;
    switch (def.effect) {
      case 'thor_hammer':
        winExtra = 3;
        break;
      case 'thor_ascension':
        winExtra = 4;
        break;
      case 'thor_oath':
      case 'frigga_grace':
        winExtra = 2.5;
        break;
      case 'odin_smite':
        winExtra = Math.min(1, enemyWarriors) * 1.2;
        v += Math.min(1, enemyWarriors) * 0.8;
        break;
      case 'loki_trickery':
        loseExtra = 0.7;
        break;
      case 'loki_backstab':
        loseExtra = 1.6;
        break;
      default:
        break;
    }
    const keepCost = heldCardWorth(s, c) * 0.3;
    const value = pw * (axes + reward + winExtra - keepCost) - (1 - pw) * (0.6 * lossWorth - loseExtra);
    // Do not waste premium cards on battles that are already decided in our favour.
    const surplus = Math.max(0, mine + v - theirs - 5) * 0.3;
    const total = value - surplus + noise(s, c.uid.length) * 0.05;
    if (total > bestV) {
      bestV = total;
      best = c;
    }
  }
  return { type: 'BATTLE_CARD', clan: me, uid: best.uid };
}

function chooseSelfPostReveal(s: GameState, me: ClanId): Action {
  const b = s.battle!;
  const cards = postRevealCards(s, me);
  const pass: Action = { type: 'POST_REVEAL', clan: me, uid: null };
  if (!cards.length) return pass;
  const totals = new Map<ClanId, number>();
  for (const c of b.participants) totals.set(c, clanStrengthIn(s, c, b.place) + playedStrength(s, b, c));
  const mine = totals.get(me) ?? 0;
  let theirs = 0;
  for (const [c, t] of totals) if (c !== me) theirs = Math.max(theirs, t);
  const best = cards
    .map((c) => ({ c, v: battleStr(defOf(c)) }))
    .sort((a, d) => a.v - d.v)
    .find((x) => mine + x.v > theirs);
  if (!best) return pass;
  if (mine > theirs + 1) return pass;
  return { type: 'POST_REVEAL', clan: me, uid: best.c.uid };
}

function chooseProtect(s: GameState, me: ClanId): Action {
  const pe = s.pending as Extract<NonNullable<GameState['pending']>, { t: 'protect' }>;
  const rage = s.players[me].rage;
  const budget = Math.min(pe.ids.length, Math.max(0, Math.ceil(rage * 0.6)));
  const ranked = [...pe.ids].sort((a, b) => invadeCost(s, s.figures[b]) - invadeCost(s, s.figures[a]));
  return { type: 'PROTECT', clan: me, ids: ranked.slice(0, budget) };
}

function chooseMoveLeader(s: GameState, me: ClanId): Action {
  const pe = s.pending as Extract<NonNullable<GameState['pending']>, { t: 'moveLeader' }>;
  const f = s.figures[pe.figureId];
  let best: Action = { type: 'MOVE_LEADER', clan: me, place: null };
  let bestV = 0.2;
  for (const place of pe.options) {
    const v = placeGain(s, me, f, { t: 'place', id: place });
    if (v > bestV) {
      bestV = v;
      best = { type: 'MOVE_LEADER', clan: me, place };
    }
  }
  return best;
}

// ---------------------------------------------------------------------------------------------
// Public API
// ---------------------------------------------------------------------------------------------

function fallback(s: GameState): Action {
  const pend = s.pending!;
  const clan = pend.clan;
  switch (pend.t) {
    case 'draft':
      return s.draft!.chosen[clan] !== undefined
        ? { type: 'DRAFT_READY', clan }
        : { type: 'DRAFT_PICK', clan, uid: s.draft!.packs[clan][0].uid };
    case 'action':
      return { type: 'PASS', clan };
    case 'discard':
      return { type: 'DISCARD_KEEP', clan, uid: s.players[clan].hand[0].uid };
    case 'freeInvade':
      return { type: 'FREE_INVADE', clan, place: null };
    case 'succor':
      return { type: 'SUCCOR', clan, accept: false };
    case 'thorsDomain':
      return { type: 'THORS_DOMAIN', clan, accept: false };
    case 'callToBattle':
      return { type: 'CALL_MOVE', clan, figureId: null };
    case 'battleCard':
      return { type: 'BATTLE_CARD', clan, uid: s.players[clan].hand[0].uid };
    case 'postReveal':
      return { type: 'POST_REVEAL', clan, uid: null };
    case 'protect':
      return { type: 'PROTECT', clan, ids: [] };
    case 'retreat':
      return { type: 'RETREAT', clan, accept: false };
    case 'odinsTide':
      return { type: 'TIDE_KEEP', clan, keepId: pend.ids[0] };
    case 'statChoice':
      return { type: 'STAT_CHOICE', clan, stat: pend.options[0] };
    case 'keepCards':
      return { type: 'KEEP_CARDS', clan, uids: [] };
    case 'lokiBlessing':
      return { type: 'LOKI_BLESSING', clan, accept: false };
    case 'moveLeader':
      return { type: 'MOVE_LEADER', clan, place: null };
  }
}

function decide(s: GameState): Action {
  const pend = s.pending!;
  const clan = pend.clan;
  switch (pend.t) {
    case 'draft':
      return chooseDraft(s, clan);
    case 'action':
      return chooseTurn(s, clan);
    case 'discard':
      return chooseDiscard(s, clan);
    case 'freeInvade':
      return chooseFreeInvade(s, clan, pend.figureId);
    case 'succor': {
      const f = eligibleReserve(s, clan, 'warrior');
      const ok = !!f && placeGain(s, clan, f, { t: 'place', id: pend.place }) > 0;
      return { type: 'SUCCOR', clan, accept: ok };
    }
    case 'thorsDomain':
      return { type: 'THORS_DOMAIN', clan, accept: pillageEV(s, clan, pend.place) > 2 * RHO + 0.5 };
    case 'callToBattle':
      return chooseCall(s, clan);
    case 'battleCard':
      return chooseBattleCard(s, clan);
    case 'postReveal':
      return chooseSelfPostReveal(s, clan);
    case 'protect':
      return chooseProtect(s, clan);
    case 'retreat':
      return { type: 'RETREAT', clan, accept: true };
    case 'odinsTide': {
      const ranked = [...pend.ids].sort((a, b) => invadeCost(s, s.figures[b]) - invadeCost(s, s.figures[a]));
      return { type: 'TIDE_KEEP', clan, keepId: ranked[0] };
    }
    case 'statChoice':
      return { type: 'STAT_CHOICE', clan, stat: bestStat(s, clan, pend.options) };
    case 'keepCards': {
      const rage = s.players[clan].rage;
      const played = s.battle?.played[clan] ?? [];
      const keep = played
        .filter((c) => pend.uids.includes(c.uid) && heldCardWorth(s, c) > 2.2)
        .slice(0, Math.max(0, rage - 1))
        .map((c) => c.uid);
      return { type: 'KEEP_CARDS', clan, uids: keep };
    }
    case 'lokiBlessing':
      return { type: 'LOKI_BLESSING', clan, accept: true };
    case 'moveLeader':
      return chooseMoveLeader(s, clan);
  }
}

/** Pick the AI's answer to the current prompt. Always returns an action the engine accepts. */
export function chooseAction(s: GameState): Action | null {
  if (!s.pending) return null;
  let action: Action;
  try {
    action = decide(s);
  } catch {
    action = fallback(s);
  }
  if (validate(s, action) === null) return action;
  const safe = fallback(s);
  return safe;
}

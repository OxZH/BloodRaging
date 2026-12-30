import { START_RESERVE, STAT_TRACKS, legendaryBonus } from '../data/clans';
import { REGION_PROVINCES } from '../data/map';
import { defOf, meta } from './effectRegistry';
import { addLog, gainGlory, pushFront, raiseStat, startDestroy } from './mutators';
import {
  allPillaged,
  clanStrengthIn,
  countEffect,
  equippedCards,
  figuresInProvinceArea,
  hasEffect,
  nextClan,
  onBoardFigures,
  orderFrom,
  statValue,
  valhallaFigures,
} from './selectors';
import type { Age, ClanId, GameState, ProvinceId, Step } from './types';
import { CLAN_IDS, STAT_IDS } from './types';

export const DRAFT_ROUNDS = 6;
export const DEAL_SIZE = 8;

// ---------------------------------------------------------------------------------------------
// Gods' Gifts
// ---------------------------------------------------------------------------------------------

export function enterGods(s: GameState): void {
  s.phase = 'gods';
  s.turn = null;
  const deck = s.decks[s.age];
  const packs = {} as Record<ClanId, typeof deck>;
  for (const clan of orderFrom(s, s.firstPlayer)) packs[clan] = deck.splice(0, DEAL_SIZE);
  s.draft = { round: 0, packs, chosen: {}, ready: [] };
  addLog(s, 'log.ageStart', { age: s.age });
}

/**
 * Gods' Gifts is simultaneous: every clan marks a card from its own pack and presses Ready, in any order.
 * `pending` only names who should answer next (humans first, then AIs) so drivers know whom to wait for;
 * any unready clan may act (see validate()).
 */
export function setDraftPending(s: GameState): void {
  const waiting = s.seats.filter((c) => !s.draft!.ready.includes(c));
  const next = waiting.find((c) => s.players[c].control === 'human') ?? waiting[0];
  s.pending = next ? { t: 'draft', clan: next } : null;
}

/** When every clan is ready: move the chosen cards to hands and pass the packs to the left. */
export function resolveDraftRound(s: GameState): void {
  const d = s.draft!;
  for (const clan of s.seats) {
    const pack = d.packs[clan];
    const i = pack.findIndex((c) => c.uid === d.chosen[clan]);
    s.players[clan].hand.push(pack.splice(i, 1)[0]);
  }
  const next = {} as typeof d.packs;
  for (const clan of s.seats) next[nextClan(s, clan)] = d.packs[clan];
  d.packs = next;
  d.chosen = {};
  d.ready = [];
  d.round += 1;
  if (d.round >= DRAFT_ROUNDS) {
    for (const clan of s.seats) s.hiddenDiscard.push(...d.packs[clan]);
    s.draft = null;
    addLog(s, 'log.draftDone');
    enterAction(s);
  }
}

// ---------------------------------------------------------------------------------------------
// Action phase
// ---------------------------------------------------------------------------------------------

export function enterAction(s: GameState): void {
  s.phase = 'action';
  for (const clan of s.seats) s.players[clan].rage = statValue(s.players[clan], 'rage');
  s.turn = s.firstPlayer;
  addLog(s, 'log.actionStart', { age: s.age });
}

export function actionPhaseOver(s: GameState): boolean {
  return s.seats.every((c) => s.players[c].rage <= 0) || allPillaged(s);
}

function driveAction(s: GameState): void {
  if (actionPhaseOver(s)) {
    enterDiscard(s);
    return;
  }
  let clan = s.turn ?? s.firstPlayer;
  for (let i = 0; i < s.seats.length; i++) {
    if (s.players[clan].rage > 0) {
      s.turn = clan;
      s.pending = { t: 'action', clan };
      return;
    }
    clan = nextClan(s, clan);
  }
  enterDiscard(s);
}

// ---------------------------------------------------------------------------------------------
// Discard
// ---------------------------------------------------------------------------------------------

export function enterDiscard(s: GameState): void {
  s.phase = 'discard';
  s.turn = null;
  if (s.age === 3) {
    for (const clan of s.seats) {
      const hand = s.players[clan].hand;
      if (hand.length) {
        s.discard.push(...hand);
        s.players[clan].hand = [];
      }
    }
    addLog(s, 'log.discardAll');
  }
}

// ---------------------------------------------------------------------------------------------
// Idle driver: decides what happens when the queue is empty and nothing is pending
// ---------------------------------------------------------------------------------------------

export function advance(s: GameState): void {
  switch (s.phase) {
    case 'gods': {
      const d = s.draft;
      if (!d) {
        enterAction(s);
        return;
      }
      setDraftPending(s);
      return;
    }
    case 'action':
      driveAction(s);
      return;
    case 'discard': {
      for (const clan of orderFrom(s, s.firstPlayer)) {
        if (s.players[clan].hand.length > 1) {
          s.pending = { t: 'discard', clan };
          return;
        }
      }
      s.queue.push({ k: 'toQuest' });
      return;
    }
    default:
      return;
  }
}

// ---------------------------------------------------------------------------------------------
// Phase steps (Quest, Ragnarök, Release, End of Age)
// ---------------------------------------------------------------------------------------------

export function questMet(s: GameState, clan: ClanId, defId: string): boolean {
  const rule = meta(defOf({ uid: '', defId })).quest;
  if (!rule) return false;
  if (rule.kind === 'death') return valhallaFigures(s, clan).length >= 4;
  const provinces: ProvinceId[] = rule.kind === 'yggdrasil' ? ['yggdrasil'] : REGION_PROVINCES[rule.region];
  return provinces.some((p) => {
    const mine = clanStrengthIn(s, clan, p);
    if (mine <= 0) return false;
    return s.seats.filter((c) => c !== clan).every((c) => clanStrengthIn(s, c, p) < mine);
  });
}

export function ragnarokGlory(age: Age): number {
  return age === 1 ? 2 : age === 2 ? 3 : 4;
}

export function execPhaseStep(s: GameState, step: Step): void {
  switch (step.k) {
    case 'endTurn':
      if (s.turn) s.turn = nextClan(s, s.turn);
      return;

    case 'toQuest': {
      s.phase = 'quest';
      s.revealSeq += 1;
      s.revealedQuests = [];
      s.questQueue = [];
      for (const clan of orderFrom(s, s.firstPlayer)) {
        for (const card of s.players[clan].quests) s.questQueue.push({ clan, uid: card.uid });
      }
      pushFront(s, { k: 'quest' });
      return;
    }

    case 'quest': {
      const next = s.questQueue.shift();
      if (!next) {
        for (const clan of s.seats) {
          s.discard.push(...s.players[clan].quests);
          s.players[clan].quests = [];
        }
        pushFront(s, { k: 'toRagnarok' });
        return;
      }
      const card = s.players[next.clan].quests.find((c) => c.uid === next.uid)!;
      const def = defOf(card);
      const success = questMet(s, next.clan, def.id);
      s.revealedQuests.push({ clan: next.clan, defId: def.id, success });
      const follow: Step[] = [];
      if (success) {
        const mult = hasEffect(s, next.clan, 'odin_throne') ? 2 : 1;
        const g = (def.glory ?? 0) * mult;
        gainGlory(s, next.clan, g);
        addLog(s, 'log.questSuccess', { clan: next.clan, card: def.id, n: g });
        follow.push({ k: 'statChoice', clan: next.clan, reason: 'quest' });
      } else {
        addLog(s, 'log.questFail', { clan: next.clan, card: def.id });
      }
      follow.push({ k: 'quest' });
      pushFront(s, ...follow);
      return;
    }

    case 'toRagnarok':
      s.phase = 'ragnarok';
      pushFront(s, { k: 'conquest' }, { k: 'doom' }, { k: 'wipe' }, { k: 'toRelease' });
      return;

    case 'conquest':
      // CUSTOM TIMING: Thor's Conquest scores immediately before the Age III Ragnarök wipe.
      if (s.age !== 3) return;
      for (const clan of s.seats) {
        const n = countEffect(s, clan, 'thor_conquest');
        if (n === 0) continue;
        const figs = onBoardFigures(s, clan).length;
        const g = 3 * figs * n;
        if (g > 0) {
          gainGlory(s, clan, g);
          addLog(s, 'log.conquest', { clan, n: g });
        }
      }
      return;

    case 'doom': {
      if (!s.doom) return;
      addLog(s, 'log.ragnarok', { place: s.doom });
      const ids = figuresInProvinceArea(s, s.doom).map((f) => f.id);
      startDestroy(s, ids, 'ragnarok');
      return;
    }

    case 'wipe': {
      if (s.doom) s.ragnarok.destroyed.push(s.doom);
      // CUSTOM RULE: every figure still on the board returns to its owner's Reserve.
      let n = 0;
      for (const f of Object.values(s.figures)) {
        if (f.loc.t === 'place') {
          f.loc = { t: 'reserve' };
          n += 1;
        }
      }
      addLog(s, 'log.wipe', { n });
      s.doom = s.age === 1 ? s.ragnarok.sequence[1] : s.age === 2 ? s.ragnarok.sequence[2] : null;
      return;
    }

    case 'toRelease':
      s.phase = 'release';
      pushFront(s, { k: 'release' }, { k: 'endAge' });
      return;

    case 'release': {
      for (const clan of s.seats) {
        const figs = valhallaFigures(s, clan);
        if (!figs.length) continue;
        let per = 0;
        for (const c of equippedCards(s.players[clan])) per += meta(defOf(c)).releaseGlory ?? 0;
        for (const f of figs) f.loc = { t: 'reserve' };
        const g = per * figs.length;
        if (g > 0) gainGlory(s, clan, g);
        addLog(s, 'log.release', { clan, n: figs.length, g });
      }
      return;
    }

    case 'endAge': {
      if (s.age < 3) {
        for (const p of Object.values(s.pillage)) p.pillaged = false;
        s.firstPlayer = nextClan(s, s.firstPlayer);
        s.age = (s.age + 1) as Age;
        addLog(s, 'log.endAge', { age: s.age - 1 });
        enterGods(s);
      } else {
        finishGame(s);
      }
      return;
    }

    default:
      return;
  }
}

export function finalBonus(s: GameState, clan: ClanId): number {
  let bonus = 0;
  for (const st of STAT_IDS) bonus += legendaryBonus(s.players[clan].steps[st]);
  return bonus;
}

export function finishGame(s: GameState): void {
  s.phase = 'gameover';
  s.turn = null;
  const scores = {} as NonNullable<GameState['finalScores']>;
  let best = -1;
  for (const clan of s.seats) {
    const bonus = finalBonus(s, clan);
    const glory = s.players[clan].glory;
    scores[clan] = { glory, bonus, total: glory + bonus };
    if (bonus > 0) addLog(s, 'log.legendary', { clan, n: bonus });
    best = Math.max(best, glory + bonus);
  }
  for (const clan of s.seats) s.players[clan].glory = scores[clan].total;
  s.finalScores = scores;
  // Tie-break: higher total stat steps, then seat order.
  const top = s.seats.filter((c) => scores[c].total === best);
  top.sort((a, b) => stepSum(s, b) - stepSum(s, a));
  s.winner = top[0];
  addLog(s, 'log.gameOver', { clan: s.winner });
}

function stepSum(s: GameState, clan: ClanId): number {
  return STAT_IDS.reduce((n, st) => n + s.players[clan].steps[st], 0);
}

export { CLAN_IDS, START_RESERVE, STAT_TRACKS, raiseStat };

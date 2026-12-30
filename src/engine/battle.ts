import { defOf, meta } from './effectRegistry';
import {
  addLog,
  applyPillageReward,
  gainGlory,
  gainRage,
  pushFront,
  raiseAllStats,
  removeFromHand,
  startDestroy,
} from './mutators';
import {
  callMovers,
  clanStrengthIn,
  eligibleReserve,
  emptyVillages,
  equippedCards,
  figuresAt,
  figuresInProvinceArea,
  hasEffect,
  isHornsFull,
  livingAdjacent,
  monsterMeta,
  nextClan,
  orderFrom,
  statValue,
} from './selectors';
import type { BattleState, CardInstance, ClanId, GameState, ProvinceId, Step } from './types';

// ---------------------------------------------------------------------------------------------
// Card values
// ---------------------------------------------------------------------------------------------

export function playedOf(b: BattleState, clan: ClanId): CardInstance[] {
  return b.played[clan] ?? [];
}

/** STR value of a revealed card with Heimdall's Sight (X) counted as 0. */
export function rawCardValue(s: GameState, clan: ClanId, card: CardInstance): number {
  const def = defOf(card);
  if (def.type === 'battle') return typeof def.str === 'number' ? def.str : 0;
  if (def.type === 'quest') {
    let best = 0;
    for (const c of equippedCards(s.players[clan])) best = Math.max(best, meta(defOf(c)).questAsBattle ?? 0);
    return best;
  }
  return 0;
}

export function cardValue(s: GameState, b: BattleState, clan: ClanId, card: CardInstance): number {
  const def = defOf(card);
  if (def.type === 'battle' && def.str === 'X') {
    let best = 0;
    for (const other of b.participants) {
      if (other === clan) continue;
      for (const c of playedOf(b, other)) best = Math.max(best, rawCardValue(s, other, c));
    }
    return best;
  }
  return rawCardValue(s, clan, card);
}

export function playedStrength(s: GameState, b: BattleState, clan: ClanId): number {
  return playedOf(b, clan).reduce((sum, c) => sum + cardValue(s, b, clan, c), 0);
}

function textActive(b: BattleState, clan: ClanId, effect: string): boolean {
  if (b.canceled[clan]) return false;
  return playedOf(b, clan).some((c) => defOf(c).effect === effect);
}

function enemyDestroyedCount(s: GameState, b: BattleState, clan: ClanId): number {
  return b.destroyedIds.filter((id) => s.figures[id].owner !== clan).length;
}

// ---------------------------------------------------------------------------------------------
// Start
// ---------------------------------------------------------------------------------------------

export function startPillage(s: GameState, clan: ClanId, place: ProvinceId, challenge: boolean): void {
  s.battle = {
    place,
    pillager: clan,
    challenge,
    stage: 'call',
    callOrder: orderFrom(s, nextClan(s, clan)),
    callCursor: 0,
    callPasses: 0,
    participants: [],
    order: [],
    cursor: 0,
    postPasses: 0,
    played: {},
    revealed: false,
    canceled: {},
    tideDone: [],
    blessingDone: [],
    destroyedIds: [],
    winner: undefined,
    strength: {},
    unitsAtCompare: {},
    pillageSuccess: false,
    noContest: false,
    notes: [],
  };
  addLog(s, challenge ? 'log.pillageChallenge' : 'log.pillageStart', { clan, place });
  pushFront(s, { k: 'battle' });
}

// ---------------------------------------------------------------------------------------------
// Step dispatcher
// ---------------------------------------------------------------------------------------------

export function execBattleStep(s: GameState, step: Step): void {
  switch (step.k) {
    case 'battle':
      return advanceBattle(s);
    case 'bSmite':
      return stepSmite(s);
    case 'bTide':
      return stepTide(s);
    case 'bCompare':
      return stepCompare(s);
    case 'bLosers':
      return stepLosers(s);
    case 'bBlessing':
      return stepBlessing(s);
    case 'bRewards':
      return stepRewards(s);
    case 'bGlory':
      return stepGlory(s);
    case 'bCards':
      return stepCards(s);
    case 'bEnd':
      return stepEnd(s);
    default:
      return;
  }
}

function advanceBattle(s: GameState): void {
  const b = s.battle;
  if (!b) return;
  if (b.stage === 'call') return advanceCall(s, b);
  if (b.stage === 'cards') return advanceCards(s, b);
  if (b.stage === 'post') return advancePost(s, b);
}

// --- Call to Battle --------------------------------------------------------------------------

function advanceCall(s: GameState, b: BattleState): void {
  const n = b.callOrder.length;
  if (emptyVillages(s, b.place) <= 0 || b.callPasses >= n) return finishCall(s, b);
  const clan = b.callOrder[b.callCursor % n];
  if (callMovers(s, clan, b.place).length === 0) {
    b.callPasses += 1;
    b.callCursor += 1;
    pushFront(s, { k: 'battle' });
    return;
  }
  s.pending = { t: 'callToBattle', clan };
}

export function handleCallMove(s: GameState, clan: ClanId, figureId: string | null): void {
  const b = s.battle!;
  if (figureId) {
    s.figures[figureId].loc = { t: 'place', id: b.place };
    b.callPasses = 0;
    addLog(s, 'log.callMove', { clan, place: b.place });
  } else {
    b.callPasses += 1;
  }
  b.callCursor += 1;
  pushFront(s, { k: 'battle' });
}

function finishCall(s: GameState, b: BattleState): void {
  const present = new Set(figuresInProvinceArea(s, b.place).map((f) => f.owner));
  b.participants = s.seats.filter((c) => present.has(c));
  const enemies = b.participants.filter((c) => c !== b.pillager);
  b.order = orderFrom(s, b.pillager).filter((c) => b.participants.includes(c));
  b.cursor = 0;
  if (enemies.length === 0) {
    b.noContest = true;
    b.winner = b.pillager;
    b.pillageSuccess = true;
    b.stage = 'resolve';
    b.unitsAtCompare = {
      [b.pillager]: figuresInProvinceArea(s, b.place)
        .filter((f) => f.owner === b.pillager)
        .map((f) => f.id),
    };
    addLog(s, 'log.noContest', { clan: b.pillager, place: b.place });
    pushFront(s, { k: 'bRewards' }, { k: 'bEnd' });
    return;
  }
  b.stage = 'cards';
  pushFront(s, { k: 'battle' });
}

// --- Cards -----------------------------------------------------------------------------------

function advanceCards(s: GameState, b: BattleState): void {
  while (b.cursor < b.order.length) {
    const clan = b.order[b.cursor];
    if (b.played[clan] !== undefined) {
      b.cursor += 1;
      continue;
    }
    if (s.players[clan].hand.length === 0) {
      b.played[clan] = [];
      b.cursor += 1;
      continue;
    }
    s.pending = { t: 'battleCard', clan };
    return;
  }
  revealCards(s, b);
}

export function handleBattleCard(s: GameState, clan: ClanId, uid: string): void {
  const b = s.battle!;
  const card = removeFromHand(s, clan, uid)!;
  b.played[clan] = [card];
  b.cursor += 1;
  pushFront(s, { k: 'battle' });
}

function revealCards(s: GameState, b: BattleState): void {
  b.revealed = true;
  s.revealSeq += 1;
  for (const c of b.participants) {
    b.canceled[c] = b.participants.some(
      (o) => o !== c && playedOf(b, o).some((card) => defOf(card).effect === 'thor_primacy'),
    );
  }
  for (const c of b.order) {
    for (const card of playedOf(b, c)) addLog(s, 'log.reveal', { clan: c, card: card.defId });
  }

  const watchers = b.participants.filter((c) => textActive(b, c, 'heimdall_watch'));
  if (watchers.length > 0) {
    let total = 0;
    for (const c of b.participants) total += playedStrength(s, b, c);
    for (const w of watchers) {
      gainGlory(s, w, total);
      addLog(s, 'log.watch', { clan: w, n: total });
    }
    for (const c of b.participants) {
      s.discard.push(...playedOf(b, c));
    }
    b.played = {};
    b.canceled = {};
    b.revealed = false;
    b.cursor = 0;
    pushFront(s, { k: 'battle' });
    return;
  }
  b.stage = 'post';
  b.cursor = 0;
  b.postPasses = 0;
  pushFront(s, { k: 'battle' });
}

// --- Post-reveal (Heimdall's Eye / Gaze) ---------------------------------------------------------

export function postRevealCards(s: GameState, clan: ClanId): CardInstance[] {
  return s.players[clan].hand.filter((c) => meta(defOf(c)).postReveal);
}

function advancePost(s: GameState, b: BattleState): void {
  const n = b.order.length;
  while (b.postPasses < n) {
    const clan = b.order[b.cursor % n];
    if (postRevealCards(s, clan).length > 0) {
      s.pending = { t: 'postReveal', clan };
      return;
    }
    b.postPasses += 1;
    b.cursor += 1;
  }
  b.stage = 'resolve';
  pushFront(s, { k: 'bSmite' }, { k: 'bTide' }, { k: 'bCompare' });
}

export function handlePostReveal(s: GameState, clan: ClanId, uid: string | null): void {
  const b = s.battle!;
  if (uid) {
    const card = removeFromHand(s, clan, uid)!;
    (b.played[clan] ??= []).push(card);
    b.postPasses = 0;
    addLog(s, 'log.postPlay', { clan, card: card.defId });
  } else {
    b.postPasses += 1;
  }
  b.cursor += 1;
  pushFront(s, { k: 'battle' });
}

// --- Pre-comparison destruction -----------------------------------------------------------------

function stepSmite(s: GameState): void {
  const b = s.battle!;
  const smiteCount: Partial<Record<ClanId, number>> = {};
  for (const c of b.participants) {
    if (textActive(b, c, 'odin_smite')) {
      smiteCount[c] = playedOf(b, c).filter((x) => defOf(x).effect === 'odin_smite').length;
    }
  }
  const ids: string[] = [];
  for (const target of b.participants) {
    let n = 0;
    for (const c of b.participants) if (c !== target) n += smiteCount[c] ?? 0;
    if (n === 0) continue;
    const warriors = figuresAt(s, b.place).filter((f) => f.owner === target && f.kind === 'warrior');
    for (const w of warriors.slice(0, n)) ids.push(w.id);
    if (warriors.length) addLog(s, 'log.smite', { clan: target, n: Math.min(n, warriors.length) });
  }
  startDestroy(s, ids, 'smite');
}

function tideActive(b: BattleState): boolean {
  return b.participants.some((c) => textActive(b, c, 'odin_tide'));
}

function stepTide(s: GameState): void {
  const b = s.battle!;
  if (!tideActive(b)) return;
  for (const clan of b.participants) {
    if (b.tideDone.includes(clan)) continue;
    b.tideDone.push(clan);
    const figs = figuresInProvinceArea(s, b.place).filter((f) => f.owner === clan);
    if (figs.length >= 2) {
      s.pending = { t: 'odinsTide', clan, ids: figs.map((f) => f.id) };
      pushFront(s, { k: 'bTide' });
      return;
    }
  }
}

export function handleTideKeep(s: GameState, ids: string[], keepId: string): void {
  startDestroy(
    s,
    ids.filter((id) => id !== keepId),
    'tide',
  );
}

// --- Compare -----------------------------------------------------------------------------------

function stepCompare(s: GameState): void {
  const b = s.battle!;
  let best = -1;
  const snapshot: Partial<Record<ClanId, string[]>> = {};
  for (const clan of b.participants) {
    snapshot[clan] = playedOf(b, clan).map((c) => c.defId);
    const units = clanStrengthIn(s, clan, b.place);
    const card = playedStrength(s, b, clan);
    b.strength[clan] = { units, card, total: units + card };
    b.unitsAtCompare[clan] = figuresInProvinceArea(s, b.place)
      .filter((f) => f.owner === clan)
      .map((f) => f.id);
    best = Math.max(best, units + card);
    addLog(s, 'log.battleStr', { clan, n: units + card });
  }
  const top = b.participants.filter((c) => b.strength[c]!.total === best);
  b.revealedSnapshot = snapshot;
  b.winner = top.length === 1 ? top[0] : null;
  b.pillageSuccess = b.winner === b.pillager;
  if (b.winner) addLog(s, 'log.battleWin', { clan: b.winner, place: b.place });
  else addLog(s, 'log.battleTie', { place: b.place });
  pushFront(
    s,
    { k: 'bLosers' },
    { k: 'bBlessing' },
    { k: 'bRewards' },
    { k: 'bGlory' },
    { k: 'bCards' },
    { k: 'bEnd' },
  );
}

function stepLosers(s: GameState): void {
  const b = s.battle!;
  const losers = b.participants.filter((c) => c !== b.winner);
  const ids = figuresInProvinceArea(s, b.place)
    .filter((f) => losers.includes(f.owner))
    .map((f) => f.id);
  startDestroy(s, ids, 'battle_loss');
}

function stepBlessing(s: GameState): void {
  const b = s.battle!;
  const losers = b.participants.filter((c) => c !== b.winner);
  for (const clan of losers) {
    if (b.blessingDone.includes(clan)) continue;
    b.blessingDone.push(clan);
    if (
      hasEffect(s, clan, 'loki_blessing') &&
      eligibleReserve(s, clan, 'warrior') &&
      emptyVillages(s, b.place) > 0 &&
      !isHornsFull(s, clan)
    ) {
      s.pending = { t: 'lokiBlessing', clan, place: b.place };
      pushFront(s, { k: 'bBlessing' });
      return;
    }
  }
}

export function handleLokiBlessing(s: GameState, clan: ClanId, accept: boolean): void {
  const b = s.battle!;
  if (!accept) return;
  const w = eligibleReserve(s, clan, 'warrior');
  if (!w) return;
  w.loc = { t: 'place', id: b.place };
  addLog(s, 'log.blessing', { clan, place: b.place });
}

// --- Rewards -----------------------------------------------------------------------------------

function stepRewards(s: GameState): void {
  const b = s.battle!;
  if (!b.pillageSuccess) return;
  const clan = b.pillager;
  const reward = s.pillage[b.place].reward;
  s.pillage[b.place].pillaged = true;
  addLog(s, 'log.pillageWin', { clan, place: b.place });
  applyPillageReward(s, clan, reward);

  const here = figuresInProvinceArea(s, b.place).filter((f) => f.owner === clan);
  if (here.some((f) => monsterMeta(f)?.doubleReward)) applyPillageReward(s, clan, reward);

  const extra: Step[] = [];
  const leader = here.find((f) => f.kind === 'leader');
  if (leader) {
    const leaderCard = s.players[clan].slots.leader;
    const mode = leaderCard ? meta(defOf(leaderCard)).leader : undefined;
    if (mode === 'stat') extra.push({ k: 'statChoice', clan, reason: 'lord_axes' });
    if (mode === 'allStats') raiseAllStats(s, clan);
    if (mode === 'move' && leader.loc.t === 'place' && leader.loc.id === b.place) {
      const options = livingAdjacent(s, b.place).filter((p) => emptyVillages(s, p) > 0);
      if (options.length) s.pending = { t: 'moveLeader', clan, figureId: leader.id, options };
    }
  }
  if (textActive(b, clan, 'frigga_grace')) {
    extra.push({
      k: 'statChoice',
      clan,
      reason: 'frigga_grace',
      exclude: reward.kind === 'stat' ? [reward.stat] : [],
    });
  }
  if (extra.length) pushFront(s, ...extra);
}

export function handleMoveLeader(s: GameState, figureId: string, place: ProvinceId | null): void {
  if (!place) return;
  s.figures[figureId].loc = { t: 'place', id: place };
  addLog(s, 'log.leaderMove', { clan: s.figures[figureId].owner, place });
}

// --- Glory & card effects ------------------------------------------------------------------------

function stepGlory(s: GameState): void {
  const b = s.battle!;
  if (b.noContest) return;
  const winner = b.winner;
  if (winner) {
    const g = statValue(s.players[winner], 'axes');
    gainGlory(s, winner, g);
    addLog(s, 'log.battleGlory', { clan: winner, n: g });
  }
  const extra: Step[] = [];
  for (const clan of b.participants) {
    const won = winner === clan;
    const lost = !won;
    if (!b.canceled[clan]) {
      for (const card of playedOf(b, clan)) {
        switch (defOf(card).effect) {
          case 'thor_hammer':
            if (won) {
              gainGlory(s, clan, 3);
              addLog(s, 'log.gloryGain', { clan, n: 3 });
            }
            break;
          case 'thor_oath':
            if (won) extra.push({ k: 'statChoice', clan, reason: 'thor_oath' });
            break;
          case 'thor_ascension':
            if (won) {
              gainRage(s, clan, 3);
              gainGlory(s, clan, 3);
              addLog(s, 'log.ascension', { clan });
            }
            break;
          case 'loki_trickery':
            if (lost && winner) {
              const n = Math.min(1, s.players[winner].rage);
              gainRage(s, winner, -n);
              gainRage(s, clan, n);
              addLog(s, 'log.stealRage', { clan, from: winner, n });
            }
            break;
          case 'loki_backstab':
            if (lost && winner) {
              const n = Math.min(2, s.players[winner].glory);
              gainGlory(s, winner, -n);
              gainGlory(s, clan, n);
              addLog(s, 'log.stealGlory', { clan, from: winner, n });
            }
            break;
          case 'odin_judgement': {
            const n = 2 * b.destroyedIds.length;
            if (n > 0) {
              gainGlory(s, clan, n);
              addLog(s, 'log.gloryGain', { clan, n });
            }
            break;
          }
          default:
            break;
        }
      }
    }
    const enemyDead = enemyDestroyedCount(s, b, clan);
    if (hasEffect(s, clan, 'thor_glory') && enemyDead >= 2) {
      gainGlory(s, clan, 2);
      addLog(s, 'log.gloryGain', { clan, n: 2 });
    }
    const hasValkyrie = (b.unitsAtCompare[clan] ?? []).some((id) => monsterMeta(s.figures[id])?.valkyrie);
    if (hasValkyrie && enemyDead > 0) {
      gainGlory(s, clan, 2 * enemyDead);
      addLog(s, 'log.gloryGain', { clan, n: 2 * enemyDead });
    }
  }
  if (extra.length) pushFront(s, ...extra);
}

// --- Cards after battle ----------------------------------------------------------------------------

function stepCards(s: GameState): void {
  const b = s.battle!;
  const winner = b.winner;
  for (const clan of b.participants) {
    if (clan === winner) continue;
    const cards = playedOf(b, clan);
    s.players[clan].hand.push(...cards);
    b.played[clan] = [];
  }
  if (!winner) return;
  const cards = playedOf(b, winner);
  const poisoner = b.participants.find((c) => c !== winner && textActive(b, c, 'loki_poison'));
  if (poisoner && cards.length) {
    s.players[poisoner].hand.push(...cards);
    b.played[winner] = [];
    addLog(s, 'log.poison', { clan: poisoner, from: winner, n: cards.length });
    return;
  }
  if (cards.length && hasEffect(s, winner, 'tyr_prowess') && s.players[winner].rage >= 1) {
    s.pending = { t: 'keepCards', clan: winner, uids: cards.map((c) => c.uid) };
    return;
  }
  s.discard.push(...cards);
  b.played[winner] = [];
}

export function handleKeepCards(s: GameState, clan: ClanId, keep: string[]): void {
  const b = s.battle!;
  const cards = playedOf(b, clan);
  for (const card of cards) {
    if (keep.includes(card.uid)) {
      gainRage(s, clan, -1);
      s.players[clan].hand.push(card);
      addLog(s, 'log.keepCard', { clan, card: card.defId });
    } else {
      s.discard.push(card);
    }
  }
  b.played[clan] = [];
}

// --- End -------------------------------------------------------------------------------------------

function stepEnd(s: GameState): void {
  const b = s.battle!;
  s.lastBattle = {
    id: s.logSeq,
    place: b.place,
    pillager: b.pillager,
    participants: b.participants,
    played: b.revealedSnapshot ?? {},
    strength: b.strength,
    winner: b.winner ?? null,
    destroyed: b.destroyedIds,
    pillageSuccess: b.pillageSuccess,
    noContest: b.noContest,
  };
  s.battle = null;
}

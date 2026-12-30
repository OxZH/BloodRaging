import { MAX_RAGE, MAX_STEP } from '../data/clans';
import { defOf, meta } from './effectRegistry';
import { equippedCards, isShipLike } from './selectors';
import type { CardInstance, ClanId, DestroyCause, Figure, GameState, Location, PillageReward, Step, StatId } from './types';
import { STAT_IDS } from './types';

export function addLog(s: GameState, key: string, params: Record<string, string | number> = {}): void {
  const entry = { id: ++s.logSeq, key, params };
  s.log.push(entry);
  if (s.log.length > 400) s.log.splice(0, s.log.length - 400);
  if (s.battle) s.battle.notes.push(entry);
}

export function pushFront(s: GameState, ...steps: Step[]): void {
  s.queue.unshift(...steps);
}

export function gainGlory(s: GameState, clan: ClanId, n: number): void {
  s.players[clan].glory = Math.max(0, s.players[clan].glory + n);
}

export function gainRage(s: GameState, clan: ClanId, n: number): void {
  const p = s.players[clan];
  p.rage = Math.max(0, Math.min(MAX_RAGE, p.rage + n));
}

export function canRaise(s: GameState, clan: ClanId, stat: StatId): boolean {
  return s.players[clan].steps[stat] < MAX_STEP;
}

export function raiseStat(s: GameState, clan: ClanId, stat: StatId): boolean {
  if (!canRaise(s, clan, stat)) return false;
  s.players[clan].steps[stat] += 1;
  addLog(s, 'log.statUp', { clan, stat });
  return true;
}

export function raiseAllStats(s: GameState, clan: ClanId): void {
  for (const st of STAT_IDS) raiseStat(s, clan, st);
}

export function applyPillageReward(s: GameState, clan: ClanId, reward: PillageReward): void {
  if (reward.kind === 'stat') {
    raiseStat(s, clan, reward.stat);
  } else if (reward.kind === 'glory') {
    gainGlory(s, clan, reward.amount);
    addLog(s, 'log.gloryGain', { clan, n: reward.amount });
  } else {
    raiseAllStats(s, clan);
  }
}

export function setLoc(s: GameState, id: string, loc: Location): void {
  s.figures[id].loc = loc;
}

export function removeFromHand(s: GameState, clan: ClanId, uid: string): CardInstance | undefined {
  const hand = s.players[clan].hand;
  const i = hand.findIndex((c) => c.uid === uid);
  if (i < 0) return undefined;
  return hand.splice(i, 1)[0];
}

export function startDestroy(s: GameState, ids: string[], cause: DestroyCause): void {
  if (!ids.length) return;
  pushFront(s, { k: 'destroy', ids: [...new Set(ids)], cause, stage: 'protect', asked: [] });
}

/** Glory a clan earns when this figure is destroyed (ship upgrade cards). */
export function shipGloryFor(s: GameState, f: Figure): number {
  if (!isShipLike(f)) return 0;
  let total = 0;
  for (const c of equippedCards(s.players[f.owner])) {
    total += meta(defOf(c)).shipGlory ?? 0;
  }
  return total;
}

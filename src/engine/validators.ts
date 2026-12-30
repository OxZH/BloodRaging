import { isFjord } from '../data/map';
import { callMovers, marchableFigures } from './selectors';
import { postRevealCards } from './battle';
import { defOf, isPlayableUpgrade } from './effectRegistry';
import {
  emptyVillages,
  equippedCards,
  eligibleReserve,
  hasEffect,
  hasPresence,
  invadeCost,
  isDestroyed,
  isHornsFull,
  onBoardFigures,
  placeError,
  upgradeCost,
} from './selectors';
import { canRaise } from './mutators';
import type { Action, ActionType, GameState, PendingType, PlaceId, ProvinceId, FigureKind } from './types';

/** Which prompt each action answers. */
export const ACTION_PENDING: Record<ActionType, PendingType> = {
  DRAFT_PICK: 'draft',
  DRAFT_READY: 'draft',
  DRAFT_UNREADY: 'draft',
  INVADE: 'action',
  MARCH: 'action',
  UPGRADE: 'action',
  COMMIT_QUEST: 'action',
  PILLAGE: 'action',
  SACRIFICE: 'action',
  PASS: 'action',
  DISCARD_KEEP: 'discard',
  FREE_INVADE: 'freeInvade',
  SUCCOR: 'succor',
  THORS_DOMAIN: 'thorsDomain',
  CALL_MOVE: 'callToBattle',
  BATTLE_CARD: 'battleCard',
  POST_REVEAL: 'postReveal',
  PROTECT: 'protect',
  RETREAT: 'retreat',
  TIDE_KEEP: 'odinsTide',
  STAT_CHOICE: 'statChoice',
  KEEP_CARDS: 'keepCards',
  LOKI_BLESSING: 'lokiBlessing',
  MOVE_LEADER: 'moveLeader',
};

export type ErrorCode =
  | 'wrongPrompt'
  | 'zeroRage'
  | 'lowRage'
  | 'noFigure'
  | 'notInReserve'
  | 'horns'
  | 'full'
  | 'destroyed'
  | 'yggdrasil'
  | 'fjordOnly'
  | 'landOnly'
  | 'noSlot'
  | 'needReplace'
  | 'unimplemented'
  | 'badCard'
  | 'noPresence'
  | 'pillaged'
  | 'notPillaged'
  | 'illegal'
  | 'noEffect';

export function invadeError(s: GameState, clan: string, figureId: string, place: PlaceId, free: boolean): ErrorCode | null {
  const f = s.figures[figureId];
  if (!f || f.owner !== clan) return 'noFigure';
  const p = s.players[f.owner];
  const fromValhalla = f.loc.t === 'valhalla';
  if (!free) {
    if (f.loc.t === 'reserve') {
      if (invadeCost(s, f) > p.rage) return 'lowRage';
    } else if (fromValhalla) {
      if (!hasEffect(s, f.owner, 'frigga_domain')) return 'notInReserve';
      if (p.rage < 1) return 'lowRage';
    } else return 'notInReserve';
  } else if (f.loc.t !== 'reserve') {
    return 'notInReserve';
  }
  if (isHornsFull(s, f.owner)) return 'horns';
  const err = placeError(s, f, place);
  return err;
}

export function validate(s: GameState, a: Action): ErrorCode | null {
  const pend = s.pending;
  if (a.type === 'DRAFT_PICK' || a.type === 'DRAFT_READY' || a.type === 'DRAFT_UNREADY') {
    // Gods' Gifts is simultaneous: any clan may act on its own pack, regardless of whom `pending` names.
    if (s.phase !== 'gods' || !s.draft || !s.seats.includes(a.clan)) return 'wrongPrompt';
  } else if (!pend || pend.t !== ACTION_PENDING[a.type] || pend.clan !== a.clan) {
    return 'wrongPrompt';
  }
  const p = s.players[a.clan];

  switch (a.type) {
    case 'DRAFT_PICK': {
      if (s.draft!.ready.includes(a.clan)) return 'illegal';
      const pack = s.draft!.packs[a.clan] ?? [];
      return pack.some((c) => c.uid === a.uid) ? null : 'badCard';
    }

    case 'DRAFT_READY':
      return s.draft!.chosen[a.clan] !== undefined && !s.draft!.ready.includes(a.clan) ? null : 'illegal';

    case 'DRAFT_UNREADY':
      return s.draft!.ready.includes(a.clan) ? null : 'illegal';

    case 'PASS':
      return null;

    case 'INVADE':
      if (p.rage <= 0) return 'zeroRage';
      return invadeError(s, a.clan, a.figureId, a.place, false);

    case 'MARCH': {
      if (p.rage <= 0) return 'zeroRage';
      if (p.rage < 1) return 'lowRage';
      if (isFjord(a.from) || isFjord(a.to)) return 'illegal';
      if (a.from === a.to) return 'illegal';
      if (isDestroyed(s, a.to)) return 'destroyed';
      if (!a.figureIds.length) return 'noFigure';
      const movable = new Set(marchableFigures(s, a.clan, a.from).map((f) => f.id));
      if (new Set(a.figureIds).size !== a.figureIds.length) return 'illegal';
      if (!a.figureIds.every((id) => movable.has(id))) return 'noFigure';
      if (emptyVillages(s, a.to) < a.figureIds.length) return 'full';
      return null;
    }

    case 'UPGRADE': {
      if (p.rage <= 0) return 'zeroRage';
      const card = p.hand.find((c) => c.uid === a.uid);
      if (!card) return 'badCard';
      const def = defOf(card);
      if (def.type !== 'clan' && def.type !== 'unit') return 'badCard';
      if (!isPlayableUpgrade(def)) return 'unimplemented';
      if (upgradeCost(s, a.clan, def) > p.rage) return 'lowRage';
      const slotList =
        def.type === 'clan' ? p.slots.clan : def.slot === 'monster' ? p.slots.monster : null;
      if (slotList) {
        const free = slotList.findIndex((c) => c === null);
        if (a.replaceIndex === undefined) {
          if (free < 0) return 'needReplace';
        } else if (a.replaceIndex < 0 || a.replaceIndex >= slotList.length) return 'noSlot';
      }
      return null;
    }

    case 'COMMIT_QUEST': {
      if (p.rage <= 0) return 'zeroRage';
      const card = p.hand.find((c) => c.uid === a.uid);
      return card && defOf(card).type === 'quest' ? null : 'badCard';
    }

    case 'PILLAGE': {
      if (p.rage <= 0) return 'zeroRage';
      if (isDestroyed(s, a.place)) return 'destroyed';
      if (!hasPresence(s, a.clan, a.place)) return 'noPresence';
      if (a.challenge) {
        if (!hasEffect(s, a.clan, 'tyr_challenge')) return 'noEffect';
        if (!s.pillage[a.place].pillaged) return 'notPillaged';
        if (p.rage < 2) return 'lowRage';
        return null;
      }
      if (s.pillage[a.place].pillaged) return 'pillaged';
      return null;
    }

    case 'SACRIFICE': {
      if (p.rage <= 0) return 'zeroRage';
      if (!hasEffect(s, a.clan, 'frigga_sacrifice')) return 'noEffect';
      const mine = new Set(onBoardFigures(s, a.clan).map((f) => f.id));
      const [x, y] = a.figureIds;
      if (x === y || !mine.has(x) || !mine.has(y)) return 'noFigure';
      return canRaise(s, a.clan, a.stat) ? null : 'illegal';
    }

    case 'DISCARD_KEEP':
      return a.uid && p.hand.some((c) => c.uid === a.uid) ? null : 'badCard';

    case 'FREE_INVADE': {
      if (a.place === null) return null;
      const pe = pend as Extract<typeof pend, { t: 'freeInvade' }>;
      return invadeError(s, a.clan, pe.figureId, a.place, true);
    }

    case 'SUCCOR':
    case 'LOKI_BLESSING': {
      if (!a.accept) return null;
      if (!eligibleReserve(s, a.clan, 'warrior')) return 'notInReserve';
      if (isHornsFull(s, a.clan)) return 'horns';
      const place = (pend as { place: ProvinceId }).place;
      return emptyVillages(s, place) > 0 ? null : 'full';
    }

    case 'THORS_DOMAIN':
      if (!a.accept) return null;
      return p.rage >= 2 ? null : 'lowRage';

    case 'CALL_MOVE': {
      if (a.figureId === null) return null;
      const b = s.battle;
      if (!b) return 'illegal';
      return callMovers(s, a.clan, b.place).some((f) => f.id === a.figureId) ? null : 'noFigure';
    }

    case 'BATTLE_CARD':
      return a.uid && p.hand.some((c) => c.uid === a.uid) ? null : 'badCard';

    case 'POST_REVEAL':
      if (a.uid === null) return null;
      return postRevealCards(s, a.clan).some((c) => c.uid === a.uid) ? null : 'badCard';

    case 'PROTECT': {
      const pe = pend as Extract<typeof pend, { t: 'protect' }>;
      if (!a.ids.every((id) => pe.ids.includes(id))) return 'noFigure';
      return a.ids.length <= p.rage ? null : 'lowRage';
    }

    case 'RETREAT':
      return null;

    case 'TIDE_KEEP': {
      const pe = pend as Extract<typeof pend, { t: 'odinsTide' }>;
      return pe.ids.includes(a.keepId) ? null : 'noFigure';
    }

    case 'STAT_CHOICE': {
      const pe = pend as Extract<typeof pend, { t: 'statChoice' }>;
      return pe.options.includes(a.stat) ? null : 'illegal';
    }

    case 'KEEP_CARDS': {
      const pe = pend as Extract<typeof pend, { t: 'keepCards' }>;
      if (!a.uids.every((u) => pe.uids.includes(u))) return 'badCard';
      return a.uids.length <= p.rage ? null : 'lowRage';
    }

    case 'MOVE_LEADER': {
      if (a.place === null) return null;
      const pe = pend as Extract<typeof pend, { t: 'moveLeader' }>;
      return pe.options.includes(a.place) ? null : 'illegal';
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Convenience queries for UI and AI
// ---------------------------------------------------------------------------------------------

export function pendingClan(s: GameState) {
  return s.pending?.clan ?? null;
}

/** Reasons a figure cannot be dropped on each place (for UI badges). */
export function dropReason(s: GameState, clan: string, figureId: string, place: PlaceId): ErrorCode | null {
  const f = s.figures[figureId];
  if (!f) return 'noFigure';
  const p = s.players[f.owner];
  if (p.rage <= 0) return 'zeroRage';
  return invadeError(s, clan, figureId, place, false);
}

export function upgradeCardsInHand(s: GameState, clan: string) {
  return s.players[clan as keyof typeof s.players].hand.filter((c) => {
    const d = defOf(c);
    return d.type === 'clan' || d.type === 'unit';
  });
}

export function equippedInstances(s: GameState, clan: string) {
  return equippedCards(s.players[clan as keyof typeof s.players]);
}

export type { FigureKind };

import {
  handleBattleCard,
  handleCallMove,
  handleKeepCards,
  handleLokiBlessing,
  handleMoveLeader,
  handlePostReveal,
  handleTideKeep,
  startPillage,
} from './battle';
import { defOf } from './effectRegistry';
import { addLog, gainRage, pushFront, raiseStat, removeFromHand, startDestroy } from './mutators';
import { resolveDraftRound } from './phases';
import { eligibleReserve, invadePlaces, isHornsFull, upgradeCost, invadeCost } from './selectors';
import { runQueue } from './steps';
import { validate } from './validators';
import type { Action, Figure, GameState, PlaceId, ReduceResult, Step } from './types';

/**
 * Deterministic pure reducer. Validates the action against the current prompt, applies it to a cloned state
 * and then runs the continuation queue until the next prompt (or the end of the game).
 */
export function reduce(state: GameState, action: Action): ReduceResult {
  const error = validate(state, action);
  if (error) return { state, error };
  const s = structuredClone(state);
  const pend = s.pending!;
  s.pending = null;
  apply(s, action, pend);
  runQueue(s);
  s.actionSeq += 1;
  return { state: s, error: null };
}

function invadeEffects(clan: Action['clan'], figureId: string, place: PlaceId): Step {
  return { k: 'invadeEffects', clan, figureId, place, stage: 0 };
}

function markReady(s: GameState, clan: Action['clan']): void {
  const d = s.draft!;
  if (!d.ready.includes(clan)) d.ready.push(clan);
  if (s.seats.every((c) => d.ready.includes(c))) resolveDraftRound(s);
}

function apply(s: GameState, a: Action, pend: NonNullable<GameState['pending']>): void {
  const p = s.players[a.clan];

  switch (a.type) {
    case 'DRAFT_PICK': {
      const d = s.draft!;
      d.chosen[a.clan] = a.uid;
      // AI seats commit immediately; humans press Ready (and may change their mind until then).
      if (p.control === 'ai') markReady(s, a.clan);
      return;
    }

    case 'DRAFT_READY':
      markReady(s, a.clan);
      return;

    case 'DRAFT_UNREADY': {
      const d = s.draft!;
      d.ready = d.ready.filter((c) => c !== a.clan);
      return;
    }

    case 'PASS':
      p.rage = 0;
      addLog(s, 'log.pass', { clan: a.clan });
      pushFront(s, { k: 'endTurn' });
      return;

    case 'INVADE': {
      const f = s.figures[a.figureId];
      const cost = f.loc.t === 'valhalla' ? 1 : invadeCost(s, f);
      gainRage(s, a.clan, -cost);
      f.loc = { t: 'place', id: a.place };
      addLog(s, 'log.invade', { clan: a.clan, kind: f.kind === 'monster' ? f.cardDefId! : f.kind, place: a.place, cost });
      pushFront(s, invadeEffects(a.clan, f.id, a.place), { k: 'endTurn' });
      return;
    }

    case 'MARCH': {
      gainRage(s, a.clan, -1);
      for (const id of a.figureIds) s.figures[id].loc = { t: 'place', id: a.to };
      addLog(s, 'log.march', { clan: a.clan, n: a.figureIds.length, from: a.from, to: a.to });
      pushFront(s, { k: 'endTurn' });
      return;
    }

    case 'UPGRADE': {
      const card = removeFromHand(s, a.clan, a.uid)!;
      const def = defOf(card);
      gainRage(s, a.clan, -upgradeCost(s, a.clan, def));
      let newFigure: Figure | null = null;

      if (def.type === 'clan') {
        const idx = a.replaceIndex ?? p.slots.clan.findIndex((c) => c === null);
        const old = p.slots.clan[idx];
        if (old) s.discard.push(old);
        p.slots.clan[idx] = card;
      } else if (def.slot === 'monster') {
        const idx = a.replaceIndex ?? p.slots.monster.findIndex((c) => c === null);
        const old = p.slots.monster[idx];
        if (old) {
          s.discard.push(old);
          // The old monster figure goes back to the game box.
          for (const f of Object.values(s.figures)) {
            if (f.owner === a.clan && f.kind === 'monster' && f.cardDefId === old.defId) f.loc = { t: 'box' };
          }
        }
        p.slots.monster[idx] = card;
        newFigure = {
          id: `${a.clan}:m:${def.id}`,
          owner: a.clan,
          kind: 'monster',
          cardDefId: def.id,
          loc: { t: 'reserve' },
        };
        s.figures[newFigure.id] = newFigure;
      } else {
        const slot = def.slot as 'warrior' | 'leader' | 'ship';
        const old = p.slots[slot];
        if (old) s.discard.push(old);
        p.slots[slot] = card;
      }
      addLog(s, 'log.upgrade', { clan: a.clan, card: def.id });

      pushFront(s, { k: 'endTurn' });
      // Immediate free invade with the matching figure (obeys Horns and an open slot).
      const kind = def.type === 'unit' ? (def.slot as Figure['kind']) : null;
      if (kind) {
        const fig = newFigure ?? eligibleReserve(s, a.clan, kind);
        if (fig && fig.loc.t === 'reserve' && !isHornsFull(s, a.clan) && invadePlaces(s, fig).length > 0) {
          s.pending = { t: 'freeInvade', clan: a.clan, kind, figureId: fig.id };
        }
      }
      return;
    }

    case 'COMMIT_QUEST': {
      const card = removeFromHand(s, a.clan, a.uid)!;
      p.quests.push(card);
      addLog(s, 'log.commitQuest', { clan: a.clan });
      pushFront(s, { k: 'endTurn' });
      return;
    }

    case 'PILLAGE': {
      if (a.challenge) gainRage(s, a.clan, -2);
      pushFront(s, { k: 'endTurn' });
      startPillage(s, a.clan, a.place, !!a.challenge);
      return;
    }

    case 'SACRIFICE': {
      pushFront(s, { k: 'endTurn' });
      addLog(s, 'log.sacrifice', { clan: a.clan });
      raiseStat(s, a.clan, a.stat);
      startDestroy(s, [...a.figureIds], 'sacrifice');
      return;
    }

    case 'DISCARD_KEEP': {
      const keep = p.hand.find((c) => c.uid === a.uid)!;
      const rest = p.hand.filter((c) => c !== keep);
      s.discard.push(...rest);
      p.hand = [keep];
      addLog(s, 'log.discard', { clan: a.clan, n: rest.length });
      return;
    }

    case 'FREE_INVADE': {
      if (a.place === null) return;
      const pe = pend as Extract<typeof pend, { t: 'freeInvade' }>;
      const f = s.figures[pe.figureId];
      f.loc = { t: 'place', id: a.place };
      addLog(s, 'log.invade', { clan: a.clan, kind: f.kind === 'monster' ? f.cardDefId! : f.kind, place: a.place, cost: 0 });
      pushFront(s, invadeEffects(a.clan, f.id, a.place));
      return;
    }

    case 'SUCCOR': {
      if (!a.accept) return;
      const pe = pend as Extract<typeof pend, { t: 'succor' }>;
      const w = eligibleReserve(s, a.clan, 'warrior')!;
      w.loc = { t: 'place', id: pe.place };
      addLog(s, 'log.succor', { clan: a.clan, place: pe.place });
      return;
    }

    case 'THORS_DOMAIN': {
      if (!a.accept) return;
      const pe = pend as Extract<typeof pend, { t: 'thorsDomain' }>;
      gainRage(s, a.clan, -2);
      startPillage(s, a.clan, pe.place, false);
      return;
    }

    case 'CALL_MOVE':
      return handleCallMove(s, a.clan, a.figureId);

    case 'BATTLE_CARD':
      return handleBattleCard(s, a.clan, a.uid!);

    case 'POST_REVEAL':
      return handlePostReveal(s, a.clan, a.uid);

    case 'PROTECT': {
      const front = s.queue[0];
      if (front?.k === 'destroy') front.ids = front.ids.filter((id) => !a.ids.includes(id));
      if (a.ids.length) {
        gainRage(s, a.clan, -a.ids.length);
        addLog(s, 'log.protect', { clan: a.clan, n: a.ids.length });
      }
      return;
    }

    case 'RETREAT': {
      if (!a.accept) return;
      const pe = pend as Extract<typeof pend, { t: 'retreat' }>;
      const front = s.queue[0];
      if (front?.k === 'destroy') front.ids = front.ids.filter((id) => id !== pe.figureId);
      s.figures[pe.figureId].loc = { t: 'place', id: 'yggdrasil' };
      addLog(s, 'log.retreat', { clan: a.clan });
      return;
    }

    case 'TIDE_KEEP': {
      const pe = pend as Extract<typeof pend, { t: 'odinsTide' }>;
      return handleTideKeep(s, pe.ids, a.keepId);
    }

    case 'STAT_CHOICE':
      raiseStat(s, a.clan, a.stat);
      return;

    case 'KEEP_CARDS':
      return handleKeepCards(s, a.clan, a.uids);

    case 'LOKI_BLESSING':
      return handleLokiBlessing(s, a.clan, a.accept);

    case 'MOVE_LEADER': {
      const pe = pend as Extract<typeof pend, { t: 'moveLeader' }>;
      return handleMoveLeader(s, pe.figureId, a.place);
    }
  }
}

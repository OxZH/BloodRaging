import { isFjord } from '../data/map';
import { defOf } from '../engine/effectRegistry';
import { eligibleReserve, invadePlaces, isHornsFull } from '../engine/selectors';
import { dropReason, invadeError, validate } from '../engine/validators';
import type { ErrorCode } from '../engine/validators';
import type { CardInstance, ClanId, GameState, PlaceId } from '../engine/types';
import { ALL_PLACES } from './geometry';

export interface DropInfo {
  ok: boolean;
  reason: ErrorCode | null;
}

export type DropMap = Partial<Record<PlaceId, DropInfo>>;

/** Legality of dropping a Reserve figure on every place (invade, or free invade). */
export function invadeTargets(s: GameState, clan: ClanId, figureId: string, free: boolean): DropMap {
  const out: DropMap = {};
  for (const place of ALL_PLACES) {
    const reason = free ? invadeError(s, clan, figureId, place, true) : dropReason(s, clan, figureId, place);
    out[place] = { ok: reason === null, reason };
  }
  return out;
}

/** Legality of marching a group onto every province. */
export function marchTargets(s: GameState, clan: ClanId, from: string, ids: string[]): DropMap {
  const out: DropMap = {};
  for (const place of ALL_PLACES) {
    if (isFjord(place) || place === from) {
      out[place] = { ok: false, reason: isFjord(place) ? 'landOnly' : null };
      continue;
    }
    const reason = validate(s, { type: 'MARCH', clan, from: from as never, figureIds: ids, to: place });
    out[place] = { ok: reason === null, reason };
  }
  return out;
}

/**
 * Next march selection for the "+ / − / All" buttons. `pool` are the figures that may march from the province,
 * `current` the ids selected now. Anything in `current` that is not in `pool` is dropped.
 */
export function adjustMarchGroup(pool: string[], current: string[], op: 'more' | 'less' | 'all'): string[] {
  const kept = current.filter((id) => pool.includes(id));
  if (op === 'all') return [...pool];
  if (op === 'less') return kept.slice(0, -1);
  const next = pool.find((id) => !kept.includes(id));
  return next ? [...kept, next] : kept;
}

export type SlotKey =
  | { kind: 'warrior' }
  | { kind: 'leader' }
  | { kind: 'ship' }
  | { kind: 'monster'; index: number }
  | { kind: 'clan'; index: number };

export function slotId(k: SlotKey): string {
  return 'index' in k ? `slot:${k.kind}:${k.index}` : `slot:${k.kind}`;
}

export function parseSlotId(id: string): SlotKey | null {
  const m = /^slot:(warrior|leader|ship|monster|clan)(?::(\d+))?$/.exec(id);
  if (!m) return null;
  const kind = m[1] as SlotKey['kind'];
  if (kind === 'monster' || kind === 'clan') return { kind, index: Number(m[2] ?? 0) } as SlotKey;
  return { kind } as SlotKey;
}

/** Whether an upgrade card fits a slot kind. */
export function cardFitsSlot(card: CardInstance, k: SlotKey): boolean {
  const d = defOf(card);
  if (d.type === 'clan') return k.kind === 'clan';
  if (d.type === 'unit') return d.slot === k.kind;
  return false;
}

/** Whether playing this unit upgrade grants a free immediate invade right now. */
export function freeInvadeOk(s: GameState, clan: ClanId, card: CardInstance): boolean {
  const d = defOf(card);
  if (d.type !== 'unit' || !d.slot || isHornsFull(s, clan)) return false;
  if (d.slot === 'monster') return true;
  const fig = eligibleReserve(s, clan, d.slot);
  return !!fig && invadePlaces(s, fig).length > 0;
}

export function equippedAt(s: GameState, clan: ClanId, k: SlotKey): CardInstance | null {
  const { slots } = s.players[clan];
  switch (k.kind) {
    case 'warrior':
    case 'leader':
    case 'ship':
      return slots[k.kind];
    case 'monster':
      return slots.monster[k.index];
    case 'clan':
      return slots.clan[k.index];
  }
}

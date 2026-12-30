import { STAT_TRACKS } from '../data/clans';
import {
  ALL_PROVINCES,
  FJORDS,
  OUTER_PROVINCES,
  adjacentProvinces,
  fjordSupports,
  isFjord,
  supportingFjord,
  DEFAULT_VILLAGE_CAPS,
} from '../data/map';
import { EFFECTS, cardDef, defOf, meta } from './effectRegistry';
import type {
  CardDef,
  CardInstance,
  ClanId,
  EffectId,
  FjordId,
  Figure,
  GameState,
  OuterProvinceId,
  PlaceId,
  PlayerState,
  ProvinceId,
  StatId,
} from './types';

// ---------------------------------------------------------------------------------------------
// Seats
// ---------------------------------------------------------------------------------------------

export function nextClan(s: GameState, clan: ClanId): ClanId {
  const i = s.seats.indexOf(clan);
  return s.seats[(i + 1) % s.seats.length];
}

/** Seat order starting from `clan` (inclusive), clockwise. */
export function orderFrom(s: GameState, clan: ClanId): ClanId[] {
  const i = s.seats.indexOf(clan);
  return s.seats.map((_, k) => s.seats[(i + k) % s.seats.length]);
}

// ---------------------------------------------------------------------------------------------
// Figures
// ---------------------------------------------------------------------------------------------

export function figuresOf(s: GameState, clan: ClanId): Figure[] {
  return Object.values(s.figures).filter((f) => f.owner === clan);
}

export function figuresAt(s: GameState, place: PlaceId): Figure[] {
  return Object.values(s.figures).filter((f) => f.loc.t === 'place' && f.loc.id === place);
}

export function onBoardFigures(s: GameState, clan: ClanId): Figure[] {
  return figuresOf(s, clan).filter((f) => f.loc.t === 'place');
}

export function reserveFigures(s: GameState, clan: ClanId): Figure[] {
  return figuresOf(s, clan).filter((f) => f.loc.t === 'reserve');
}

export function valhallaFigures(s: GameState, clan?: ClanId): Figure[] {
  return Object.values(s.figures).filter((f) => f.loc.t === 'valhalla' && (!clan || f.owner === clan));
}

export function onBoardCount(s: GameState, clan: ClanId): number {
  return onBoardFigures(s, clan).length;
}

export function placeOf(f: Figure): PlaceId | null {
  return f.loc.t === 'place' ? f.loc.id : null;
}

// ---------------------------------------------------------------------------------------------
// Player / stats / upgrades
// ---------------------------------------------------------------------------------------------

export function statValue(p: PlayerState, stat: StatId): number {
  return STAT_TRACKS[stat][p.steps[stat]];
}

export function equippedCards(p: PlayerState): CardInstance[] {
  const out: CardInstance[] = [];
  const { slots } = p;
  for (const c of [slots.warrior, slots.leader, slots.ship, ...slots.monster, ...slots.clan]) {
    if (c) out.push(c);
  }
  return out;
}

export function equippedEffects(p: PlayerState): EffectId[] {
  return equippedCards(p).map((c) => defOf(c).effect);
}

export function hasEffect(s: GameState, clan: ClanId, effect: EffectId): boolean {
  return equippedEffects(s.players[clan]).includes(effect);
}

export function countEffect(s: GameState, clan: ClanId, effect: EffectId): number {
  return equippedEffects(s.players[clan]).filter((e) => e === effect).length;
}

export function hornsLimit(s: GameState, clan: ClanId): number {
  return statValue(s.players[clan], 'horns');
}

export function isHornsFull(s: GameState, clan: ClanId): boolean {
  return onBoardCount(s, clan) >= hornsLimit(s, clan);
}

// ---------------------------------------------------------------------------------------------
// Board
// ---------------------------------------------------------------------------------------------

export function isDestroyed(s: GameState, p: ProvinceId): boolean {
  return p !== 'yggdrasil' && s.ragnarok.destroyed.includes(p as OuterProvinceId);
}

export function livingProvinces(s: GameState): ProvinceId[] {
  return ALL_PROVINCES.filter((p) => !isDestroyed(s, p));
}

export function villageCap(s: GameState, p: ProvinceId): number {
  if (p === 'yggdrasil') return Infinity;
  return s.config.villageCaps?.[p as OuterProvinceId] ?? DEFAULT_VILLAGE_CAPS[p as OuterProvinceId];
}

export function emptyVillages(s: GameState, p: ProvinceId): number {
  if (p === 'yggdrasil') return Infinity;
  return Math.max(0, villageCap(s, p) - figuresAt(s, p).length);
}

export function isFjordAlive(s: GameState, f: FjordId): boolean {
  return fjordSupports(f).some((p) => !isDestroyed(s, p));
}

export function livingAdjacent(s: GameState, p: ProvinceId): ProvinceId[] {
  return adjacentProvinces(p).filter((q) => !isDestroyed(s, q));
}

/** Places that make up "this province" for battle and quests: the province and its supporting fjord. */
export function placesOfProvince(p: ProvinceId): PlaceId[] {
  const f = supportingFjord(p);
  return f ? [p, f] : [p];
}

export function figuresInProvinceArea(s: GameState, p: ProvinceId): Figure[] {
  const places = placesOfProvince(p);
  return Object.values(s.figures).filter((f) => f.loc.t === 'place' && places.includes(f.loc.id));
}

/** Provinces whose area (province or supporting fjord) holds a figure of `clan`. */
export function hasPresence(s: GameState, clan: ClanId, p: ProvinceId): boolean {
  return figuresInProvinceArea(s, p).some((f) => f.owner === clan);
}

export function allPillaged(s: GameState): boolean {
  return livingProvinces(s).every((p) => s.pillage[p].pillaged);
}

// ---------------------------------------------------------------------------------------------
// Figure traits
// ---------------------------------------------------------------------------------------------

export function monsterDef(f: Figure): CardDef | null {
  return f.kind === 'monster' && f.cardDefId ? cardDef(f.cardDefId) : null;
}

export function monsterMeta(f: Figure) {
  const d = monsterDef(f);
  return d ? meta(d).monster : undefined;
}

/** Ships and monsters that count as ships (Sea Serpent). */
export function isShipLike(f: Figure): boolean {
  return f.kind === 'ship' || (f.kind === 'monster' && !!monsterMeta(f)?.ship);
}

export function isMonster(f: Figure): boolean {
  return f.kind === 'monster';
}

export function warriorRule(p: PlayerState): { str: number; pair?: number } {
  const c = p.slots.warrior;
  if (!c) return { str: 1 };
  return meta(defOf(c)).warrior ?? { str: 1 };
}

/** STR of a single non-warrior figure (warriors are handled as groups). */
function singleStr(f: Figure, at: PlaceId | null): number {
  if (f.kind === 'leader') return 3;
  if (f.kind === 'ship') return 2;
  const d = monsterDef(f);
  if (!d) return 0;
  const m = meta(d).monster;
  if (m?.yggdrasilStr !== undefined && at === 'yggdrasil') return m.yggdrasilStr;
  return typeof d.str === 'number' ? d.str : 0;
}

/** Total STR of a clan's figures located at the listed places (warriors grouped per place). */
export function strengthAtPlaces(s: GameState, clan: ClanId, places: PlaceId[]): number {
  const rule = warriorRule(s.players[clan]);
  let total = 0;
  for (const place of places) {
    const here = figuresAt(s, place).filter((f) => f.owner === clan);
    const warriors = here.filter((f) => f.kind === 'warrior').length;
    if (rule.pair) {
      total += Math.floor(warriors / 2) * rule.pair + (warriors % 2) * rule.str;
    } else {
      total += warriors * rule.str;
    }
    for (const f of here) {
      if (f.kind !== 'warrior') total += singleStr(f, place);
    }
  }
  return total;
}

/** A clan's STR "in a province" = its figures in the province plus its supporting fjord. */
export function clanStrengthIn(s: GameState, clan: ClanId, p: ProvinceId): number {
  return strengthAtPlaces(s, clan, placesOfProvince(p));
}

/** Rage cost to invade with this figure from the Reserve. */
export function invadeCost(s: GameState, f: Figure): number {
  if (f.kind === 'leader') return 0;
  if (f.kind === 'warrior') return warriorRule(s.players[f.owner]).str;
  if (f.kind === 'ship') return 2;
  const d = monsterDef(f);
  if (!d) return 0;
  if (meta(d).monster?.free) return 0;
  return typeof d.str === 'number' ? d.str : 0;
}

export function upgradeCost(s: GameState, clan: ClanId, def: CardDef): number {
  const base = def.cost ?? 0;
  const discount = hasEffect(s, clan, 'frigga_charm') ? 1 : 0;
  return Math.max(0, base - discount);
}

// ---------------------------------------------------------------------------------------------
// Placement legality
// ---------------------------------------------------------------------------------------------

export type PlaceError = 'destroyed' | 'full' | 'yggdrasil' | 'fjordOnly' | 'landOnly' | null;

/** Whether `f` may be placed into `place` by an Invade. */
export function placeError(s: GameState, f: Figure, place: PlaceId): PlaceError {
  if (isFjord(place)) {
    if (!isShipLike(f)) return 'landOnly';
    if (!isFjordAlive(s, place)) return 'destroyed';
    return null;
  }
  if (isShipLike(f)) return 'fjordOnly';
  if (isDestroyed(s, place)) return 'destroyed';
  if (place === 'yggdrasil') {
    const ok = !!monsterMeta(f)?.yggdrasilStr;
    return ok ? null : 'yggdrasil';
  }
  if (emptyVillages(s, place) <= 0) return 'full';
  return null;
}

export function invadePlaces(s: GameState, f: Figure): PlaceId[] {
  const places: PlaceId[] = [...ALL_PROVINCES, ...(Object.keys(FJORDS) as FjordId[])];
  return places.filter((p) => placeError(s, f, p) === null);
}

/** Figures a clan can move into `target` during Call to Battle (adjacent, land, not Ships). */
export function callMovers(s: GameState, clan: ClanId, target: ProvinceId): Figure[] {
  if (emptyVillages(s, target) <= 0) return [];
  const adj = livingAdjacent(s, target);
  return onBoardFigures(s, clan).filter(
    (f) => f.loc.t === 'place' && !isFjord(f.loc.id) && adj.includes(f.loc.id as ProvinceId) && !isShipLike(f),
  );
}

/** Figures that may March (land figures in a province; Ships / Sea Serpents never move). */
export function marchableFigures(s: GameState, clan: ClanId, from: ProvinceId): Figure[] {
  return figuresAt(s, from).filter((f) => f.owner === clan && !isShipLike(f));
}

export function eligibleReserve(s: GameState, clan: ClanId, kind: Figure['kind']): Figure | undefined {
  return reserveFigures(s, clan).find((f) => f.kind === kind);
}

export function isQuestCard(c: CardInstance): boolean {
  return defOf(c).type === 'quest';
}

export { EFFECTS };
export { OUTER_PROVINCES };

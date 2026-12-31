import { ALL_PROVINCES, BOARD_SIZE, FJORDS, FJORD_IDS, PROVINCES, isFjord } from '../data/map';
import type { Pt } from '../data/map';
import type { Figure, GameState, PlaceId } from '../engine/types';
import { figuresAt } from '../engine/selectors';

/** Bridge between the board's DOM element and pointer coordinates (set by BoardCanvas). */
export const boardApi: {
  toBoard: (clientX: number, clientY: number) => Pt | null;
  contains: (clientX: number, clientY: number) => boolean;
} = {
  toBoard: () => null,
  contains: () => false,
};

export function anchorsOf(place: PlaceId): Pt[] {
  if (isFjord(place)) {
    const f = FJORDS[place];
    return [f.label, ...f.zone, ...f.slots];
  }
  const p = PROVINCES[place];
  return [...p.villages, ...p.zone, ...(p.slots ?? []), p.label, p.tokenPos];
}

export const ALL_PLACES: PlaceId[] = [...ALL_PROVINCES, ...FJORD_IDS];

export function nearestPlace(pt: Pt, candidates: readonly PlaceId[], maxDist = 120): PlaceId | null {
  let best: PlaceId | null = null;
  let bestD = Infinity;
  for (const place of candidates) {
    for (const a of anchorsOf(place)) {
      const d = Math.hypot(a.x - pt.x, a.y - pt.y);
      if (d < bestD) {
        bestD = d;
        best = place;
      }
    }
  }
  return bestD <= maxDist ? best : null;
}

/** Centre of the zone used to focus the camera. */
export function placeCenter(place: PlaceId): Pt {
  const pts = anchorsOf(place);
  return {
    x: pts.reduce((s, p) => s + p.x, 0) / pts.length,
    y: pts.reduce((s, p) => s + p.y, 0) / pts.length,
  };
}

/** Stable standing position for the i-th figure in a place. */
export function tokenPosition(place: PlaceId, index: number): Pt {
  if (isFjord(place)) {
    const slots = FJORDS[place].slots;
    const base = slots[index % slots.length];
    const lap = Math.floor(index / slots.length);
    return { x: base.x + lap * 12, y: base.y + lap * 12 };
  }
  const p = PROVINCES[place];
  if (place === 'yggdrasil') {
    const slots = p.slots ?? [];
    if (index < slots.length) return slots[index];
    const c = p.zone[0] ?? p.label;
    const a = (index / 6) * Math.PI * 2;
    return { x: c.x + Math.cos(a) * (28 + 6 * index), y: c.y + Math.sin(a) * (28 + 6 * index) };
  }
  if (index < p.villages.length) return p.villages[index];
  const a = (index / 5) * Math.PI * 2;
  return { x: p.label.x + Math.cos(a) * 26, y: p.label.y + Math.sin(a) * 26 };
}

export function placedFigures(s: GameState): { figure: Figure; place: PlaceId; pos: Pt }[] {
  const out: { figure: Figure; place: PlaceId; pos: Pt }[] = [];
  for (const place of ALL_PLACES) {
    figuresAt(s, place).forEach((figure, i) => out.push({ figure, place, pos: tokenPosition(place, i) }));
  }
  return out;
}

export const BOARD = BOARD_SIZE;

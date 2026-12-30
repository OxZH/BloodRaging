import { FJORDS, OUTER_PROVINCES, PROVINCES } from './map';
import type { Pt } from './map';
import type { FjordId, OuterProvinceId } from '../engine/types';

/** Editable board geometry (village pins, fjord ship slots, Yggdrasil standing slots). */
export interface Geometry {
  villages: Record<OuterProvinceId, Pt[]>;
  fjordSlots: Record<FjordId, Pt[]>;
  yggdrasilSlots: Pt[];
}

const KEY = 'bloodrage.geometry.v1';

function snapshot(): Geometry {
  return {
    villages: Object.fromEntries(OUTER_PROVINCES.map((p) => [p, PROVINCES[p].villages.map((v) => ({ ...v }))])) as Geometry['villages'],
    fjordSlots: Object.fromEntries(
      (Object.keys(FJORDS) as FjordId[]).map((f) => [f, FJORDS[f].slots.map((v) => ({ ...v }))]),
    ) as Geometry['fjordSlots'],
    yggdrasilSlots: (PROVINCES.yggdrasil.slots ?? []).map((v) => ({ ...v })),
  };
}

const DEFAULTS: Geometry = snapshot();

export function defaultGeometry(): Geometry {
  return structuredClone(DEFAULTS);
}

export function currentGeometry(): Geometry {
  return snapshot();
}

export function applyGeometry(g: Geometry): void {
  for (const p of OUTER_PROVINCES) PROVINCES[p].villages = g.villages[p].map((v) => ({ ...v }));
  for (const f of Object.keys(FJORDS) as FjordId[]) FJORDS[f].slots = g.fjordSlots[f].map((v) => ({ ...v }));
  PROVINCES.yggdrasil.slots = g.yggdrasilSlots.map((v) => ({ ...v }));
}

export function saveGeometry(g: Geometry): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(g));
  } catch {
    /* storage may be unavailable */
  }
}

export function clearSavedGeometry(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

export function loadSavedGeometry(): void {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return;
    const g = JSON.parse(raw) as Geometry;
    if (g?.villages && g.fjordSlots && g.yggdrasilSlots) applyGeometry(g);
  } catch {
    /* ignore corrupt data */
  }
}

/** Engine capacity per province follows the number of village pins. */
export function villageCapsFromGeometry(): Partial<Record<OuterProvinceId, number>> {
  return Object.fromEntries(OUTER_PROVINCES.map((p) => [p, PROVINCES[p].villages.length])) as Partial<
    Record<OuterProvinceId, number>
  >;
}

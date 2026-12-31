import type { FjordId, OuterProvinceId, PlaceId, ProvinceId, Region } from '../engine/types';

/**
 * Board topology and overlay geometry.
 * Coordinates are in the pixel space of public/board.jpg (700 x 700).
 * Everything marked VERIFY can be tuned with the in-app Board Calibration mode
 * (gear icon in the lobby), which exports an updated copy of this data.
 */

export const BOARD_SIZE = 700;

export interface Pt {
  x: number;
  y: number;
}

export interface ProvinceData {
  id: ProvinceId;
  name: string;
  zh: string;
  region: Region;
  /** Village positions. Their count is the figure capacity of the province (Yggdrasil has none and is unlimited). */
  villages: Pt[];
  /** Label anchor. */
  label: Pt;
  /** Where the board art prints its default reward icon; our own reward token is drawn exactly on top of it. */
  tokenPos: Pt;
  /** Extra points that define the province zone (nearest-anchor hit testing). Villages are included automatically. */
  zone: Pt[];
  /** Where figures stand in Yggdrasil (no villages). */
  slots?: Pt[];
}

export interface FjordData {
  id: FjordId;
  /** Provinces this fjord supports. */
  supports: [OuterProvinceId, OuterProvinceId];
  label: Pt;
  zone: Pt[];
  /** Ship positions, filled in order (unlimited capacity: extra ships wrap around). */
  slots: Pt[];
}

// VERIFY: village counts below were counted from board.jpg (Myrkulor 3, Elvagar 4, Angerboda 5, Muspelheim 5,
// Horgr 4, Utgard 3, Andlang 3 (confirmed), Gimle 5). Rulebook says 3-5 villages per province.
export const PROVINCES: Record<ProvinceId, ProvinceData> = {
  myrkulor: {
    id: 'myrkulor',
    // VERIFY: spelling. The board art reads "Myrkulor".
    name: 'Myrkulor',
    zh: '米尔库洛',
    region: 'manheim',
    villages: [
      { x: 234, y: 160 },
      { x: 165, y: 187 },
      { x: 215, y: 244 },
    ],
    label: { x: 264, y: 222 },
    tokenPos: { x: 212, y: 207 },
    zone: [{ x: 200, y: 205 }],
  },
  elvagar: {
    id: 'elvagar',
    name: 'Elvagar',
    zh: '埃尔瓦加',
    region: 'manheim',
    villages: [
      { x: 278, y: 62 },
      { x: 244, y: 106 },
      { x: 338, y: 78 },
      { x: 318, y: 200 },
    ],
    label: { x: 330, y: 170 },
    tokenPos: { x: 325, y: 141 },
    zone: [{ x: 322, y: 140 }, { x: 300, y: 120 }],
  },
  angerboda: {
    id: 'angerboda',
    name: 'Angerboda',
    zh: '安格尔博达',
    region: 'manheim',
    villages: [
      { x: 460, y: 125 },
      { x: 522, y: 150 },
      { x: 417, y: 195 },
      { x: 522, y: 207 },
      { x: 474, y: 255 },
    ],
    label: { x: 470, y: 166 },
    tokenPos: { x: 473, y: 199 },
    zone: [{ x: 474, y: 194 }, { x: 490, y: 170 }],
  },
  muspelheim: {
    id: 'muspelheim',
    name: 'Muspelheim',
    zh: '穆斯贝尔海姆',
    region: 'jotunheim',
    villages: [
      { x: 511, y: 306 },
      { x: 564, y: 327 },
      { x: 468, y: 371 },
      { x: 595, y: 390 },
      { x: 513, y: 428 },
    ],
    label: { x: 536, y: 398 },
    tokenPos: { x: 530, y: 369 },
    zone: [{ x: 532, y: 368 }, { x: 540, y: 340 }],
  },
  horgr: {
    id: 'horgr',
    name: 'Horgr',
    zh: '霍格',
    region: 'jotunheim',
    villages: [
      { x: 421, y: 462 },
      { x: 511, y: 511 },
      { x: 374, y: 550 },
      { x: 440, y: 579 },
    ],
    label: { x: 388, y: 520 },
    tokenPos: { x: 445, y: 510 },
    zone: [{ x: 448, y: 508 }, { x: 440, y: 540 }],
  },
  utgard: {
    id: 'utgard',
    name: 'Utgard',
    zh: '乌特加德',
    region: 'jotunheim',
    villages: [
      { x: 305, y: 497 },
      { x: 249, y: 547 },
      { x: 324, y: 592 },
    ],
    label: { x: 282, y: 577 },
    tokenPos: { x: 297, y: 548 },
    zone: [{ x: 297, y: 547 }],
  },
  andlang: {
    id: 'andlang',
    name: 'Andlang',
    zh: '安德朗',
    region: 'alfheim',
    // VERIFY: Andlang has exactly 3 villages (confirmed).
    villages: [
      { x: 131, y: 457 },
      { x: 225, y: 457 },
      { x: 172, y: 547 },
    ],
    label: { x: 178, y: 511 },
    tokenPos: { x: 176, y: 481 },
    zone: [{ x: 178, y: 470 }, { x: 160, y: 510 }],
  },
  gimle: {
    id: 'gimle',
    name: 'Gimle',
    zh: '吉姆雷',
    region: 'alfheim',
    villages: [
      { x: 144, y: 294 },
      { x: 74, y: 324 },
      { x: 224, y: 302 },
      { x: 106, y: 377 },
      { x: 166, y: 391 },
    ],
    label: { x: 204, y: 338 },
    tokenPos: { x: 153, y: 342 },
    zone: [{ x: 160, y: 335 }, { x: 135, y: 345 }],
  },
  yggdrasil: {
    id: 'yggdrasil',
    name: 'Yggdrasil',
    zh: '世界树',
    region: 'center',
    villages: [],
    label: { x: 332, y: 318 },
    tokenPos: { x: 338, y: 369 },
    zone: [
      { x: 340, y: 340 },
      { x: 290, y: 300 },
      { x: 390, y: 300 },
      { x: 290, y: 400 },
      { x: 390, y: 400 },
      { x: 330, y: 450 },
      { x: 270, y: 350 },
      { x: 410, y: 350 },
      { x: 340, y: 280 },
    ],
    slots: [
      { x: 306, y: 340 },
      { x: 340, y: 332 },
      { x: 374, y: 340 },
      { x: 296, y: 374 },
      { x: 340, y: 392 },
      { x: 384, y: 374 },
      { x: 318, y: 420 },
      { x: 362, y: 420 },
      { x: 274, y: 320 },
      { x: 408, y: 320 },
      { x: 300, y: 300 },
      { x: 380, y: 300 },
    ],
  },
};

export const OUTER_PROVINCES: OuterProvinceId[] = [
  'myrkulor',
  'elvagar',
  'angerboda',
  'muspelheim',
  'horgr',
  'utgard',
  'andlang',
  'gimle',
];

export const ALL_PROVINCES: ProvinceId[] = [...OUTER_PROVINCES, 'yggdrasil'];

export const FJORDS: Record<FjordId, FjordData> = {
  fjord_west: {
    id: 'fjord_west',
    supports: ['myrkulor', 'gimle'],
    label: { x: 110, y: 242 },
    zone: [{ x: 110, y: 242 }, { x: 100, y: 215 }, { x: 122, y: 268 }],
    slots: [{ x: 108, y: 226 }, { x: 126, y: 246 }, { x: 104, y: 256 }, { x: 128, y: 220 }],
  },
  fjord_north: {
    id: 'fjord_north',
    supports: ['elvagar', 'angerboda'],
    label: { x: 395, y: 88 },
    zone: [{ x: 395, y: 88 }, { x: 372, y: 74 }, { x: 424, y: 106 }],
    slots: [{ x: 384, y: 86 }, { x: 410, y: 98 }, { x: 372, y: 64 }, { x: 424, y: 76 }],
  },
  fjord_sw: {
    id: 'fjord_sw',
    supports: ['andlang', 'utgard'],
    label: { x: 205, y: 632 },
    zone: [{ x: 205, y: 632 }, { x: 180, y: 620 }, { x: 236, y: 640 }],
    slots: [{ x: 196, y: 628 }, { x: 224, y: 636 }, { x: 176, y: 616 }, { x: 240, y: 620 }],
  },
  fjord_se: {
    id: 'fjord_se',
    supports: ['muspelheim', 'horgr'],
    label: { x: 560, y: 500 },
    zone: [{ x: 560, y: 500 }, { x: 520, y: 470 }, { x: 604, y: 524 }],
    slots: [{ x: 548, y: 496 }, { x: 580, y: 516 }, { x: 520, y: 472 }, { x: 596, y: 480 }],
  },
};

export const FJORD_IDS: FjordId[] = ['fjord_west', 'fjord_north', 'fjord_sw', 'fjord_se'];

/** Outer ring adjacency (shared borders). Yggdrasil is adjacent to all eight outer provinces. */
const RING: OuterProvinceId[] = [
  'myrkulor',
  'elvagar',
  'angerboda',
  'muspelheim',
  'horgr',
  'utgard',
  'andlang',
  'gimle',
];

export function adjacentProvinces(id: ProvinceId): ProvinceId[] {
  if (id === 'yggdrasil') return [...OUTER_PROVINCES];
  const i = RING.indexOf(id);
  return [RING[(i + RING.length - 1) % RING.length], RING[(i + 1) % RING.length], 'yggdrasil'];
}

export function areAdjacent(a: ProvinceId, b: ProvinceId): boolean {
  return a !== b && adjacentProvinces(a).includes(b);
}

export function isFjord(id: PlaceId): id is FjordId {
  return id.startsWith('fjord_');
}

export function supportingFjord(province: ProvinceId): FjordId | null {
  for (const f of FJORD_IDS) {
    if ((FJORDS[f].supports as ProvinceId[]).includes(province)) return f;
  }
  return null;
}

export function fjordSupports(fjord: FjordId): OuterProvinceId[] {
  return [...FJORDS[fjord].supports];
}

/** VERIFY-able default village capacity for each outer province. */
export const DEFAULT_VILLAGE_CAPS: Record<OuterProvinceId, number> = Object.fromEntries(
  OUTER_PROVINCES.map((p) => [p, PROVINCES[p].villages.length]),
) as Record<OuterProvinceId, number>;

export const REGION_PROVINCES: Record<Exclude<Region, 'center'>, OuterProvinceId[]> = {
  manheim: ['myrkulor', 'elvagar', 'angerboda'],
  jotunheim: ['muspelheim', 'horgr', 'utgard'],
  alfheim: ['andlang', 'gimle'],
};

export const REGION_NAMES: Record<Region, { en: string; zh: string; color: string }> = {
  manheim: { en: 'Manheim', zh: '曼海姆', color: '#e6c34a' },
  jotunheim: { en: 'Jotunheim', zh: '约顿海姆', color: '#5aa7e6' },
  alfheim: { en: 'Alfheim', zh: '亚尔夫海姆', color: '#b8bcc4' },
  center: { en: 'Center', zh: '中央', color: '#7fbf5a' },
};

export function placeName(id: PlaceId): string {
  if (isFjord(id)) {
    return `Fjord ${id.slice(6).toUpperCase()}`;
  }
  return PROVINCES[id].name;
}

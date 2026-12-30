import { describe, expect, it } from 'vitest';
import { FJORDS, PROVINCES } from '../data/map';
import { ALL_PLACES, nearestPlace, tokenPosition } from './geometry';

describe('board hit-testing', () => {
  it('maps points on a province village or fjord slot back to that place', () => {
    for (const id of ['myrkulor', 'angerboda', 'horgr', 'gimle'] as const) {
      const v = PROVINCES[id].villages[0];
      expect(nearestPlace(v, ALL_PLACES)).toBe(id);
    }
    for (const id of ['fjord_west', 'fjord_se'] as const) {
      expect(nearestPlace(FJORDS[id].slots[0], ALL_PLACES)).toBe(id);
    }
  });

  it('returns null far away from every anchor and stacks overflow figures near the label', () => {
    expect(nearestPlace({ x: -500, y: -500 }, ALL_PLACES)).toBeNull();
    const extra = tokenPosition('myrkulor', PROVINCES.myrkulor.villages.length + 2);
    expect(Math.hypot(extra.x - PROVINCES.myrkulor.label.x, extra.y - PROVINCES.myrkulor.label.y)).toBeLessThan(40);
  });
});

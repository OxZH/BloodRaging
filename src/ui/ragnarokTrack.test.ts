import { describe, expect, it } from 'vitest';
import { OUTER_PROVINCES, PROVINCES } from '../data/map';
import { createGame, defaultConfig } from '../engine/setup';
import { ragnarokTrack } from './ragnarokTrack';

describe('Ragnarök track', () => {
  it('lists the three doomed provinces in Age order, marks the current Age and the setup-destroyed one', () => {
    const game = createGame({ ...defaultConfig(7), controllers: { wolf: 'ai', bear: 'ai', raven: 'ai', serpent: 'ai' } });
    const t = ragnarokTrack(game);
    expect(t.rows.map((r) => r.province)).toEqual(game.ragnarok.sequence);
    expect(t.rows.map((r) => r.glory)).toEqual([2, 3, 4]);
    expect(t.rows.map((r) => r.state)).toEqual(['current', 'upcoming', 'upcoming']);
    expect(t.setup).toBe(game.ragnarok.destroyed[0]);

    game.ragnarok.destroyed.push(game.ragnarok.sequence[0]);
    game.age = 2;
    expect(ragnarokTrack(game).rows.map((r) => r.state)).toEqual(['destroyed', 'current', 'upcoming']);
  });
});

describe('board token spots', () => {
  it('has a printed-reward spot on the board for every province', () => {
    for (const id of [...OUTER_PROVINCES, 'yggdrasil'] as const) {
      const { tokenPos } = PROVINCES[id];
      expect(tokenPos.x).toBeGreaterThan(0);
      expect(tokenPos.x).toBeLessThan(700);
      expect(tokenPos.y).toBeGreaterThan(0);
      expect(tokenPos.y).toBeLessThan(700);
    }
  });
});

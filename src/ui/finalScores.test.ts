import { describe, expect, it } from 'vitest';
import { autoplay } from '../engine/autoplay';
import { createGame, defaultConfig } from '../engine/setup';
import { finalScoreRows } from './finalScores';

describe('game-over score table', () => {
  it('shows pre-bonus Glory, the bonus, and a total that adds up', () => {
    const start = createGame({ ...defaultConfig(1), controllers: { wolf: 'ai', bear: 'ai', raven: 'ai', serpent: 'ai' } });
    const { state } = autoplay(start, 30000);
    const rows = finalScoreRows(state);
    expect(rows).toHaveLength(4);
    expect(rows.some((r) => r.bonus > 0)).toBe(true);
    for (const r of rows) {
      expect(r.glory + r.bonus).toBe(r.total);
      expect(state.players[r.clan].glory).toBe(r.total);
    }
    expect(rows.map((r) => r.total)).toEqual([...rows.map((r) => r.total)].sort((a, b) => b - a));
  });
});

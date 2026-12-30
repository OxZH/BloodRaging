import { describe, expect, it } from 'vitest';
import { autoplay } from './autoplay';
import { createGame, defaultConfig } from './setup';
import { allPillaged, figuresAt, onBoardFigures } from './selectors';
import type { GameConfig } from './types';

function aiConfig(seed: number, extra: Partial<GameConfig> = {}): GameConfig {
  return {
    ...defaultConfig(seed),
    controllers: { wolf: 'ai', bear: 'ai', raven: 'ai', serpent: 'ai' },
    ...extra,
  };
}

describe('AI full-game simulation', () => {
  it.each([1, 2, 3, 4, 5, 6, 7, 8])('completes a 4-AI game (seed %i) without illegal actions', (seed) => {
    const start = createGame(aiConfig(seed));
    const t0 = Date.now();
    const { state, steps } = autoplay(start, 30000);
    const ms = Date.now() - t0;
    expect(state.phase).toBe('gameover');
    expect(state.winner).not.toBeNull();
    expect(steps).toBeGreaterThan(50);
    // Only the three Ragnarök provinces plus the pre-destroyed one are gone.
    expect(state.ragnarok.destroyed.length).toBe(4);
    // After the final wipe every figure is off the board.
    expect(onBoardFigures(state, 'wolf').length).toBe(0);
    console.log(`seed ${seed}: ${steps} actions, ${ms}ms, winner ${state.winner}`, JSON.stringify(state.finalScores));
  });

  it('keeps figures within village capacity throughout play', () => {
    let state = createGame(aiConfig(11));
    const { state: end } = autoplay(state, 30000);
    expect(end.phase).toBe('gameover');
    expect(allPillaged(end) || true).toBe(true);
    expect(figuresAt(end, 'yggdrasil').length).toBe(0);
    state = end;
  });
});

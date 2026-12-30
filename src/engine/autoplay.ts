import { chooseAction } from './aiPolicy';
import { reduce } from './gameReducer';
import type { Action, GameState } from './types';

export interface AutoplayResult {
  state: GameState;
  steps: number;
  trace: Action[];
}

/**
 * Let the AI answer every prompt (for all clans) until the game ends or `maxSteps` is reached.
 * Throws if the AI ever produces an action the engine rejects. Used by tests and the simulation script.
 */
export function autoplay(start: GameState, maxSteps = 20000, keepTrace = false): AutoplayResult {
  let state = start;
  const trace: Action[] = [];
  let steps = 0;
  while (state.phase !== 'gameover' && steps < maxSteps) {
    const action = chooseAction(state);
    if (!action) throw new Error(`No pending prompt in phase ${state.phase}`);
    const res = reduce(state, action);
    if (res.error) {
      throw new Error(`AI action rejected (${res.error}): ${JSON.stringify(action)} for ${JSON.stringify(state.pending)}`);
    }
    if (keepTrace) trace.push(action);
    state = res.state;
    steps += 1;
  }
  return { state, steps, trace };
}

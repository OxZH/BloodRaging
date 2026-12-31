import type { ClanId, GameState } from '../engine/types';

export interface FinalRow {
  clan: ClanId;
  /** Glory earned during the game, before the legendary bonus. */
  glory: number;
  bonus: number;
  total: number;
}

/** Game-over table rows, highest total first. `finalScores.glory` is already the pre-bonus Glory. */
export function finalScoreRows(game: GameState): FinalRow[] {
  const scores = game.finalScores;
  if (!scores) return [];
  return game.seats
    .map((clan) => ({ clan, glory: scores[clan].glory, bonus: scores[clan].bonus, total: scores[clan].total }))
    .sort((a, b) => b.total - a.total);
}

import { ragnarokGlory } from '../engine/phases';
import { isDestroyed } from '../engine/selectors';
import type { Age, GameState, OuterProvinceId } from '../engine/types';

export interface TrackRow {
  age: Age;
  province: OuterProvinceId;
  glory: number;
  state: 'destroyed' | 'current' | 'upcoming';
}

export interface RagnarokTrack {
  rows: TrackRow[];
  /** The province destroyed at setup (in a 4-player game one token starts destroyed). */
  setup: OuterProvinceId | null;
}

/** What the Age track shows: which province each Age dooms, and whether that doom is past, now, or still to come. */
export function ragnarokTrack(game: GameState): RagnarokTrack {
  const rows = game.ragnarok.sequence.map((province, i): TrackRow => {
    const age = (i + 1) as Age;
    const state: TrackRow['state'] = isDestroyed(game, province) ? 'destroyed' : age === game.age ? 'current' : 'upcoming';
    return { age, province, glory: ragnarokGlory(age), state };
  });
  const setup = game.ragnarok.destroyed.find((p) => !game.ragnarok.sequence.includes(p)) ?? null;
  return { rows, setup };
}

import { ALL_CARDS } from './effectRegistry';
import type { CardInstance, ClanId, GameState } from './types';
import { CLAN_IDS } from './types';

const PLACEHOLDER_DEF_ID = ALL_CARDS.find((c) => c.effect === 'vanilla')!.id;

/** Uid prefix of the stand-ins for cards the viewer is not allowed to see. */
export const HIDDEN_UID_PREFIX = 'hidden:';

const SCOPE = { hand: 0, quests: 1, pack: 2, played: 3, hiddenDiscard: 4 } as const;
type Scope = (typeof SCOPE)[keyof typeof SCOPE];

/**
 * Same-sized list of face-down stand-ins. Uids are fixed per slot (not a running counter) so UI keys stay
 * stable across polls, and they carry no information about the real card.
 */
function mask(cards: readonly CardInstance[], scope: Scope, clan: ClanId | null): CardInstance[] {
  const base = (scope * (CLAN_IDS.length + 1) + (clan === null ? CLAN_IDS.length : CLAN_IDS.indexOf(clan))) * 100;
  return cards.map((_, i) => ({ uid: `${HIDDEN_UID_PREFIX}${base + i}`, defId: PLACEHOLDER_DEF_ID }));
}

/**
 * Client-safe deep copy of the authoritative state for one seat. The viewer keeps their own hand, committed
 * quests and draft pack; everybody else's secret cards become placeholders with the same counts. Anything
 * that could reveal hidden cards (decks, continuation queue, RNG state and seed) is dropped.
 */
export function redactFor(state: GameState, viewer: ClanId): GameState {
  const out = structuredClone(state);

  out.decks = { 1: [], 2: [], 3: [] };
  out.queue = [];
  out.questQueue = [];
  out.rng = 0;
  out.config.seed = 0;
  out.hiddenDiscard = mask(out.hiddenDiscard, SCOPE.hiddenDiscard, null);

  for (const clan of CLAN_IDS) {
    if (clan === viewer) continue;
    const p = out.players[clan];
    p.hand = mask(p.hand, SCOPE.hand, clan);
    p.quests = mask(p.quests, SCOPE.quests, clan);
    if (out.draft) {
      out.draft.packs[clan] = mask(out.draft.packs[clan], SCOPE.pack, clan);
      delete out.draft.chosen[clan];
    }
    const played = out.battle?.played[clan];
    if (out.battle && !out.battle.revealed && played) out.battle.played[clan] = mask(played, SCOPE.played, clan);
  }

  return out;
}

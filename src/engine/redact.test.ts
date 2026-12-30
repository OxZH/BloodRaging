import { describe, expect, it } from 'vitest';
import { chooseAction } from './aiPolicy';
import { reduce } from './gameReducer';
import { HIDDEN_UID_PREFIX, redactFor } from './redact';
import { createGame, defaultConfig } from './setup';
import type { CardInstance, ClanId, GameState } from './types';
import { CLAN_IDS } from './types';

function newGame(seed: number): GameState {
  return createGame({
    ...defaultConfig(seed),
    controllers: { wolf: 'ai', bear: 'ai', raven: 'ai', serpent: 'ai' },
  });
}

/** Let the AI play until `pred` holds (or the game ends). */
function advanceUntil(state: GameState, pred: (s: GameState) => boolean): GameState | null {
  let s = state;
  while (s.phase !== 'gameover') {
    if (pred(s)) return s;
    const action = chooseAction(s);
    if (!action) return null;
    s = reduce(s, action).state;
  }
  return null;
}

function findState(pred: (s: GameState) => boolean): GameState {
  for (let seed = 1; seed <= 30; seed++) {
    const found = advanceUntil(newGame(seed), pred);
    if (found) return found;
  }
  throw new Error('no matching state found');
}

const uidsOf = (cards: readonly CardInstance[] | undefined): string[] => (cards ?? []).map((c) => c.uid);

/** Every uid that `viewer` must not be able to learn from a redacted state. */
function secretUids(s: GameState, viewer: ClanId): string[] {
  const out: string[] = [];
  for (const clan of CLAN_IDS) {
    if (clan === viewer) continue;
    out.push(...uidsOf(s.players[clan].hand), ...uidsOf(s.players[clan].quests));
    if (s.draft) out.push(...uidsOf(s.draft.packs[clan]));
    if (s.battle && !s.battle.revealed) out.push(...uidsOf(s.battle.played[clan]));
  }
  out.push(...uidsOf(s.hiddenDiscard));
  for (const age of [1, 2, 3] as const) out.push(...uidsOf(s.decks[age]));
  out.push(...s.questQueue.filter((q) => q.clan !== viewer).map((q) => q.uid));
  return out;
}

function allHiddenUids(json: string): string[] {
  return [...json.matchAll(new RegExp(`"uid":"(${HIDDEN_UID_PREFIX}[^"]*)"`, 'g'))].map((m) => m[1]);
}

const hasCommittedQuests = (s: GameState): boolean => CLAN_IDS.filter((c) => s.players[c].quests.length > 0).length >= 2;

const SCENARIOS: Record<string, (s: GameState) => boolean> = {
  'mid-draft': (s) => s.phase === 'gods' && !!s.draft && s.draft.round >= 2,
  'mid-action with committed quests': (s) => s.phase === 'action' && hasCommittedQuests(s),
  'mid-battle with unrevealed cards': (s) =>
    !!s.battle &&
    !s.battle.revealed &&
    CLAN_IDS.some((c) => (s.battle!.played[c]?.length ?? 0) > 0) &&
    s.pending?.t === 'battleCard',
  'mid-quest phase': (s) => s.phase === 'quest' && s.pending?.t === 'statChoice' && hasCommittedQuests(s),
};

describe('redactFor', () => {
  for (const [name, pred] of Object.entries(SCENARIOS)) {
    describe(name, () => {
      const state = findState(pred);
      const before = JSON.stringify(state);

      for (const viewer of CLAN_IDS) {
        it(`hides every secret card from ${viewer}`, () => {
          const red = redactFor(state, viewer);
          const json = JSON.stringify(red);

          for (const uid of secretUids(state, viewer)) expect(json).not.toContain(JSON.stringify(uid));
          const hidden = allHiddenUids(json);
          expect(new Set(hidden).size).toBe(hidden.length);
          expect(JSON.stringify(state)).toBe(before);
        });

        it(`keeps ${viewer}'s own cards real and everyone's counts intact`, () => {
          const red = redactFor(state, viewer);
          expect(red.players[viewer].hand).toEqual(state.players[viewer].hand);
          expect(red.players[viewer].quests).toEqual(state.players[viewer].quests);
          if (state.draft) expect(red.draft!.packs[viewer]).toEqual(state.draft.packs[viewer]);
          if (state.battle) expect(red.battle!.played[viewer]).toEqual(state.battle.played[viewer]);

          for (const clan of CLAN_IDS) {
            expect(red.players[clan].hand).toHaveLength(state.players[clan].hand.length);
            expect(red.players[clan].quests).toHaveLength(state.players[clan].quests.length);
            if (state.draft) expect(red.draft!.packs[clan]).toHaveLength(state.draft.packs[clan].length);
            if (state.battle) {
              expect(red.battle!.played[clan]?.length).toBe(state.battle.played[clan]?.length);
            }
          }
          expect(red.hiddenDiscard).toHaveLength(state.hiddenDiscard.length);
        });
      }

      it('strips server-only data and keeps public information', () => {
        const red = redactFor(state, 'wolf');
        expect(red.decks).toEqual({ 1: [], 2: [], 3: [] });
        expect(red.queue).toEqual([]);
        expect(red.questQueue).toEqual([]);
        expect(red.rng).toBe(0);
        expect(red.config.seed).toBe(0);

        expect(red.figures).toEqual(state.figures);
        expect(red.discard).toEqual(state.discard);
        expect(red.log).toEqual(state.log);
        expect(red.pending).toEqual(state.pending);
        expect(red.lastBattle).toEqual(state.lastBattle);
        expect(red.revealedQuests).toEqual(state.revealedQuests);
        for (const clan of CLAN_IDS) {
          expect(red.players[clan].slots).toEqual(state.players[clan].slots);
          expect(red.players[clan].glory).toBe(state.players[clan].glory);
        }
      });
    });
  }

  it('leaves played cards visible once they are revealed', () => {
    const state = findState(
      (s) => !!s.battle?.revealed && CLAN_IDS.some((c) => (s.battle!.played[c]?.length ?? 0) > 0),
    );
    const red = redactFor(state, 'wolf');
    expect(red.battle!.played).toEqual(state.battle!.played);
  });
});

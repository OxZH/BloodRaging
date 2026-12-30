import { describe, expect, it } from 'vitest';
import { STAT_TRACKS, legendaryBonus } from '../data/clans';
import { autoplay } from './autoplay';
import { ALL_CARDS, ageDefs, buildDeck } from './effectRegistry';
import { reduce } from './gameReducer';
import { finalBonus, ragnarokGlory } from './phases';
import { createGame, defaultConfig } from './setup';
import { runQueue } from './steps';
import {
  isFjordAlive,
  nextClan,
  onBoardCount,
  onBoardFigures,
  reserveFigures,
  valhallaFigures,
} from './selectors';
import type { Age, CardInstance, ClanId, EffectId, GameState, PlaceId, ReduceResult } from './types';
import { CLAN_IDS } from './types';

// ---------------------------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------------------------

const aiControllers = { wolf: 'ai', bear: 'ai', raven: 'ai', serpent: 'ai' } as const;

function must(r: ReduceResult): GameState {
  expect(r.error).toBeNull();
  return r.state;
}

function mkCard(effect: EffectId, uid: string, pred?: (c: (typeof ALL_CARDS)[number]) => boolean): CardInstance {
  const def = ALL_CARDS.find((c) => c.effect === effect && (!pred || pred(c)));
  if (!def) throw new Error(`no card for ${effect}`);
  return { uid, defId: def.id };
}

const vanilla3 = (uid: string) => mkCard('vanilla', uid, (c) => c.str === 3);

/** A game paused at the first Action prompt with empty hands, so scenarios are fully controlled. */
function actionState(seed = 1): GameState {
  let s = createGame({ ...defaultConfig(seed), controllers: aiControllers });
  while (s.phase === 'gods') {
    const clan = s.pending!.clan;
    s = must(reduce(s, { type: 'DRAFT_PICK', clan, uid: s.draft!.packs[clan][0].uid }));
  }
  for (const c of s.seats) s.players[c].hand = [];
  s.ragnarok = { sequence: ['angerboda', 'utgard', 'horgr'], destroyed: ['gimle'], unused: ['muspelheim', 'elvagar', 'myrkulor', 'andlang'] };
  s.doom = 'angerboda';
  for (const p of Object.values(s.pillage)) p.pillaged = false;
  return s;
}

function turnOf(s: GameState, clan: ClanId): void {
  s.turn = clan;
  s.pending = { t: 'action', clan };
  s.queue = [];
}

function put(s: GameState, id: string, place: PlaceId): void {
  s.figures[id].loc = { t: 'place', id: place };
}

function answerBattleUntil(s: GameState, stop: (s: GameState) => boolean): GameState {
  let cur = s;
  let guard = 0;
  while (!stop(cur) && guard++ < 50) {
    const p = cur.pending!;
    if (p.t === 'callToBattle') cur = must(reduce(cur, { type: 'CALL_MOVE', clan: p.clan, figureId: null }));
    else throw new Error(`unexpected prompt ${p.t}`);
  }
  return cur;
}

// ---------------------------------------------------------------------------------------------
// 1. Deck composition
// ---------------------------------------------------------------------------------------------

describe('deck composition', () => {
  it('has 34 cards per Age (102 total) in the base game', () => {
    expect(buildDeck(1, false)).toHaveLength(34);
    expect(buildDeck(2, false)).toHaveLength(34);
    expect(buildDeck(3, false)).toHaveLength(34);
  });

  it('the expansion toggle adds 5 / 4 / 4 cards', () => {
    expect(buildDeck(1, true).length - buildDeck(1, false).length).toBe(5);
    expect(buildDeck(2, true).length - buildDeck(2, false).length).toBe(4);
    expect(buildDeck(3, true).length - buildDeck(3, false).length).toBe(4);
    expect(ageDefs(1, true).some((d) => d.expansion)).toBe(true);
    expect(ageDefs(1, false).some((d) => d.expansion)).toBe(false);
  });

  it('never deals an expansion card when the toggle is off, and does when it is on', () => {
    const expUids = (s: GameState) =>
      [
        ...[1, 2, 3].flatMap((a) => s.decks[a as Age]),
        ...Object.values(s.draft?.packs ?? {}).flat(),
      ].filter((c) => ALL_CARDS.find((d) => d.id === c.defId)?.expansion);
    for (const seed of [1, 2, 3, 4, 5]) {
      const off = createGame({ ...defaultConfig(seed), controllers: aiControllers, includeExpansions: false });
      expect(expUids(off)).toHaveLength(0);
    }
    const on = createGame({ ...defaultConfig(1), controllers: aiControllers, includeExpansions: true });
    expect(expUids(on).length).toBeGreaterThan(0);
  });

  it('has unique card instance ids and nine monsters across the base game', () => {
    const all = [1, 2, 3].flatMap((a) => buildDeck(a as Age, false));
    expect(new Set(all.map((c) => c.uid)).size).toBe(102);
    const monsters = ALL_CARDS.filter((c) => !c.expansion && c.type === 'unit' && c.slot === 'monster');
    expect(monsters).toHaveLength(9);
  });
});

// ---------------------------------------------------------------------------------------------
// 2. Draft
// ---------------------------------------------------------------------------------------------

describe('Gods\' Gifts draft', () => {
  it('deals 8 each, passes left for 6 rounds, and discards the last 2 unrevealed', () => {
    let s = createGame({ ...defaultConfig(3), controllers: aiControllers });
    expect(s.phase).toBe('gods');
    for (const c of s.seats) expect(s.draft!.packs[c]).toHaveLength(8);

    for (let round = 0; round < 6; round++) {
      const before = Object.fromEntries(s.seats.map((c) => [c, s.draft!.packs[c].map((x) => x.uid)]));
      const picked: Record<string, string> = {};
      for (let i = 0; i < 4; i++) {
        const clan = s.pending!.clan;
        const uid = s.draft!.packs[clan][0].uid;
        picked[clan] = uid;
        s = must(reduce(s, { type: 'DRAFT_PICK', clan, uid }));
      }
      if (round < 5) {
        // After a full round each pack moved one seat to the left, minus the card that was taken.
        for (const c of s.seats) {
          const expected = before[c].filter((u) => u !== picked[c]);
          expect(s.draft!.packs[nextClan(s, c)].map((x) => x.uid)).toEqual(expected);
        }
      }
    }
    expect(s.draft).toBeNull();
    expect(s.phase).toBe('action');
    for (const c of s.seats) expect(s.players[c].hand).toHaveLength(6);
    expect(s.hiddenDiscard).toHaveLength(8);
    expect(s.discard).toHaveLength(0);
  });
});

// ---------------------------------------------------------------------------------------------
// 3. Reserve vs board, Horns
// ---------------------------------------------------------------------------------------------

describe('Reserve vs On-board and Horns', () => {
  it('keeps Reserve and Valhalla separate from the Horns count', () => {
    const s = actionState();
    for (const [i, p] of (['myrkulor', 'elvagar', 'andlang', 'utgard'] as const).entries()) put(s, `wolf:w${i + 1}`, p);
    s.figures['wolf:w5'].loc = { t: 'valhalla' };
    expect(onBoardCount(s, 'wolf')).toBe(4);
    expect(reserveFigures(s, 'wolf')).toHaveLength(5); // 8 warriors + leader + ship - 4 board - 1 Valhalla
    expect(valhallaFigures(s, 'wolf')).toHaveLength(1);
    turnOf(s, 'wolf');
    const r = reduce(s, { type: 'INVADE', clan: 'wolf', figureId: 'wolf:w6', place: 'horgr' });
    expect(r.error).toBe('horns');
    // A free Leader invade is blocked by the same cap.
    expect(reduce(s, { type: 'INVADE', clan: 'wolf', figureId: 'wolf:L', place: 'horgr' }).error).toBe('horns');
  });

  it('offers a free immediate invade after a unit upgrade only when Horns and a village allow it', () => {
    const upgrade = mkCard('brothers_in_arms', 'u1');

    const open = actionState();
    open.players.wolf.hand = [upgrade];
    turnOf(open, 'wolf');
    const a = must(reduce(open, { type: 'UPGRADE', clan: 'wolf', uid: 'u1' }));
    expect(a.pending).toMatchObject({ t: 'freeInvade', clan: 'wolf', kind: 'warrior' });
    const placed = must(reduce(a, { type: 'FREE_INVADE', clan: 'wolf', place: 'myrkulor' }));
    expect(onBoardCount(placed, 'wolf')).toBe(1);
    expect(placed.players.wolf.rage).toBe(open.players.wolf.rage - 1); // only the upgrade cost was paid

    const hornsFull = actionState();
    hornsFull.players.wolf.hand = [upgrade];
    for (const [i, p] of (['myrkulor', 'elvagar', 'andlang', 'utgard'] as const).entries()) put(hornsFull, `wolf:w${i + 1}`, p);
    turnOf(hornsFull, 'wolf');
    const b = must(reduce(hornsFull, { type: 'UPGRADE', clan: 'wolf', uid: 'u1' }));
    expect(b.pending?.t).not.toBe('freeInvade');

    const noVillage = actionState();
    noVillage.players.wolf.hand = [upgrade];
    noVillage.config.villageCaps = { myrkulor: 0, elvagar: 0, angerboda: 0, muspelheim: 0, horgr: 0, utgard: 0, andlang: 0, gimle: 0 };
    turnOf(noVillage, 'wolf');
    const c = must(reduce(noVillage, { type: 'UPGRADE', clan: 'wolf', uid: 'u1' }));
    expect(c.pending?.t).not.toBe('freeInvade');
  });

  it('rejects a free invade answer that exceeds the Horns cap', () => {
    const s = actionState();
    for (const [i, p] of (['myrkulor', 'elvagar', 'andlang', 'utgard'] as const).entries()) put(s, `wolf:w${i + 1}`, p);
    s.pending = { t: 'freeInvade', clan: 'wolf', kind: 'warrior', figureId: 'wolf:w5' };
    expect(reduce(s, { type: 'FREE_INVADE', clan: 'wolf', place: 'horgr' }).error).toBe('horns');
  });
});

// ---------------------------------------------------------------------------------------------
// 4. Rage 0
// ---------------------------------------------------------------------------------------------

describe('Rage 0', () => {
  it('cannot initiate any action, not even 0-cost ones', () => {
    const s = actionState();
    s.players.wolf.rage = 0;
    s.players.wolf.hand = [mkCard('quest_manheim', 'q1'), mkCard('frigga_charm', 'u1')];
    put(s, 'wolf:w1', 'myrkulor');
    turnOf(s, 'wolf');
    expect(reduce(s, { type: 'INVADE', clan: 'wolf', figureId: 'wolf:L', place: 'elvagar' }).error).toBe('zeroRage');
    expect(reduce(s, { type: 'COMMIT_QUEST', clan: 'wolf', uid: 'q1' }).error).toBe('zeroRage');
    expect(reduce(s, { type: 'PILLAGE', clan: 'wolf', place: 'myrkulor' }).error).toBe('zeroRage');
    expect(reduce(s, { type: 'UPGRADE', clan: 'wolf', uid: 'u1' }).error).toBe('zeroRage');
    expect(reduce(s, { type: 'MARCH', clan: 'wolf', from: 'myrkulor', figureIds: ['wolf:w1'], to: 'elvagar' }).error).toBe('zeroRage');
  });

  it('is skipped by the turn driver but still reacts to a battle', () => {
    const s = actionState();
    s.players.wolf.rage = 0;
    s.players.bear.rage = 5;
    s.players.raven.rage = 0;
    s.players.serpent.rage = 0;
    put(s, 'wolf:w1', 'myrkulor');
    put(s, 'bear:w1', 'myrkulor');
    s.players.wolf.hand = [vanilla3('wc')];
    s.players.bear.hand = [vanilla3('bc')];
    turnOf(s, 'bear');

    let cur = must(reduce(s, { type: 'PILLAGE', clan: 'bear', place: 'myrkulor' }));
    cur = answerBattleUntil(cur, (x) => x.pending?.t === 'battleCard');
    expect(cur.pending).toMatchObject({ t: 'battleCard', clan: 'bear' });
    cur = must(reduce(cur, { type: 'BATTLE_CARD', clan: 'bear', uid: 'bc' }));
    // Wolf has Rage 0 yet may still choose a Battle card.
    expect(cur.pending).toMatchObject({ t: 'battleCard', clan: 'wolf' });
    cur = must(reduce(cur, { type: 'BATTLE_CARD', clan: 'wolf', uid: 'wc' }));
    expect(cur.battle).toBeNull();
    // Afterwards the driver skips the Rage-0 clans and gives the turn back to Bear.
    expect(cur.pending).toMatchObject({ t: 'action' });
    expect(['bear']).toContain(cur.pending!.clan);
  });
});

// ---------------------------------------------------------------------------------------------
// 5. Battle resolution
// ---------------------------------------------------------------------------------------------

describe('battle resolution', () => {
  function duel(effectsWolf: CardInstance[], effectsBear: CardInstance[]): GameState {
    const s = actionState();
    put(s, 'wolf:w1', 'myrkulor');
    put(s, 'bear:w1', 'myrkulor');
    s.players.wolf.hand = effectsWolf;
    s.players.bear.hand = effectsBear;
    s.players.wolf.rage = 4;
    turnOf(s, 'wolf');
    let cur = must(reduce(s, { type: 'PILLAGE', clan: 'wolf', place: 'myrkulor' }));
    cur = answerBattleUntil(cur, (x) => x.pending?.t === 'battleCard');
    return cur;
  }

  it('a tie destroys every participant, returns the played cards and awards no glory', () => {
    let s = duel([vanilla3('wc')], [vanilla3('bc')]);
    expect(s.pending).toMatchObject({ t: 'battleCard', clan: 'wolf' });
    s = must(reduce(s, { type: 'BATTLE_CARD', clan: 'wolf', uid: 'wc' }));
    s = must(reduce(s, { type: 'BATTLE_CARD', clan: 'bear', uid: 'bc' }));
    expect(s.battle).toBeNull();
    expect(s.lastBattle?.winner).toBeNull();
    expect(s.figures['wolf:w1'].loc.t).toBe('valhalla');
    expect(s.figures['bear:w1'].loc.t).toBe('valhalla');
    expect(s.players.wolf.hand.map((c) => c.uid)).toEqual(['wc']);
    expect(s.players.bear.hand.map((c) => c.uid)).toEqual(['bc']);
    expect(s.players.wolf.glory).toBe(0);
    expect(s.players.bear.glory).toBe(0);
    expect(s.pillage.myrkulor.pillaged).toBe(false);
  });

  it('opens the Heimdall Eye / Gaze window after the reveal, starting with the pillager', () => {
    let s = duel(
      [vanilla3('wc'), mkCard('heimdall_eye', 'we')],
      [vanilla3('bc'), mkCard('heimdall_eye', 'be')],
    );
    s = must(reduce(s, { type: 'BATTLE_CARD', clan: 'wolf', uid: 'wc' }));
    s = must(reduce(s, { type: 'BATTLE_CARD', clan: 'bear', uid: 'bc' }));
    expect(s.battle?.revealed).toBe(true);
    expect(s.pending).toMatchObject({ t: 'postReveal', clan: 'wolf' });
    expect(s.battle!.played.bear!.map((c) => c.uid)).toEqual(['bc']);
    s = must(reduce(s, { type: 'POST_REVEAL', clan: 'wolf', uid: null }));
    expect(s.pending).toMatchObject({ t: 'postReveal', clan: 'bear' });
    s = must(reduce(s, { type: 'POST_REVEAL', clan: 'bear', uid: 'be' }));
    // Wolf may answer the Eye with its own Eye; the window stays open until a full round of passes.
    expect(s.pending).toMatchObject({ t: 'postReveal', clan: 'wolf' });
    s = must(reduce(s, { type: 'POST_REVEAL', clan: 'wolf', uid: 'we' }));
    expect(s.battle).toBeNull();
    expect(s.lastBattle?.winner).toBeNull(); // 6 vs 6
  });

  it('awards battle glory with the Axes value upgraded by the winning pillage reward', () => {
    const s = actionState();
    put(s, 'wolf:w1', 'myrkulor');
    put(s, 'wolf:w2', 'myrkulor');
    put(s, 'bear:w1', 'myrkulor');
    s.pillage.myrkulor.reward = { kind: 'stat', stat: 'axes' };
    s.players.wolf.hand = [vanilla3('wc')];
    s.players.bear.hand = [vanilla3('bc')];
    turnOf(s, 'wolf');
    let cur = must(reduce(s, { type: 'PILLAGE', clan: 'wolf', place: 'myrkulor' }));
    cur = answerBattleUntil(cur, (x) => x.pending?.t === 'battleCard');
    cur = must(reduce(cur, { type: 'BATTLE_CARD', clan: 'wolf', uid: 'wc' }));
    cur = must(reduce(cur, { type: 'BATTLE_CARD', clan: 'bear', uid: 'bc' }));
    expect(cur.lastBattle?.winner).toBe('wolf');
    expect(cur.players.wolf.steps.axes).toBe(1);
    expect(cur.players.wolf.glory).toBe(STAT_TRACKS.axes[1]);
    expect(cur.pillage.myrkulor.pillaged).toBe(true);
    expect(cur.players.bear.hand.map((c) => c.uid)).toEqual(['bc']); // loser keeps the card
    expect(cur.discard.map((c) => c.uid)).toContain('wc'); // winner discards it
  });
});

// ---------------------------------------------------------------------------------------------
// 6. Ragnarök (custom rule) and Thor's Conquest timing
// ---------------------------------------------------------------------------------------------

describe('Ragnarök custom rule', () => {
  function ragnarokState(age: Age): GameState {
    const s = actionState();
    s.age = age;
    s.phase = 'ragnarok';
    s.pending = null;
    s.turn = null;
    s.doom = 'angerboda'; // supported by the north fjord
    // Doom province + its fjord
    put(s, 'wolf:w1', 'angerboda');
    put(s, 'wolf:S', 'fjord_north');
    put(s, 'bear:w1', 'angerboda');
    // Survivors elsewhere
    put(s, 'wolf:w2', 'myrkulor');
    put(s, 'wolf:w3', 'elvagar');
    put(s, 'bear:w2', 'horgr');
    put(s, 'raven:w1', 'yggdrasil');
    return s;
  }

  it('destroys the province and its fjord with glory, then returns every survivor to Reserve', () => {
    const s = ragnarokState(2);
    s.queue = [{ k: 'doom' }, { k: 'wipe' }];
    runQueue(s);
    expect(s.ragnarok.destroyed).toContain('angerboda');
    expect(s.figures['wolf:w1'].loc.t).toBe('valhalla');
    expect(s.figures['wolf:S'].loc.t).toBe('valhalla'); // ship in the supporting fjord dies too
    expect(s.figures['bear:w1'].loc.t).toBe('valhalla');
    expect(s.players.wolf.glory).toBe(ragnarokGlory(2) * 2);
    expect(s.players.bear.glory).toBe(ragnarokGlory(2));
    for (const id of ['wolf:w2', 'wolf:w3', 'bear:w2', 'raven:w1']) expect(s.figures[id].loc.t).toBe('reserve');
    for (const c of CLAN_IDS) expect(onBoardFigures(s, c)).toHaveLength(0);
    expect(isFjordAlive(s, 'fjord_north')).toBe(true); // Elvagar still lives
  });

  it('scores Thor\'s Conquest for every figure on the board before the Age III wipe', () => {
    const s = ragnarokState(3);
    s.players.wolf.slots.clan[0] = mkCard('thor_conquest', 'tc');
    s.queue = [{ k: 'conquest' }, { k: 'doom' }, { k: 'wipe' }];
    runQueue(s);
    // 4 wolf figures were on the board when Conquest scored (including the two about to be destroyed).
    const expected = 3 * 4 + ragnarokGlory(3) * 2;
    expect(s.players.wolf.glory).toBe(expected);
    const keys = s.log.map((l) => l.key);
    expect(keys.indexOf('log.conquest')).toBeGreaterThanOrEqual(0);
    expect(keys.indexOf('log.conquest')).toBeLessThan(keys.indexOf('log.ragnarok'));
    expect(keys.indexOf('log.ragnarok')).toBeLessThan(keys.indexOf('log.wipe'));
  });

  it('does not score Thor\'s Conquest before Age III', () => {
    const s = ragnarokState(2);
    s.players.wolf.slots.clan[0] = mkCard('thor_conquest', 'tc');
    s.queue = [{ k: 'conquest' }];
    runQueue(s);
    expect(s.players.wolf.glory).toBe(0);
  });

  it('releases Valhalla back to Reserve at the end of the Age', () => {
    const s = ragnarokState(1);
    s.queue = [{ k: 'doom' }, { k: 'wipe' }, { k: 'toRelease' }];
    runQueue(s);
    expect(valhallaFigures(s)).toHaveLength(0);
    expect(s.figures['wolf:w1'].loc.t).toBe('reserve');
  });
});

// ---------------------------------------------------------------------------------------------
// 7. Quests and legendary bonuses
// ---------------------------------------------------------------------------------------------

describe('quests and legendary stats', () => {
  function questState(): GameState {
    const s = actionState();
    s.phase = 'discard';
    s.pending = null;
    s.turn = null;
    s.players.wolf.quests = [mkCard('quest_manheim', 'q1')];
    return s;
  }

  it('a tie fails the quest', () => {
    const s = questState();
    put(s, 'wolf:w1', 'myrkulor');
    put(s, 'wolf:w2', 'myrkulor');
    put(s, 'bear:w1', 'myrkulor');
    put(s, 'bear:w2', 'myrkulor');
    s.queue = [{ k: 'toQuest' }];
    runQueue(s);
    expect(s.players.wolf.glory).toBe(0);
    expect(s.log.some((l) => l.key === 'log.questFail')).toBe(true);
  });

  it('a strict majority succeeds, grants glory and a +1 stat choice; Odin\'s Throne doubles it', () => {
    const plain = questState();
    put(plain, 'wolf:w1', 'myrkulor');
    put(plain, 'wolf:w2', 'myrkulor');
    put(plain, 'bear:w1', 'myrkulor');
    plain.queue = [{ k: 'toQuest' }];
    runQueue(plain);
    expect(plain.players.wolf.glory).toBe(5);
    expect(plain.pending).toMatchObject({ t: 'statChoice', clan: 'wolf', reason: 'quest' });

    const throne = questState();
    throne.players.wolf.slots.clan[0] = mkCard('odin_throne', 'ot');
    put(throne, 'wolf:w1', 'myrkulor');
    put(throne, 'wolf:w2', 'myrkulor');
    throne.queue = [{ k: 'toQuest' }];
    runQueue(throne);
    expect(throne.players.wolf.glory).toBe(10);
    const after = must(reduce(throne, { type: 'STAT_CHOICE', clan: 'wolf', stat: 'axes' }));
    expect(after.players.wolf.steps.axes).toBe(1);
  });

  it('applies the legendary bonus: +10 at steps 4-5 and +20 at step 6, per track', () => {
    expect([0, 1, 2].map(legendaryBonus)).toEqual([0, 0, 0]);
    expect([3, 4].map(legendaryBonus)).toEqual([10, 10]);
    expect(legendaryBonus(5)).toBe(20);
    const s = actionState();
    s.players.wolf.steps = { rage: 4, axes: 3, horns: 5 };
    expect(finalBonus(s, 'wolf')).toBe(10 + 10 + 20);
  });
});

// ---------------------------------------------------------------------------------------------
// 8. Shuffle lifecycle
// ---------------------------------------------------------------------------------------------

describe('new-game shuffle lifecycle', () => {
  const signature = (s: GameState) =>
    JSON.stringify({
      tokens: Object.entries(s.pillage).map(([p, v]) => [p, v.reward]),
      rag: s.ragnarok,
      decks: ([1, 2, 3] as Age[]).map((a) => s.decks[a].map((c) => c.uid)),
      packs: s.draft && s.seats.map((c) => s.draft!.packs[c].map((x) => x.uid)),
    });

  it('is deterministic per seed and reshuffled everything for a new seed', () => {
    const a1 = createGame({ ...defaultConfig(42), controllers: aiControllers });
    const a2 = createGame({ ...defaultConfig(42), controllers: aiControllers });
    const b = createGame({ ...defaultConfig(43), controllers: aiControllers });
    expect(signature(a1)).toBe(signature(a2));
    expect(signature(a1)).not.toBe(signature(b));
    expect(JSON.stringify(a1.ragnarok)).not.toBe(JSON.stringify(b.ragnarok));
    expect(JSON.stringify(a1.decks[3].map((c) => c.uid))).not.toBe(JSON.stringify(b.decks[3].map((c) => c.uid)));
  });

  it('uses all 8 Ragnarök tokens exactly once: 1 destroyed, 3 on the Age track, 4 unused', () => {
    const s = createGame({ ...defaultConfig(5), controllers: aiControllers });
    const { sequence, destroyed, unused } = s.ragnarok;
    expect(destroyed).toHaveLength(1);
    expect(sequence).toHaveLength(3);
    expect(unused).toHaveLength(4);
    expect(new Set([...sequence, ...destroyed, ...unused]).size).toBe(8);
    expect(s.doom).toBe(sequence[0]);
  });

  it('keeps Pillage tokens and the Ragnarök order fixed across the Ages of one game', () => {
    const start = createGame({ ...defaultConfig(9), controllers: aiControllers });
    const tokens = JSON.stringify(Object.entries(start.pillage).map(([p, v]) => [p, v.reward]));
    const rag = JSON.stringify(start.ragnarok.sequence);
    let s = start;
    let guard = 0;
    while (s.age === 1 && s.phase !== 'gameover' && guard++ < 5000) {
      const a = autoplay(s, 1).state;
      s = a;
    }
    expect(s.age).toBe(2);
    expect(JSON.stringify(Object.entries(s.pillage).map(([p, v]) => [p, v.reward]))).toBe(tokens);
    expect(JSON.stringify(s.ragnarok.sequence)).toBe(rag);
    expect(Object.values(s.pillage).every((p) => !p.pillaged)).toBe(true);
    expect(s.doom).toBe(s.ragnarok.sequence[1]);
    // First player passed one seat to the left.
    expect(s.firstPlayer).toBe(nextClan(s, start.firstPlayer));
  });
});

import { afterEach, describe, expect, it, vi } from 'vitest';
import { chooseAction } from '../src/engine/aiPolicy';
import { reduce } from '../src/engine/gameReducer';
import { HIDDEN_UID_PREFIX } from '../src/engine/redact';
import { invadePlaces } from '../src/engine/selectors';
import { createGame } from '../src/engine/setup';
import type { Action, ClanId, GameState } from '../src/engine/types';
import { CLAN_IDS } from '../src/engine/types';
import type { ApiOk, ApiRequest, ApiResponse, RoomOptions } from '../src/online/protocol';
import handler, { handleRequest } from './room';
import { MemoryStore, UpstashStore, getStore } from './store';
import type { KV } from './store';

afterEach(() => vi.unstubAllEnvs());

// ---------------------------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------------------------

interface Sent {
  op: string;
  status: number;
  body: ApiResponse;
}

class Api {
  readonly sent: Sent[] = [];

  constructor(readonly store: KV) {}

  async call(req: ApiRequest): Promise<ApiResponse> {
    const { status, body } = await handleRequest(req, this.store);
    this.sent.push({ op: req.op, status, body });
    return body;
  }

  async ok(req: ApiRequest): Promise<ApiOk> {
    const body = await this.call(req);
    if (!body.ok) throw new Error(`${req.op} failed: ${body.error}`);
    return body;
  }

  /** Error code of a request that is expected to fail. */
  async err(req: ApiRequest): Promise<string> {
    const body = await this.call(req);
    if (body.ok) throw new Error(`${req.op} unexpectedly succeeded`);
    return body.error;
  }

  async rawGame(code: string): Promise<{ version: number; state: GameState }> {
    return JSON.parse((await this.store.get(`br:${code}:game`))!) as { version: number; state: GameState };
  }

  async state(code: string): Promise<GameState> {
    return (await this.rawGame(code)).state;
  }

  async version(code: string): Promise<number> {
    return (JSON.parse((await this.store.get(`br:${code}:meta`))!) as { version: number }).version;
  }
}

interface Room {
  api: Api;
  code: string;
  /** Tokens of the human seats. */
  tokens: Partial<Record<ClanId, string>>;
}

/** Host wolf, humans bear and raven, serpent as AI - not started yet. */
async function lobby(options?: Partial<RoomOptions>): Promise<Room> {
  const api = new Api(new MemoryStore());
  const created = await api.ok({ op: 'create', name: 'Host' });
  const code = created.room.code;
  const tokens: Room['tokens'] = { wolf: created.token };
  const bear = await api.ok({ op: 'join', code, name: 'Bea' });
  tokens[bear.seat!] = bear.token;
  const raven = await api.ok({ op: 'join', code, name: 'Rae', seat: 'raven' });
  tokens[raven.seat!] = raven.token;
  await api.ok({ op: 'seat', code, token: tokens.wolf!, clan: 'serpent', kind: 'ai' });
  if (options) await api.ok({ op: 'options', code, token: tokens.wolf!, options });
  return { api, code, tokens };
}

async function startedRoom(options?: Partial<RoomOptions>): Promise<Room> {
  const room = await lobby(options);
  await room.api.ok({ op: 'start', code: room.code, token: room.tokens.wolf! });
  return room;
}

type StepKind = 'human' | 'ai' | 'over';

/** Advances the game by one prompt: humans answer through `act`, AI seats through `aiStep`. */
async function step(room: Room, trace?: Action[]): Promise<StepKind> {
  const { api, code } = room;
  const state = await api.state(code);
  if (state.phase === 'gameover' || !state.pending) return 'over';
  const action = chooseAction(state)!;
  trace?.push(action);
  const token = room.tokens[state.pending.clan];
  if (token) {
    const res = await api.ok({ op: 'act', code, token, action });
    expect(res.rejected).toBeUndefined();
    return 'human';
  }
  const res = await api.ok({ op: 'aiStep', code, token: room.tokens.wolf!, expectVersion: await api.version(code) });
  expect(res.changed).toBe(true);
  return 'ai';
}

async function playUntil(room: Room, done: (s: GameState) => boolean, maxSteps = 100_000): Promise<GameState> {
  for (let i = 0; i < maxSteps; i++) {
    const state = await room.api.state(room.code);
    if (done(state)) return state;
    if ((await step(room)) === 'over') break;
  }
  return room.api.state(room.code);
}

const isHidden = (uid: string): boolean => uid.startsWith(HIDDEN_UID_PREFIX);

/** Every human seat marks its first pack card and presses Ready (in the given order). */
async function humansReady(room: Room, order: ClanId[] = ['wolf', 'bear', 'raven']): Promise<void> {
  const { api, code } = room;
  for (const clan of order) {
    const uid = (await api.state(code)).draft!.packs[clan][0].uid;
    await api.ok({ op: 'act', code, token: room.tokens[clan]!, action: { type: 'DRAFT_PICK', clan, uid } });
    const res = await api.ok({ op: 'act', code, token: room.tokens[clan]!, action: { type: 'DRAFT_READY', clan } });
    expect(res.rejected).toBeUndefined();
  }
}

// ---------------------------------------------------------------------------------------------
// Lobby
// ---------------------------------------------------------------------------------------------

describe('lobby', () => {
  it('creates a room, seats friends, turns the last seat into an AI and starts', async () => {
    const api = new Api(new MemoryStore());
    const created = await api.ok({ op: 'create', name: '  Host  ' });
    expect(created.seat).toBe('wolf');
    expect(created.room.code).toMatch(/^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{5}$/);
    expect(created.room.seats.wolf).toEqual({ kind: 'human', name: 'Host' });
    expect(created.room.seats.bear).toEqual({ kind: 'open', name: null });
    expect(created.room.options).toEqual({ firstPlayer: 'random', includeExpansions: false, aiSpeed: 700 });
    const code = created.room.code;
    const host = created.token!;

    expect(await api.err({ op: 'start', code, token: host })).toBe('seatsOpen');
    const bear = await api.ok({ op: 'join', code: code.toLowerCase(), name: 'Bea' });
    expect(bear.seat).toBe('bear');
    const raven = await api.ok({ op: 'join', code, name: 'Rae', seat: 'raven' });
    expect(await api.err({ op: 'join', code, name: 'Late', seat: 'raven' })).toBe('seatTaken');
    expect(await api.err({ op: 'start', code, token: host })).toBe('seatsOpen');

    await api.ok({ op: 'seat', code, token: host, clan: 'serpent', kind: 'ai' });
    const started = await api.ok({ op: 'start', code, token: host });
    expect(started.room.started).toBe(true);
    expect(started.room.seats.serpent).toEqual({ kind: 'ai', name: null });

    const state = await api.state(code);
    expect(state.players.wolf.control).toBe('human');
    expect(state.players.serpent.control).toBe('ai');

    // Every seat sees its own draft pack and only placeholders for the others.
    for (const [clan, token] of [['wolf', host], ['bear', bear.token!], ['raven', raven.token!]] as const) {
      const view = (await api.ok({ op: 'poll', code, token, since: 0 })).view!;
      for (const other of CLAN_IDS) {
        const uids = view.draft!.packs[other].map((c) => c.uid);
        expect(uids).toHaveLength(8);
        expect(uids.every(isHidden)).toBe(other !== clan);
      }
      expect(view.decks).toEqual({ 1: [], 2: [], 3: [] });
      expect(view.rng).toBe(0);
    }
  });

  it('keeps hands private through the API once cards have been drafted', async () => {
    const room = await startedRoom();
    const state = await playUntil(room, (s) => s.phase === 'action');
    expect(state.players.bear.hand.length).toBeGreaterThan(0);

    for (const clan of ['wolf', 'bear', 'raven'] as const) {
      const view = (await room.api.ok({ op: 'poll', code: room.code, token: room.tokens[clan]!, since: 0 })).view!;
      for (const other of CLAN_IDS) {
        const uids = view.players[other].hand.map((c) => c.uid);
        expect(uids).toHaveLength(state.players[other].hand.length);
        expect(uids.every(isHidden)).toBe(other !== clan);
      }
      expect(view.hiddenDiscard.every((c) => isHidden(c.uid))).toBe(true);
    }
  });

  it('rejoins with a token before and after the start, but only claims seats before it', async () => {
    const room = await lobby();
    const { api, code, tokens } = room;
    const before = await api.ok({ op: 'join', code, name: 'x', token: tokens.bear });
    expect(before.seat).toBe('bear');
    expect(before.view).toBeNull();

    expect(await api.err({ op: 'start', code, token: tokens.bear! })).toBe('notHost');
    await api.ok({ op: 'start', code, token: tokens.wolf! });

    const after = await api.ok({ op: 'join', code, name: 'x', token: tokens.bear });
    expect(after.seat).toBe('bear');
    expect(after.token).toBe(tokens.bear);
    expect(after.view!.phase).toBe('gods');
    expect(await api.err({ op: 'join', code, name: 'Stranger' })).toBe('started');
    expect(await api.err({ op: 'join', code, name: 'Stranger', token: 'not-a-token' })).toBe('started');
    expect(await api.err({ op: 'start', code, token: tokens.wolf! })).toBe('started');
  });

  it('lets the host reconfigure seats and options, kicking seated players', async () => {
    const room = await lobby();
    const { api, code, tokens } = room;
    const wolf = tokens.wolf!;

    expect(await api.err({ op: 'seat', code, token: tokens.bear!, clan: 'raven', kind: 'open' })).toBe('notHost');
    expect(await api.err({ op: 'seat', code, token: wolf, clan: 'wolf', kind: 'ai' })).toBe('badRequest');
    await api.ok({ op: 'seat', code, token: wolf, clan: 'bear', kind: 'open' });
    expect(await api.err({ op: 'poll', code, token: tokens.bear!, since: 0 })).toBe('badToken');
    // A kicked player can sit down again, but never with the old token.
    const again = await api.ok({ op: 'join', code, name: 'Bea again' });
    expect(again.seat).toBe('bear');
    expect(again.token).not.toBe(tokens.bear);

    const res = await api.ok({
      op: 'options',
      code,
      token: wolf,
      options: { firstPlayer: 'raven', includeExpansions: true, aiSpeed: 99_999 },
    });
    expect(res.room.options).toEqual({ firstPlayer: 'raven', includeExpansions: true, aiSpeed: 10_000 });
    expect(await api.err({ op: 'options', code, token: tokens.raven!, options: { aiSpeed: 0 } })).toBe('notHost');

    await api.ok({ op: 'seat', code, token: wolf, clan: 'bear', kind: 'ai' });
    await api.ok({ op: 'start', code, token: wolf });
    expect(await api.err({ op: 'seat', code, token: wolf, clan: 'bear', kind: 'open' })).toBe('started');
    expect(await api.err({ op: 'options', code, token: wolf, options: { firstPlayer: 'wolf' } })).toBe('started');
    const speed = await api.ok({ op: 'options', code, token: wolf, options: { aiSpeed: 0 } });
    expect(speed.room.options.aiSpeed).toBe(0);
    expect((await api.state(code)).config.includeExpansions).toBe(true);
  });

  it('validates input and reports unknown rooms and tokens', async () => {
    const room = await lobby();
    const { api, code, tokens } = room;
    const bad = async (req: unknown) => (await handleRequest(req as ApiRequest, api.store)).body;

    expect(await bad({ op: 'nope' })).toEqual({ ok: false, error: 'badRequest' });
    expect(await bad(null)).toEqual({ ok: false, error: 'badRequest' });
    expect(await bad({ op: 'create' })).toEqual({ ok: false, error: 'badRequest' });
    expect(await bad({ op: 'create', name: '   ' })).toEqual({ ok: false, error: 'badRequest' });
    expect(await bad({ op: 'create', name: 'A', seat: 'dragon' })).toEqual({ ok: false, error: 'badRequest' });
    expect(await bad({ op: 'seat', code, token: tokens.wolf, clan: 'dragon', kind: 'ai' })).toEqual({
      ok: false,
      error: 'badRequest',
    });
    expect(await bad({ op: 'act', code, token: tokens.wolf, action: { type: 'NUKE', clan: 'wolf' } })).toEqual({
      ok: false,
      error: 'badRequest',
    });
    expect(await bad({ op: 'poll', code, token: tokens.wolf, since: 'x' })).toEqual({ ok: false, error: 'badRequest' });
    expect(await api.call({ op: 'poll', code: 'ZZZZZ', token: 'x', since: 0 })).toEqual({ ok: false, error: 'noRoom' });
    expect(await api.call({ op: 'poll', code, token: 'wrong', since: 0 })).toEqual({ ok: false, error: 'badToken' });
    expect((await handleRequest({ op: 'poll', code: 'ZZZZZ', token: 'x', since: 0 }, api.store)).status).toBe(404);
    expect((await handleRequest({ op: 'poll', code, token: 'wrong', since: 0 }, api.store)).status).toBe(403);
    expect((await handleRequest({ op: 'nope' } as unknown as ApiRequest, api.store)).status).toBe(400);

    const long = await api.ok({ op: 'create', name: 'x'.repeat(100) });
    expect(long.room.seats.wolf.name).toHaveLength(24);
  });

  it('hands a human seat over to the AI (host only, in game)', async () => {
    const room = await lobby();
    const { api, code, tokens } = room;
    expect(await api.err({ op: 'toAI', code, token: tokens.wolf!, clan: 'bear' })).toBe('notStarted');
    await api.ok({ op: 'start', code, token: tokens.wolf! });
    const version = await api.version(code);

    expect(await api.err({ op: 'toAI', code, token: tokens.bear!, clan: 'raven' })).toBe('notHost');
    expect(await api.err({ op: 'toAI', code, token: tokens.wolf!, clan: 'wolf' })).toBe('badRequest');
    const res = await api.ok({ op: 'toAI', code, token: tokens.wolf!, clan: 'bear' });
    expect(res.room.seats.bear).toEqual({ kind: 'ai', name: null });
    expect(res.room.version).toBe(version + 1);
    expect((await api.state(code)).players.bear.control).toBe('ai');
    expect(await api.err({ op: 'poll', code, token: tokens.bear!, since: 0 })).toBe('badToken');
  });
});

// ---------------------------------------------------------------------------------------------
// Playing
// ---------------------------------------------------------------------------------------------

describe('act', () => {
  it('rejects actions from the wrong seat or for the wrong clan', async () => {
    const room = await startedRoom({ firstPlayer: 'wolf' });
    const { api, code, tokens } = room;
    const version = await api.version(code);
    const state = await api.state(code);
    expect(state.pending).toEqual({ t: 'draft', clan: 'wolf' });
    const pick = chooseAction(state)!;

    expect(await api.err({ op: 'act', code, token: tokens.bear!, action: { type: 'PASS', clan: 'bear' } })).toBe('notYourTurn');
    expect(await api.err({ op: 'act', code, token: tokens.bear!, action: pick })).toBe('notYourTurn');
    expect(await api.err({ op: 'act', code, token: 'bogus', action: pick })).toBe('badToken');
    expect(await api.version(code)).toBe(version);
  });

  it('answers illegal actions with `rejected` and changes nothing', async () => {
    const room = await startedRoom({ firstPlayer: 'wolf' });
    const { api, code, tokens } = room;
    const before = JSON.stringify(await api.rawGame(code));
    const version = await api.version(code);

    const res = await api.ok({
      op: 'act',
      code,
      token: tokens.wolf!,
      action: { type: 'DRAFT_PICK', clan: 'wolf', uid: 'no-such-card#1' },
    });
    expect(typeof res.rejected).toBe('string');
    expect(res.room.version).toBe(version);
    expect(res.view!.players.wolf.hand).toEqual([]);
    expect(JSON.stringify(await api.rawGame(code))).toBe(before);
    expect(await api.version(code)).toBe(version);
  });

  it('serialises concurrent actions from different seats so no update is lost', async () => {
    const room = await startedRoom();
    const { api, code, tokens } = room;
    const version = await api.version(code);
    const s0 = await api.state(code);
    const pick = (clan: 'wolf' | 'bear'): Action => ({ type: 'DRAFT_PICK', clan, uid: s0.draft!.packs[clan][0].uid });

    const results = await Promise.all([
      api.ok({ op: 'act', code, token: tokens.wolf!, action: pick('wolf') }),
      api.ok({ op: 'act', code, token: tokens.bear!, action: pick('bear') }),
    ]);
    expect(results.every((r) => r.rejected === undefined)).toBe(true);
    const state = await api.state(code);
    expect(Object.keys(state.draft!.chosen).sort()).toEqual(['bear', 'wolf']);
    expect(await api.version(code)).toBe(version + 2);
  });

  it('lets exactly one of two concurrent identical actions win', async () => {
    const room = await startedRoom({ firstPlayer: 'wolf' });
    const { api, code, tokens } = room;
    const state = await playUntil(room, (s) => s.pending?.t === 'action' && tokens[s.pending.clan] !== undefined);
    const clan = state.pending!.clan;
    const version = await api.version(code);
    const action: Action = { type: 'PASS', clan };

    const results = await Promise.all([
      api.call({ op: 'act', code, token: tokens[clan]!, action }),
      api.call({ op: 'act', code, token: tokens[clan]!, action }),
    ]);
    const won = results.filter((r) => r.ok && !r.rejected);
    const lost = results.filter((r) => !r.ok || r.rejected);
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(1);
    expect(lost[0]).toEqual({ ok: false, error: 'notYourTurn' });

    expect((await api.state(code)).actionSeq).toBe(state.actionSeq + 1);
    expect(await api.version(code)).toBe(version + 1);
  });
});

describe("simultaneous God's Gifts", () => {
  it('lets seats pick and ready in any order and only passes the packs once everyone is ready', async () => {
    const room = await startedRoom();
    const { api, code, tokens } = room;
    const s0 = await api.state(code);
    const wolfPack = s0.draft!.packs.wolf.map((c) => c.uid);
    const pickOf = (clan: ClanId, i = 0): Action => ({ type: 'DRAFT_PICK', clan, uid: s0.draft!.packs[clan][i].uid });

    // Raven goes first; a ready seat cannot change its pick until it un-readies.
    await api.ok({ op: 'act', code, token: tokens.raven!, action: pickOf('raven') });
    await api.ok({ op: 'act', code, token: tokens.raven!, action: pickOf('raven', 1) });
    expect((await api.ok({ op: 'act', code, token: tokens.raven!, action: { type: 'DRAFT_READY', clan: 'raven' } })).rejected).toBeUndefined();
    expect((await api.ok({ op: 'act', code, token: tokens.raven!, action: pickOf('raven', 2) })).rejected).toBe('illegal');
    // Ready needs a pick first.
    expect((await api.ok({ op: 'act', code, token: tokens.wolf!, action: { type: 'DRAFT_READY', clan: 'wolf' } })).rejected).toBe('illegal');

    // Wolf's view hides everyone else's choice but shows who is ready.
    const wolfView = await api.ok({ op: 'act', code, token: tokens.wolf!, action: pickOf('wolf') });
    expect(wolfView.view!.draft!.chosen).toEqual({ wolf: s0.draft!.packs.wolf[0].uid });
    expect(wolfView.view!.draft!.ready).toEqual(['raven']);

    await api.ok({ op: 'act', code, token: tokens.raven!, action: { type: 'DRAFT_UNREADY', clan: 'raven' } });
    await humansReady(room, ['wolf', 'bear', 'raven']);
    // The AI seat answers last (one aiStep), then the round resolves and the packs pass left.
    let state = await api.state(code);
    expect(state.pending).toEqual({ t: 'draft', clan: 'serpent' });
    expect(state.draft!.round).toBe(0);
    await api.ok({ op: 'aiStep', code, token: tokens.wolf!, expectVersion: await api.version(code) });
    state = await api.state(code);
    expect(state.draft!.round).toBe(1);
    expect(state.draft!.ready).toEqual([]);
    expect(state.draft!.chosen).toEqual({});
    for (const c of state.seats) expect(state.players[c].hand).toHaveLength(1);
    // Wolf's old pack moved one seat to the left (minus the card taken).
    expect(state.draft!.packs.bear.map((c) => c.uid)).toEqual(wolfPack.filter((u) => u !== state.players.wolf.hand[0].uid));
  });
});

describe('rejoin by name', () => {
  it('returns the same seat and token for the exact name (any case), before and after the start', async () => {
    const room = await lobby();
    const { api, code, tokens } = room;
    const before = await api.ok({ op: 'join', code, name: 'bea' });
    expect(before.seat).toBe('bear');
    expect(before.token).toBe(tokens.bear);

    await api.ok({ op: 'start', code, token: tokens.wolf! });
    const after = await api.ok({ op: 'join', code, name: ' RAE ' });
    expect(after.seat).toBe('raven');
    expect(after.token).toBe(tokens.raven);
    expect(after.view!.phase).toBe('gods');
    expect(await api.err({ op: 'join', code, name: 'Someone else' })).toBe('started');
  });
});

describe('aiStep', () => {
  it('ignores stale versions and non-AI prompts, otherwise runs exactly one step', async () => {
    const room = await startedRoom();
    const { api, code, tokens } = room;
    const token = tokens.bear!;
    // While a human is still unready the prompt belongs to a human, so nothing happens.
    const idle = await api.ok({ op: 'aiStep', code, token, expectVersion: await api.version(code) });
    expect(idle.changed).toBe(false);

    await humansReady(room);
    const version = await api.version(code);
    const seq = (await api.state(code)).actionSeq;
    const before = JSON.stringify(await api.rawGame(code));

    for (const stale of [version - 1, version + 1]) {
      const res = await api.ok({ op: 'aiStep', code, token, expectVersion: stale });
      expect(res.changed).toBe(false);
      expect(res.view).toBeUndefined();
    }
    expect(JSON.stringify(await api.rawGame(code))).toBe(before);
    expect(await api.err({ op: 'aiStep', code, token: 'bogus', expectVersion: version })).toBe('badToken');

    const res = await api.ok({ op: 'aiStep', code, token, expectVersion: version });
    expect(res.changed).toBe(true);
    expect(res.room.version).toBe(version + 1);
    expect((await api.state(code)).actionSeq).toBe(seq + 1);

    // Next round's prompt belongs to a human again: no-op even with the current version.
    const next = await api.ok({ op: 'aiStep', code, token, expectVersion: version + 1 });
    expect(next.changed).toBe(false);
    expect(await api.version(code)).toBe(version + 1);
  });

  it('runs one step even when several clients race with the same version', async () => {
    const room = await startedRoom();
    const { api, code, tokens } = room;
    await humansReady(room);
    const version = await api.version(code);
    const seq = (await api.state(code)).actionSeq;
    const results = await Promise.all(
      [tokens.wolf!, tokens.bear!, tokens.raven!, tokens.wolf!].map((token) =>
        api.ok({ op: 'aiStep', code, token, expectVersion: version }),
      ),
    );
    expect(results.filter((r) => r.changed)).toHaveLength(1);
    expect((await api.state(code)).actionSeq).toBe(seq + 1);
    expect(await api.version(code)).toBe(version + 1);
  });
});

describe('undo', () => {
  it('reverts the caller\'s own last action until anything else happens', async () => {
    const room = await startedRoom({ firstPlayer: 'wolf' });
    const { api, code, tokens } = room;
    // Raven acts right before the serpent AI.
    const state = await playUntil(room, (s) => s.pending?.t === 'action' && s.pending.clan === 'raven');
    expect(state.pending).toEqual({ t: 'action', clan: 'raven' });

    const leader = state.figures['raven:L'];
    const invade = invadePlaces(state, leader)
      .map((place): Extract<Action, { type: 'INVADE' }> => ({ type: 'INVADE', clan: 'raven', figureId: leader.id, place }))
      .find((a) => reduce(state, a).error === null)!;
    const before = JSON.stringify(state);
    const raven = tokens.raven!;

    // Undo straight after the action works, exactly once.
    const acted = await api.ok({ op: 'act', code, token: raven, action: invade });
    expect(acted.view!.figures['raven:L'].loc).toEqual({ t: 'place', id: invade.place });
    expect(await api.err({ op: 'undo', code, token: tokens.wolf! })).toBe('cannotUndo');
    const undone = await api.ok({ op: 'undo', code, token: raven });
    expect(undone.changed).toBe(true);
    expect(JSON.stringify(await api.state(code))).toBe(before);
    expect(undone.room.version).toBe(acted.room.version + 1);
    expect(await api.err({ op: 'undo', code, token: raven })).toBe('cannotUndo');

    // Once the AI has answered, the snapshot is gone.
    await api.ok({ op: 'act', code, token: raven, action: invade });
    const ai = await api.ok({ op: 'aiStep', code, token: raven, expectVersion: await api.version(code) });
    expect(ai.changed).toBe(true);
    expect(await api.err({ op: 'undo', code, token: raven })).toBe('cannotUndo');
  });

  it('refuses to undo an action that revealed hidden information', async () => {
    const room = await startedRoom();
    const { api, code, tokens } = room;
    const controllers: Record<ClanId, 'human' | 'ai'> = { wolf: 'human', bear: 'human', raven: 'human', serpent: 'ai' };

    // Pure-engine states in which a human is about to play a battle card, either revealing or not.
    const humanBattleCard = (s: GameState): boolean => s.pending?.t === 'battleCard' && tokens[s.pending.clan] !== undefined;
    const reveals = (s: GameState): boolean => reduce(s, chooseAction(s)!).state.revealSeq !== s.revealSeq;
    const find = (pred: (s: GameState) => boolean): GameState => {
      for (let seed = 1; seed <= 40; seed++) {
        let s = createGame({ seed, controllers, firstPlayer: 'random', includeExpansions: false });
        while (s.phase !== 'gameover') {
          if (pred(s)) return s;
          s = reduce(s, chooseAction(s)!).state;
        }
      }
      throw new Error('no matching state');
    };

    const attempt = async (state: GameState): Promise<boolean> => {
      const version = await api.version(code);
      await api.store.set(`br:${code}:game`, JSON.stringify({ version, state }));
      const clan = state.pending!.clan;
      await api.ok({ op: 'act', code, token: tokens[clan]!, action: chooseAction(state)! });
      return (await api.call({ op: 'undo', code, token: tokens[clan]! })).ok;
    };

    expect(await attempt(find((s) => humanBattleCard(s) && reveals(s)))).toBe(false);
    expect(await attempt(find((s) => humanBattleCard(s) && !reveals(s)))).toBe(true);
  });
});

describe('poll', () => {
  it('only reads the small meta record when nothing changed', async () => {
    const room = await startedRoom();
    const { api, code, tokens } = room;
    const meta = await api.ok({ op: 'poll', code, token: tokens.wolf!, since: -1 });
    expect(meta.changed).toBe(true);
    expect(meta.view).toBeTruthy();

    const reads: string[] = [];
    const spy: KV = {
      get: (key) => (reads.push(key), api.store.get(key)),
      set: (key, value, ttl) => api.store.set(key, value, ttl),
      del: (key) => api.store.del(key),
      setNX: (key, value, ttl) => api.store.setNX(key, value, ttl),
    };
    const quiet = await handleRequest({ op: 'poll', code, token: tokens.wolf!, since: meta.room.version }, spy);
    expect(quiet.body).toEqual({ ok: true, changed: false, room: meta.room });
    expect(reads).toEqual([`br:${code}:meta`]);
  });

  it('returns no view before the game starts', async () => {
    const room = await lobby();
    const res = await room.api.ok({ op: 'poll', code: room.code, token: room.tokens.wolf!, since: 0 });
    expect(res).toMatchObject({ changed: true, view: null });
  });
});

describe('full game', () => {
  it('plays a complete game to the end through the API without leaking tokens', async () => {
    const room = await startedRoom({ aiSpeed: 0 });
    const { api, code } = room;
    const initial = await api.state(code);
    const trace: Action[] = [];

    let steps = 0;
    while ((await step(room, trace)) !== 'over') {
      steps += 1;
      expect(steps).toBeLessThan(50_000);
    }

    const final = await api.state(code);
    expect(final.phase).toBe('gameover');
    expect(final.winner).not.toBeNull();
    expect(steps).toBeGreaterThan(100);

    // Persisting through JSON must not change the game: replaying the actions on the pure engine matches.
    let replay = initial;
    for (const action of trace) replay = reduce(replay, action).state;
    expect(JSON.stringify(replay)).toBe(JSON.stringify(final));

    const view = (await api.ok({ op: 'poll', code, token: room.tokens.bear!, since: 0 })).view!;
    expect(view.phase).toBe('gameover');
    expect(view.winner).toBe(final.winner);
    expect(await api.ok({ op: 'aiStep', code, token: room.tokens.bear!, expectVersion: await api.version(code) })).toMatchObject({
      changed: false,
    });

    const tokens = Object.values(room.tokens);
    for (const { op, body } of api.sent) {
      const text = JSON.stringify(op === 'create' || op === 'join' ? { ...body, token: undefined } : body);
      for (const token of tokens) expect(text).not.toContain(token!);
    }
  }, 180_000);
});

describe('tokens', () => {
  it('only create and join responses carry a token', async () => {
    const room = await startedRoom();
    const { api, code, tokens } = room;
    await api.ok({ op: 'poll', code, token: tokens.bear!, since: 0 });
    await api.ok({ op: 'join', code, name: 'x', token: tokens.raven });
    await api.err({ op: 'join', code, name: 'x' });
    const owners = api.sent.filter((s) => JSON.stringify(s.body).includes('"token"')).map((s) => s.op);
    expect(new Set(owners)).toEqual(new Set(['create', 'join']));
  });
});

// ---------------------------------------------------------------------------------------------
// Store and HTTP adapter
// ---------------------------------------------------------------------------------------------

describe('stores', () => {
  it('MemoryStore expires keys and implements NX', async () => {
    const store = new MemoryStore();
    expect(await store.setNX('lock', 'a', 30)).toBe(true);
    expect(await store.setNX('lock', 'b', 30)).toBe(false);
    await new Promise((r) => setTimeout(r, 45));
    expect(await store.get('lock')).toBeNull();
    expect(await store.setNX('lock', 'c', 30)).toBe(true);
    await store.set('k', 'v');
    expect(await store.get('k')).toBe('v');
    await store.del('k');
    expect(await store.get('k')).toBeNull();
  });

  it('UpstashStore speaks the REST command protocol', async () => {
    const calls: { url: string; auth: string | null; command: unknown[] }[] = [];
    const data = new Map<string, string>();
    const fake = (async (input: RequestInfo | URL, init?: RequestInit) => {
      const command = JSON.parse(String(init!.body)) as (string | number)[];
      calls.push({ url: String(input), auth: new Headers(init!.headers).get('Authorization'), command });
      const [name, key] = command as [string, string];
      let result: string | number | null = null;
      if (name === 'GET') result = data.get(key) ?? null;
      else if (name === 'DEL') result = data.delete(key) ? 1 : 0;
      else if (name === 'SET') {
        const nx = command.includes('NX');
        if (!(nx && data.has(key))) {
          data.set(key, String(command[2]));
          result = 'OK';
        }
      }
      return new Response(JSON.stringify({ result }));
    }) as typeof fetch;

    const store = new UpstashStore('https://redis.example.com/', 'secret', fake);
    await store.set('a', '1', 60);
    expect(await store.get('a')).toBe('1');
    expect(await store.setNX('a', '2', 500)).toBe(false);
    expect(await store.setNX('b', '2', 500)).toBe(true);
    await store.del('a');
    expect(await store.get('a')).toBeNull();

    expect(calls.map((c) => c.command)).toEqual([
      ['SET', 'a', '1', 'EX', 60],
      ['GET', 'a'],
      ['SET', 'a', '2', 'NX', 'PX', 500],
      ['SET', 'b', '2', 'NX', 'PX', 500],
      ['DEL', 'a'],
      ['GET', 'a'],
    ]);
    expect(calls.every((c) => c.url === 'https://redis.example.com' && c.auth === 'Bearer secret')).toBe(true);
  });

  it('UpstashStore surfaces REST errors', async () => {
    const failing = (async () => new Response(JSON.stringify({ error: 'WRONGPASS' }), { status: 401 })) as typeof fetch;
    await expect(new UpstashStore('https://x', 't', failing).get('k')).rejects.toThrow(/WRONGPASS/);
  });

  it('getStore prefers Upstash/KV env vars and only falls back to memory outside production', () => {
    expect(getStore({ UPSTASH_REDIS_REST_URL: 'u', UPSTASH_REDIS_REST_TOKEN: 't', NODE_ENV: 'production' })).toBeInstanceOf(UpstashStore);
    expect(getStore({ KV_REST_API_URL: 'u', KV_REST_API_TOKEN: 't', NODE_ENV: 'production' })).toBeInstanceOf(UpstashStore);
    expect(getStore({ KV_REST_API_URL: 'u', UPSTASH_REDIS_REST_TOKEN: 't', NODE_ENV: 'production' })).toBeNull();
    expect(getStore({ NODE_ENV: 'production' })).toBeNull();
    // Custom prefix chosen in Vercel's storage integration.
    expect(getStore({ STORAGE_REST_API_URL: 'u', STORAGE_REST_API_TOKEN: 't', NODE_ENV: 'production' })).toBeInstanceOf(UpstashStore);
    expect(getStore({ MY_UPSTASH_REDIS_REST_URL: 'u', MY_UPSTASH_REDIS_REST_TOKEN: 't', NODE_ENV: 'production' })).toBeInstanceOf(UpstashStore);
    // Integration with a prefix also sets a read-only token and a plain redis:// URL, which must not confuse it.
    expect(
      getStore({
        BLOODRAGE_KV_URL: 'rediss://x',
        BLOODRAGE_KV_REST_API_URL: 'https://x',
        BLOODRAGE_KV_REST_API_TOKEN: 'rw',
        BLOODRAGE_KV_REST_API_READ_ONLY_TOKEN: 'ro',
        NODE_ENV: 'production',
      }),
    ).toBeInstanceOf(UpstashStore);
    expect(getStore({ STORAGE_REST_API_URL: 'u', NODE_ENV: 'production' })).toBeNull();
    expect(getStore({ NODE_ENV: 'development' })).toBeInstanceOf(MemoryStore);
    expect(getStore({})).toBeInstanceOf(MemoryStore);
  });
});

describe('http handler', () => {
  interface FakeRes {
    statusCode: number;
    headers: Record<string, string>;
    text: string;
    setHeader(name: string, value: string): void;
    end(body?: string): void;
  }

  function fakeRes(): FakeRes {
    return {
      statusCode: 0,
      headers: {},
      text: '',
      setHeader(name, value) {
        this.headers[name.toLowerCase()] = value;
      },
      end(body) {
        this.text = body ?? '';
      },
    };
  }

  const stubProductionWithoutStore = (): void => {
    vi.stubEnv('NODE_ENV', 'production');
    for (const name of ['UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'KV_REST_API_URL', 'KV_REST_API_TOKEN']) {
      vi.stubEnv(name, '');
    }
  };

  it('answers storeNotConfigured in production without a store', async () => {
    stubProductionWithoutStore();
    const res = fakeRes();
    await handler({ method: 'POST', body: { op: 'create', name: 'A' } }, res);
    expect(res.statusCode).toBe(503);
    expect(JSON.parse(res.text)).toEqual({ ok: false, error: 'storeNotConfigured' });
    expect(res.headers['cache-control']).toBe('no-store');
  });

  it('GET ?diag reports the store kind and variable names but never their values', async () => {
    stubProductionWithoutStore();
    vi.stubEnv('STORAGE_REST_API_URL', 'https://secret-host.example');
    const res = fakeRes();
    await handler({ method: 'GET', url: '/api/room?diag' }, res);
    expect(res.statusCode).toBe(200);
    expect(JSON.parse(res.text)).toMatchObject({ store: 'none', envNames: expect.arrayContaining(['STORAGE_REST_API_URL']) });
    expect(res.text).not.toContain('secret-host');
  });

  it('accepts object or string bodies, requires POST and uses the memory store outside production', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    const created = fakeRes();
    await handler({ method: 'POST', body: { op: 'create', name: 'A' } }, created);
    expect(created.statusCode).toBe(200);
    expect(created.headers['content-type']).toContain('application/json');
    expect(created.headers['cache-control']).toBe('no-store');
    const { token, room } = JSON.parse(created.text) as ApiOk;

    const polled = fakeRes();
    await handler({ method: 'POST', body: JSON.stringify({ op: 'poll', code: room.code, token, since: 0 }) }, polled);
    expect(JSON.parse(polled.text)).toMatchObject({ ok: true, changed: true, room: { code: room.code } });

    const wrongMethod = fakeRes();
    await handler({ method: 'GET' }, wrongMethod);
    expect(wrongMethod.statusCode).toBe(405);
    expect(wrongMethod.headers.allow).toBe('POST');

    const garbage = fakeRes();
    await handler({ method: 'POST', body: '{nope' }, garbage);
    expect(garbage.statusCode).toBe(400);
  });

  it('reads the body from a raw Node request stream', async () => {
    vi.stubEnv('NODE_ENV', 'test');
    async function* chunks(): AsyncGenerator<Uint8Array> {
      const bytes = new TextEncoder().encode(JSON.stringify({ op: 'create', name: 'Streamed' }));
      yield bytes.slice(0, 5);
      yield bytes.slice(5);
    }
    const req = Object.assign(chunks(), { method: 'POST' });
    const res = fakeRes();
    await handler(req, res);
    expect(JSON.parse(res.text)).toMatchObject({ ok: true, seat: 'wolf', room: { seats: { wolf: { name: 'Streamed' } } } });
  });
});

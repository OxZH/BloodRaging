import { chooseAction } from '../src/engine/aiPolicy';
import { reduce } from '../src/engine/gameReducer';
import { redactFor } from '../src/engine/redact';
import { createGame } from '../src/engine/setup';
import type { Action, ClanId, GameState } from '../src/engine/types';
import { CLAN_IDS } from '../src/engine/types';
import { ACTION_PENDING } from '../src/engine/validators';
import type {
  ApiErrorCode,
  ApiOk,
  ApiRequest,
  ApiResponse,
  RoomOptions,
  RoomPublic,
  SeatKind,
  SeatPublic,
} from '../src/online/protocol';
import { diagnoseStore, getStore } from './store';
import type { KV } from './store';

// ---------------------------------------------------------------------------------------------
// Stored records
// ---------------------------------------------------------------------------------------------

interface SeatRecord {
  kind: SeatKind;
  name: string | null;
  /** Secret that authenticates the seat. Never leaves the server except to its owner on create / join. */
  token: string | null;
}

interface RoomMeta {
  code: string;
  version: number;
  started: boolean;
  hostSeat: ClanId;
  seats: Record<ClanId, SeatRecord>;
  options: RoomOptions;
}

interface GameRecord {
  version: number;
  state: GameState;
}

interface UndoRecord {
  state: GameState;
  clan: ClanId;
  afterVersion: number;
}

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 5;
const ROOM_TTL_SECONDS = 24 * 60 * 60;
const LOCK_TTL_MS = 8000;
const LOCK_ATTEMPTS = 10;
const MAX_NAME_LENGTH = 24;
const MAX_BODY_BYTES = 64 * 1024;
const MAX_AI_SPEED = 10_000;

const DEFAULT_OPTIONS: RoomOptions = { firstPlayer: 'random', includeExpansions: false, aiSpeed: 700 };

const metaKey = (code: string): string => `br:${code}:meta`;
const gameKey = (code: string): string => `br:${code}:game`;
const undoKey = (code: string): string => `br:${code}:undo`;
const lockKey = (code: string): string => `br:${code}:lock`;

// ---------------------------------------------------------------------------------------------
// Errors
// ---------------------------------------------------------------------------------------------

const STATUS: Record<ApiErrorCode, number> = {
  badRequest: 400,
  badToken: 403,
  notHost: 403,
  noRoom: 404,
  started: 409,
  notStarted: 409,
  seatTaken: 409,
  seatsOpen: 409,
  notYourTurn: 409,
  cannotUndo: 409,
  serverError: 500,
  storeNotConfigured: 503,
  busy: 503,
};

class ApiError extends Error {
  constructor(readonly code: ApiErrorCode) {
    super(code);
  }
}

interface HandlerResult {
  status: number;
  body: ApiResponse;
}

function failure(code: ApiErrorCode): HandlerResult {
  return { status: STATUS[code], body: { ok: false, error: code } };
}

// ---------------------------------------------------------------------------------------------
// Request validation
// ---------------------------------------------------------------------------------------------

type Req<Op extends ApiRequest['op']> = Extract<ApiRequest, { op: Op }>;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isClan = (v: unknown): v is ClanId => typeof v === 'string' && (CLAN_IDS as readonly string[]).includes(v);
const bad = (): ApiError => new ApiError('badRequest');

function cleanName(v: string): string {
  const trimmed = v.replace(/[\u0000-\u001f\u007f]/g, '').trim();
  return Array.from(trimmed).slice(0, MAX_NAME_LENGTH).join('').trim();
}

function parseName(v: unknown): string {
  if (typeof v !== 'string') throw bad();
  const name = cleanName(v);
  if (!name) throw bad();
  return name;
}

function parseOptionalClan(v: unknown): ClanId | undefined {
  if (v === undefined || v === null) return undefined;
  if (!isClan(v)) throw bad();
  return v;
}

function parseCode(v: unknown): string {
  if (typeof v !== 'string') throw bad();
  const code = v.trim().toUpperCase();
  if (code.length !== CODE_LENGTH || !Array.from(code).every((ch) => CODE_ALPHABET.includes(ch))) {
    throw new ApiError('noRoom');
  }
  return code;
}

function parseToken(v: unknown): string {
  if (typeof v !== 'string' || v.length === 0 || v.length > 100) throw bad();
  return v;
}

function parseOptions(v: unknown): Partial<RoomOptions> {
  if (!isRecord(v)) throw bad();
  const out: Partial<RoomOptions> = {};
  if (v.firstPlayer !== undefined) {
    if (v.firstPlayer !== 'random' && !isClan(v.firstPlayer)) throw bad();
    out.firstPlayer = v.firstPlayer;
  }
  if (v.includeExpansions !== undefined) {
    if (typeof v.includeExpansions !== 'boolean') throw bad();
    out.includeExpansions = v.includeExpansions;
  }
  if (v.aiSpeed !== undefined) {
    if (typeof v.aiSpeed !== 'number' || !Number.isFinite(v.aiSpeed)) throw bad();
    out.aiSpeed = Math.round(Math.min(MAX_AI_SPEED, Math.max(0, v.aiSpeed)));
  }
  return out;
}

function parseAction(v: unknown): Action {
  if (!isRecord(v) || typeof v.type !== 'string' || !Object.hasOwn(ACTION_PENDING, v.type) || !isClan(v.clan)) {
    throw bad();
  }
  return v as unknown as Action;
}

function parseNumber(v: unknown): number {
  if (typeof v !== 'number' || !Number.isFinite(v)) throw bad();
  return v;
}

function parseRequest(raw: unknown): ApiRequest {
  if (!isRecord(raw) || typeof raw.op !== 'string') throw bad();
  switch (raw.op) {
    case 'create':
      return { op: 'create', name: parseName(raw.name), seat: parseOptionalClan(raw.seat) };
    case 'join': {
      const token = typeof raw.token === 'string' && raw.token.length > 0 ? parseToken(raw.token) : undefined;
      // The name is only needed to claim a seat, not to rejoin with a token.
      const name = typeof raw.name === 'string' ? cleanName(raw.name) : '';
      return { op: 'join', code: parseCode(raw.code), name, seat: parseOptionalClan(raw.seat), token };
    }
    case 'seat': {
      if (!isClan(raw.clan) || (raw.kind !== 'open' && raw.kind !== 'ai')) throw bad();
      return { op: 'seat', code: parseCode(raw.code), token: parseToken(raw.token), clan: raw.clan, kind: raw.kind };
    }
    case 'options':
      return { op: 'options', code: parseCode(raw.code), token: parseToken(raw.token), options: parseOptions(raw.options) };
    case 'start':
      return { op: 'start', code: parseCode(raw.code), token: parseToken(raw.token) };
    case 'act':
      return { op: 'act', code: parseCode(raw.code), token: parseToken(raw.token), action: parseAction(raw.action) };
    case 'aiStep':
      return {
        op: 'aiStep',
        code: parseCode(raw.code),
        token: parseToken(raw.token),
        expectVersion: parseNumber(raw.expectVersion),
      };
    case 'undo':
      return { op: 'undo', code: parseCode(raw.code), token: parseToken(raw.token) };
    case 'toAI': {
      if (!isClan(raw.clan)) throw bad();
      return { op: 'toAI', code: parseCode(raw.code), token: parseToken(raw.token), clan: raw.clan };
    }
    case 'poll':
      return { op: 'poll', code: parseCode(raw.code), token: parseToken(raw.token), since: parseNumber(raw.since) };
    default:
      throw bad();
  }
}

// ---------------------------------------------------------------------------------------------
// Storage helpers
// ---------------------------------------------------------------------------------------------

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Serialises every write to a room: a `setNX` lock with a short retry loop. */
async function withLock<T>(store: KV, code: string, fn: () => Promise<T>): Promise<T> {
  const key = lockKey(code);
  const owner = crypto.randomUUID();
  for (let attempt = 0; attempt < LOCK_ATTEMPTS; attempt++) {
    if (await store.setNX(key, owner, LOCK_TTL_MS)) {
      try {
        return await fn();
      } finally {
        await store.del(key).catch(() => undefined);
      }
    }
    await sleep(60 + Math.random() * 90);
  }
  throw new ApiError('busy');
}

async function loadMeta(store: KV, code: string): Promise<RoomMeta> {
  const raw = await store.get(metaKey(code));
  if (raw === null) throw new ApiError('noRoom');
  return JSON.parse(raw) as RoomMeta;
}

async function loadGame(store: KV, meta: RoomMeta): Promise<GameState> {
  const raw = await store.get(gameKey(meta.code));
  if (raw === null) throw new Error(`room ${meta.code} is started but has no game record`);
  return (JSON.parse(raw) as GameRecord).state;
}

interface Change {
  state?: GameState;
  /** A snapshot to store, `null` to drop the stored one, `undefined` to leave it alone. */
  undo?: { state: GameState; clan: ClanId } | null;
}

/** Bumps the version and persists: game record first, then the undo snapshot, then meta. */
async function commit(store: KV, meta: RoomMeta, change: Change = {}): Promise<void> {
  meta.version += 1;
  if (change.state) {
    const record: GameRecord = { version: meta.version, state: change.state };
    await store.set(gameKey(meta.code), JSON.stringify(record), ROOM_TTL_SECONDS);
  }
  if (change.undo) {
    const snapshot: UndoRecord = { ...change.undo, afterVersion: meta.version };
    await store.set(undoKey(meta.code), JSON.stringify(snapshot), ROOM_TTL_SECONDS);
  } else if (change.undo === null) {
    await store.del(undoKey(meta.code));
  }
  await store.set(metaKey(meta.code), JSON.stringify(meta), ROOM_TTL_SECONDS);
}

function toPublic(meta: RoomMeta): RoomPublic {
  const seats = {} as Record<ClanId, SeatPublic>;
  for (const clan of CLAN_IDS) seats[clan] = { kind: meta.seats[clan].kind, name: meta.seats[clan].name };
  return {
    code: meta.code,
    version: meta.version,
    started: meta.started,
    hostSeat: meta.hostSeat,
    seats,
    options: { ...meta.options },
  };
}

function seatOf(meta: RoomMeta, token: string): ClanId | null {
  return CLAN_IDS.find((c) => meta.seats[c].kind === 'human' && meta.seats[c].token === token) ?? null;
}

function requireSeat(meta: RoomMeta, token: string): ClanId {
  const seat = seatOf(meta, token);
  if (!seat) throw new ApiError('badToken');
  return seat;
}

function requireHost(meta: RoomMeta, token: string): void {
  if (requireSeat(meta, token) !== meta.hostSeat) throw new ApiError('notHost');
}

const roomOnly = (meta: RoomMeta): ApiOk => ({ ok: true, room: toPublic(meta) });
const unchanged = (meta: RoomMeta): ApiOk => ({ ok: true, changed: false, room: toPublic(meta) });
const updated = (meta: RoomMeta, state: GameState | null, seat: ClanId): ApiOk => ({
  ok: true,
  changed: true,
  room: toPublic(meta),
  view: state ? redactFor(state, seat) : null,
});

function randomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(CODE_LENGTH));
  return Array.from(bytes, (b) => CODE_ALPHABET[b % CODE_ALPHABET.length]).join('');
}

// ---------------------------------------------------------------------------------------------
// Operations
// ---------------------------------------------------------------------------------------------

async function create(req: Req<'create'>, store: KV): Promise<ApiOk> {
  const hostSeat = req.seat ?? 'wolf';
  const token = crypto.randomUUID();
  const seats = {} as Record<ClanId, SeatRecord>;
  for (const clan of CLAN_IDS) seats[clan] = { kind: 'open', name: null, token: null };
  seats[hostSeat] = { kind: 'human', name: req.name, token };

  for (let attempt = 0; attempt < LOCK_ATTEMPTS; attempt++) {
    const meta: RoomMeta = {
      code: randomCode(),
      version: 1,
      started: false,
      hostSeat,
      seats,
      options: { ...DEFAULT_OPTIONS },
    };
    // NX reserves the code atomically, so two rooms can never share one.
    if (await store.setNX(metaKey(meta.code), JSON.stringify(meta), ROOM_TTL_SECONDS * 1000)) {
      return { ok: true, seat: hostSeat, token, room: toPublic(meta), view: null };
    }
  }
  throw new ApiError('busy');
}

async function joined(store: KV, meta: RoomMeta, seat: ClanId, token: string): Promise<ApiOk> {
  const view = meta.started ? redactFor(await loadGame(store, meta), seat) : null;
  return { ok: true, seat, token, room: toPublic(meta), view };
}

/** A known token gets its seat (and current view) back, before and after the game started. */
async function rejoin(store: KV, meta: RoomMeta, token: string | undefined): Promise<ApiOk | null> {
  if (token === undefined) return null;
  const seat = seatOf(meta, token);
  return seat ? joined(store, meta, seat, token) : null;
}

/**
 * Friends-only trust: someone without a token who gives the exact name of a human seat gets that seat back
 * (and its existing token), so a closed tab or a new device can resume from the room link + name.
 */
async function rejoinByName(store: KV, meta: RoomMeta, name: string): Promise<ApiOk | null> {
  if (!name) return null;
  const wanted = name.toLowerCase();
  const seat = CLAN_IDS.find((c) => {
    const s = meta.seats[c];
    return s.kind === 'human' && s.name?.toLowerCase() === wanted;
  });
  const token = seat ? meta.seats[seat].token : undefined;
  return seat && token ? joined(store, meta, seat, token) : null;
}

async function join(req: Req<'join'>, store: KV): Promise<ApiOk> {
  const peek = await loadMeta(store, req.code);
  const known = (await rejoin(store, peek, req.token)) ?? (await rejoinByName(store, peek, req.name));
  if (known) return known;

  return withLock(store, req.code, async () => {
    const meta = await loadMeta(store, req.code);
    const again = (await rejoin(store, meta, req.token)) ?? (await rejoinByName(store, meta, req.name));
    if (again) return again;

    if (meta.started) throw new ApiError('started');
    if (!req.name) throw bad();
    const target = req.seat ?? CLAN_IDS.find((c) => meta.seats[c].kind === 'open');
    if (!target || meta.seats[target].kind !== 'open') throw new ApiError('seatTaken');

    const token = crypto.randomUUID();
    meta.seats[target] = { kind: 'human', name: req.name, token };
    await commit(store, meta);
    return { ok: true, seat: target, token, room: toPublic(meta), view: null };
  });
}

function setSeat(req: Req<'seat'>, store: KV): Promise<ApiOk> {
  return withLock(store, req.code, async () => {
    const meta = await loadMeta(store, req.code);
    requireHost(meta, req.token);
    if (meta.started) throw new ApiError('started');
    if (req.clan === meta.hostSeat) throw bad();
    if (meta.seats[req.clan].kind === req.kind) return roomOnly(meta);

    // A human who was sitting here loses their token and is kicked.
    meta.seats[req.clan] = { kind: req.kind, name: null, token: null };
    await commit(store, meta);
    return roomOnly(meta);
  });
}

function setOptions(req: Req<'options'>, store: KV): Promise<ApiOk> {
  return withLock(store, req.code, async () => {
    const meta = await loadMeta(store, req.code);
    requireHost(meta, req.token);
    const next: RoomOptions = { ...meta.options, ...req.options };
    const keys = Object.keys(req.options) as (keyof RoomOptions)[];
    if (meta.started && keys.some((k) => k !== 'aiSpeed' && next[k] !== meta.options[k])) {
      throw new ApiError('started');
    }
    if (keys.every((k) => next[k] === meta.options[k])) return roomOnly(meta);

    meta.options = next;
    await commit(store, meta);
    return roomOnly(meta);
  });
}

function start(req: Req<'start'>, store: KV): Promise<ApiOk> {
  return withLock(store, req.code, async () => {
    const meta = await loadMeta(store, req.code);
    requireHost(meta, req.token);
    if (meta.started) throw new ApiError('started');
    if (CLAN_IDS.some((c) => meta.seats[c].kind === 'open')) throw new ApiError('seatsOpen');
    if (!CLAN_IDS.some((c) => meta.seats[c].kind === 'human')) throw bad();

    const controllers = {} as Record<ClanId, 'human' | 'ai'>;
    for (const clan of CLAN_IDS) controllers[clan] = meta.seats[clan].kind === 'human' ? 'human' : 'ai';
    const state = createGame({
      seed: crypto.getRandomValues(new Uint32Array(1))[0],
      controllers,
      firstPlayer: meta.options.firstPlayer,
      includeExpansions: meta.options.includeExpansions,
    });

    meta.started = true;
    await commit(store, meta, { state, undo: null });
    return updated(meta, state, meta.hostSeat);
  });
}

function act(req: Req<'act'>, store: KV): Promise<ApiOk> {
  return withLock(store, req.code, async () => {
    const meta = await loadMeta(store, req.code);
    const seat = requireSeat(meta, req.token);
    if (!meta.started) throw new ApiError('notStarted');
    const state = await loadGame(store, meta);
    const isDraft = req.action.type === 'DRAFT_PICK' || req.action.type === 'DRAFT_READY' || req.action.type === 'DRAFT_UNREADY';
    // Gods' Gifts is simultaneous, so draft actions don't have to wait for `pending`.
    if (req.action.clan !== seat || (!isDraft && state.pending?.clan !== seat)) throw new ApiError('notYourTurn');

    let result: ReturnType<typeof reduce>;
    try {
      result = reduce(state, req.action);
    } catch {
      // Structurally invalid payloads can make the validator throw; that is the client's fault.
      throw bad();
    }
    if (result.error) {
      return { ok: true, rejected: result.error, room: toPublic(meta), view: redactFor(state, seat) };
    }
    await commit(store, meta, { state: result.state, undo: { state, clan: seat } });
    return updated(meta, result.state, seat);
  });
}

async function aiStep(req: Req<'aiStep'>, store: KV): Promise<ApiOk> {
  // Cheap pre-check so clients that lost the race never take the lock.
  const peek = await loadMeta(store, req.code);
  requireSeat(peek, req.token);
  if (peek.version !== req.expectVersion || !peek.started) return unchanged(peek);

  return withLock(store, req.code, async () => {
    const meta = await loadMeta(store, req.code);
    const seat = requireSeat(meta, req.token);
    if (meta.version !== req.expectVersion || !meta.started) return unchanged(meta);

    const state = await loadGame(store, meta);
    const pending = state.pending;
    if (state.phase === 'gameover' || !pending || state.players[pending.clan].control !== 'ai') return unchanged(meta);
    const action = chooseAction(state);
    if (!action) return unchanged(meta);

    const result = reduce(state, action);
    if (result.error) throw new Error(`AI action rejected (${result.error}): ${JSON.stringify(action)}`);
    // Undo only covers a human's own immediate action.
    await commit(store, meta, { state: result.state, undo: null });
    return updated(meta, result.state, seat);
  });
}

function undo(req: Req<'undo'>, store: KV): Promise<ApiOk> {
  return withLock(store, req.code, async () => {
    const meta = await loadMeta(store, req.code);
    const seat = requireSeat(meta, req.token);
    if (!meta.started) throw new ApiError('notStarted');

    const raw = await store.get(undoKey(meta.code));
    const snapshot = raw === null ? null : (JSON.parse(raw) as UndoRecord);
    if (!snapshot || snapshot.clan !== seat || snapshot.afterVersion !== meta.version) throw new ApiError('cannotUndo');
    const current = await loadGame(store, meta);
    if (snapshot.state.revealSeq !== current.revealSeq) throw new ApiError('cannotUndo');

    await commit(store, meta, { state: snapshot.state, undo: null });
    return updated(meta, snapshot.state, seat);
  });
}

function toAI(req: Req<'toAI'>, store: KV): Promise<ApiOk> {
  return withLock(store, req.code, async () => {
    const meta = await loadMeta(store, req.code);
    requireHost(meta, req.token);
    if (!meta.started) throw new ApiError('notStarted');
    if (req.clan === meta.hostSeat) throw bad();
    if (meta.seats[req.clan].kind === 'ai') return unchanged(meta);

    const state = await loadGame(store, meta);
    state.players[req.clan].control = 'ai';
    meta.seats[req.clan] = { kind: 'ai', name: null, token: null };
    await commit(store, meta, { state, undo: null });
    return updated(meta, state, meta.hostSeat);
  });
}

async function poll(req: Req<'poll'>, store: KV): Promise<ApiOk> {
  const meta = await loadMeta(store, req.code);
  const seat = requireSeat(meta, req.token);
  if (req.since === meta.version) return unchanged(meta);
  return updated(meta, meta.started ? await loadGame(store, meta) : null, seat);
}

function dispatch(req: ApiRequest, store: KV): Promise<ApiOk> {
  switch (req.op) {
    case 'create':
      return create(req, store);
    case 'join':
      return join(req, store);
    case 'seat':
      return setSeat(req, store);
    case 'options':
      return setOptions(req, store);
    case 'start':
      return start(req, store);
    case 'act':
      return act(req, store);
    case 'aiStep':
      return aiStep(req, store);
    case 'undo':
      return undo(req, store);
    case 'toAI':
      return toAI(req, store);
    case 'poll':
      return poll(req, store);
  }
}

/** Framework-agnostic entry point: validates the request, runs it against `store`, never throws. */
export async function handleRequest(req: ApiRequest, store: KV): Promise<HandlerResult> {
  try {
    return { status: 200, body: await dispatch(parseRequest(req), store) };
  } catch (error) {
    if (error instanceof ApiError) return failure(error.code);
    console.error('room handler failed', error);
    return failure('serverError');
  }
}

// ---------------------------------------------------------------------------------------------
// HTTP adapter (Vercel Node runtime and the Vite dev middleware)
// ---------------------------------------------------------------------------------------------

interface HttpRequest {
  method?: string;
  url?: string;
  /** Pre-parsed by Vercel (object, string or bytes); absent on a raw Node request. */
  body?: unknown;
}

interface HttpResponse {
  statusCode: number;
  setHeader(name: string, value: string): unknown;
  end(body?: string): unknown;
}

function send(res: HttpResponse, result: HandlerResult): void {
  res.statusCode = result.status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(result.body));
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw bad();
  }
}

async function readBody(req: HttpRequest): Promise<unknown> {
  const decoder = new TextDecoder();
  const { body } = req;
  if (typeof body === 'string') return parseJson(body);
  if (body instanceof Uint8Array) return parseJson(decoder.decode(body));
  if (body !== undefined && body !== null) return body;
  if (!(Symbol.asyncIterator in req)) return undefined;

  let text = '';
  let size = 0;
  for await (const chunk of req as AsyncIterable<Uint8Array | string>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw bad();
    text += typeof chunk === 'string' ? chunk : decoder.decode(chunk, { stream: true });
  }
  return parseJson(text + decoder.decode());
}

export default async function handler(req: HttpRequest, res: HttpResponse): Promise<void> {
  if (req.method === 'GET' && /[?&]diag\b/.test(req.url ?? '')) {
    res.statusCode = 200;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Cache-Control', 'no-store');
    res.end(JSON.stringify(diagnoseStore(process.env)));
    return;
  }
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return send(res, { status: 405, body: { ok: false, error: 'badRequest' } });
  }
  const store = getStore(process.env);
  if (!store) return send(res, failure('storeNotConfigured'));

  try {
    send(res, await handleRequest((await readBody(req)) as ApiRequest, store));
  } catch (error) {
    send(res, failure(error instanceof ApiError ? error.code : 'serverError'));
  }
}

import type { Action, ClanId, GameState } from '../engine/types';

/**
 * Wire protocol between the browser and the single serverless endpoint `POST /api/room`.
 * Every request is a JSON body with an `op`; every response is JSON `ApiResponse`.
 * The server owns the authoritative GameState; clients only ever receive a per-seat redacted view.
 */

export type SeatKind = 'open' | 'human' | 'ai';

export interface SeatPublic {
  kind: SeatKind;
  /** Display name of the human in the seat (null for open / AI seats). */
  name: string | null;
}

export interface RoomOptions {
  firstPlayer: ClanId | 'random';
  includeExpansions: boolean;
  /** Delay between AI steps in ms (0 = instant). Clients pace `aiStep` calls with it. */
  aiSpeed: number;
}

export interface RoomPublic {
  code: string;
  /** Increments on every change to the room or the game. */
  version: number;
  started: boolean;
  hostSeat: ClanId;
  seats: Record<ClanId, SeatPublic>;
  options: RoomOptions;
}

export type ApiRequest =
  | { op: 'create'; name: string; seat?: ClanId }
  /** Claim a seat (or rejoin with a previously issued token). */
  | { op: 'join'; code: string; name: string; seat?: ClanId; token?: string }
  /** Host, lobby only: make a seat open for a friend or AI (a claimed human seat is kicked). */
  | { op: 'seat'; code: string; token: string; clan: ClanId; kind: 'open' | 'ai' }
  | { op: 'options'; code: string; token: string; options: Partial<RoomOptions> }
  /** Host: start the game. Fails with `seatsOpen` while any seat is still open. */
  | { op: 'start'; code: string; token: string }
  /** Answer the current prompt. `action.clan` must be the caller's seat. */
  | { op: 'act'; code: string; token: string; action: Action }
  /** Run ONE AI step if the current prompt belongs to an AI and `expectVersion` is still current. */
  | { op: 'aiStep'; code: string; token: string; expectVersion: number }
  /** Revert the caller's last action when nothing has happened since and nothing hidden was revealed. */
  | { op: 'undo'; code: string; token: string }
  /** Host, in game: hand a (disconnected) human seat over to the AI. */
  | { op: 'toAI'; code: string; token: string; clan: ClanId }
  /** Fetch changes. When `since === room.version` the response has `changed: false` and no view. */
  | { op: 'poll'; code: string; token: string; since: number };

export interface ApiOk {
  ok: true;
  room: RoomPublic;
  /** The caller's seat (create / join). */
  seat?: ClanId;
  /** Secret that authenticates the caller's seat (create / join only). */
  token?: string;
  changed?: boolean;
  /** Redacted state for the caller's seat; null before the game starts. */
  view?: GameState | null;
  /** Engine rejection code for `act` (the request itself succeeded but nothing changed). */
  rejected?: string;
}

export interface ApiErr {
  ok: false;
  error: string;
}

export type ApiResponse = ApiOk | ApiErr;

/** Error codes the server may return in `ApiErr.error`. */
export type ApiErrorCode =
  | 'badRequest'
  | 'noRoom'
  | 'badToken'
  | 'notHost'
  | 'started'
  | 'notStarted'
  | 'seatTaken'
  | 'seatsOpen'
  | 'notYourTurn'
  | 'cannotUndo'
  | 'storeNotConfigured'
  /** Room lock could not be acquired in time (HTTP 503) - safe to retry. */
  | 'busy'
  /** Unexpected server / store failure (HTTP 500). */
  | 'serverError';

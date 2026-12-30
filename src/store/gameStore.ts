import { create } from 'zustand';
import { setMuted, sfx } from '../audio/sfx';
import { chooseAction } from '../engine/aiPolicy';
import { reduce } from '../engine/gameReducer';
import { createGame } from '../engine/setup';
import type { Action, BattleReport, ClanId, GameConfig, GameState } from '../engine/types';
import type { Lang } from '../i18n';
import { tr } from '../i18n';
import { api } from '../online/client';
import type { ApiRequest, ApiResponse, RoomOptions, RoomPublic } from '../online/protocol';

export type Selection =
  | { kind: 'none' }
  | { kind: 'figures'; from: string; ids: string[] }
  | { kind: 'card'; uid: string };

interface Snapshot {
  state: GameState;
  clan: ClanId;
}

interface Toast {
  id: number;
  text: string;
}

export interface OnlineSession {
  code: string;
  token: string;
  seat: ClanId;
  name: string;
  room: RoomPublic;
  /** Room version after my last accepted action (undo is only possible while it is still current). */
  lastMyVersion: number;
}

const SAVE_KEY = 'bloodrage.save.v1';
const PREFS_KEY = 'bloodrage.prefs.v1';
const SESSION_KEY = 'bloodrage.session.v1';

export const SPEEDS = { instant: 0, fast: 300, normal: 700, relaxed: 1200 } as const;

interface Prefs {
  lang: Lang;
  speed: number;
  muted: boolean;
  name: string;
}

function loadPrefs(): Prefs {
  const base: Prefs = { lang: 'en', speed: SPEEDS.normal, muted: false, name: '' };
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (raw) return { ...base, ...(JSON.parse(raw) as Partial<Prefs>) };
  } catch {
    /* ignore */
  }
  return base;
}

function savePrefs(p: Prefs): void {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(p));
  } catch {
    /* ignore */
  }
}

function hasSavedGame(): boolean {
  try {
    return !!localStorage.getItem(SAVE_KEY);
  } catch {
    return false;
  }
}

interface Store {
  screen: 'lobby' | 'game';
  lang: Lang;
  muted: boolean;
  speed: number;
  playerName: string;
  paused: boolean;
  game: GameState | null;
  history: Snapshot[];
  unlocked: ClanId | null;
  selection: Selection;
  toast: Toast | null;
  report: BattleReport | null;
  hasSave: boolean;
  online: OnlineSession | null;
  /** True while an online request is in flight (blocks double submits). */
  busy: boolean;
  connecting: boolean;

  setLang: (l: Lang) => void;
  setSpeed: (ms: number) => void;
  setPlayerName: (n: string) => void;
  toggleMuted: () => void;
  togglePaused: () => void;
  startGame: (config: GameConfig) => void;
  resume: () => void;
  quit: () => void;
  act: (action: Action, source?: 'human' | 'ai') => string | null;
  stepAI: () => void;
  undo: () => void;
  unlock: (clan: ClanId) => void;
  select: (s: Selection) => void;
  notify: (text: string) => void;
  dismissReport: () => void;

  // Online
  createRoom: (name: string) => Promise<boolean>;
  joinRoom: (code: string, name: string, seat?: ClanId) => Promise<boolean>;
  rejoin: () => Promise<void>;
  leaveRoom: () => void;
  pollOnce: () => Promise<void>;
  onlineAiStep: () => Promise<void>;
  hostSeat: (clan: ClanId, kind: 'open' | 'ai') => Promise<void>;
  hostOptions: (options: Partial<RoomOptions>) => Promise<void>;
  hostStart: () => Promise<void>;
  hostToAI: (clan: ClanId) => Promise<void>;
}

export function humansOf(g: GameState): ClanId[] {
  return g.seats.filter((c) => g.players[c].control === 'human');
}

/** Which clan's private information (hand, draft pack) may be shown right now (local hot-seat). */
export function viewerOf(g: GameState | null, unlocked: ClanId | null): ClanId | null {
  if (!g) return null;
  const hs = humansOf(g);
  if (hs.length === 0) return null;
  if (hs.length === 1) return hs[0];
  const p = g.pending?.clan;
  if (p && g.players[p].control === 'human') return unlocked === p ? p : null;
  return null;
}

export function needsCurtain(g: GameState | null, unlocked: ClanId | null): ClanId | null {
  if (!g || g.phase === 'gameover') return null;
  if (humansOf(g).length < 2) return null;
  const p = g.pending?.clan;
  if (!p || g.players[p].control !== 'human') return null;
  return unlocked === p ? null : p;
}

let toastSeq = 0;

function playSounds(prev: GameState | null, next: GameState, action?: Action): void {
  if (prev && next.lastBattle && next.lastBattle.id !== prev.lastBattle?.id) {
    sfx('clash');
    return;
  }
  const since = prev?.logSeq ?? next.logSeq;
  const newest = next.log.filter((l) => l.id > since);
  if (newest.some((l) => l.key === 'log.ragnarok')) return sfx('doom');
  switch (action?.type) {
    case 'INVADE':
    case 'FREE_INVADE':
    case 'SUCCOR':
    case 'LOKI_BLESSING':
      return sfx('invade');
    case 'MARCH':
      return sfx('march');
    case 'UPGRADE':
    case 'COMMIT_QUEST':
    case 'DRAFT_PICK':
    case 'BATTLE_CARD':
      return sfx('card');
    default:
      if (newest.some((l) => l.key === 'log.gloryGain' || l.key === 'log.questSuccess')) sfx('glory');
  }
}

const prefs0 = loadPrefs();
setMuted(prefs0.muted);

function saveSession(s: { code: string; token: string; seat: ClanId; name: string } | null): void {
  try {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

const LAST_ROOM_KEY = 'bloodrage.lastRoom.v1';

export interface LastRoom {
  code: string;
  name: string;
}

function saveLastRoom(r: LastRoom): void {
  try {
    localStorage.setItem(LAST_ROOM_KEY, JSON.stringify(r));
  } catch {
    /* ignore */
  }
}

/** The room the user was last in (kept after "Leave" so they can resume it with one click). */
export function loadLastRoom(): LastRoom | null {
  try {
    const raw = localStorage.getItem(LAST_ROOM_KEY);
    return raw ? (JSON.parse(raw) as LastRoom) : null;
  } catch {
    return null;
  }
}

/** Keep `?room=CODE` in the address bar so a refresh, bookmark or shared link always leads back to the room. */
function setRoomInUrl(code: string | null): void {
  try {
    const url = new URL(window.location.href);
    if (code) url.searchParams.set('room', code);
    else url.searchParams.delete('room');
    window.history.replaceState(null, '', url.toString());
  } catch {
    /* ignore */
  }
}

export const useStore = create<Store>((set, get) => {
  const errText = (code: string): string => {
    const lang = get().lang;
    const k = `net.${code}`;
    const t = tr(lang, k);
    return t === k ? `${tr(lang, 'net.error')}: ${code}` : t;
  };

  /** Install a new authoritative/redacted state, with sounds and the battle report. */
  const takeState = (next: GameState, action?: Action) => {
    const prev = get().game;
    if (prev) playSounds(prev, next, action);
    const showReport = prev && next.lastBattle && next.lastBattle.id !== prev.lastBattle?.id && get().speed > 0 ? next.lastBattle : null;
    set({
      game: next,
      screen: 'game',
      ...(showReport ? { report: showReport } : {}),
    });
  };

  const applyResponse = (res: ApiResponse, action?: Action): boolean => {
    if (!res.ok) {
      get().notify(errText(res.error));
      return false;
    }
    const online = get().online;
    if (online) {
      set({ online: { ...online, room: res.room, lastMyVersion: action ? res.room.version : online.lastMyVersion } });
    }
    if (res.rejected) {
      sfx('error');
      get().notify(tr(get().lang, 'toast.invalid', { reason: tr(get().lang, `err.${res.rejected}`) }));
    }
    if (res.view) takeState(res.view, res.rejected ? undefined : action);
    return true;
  };

  const call = async (req: ApiRequest, action?: Action): Promise<ApiResponse> => {
    set({ busy: true });
    try {
      const res = await api(req);
      if (res.ok) applyResponse(res, action);
      else get().notify(errText(res.error));
      return res;
    } finally {
      set({ busy: false });
    }
  };

  const enter = (res: ApiResponse, name: string): boolean => {
    if (!res.ok || !res.token || !res.seat) {
      if (!res.ok) get().notify(errText(res.error));
      return false;
    }
    const session: OnlineSession = { code: res.room.code, token: res.token, seat: res.seat, name, room: res.room, lastMyVersion: -1 };
    saveSession({ code: session.code, token: session.token, seat: session.seat, name });
    saveLastRoom({ code: session.code, name });
    setRoomInUrl(session.code);
    get().setPlayerName(name);
    set({ online: session, game: res.view ?? null, screen: 'lobby', history: [], selection: { kind: 'none' }, report: null });
    if (res.view) set({ screen: 'game' });
    return true;
  };

  return {
    screen: 'lobby',
    lang: prefs0.lang,
    muted: prefs0.muted,
    speed: prefs0.speed,
    playerName: prefs0.name,
    paused: false,
    game: null,
    history: [],
    unlocked: null,
    selection: { kind: 'none' },
    toast: null,
    report: null,
    hasSave: hasSavedGame(),
    online: null,
    busy: false,
    connecting: false,

    setLang: (lang) => {
      set({ lang });
      savePrefs({ lang, speed: get().speed, muted: get().muted, name: get().playerName });
    },
    setSpeed: (speed) => {
      set({ speed });
      savePrefs({ lang: get().lang, speed, muted: get().muted, name: get().playerName });
      const online = get().online;
      if (online && online.seat === online.room.hostSeat) void get().hostOptions({ aiSpeed: speed });
    },
    setPlayerName: (playerName) => {
      set({ playerName });
      savePrefs({ lang: get().lang, speed: get().speed, muted: get().muted, name: playerName });
    },
    toggleMuted: () => {
      const muted = !get().muted;
      setMuted(muted);
      set({ muted });
      savePrefs({ lang: get().lang, speed: get().speed, muted, name: get().playerName });
    },
    togglePaused: () => set((s) => ({ paused: !s.paused })),

    startGame: (config) => {
      const game = createGame(config);
      set({ game, screen: 'game', history: [], unlocked: null, selection: { kind: 'none' }, report: null, paused: false, online: null });
      persist(game);
    },

    resume: () => {
      try {
        const raw = localStorage.getItem(SAVE_KEY);
        if (!raw) return;
        const game = JSON.parse(raw) as GameState;
        // Saves from before the simultaneous draft have no ready/chosen bookkeeping.
        if (game.draft && !game.draft.ready) game.draft = { ...game.draft, chosen: {}, ready: [] };
        set({ game, screen: 'game', history: [], unlocked: null, selection: { kind: 'none' }, report: null, paused: false, online: null });
      } catch {
        get().notify('Could not load the saved game.');
      }
    },

    quit: () => {
      if (get().online) get().leaveRoom();
      set({ screen: 'lobby', game: null, hasSave: hasSavedGame(), selection: { kind: 'none' }, report: null });
    },

    act: (action, source = 'human') => {
      const { game, lang, online } = get();
      if (!game) return 'noGame';
      if (online) {
        if (get().busy) return null;
        void call({ op: 'act', code: online.code, token: online.token, action }, action);
        set({ selection: { kind: 'none' } });
        return null;
      }
      const res = reduce(game, action);
      if (res.error) {
        if (source === 'human') {
          sfx('error');
          get().notify(tr(lang, 'toast.invalid', { reason: tr(lang, `err.${res.error}`) }));
        }
        return res.error;
      }
      const next = res.state;
      let history = get().history;
      if (source === 'human') history = [...history, { state: game, clan: action.clan }].slice(-40);
      // Undo is only safe while no hidden information has been revealed since the snapshot.
      if (history.length && next.revealSeq !== history[history.length - 1].state.revealSeq) history = [];
      // With several humans, a different human acting invalidates earlier snapshots.
      if (source === 'human' && history.length > 1 && history[history.length - 2].clan !== action.clan) {
        history = history.slice(-1);
      }
      takeState(next, action);
      set({ history, selection: { kind: 'none' } });
      persist(next);
      return null;
    },

    stepAI: () => {
      const { game, online } = get();
      if (online || !game?.pending || game.players[game.pending.clan].control !== 'ai') return;
      const action = chooseAction(game);
      if (action) get().act(action, 'ai');
    },

    undo: () => {
      const { history, online } = get();
      if (online) {
        void call({ op: 'undo', code: online.code, token: online.token });
        return;
      }
      if (!history.length) return;
      const last = history[history.length - 1];
      set({ game: last.state, history: history.slice(0, -1), selection: { kind: 'none' }, report: null });
      persist(last.state);
    },

    unlock: (clan) => set({ unlocked: clan }),
    select: (selection) => set({ selection }),
    notify: (text) => {
      const id = ++toastSeq;
      set({ toast: { id, text } });
      setTimeout(() => {
        if (get().toast?.id === id) set({ toast: null });
      }, 2800);
    },
    dismissReport: () => set({ report: null }),

    // ---- online ----
    createRoom: async (name) => {
      set({ busy: true });
      const res = await api({ op: 'create', name });
      set({ busy: false });
      return enter(res, name);
    },
    joinRoom: async (code, name, seat) => {
      set({ busy: true });
      const res = await api({ op: 'join', code: code.trim().toUpperCase(), name, seat });
      set({ busy: false });
      return enter(res, name);
    },
    rejoin: async () => {
      let raw: string | null = null;
      try {
        raw = localStorage.getItem(SESSION_KEY);
      } catch {
        /* ignore */
      }
      if (!raw) return;
      try {
        const s = JSON.parse(raw) as { code: string; token: string; seat: ClanId; name: string };
        // A link to a different room wins over the saved session.
        const linked = new URLSearchParams(window.location.search).get('room');
        if (linked && linked.toUpperCase() !== s.code) return;
        set({ connecting: true });
        // The name lets the server hand the seat back even if the token is no longer valid.
        const res = await api({ op: 'join', code: s.code, name: s.name, token: s.token });
        if (res.ok) {
          res.token = res.token ?? s.token;
          res.seat = res.seat ?? s.seat;
          enter(res, s.name);
        } else if (res.error === 'noRoom') {
          saveSession(null);
        } else {
          // Network hiccups and server errors must not cost the player their way back.
          get().notify(errText(res.error));
        }
      } catch {
        /* keep the saved session; the player can retry */
      } finally {
        set({ connecting: false });
      }
    },
    leaveRoom: () => {
      saveSession(null);
      setRoomInUrl(null);
      set({ online: null, game: null, screen: 'lobby', report: null, selection: { kind: 'none' } });
    },
    pollOnce: async () => {
      const online = get().online;
      if (!online || get().busy) return;
      const res = await api({ op: 'poll', code: online.code, token: online.token, since: online.room.version });
      if (!res.ok) {
        if (res.error === 'badToken') {
          // Token no longer valid (e.g. seat changed hands): the name may still get the seat back.
          const back = await api({ op: 'join', code: online.code, name: online.name });
          if (back.ok && back.token && back.seat) enter(back, online.name);
          else get().leaveRoom();
        } else if (res.error === 'noRoom') {
          get().notify(errText(res.error));
          get().leaveRoom();
        }
        return;
      }
      const cur = get().online;
      if (!cur || cur.code !== online.code) return;
      if (res.changed) applyResponse(res);
      else set({ online: { ...cur, room: res.room } });
    },
    onlineAiStep: async () => {
      const online = get().online;
      if (!online || get().busy) return;
      const res = await api({ op: 'aiStep', code: online.code, token: online.token, expectVersion: online.room.version });
      if (res.ok && res.changed !== false) applyResponse(res);
    },
    hostSeat: async (clan, kind) => {
      const o = get().online;
      if (o) await call({ op: 'seat', code: o.code, token: o.token, clan, kind });
    },
    hostOptions: async (options) => {
      const o = get().online;
      if (o) await call({ op: 'options', code: o.code, token: o.token, options });
    },
    hostStart: async () => {
      const o = get().online;
      if (o) await call({ op: 'start', code: o.code, token: o.token });
    },
    hostToAI: async (clan) => {
      const o = get().online;
      if (o) await call({ op: 'toAI', code: o.code, token: o.token, clan });
    },
  };
});

/** Which clan the local user plays as (online seat, or the hot-seat viewer). */
export function useViewer(): ClanId | null {
  return useStore((s) => (s.online ? s.online.seat : viewerOf(s.game, s.unlocked)));
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;

function persist(game: GameState): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      if (game.phase === 'gameover') localStorage.removeItem(SAVE_KEY);
      else localStorage.setItem(SAVE_KEY, JSON.stringify(game));
    } catch {
      /* storage may be full or unavailable */
    }
  }, 150);
}

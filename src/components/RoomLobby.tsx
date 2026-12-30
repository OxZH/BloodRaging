import { useState } from 'react';
import { CLANS } from '../data/clans';
import { CLAN_IDS } from '../engine/types';
import type { ClanId } from '../engine/types';
import { clanName, tr } from '../i18n';
import { SPEEDS, useStore } from '../store/gameStore';
import { LangToggle } from './LobbyScreen';

/** Online room lobby: share the code, assign seats (human / AI), tweak options and start. */
export function RoomLobby() {
  const lang = useStore((s) => s.lang);
  const online = useStore((s) => s.online)!;
  const busy = useStore((s) => s.busy);
  const hostSeat = useStore((s) => s.hostSeat);
  const hostOptions = useStore((s) => s.hostOptions);
  const hostStart = useStore((s) => s.hostStart);
  const leave = useStore((s) => s.leaveRoom);
  const notify = useStore((s) => s.notify);
  const [copied, setCopied] = useState(false);

  const { room } = online;
  const isHost = online.seat === room.hostSeat;
  const link = `${window.location.origin}/?room=${room.code}`;
  const open = CLAN_IDS.filter((c) => room.seats[c].kind === 'open').length;
  const humans = CLAN_IDS.filter((c) => room.seats[c].kind === 'human').length;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      notify(link);
    }
  };

  return (
    <div className="grid h-full place-items-center overflow-y-auto p-4">
      <div className="w-full max-w-xl rounded-2xl border border-edge bg-panel/95 p-6 shadow-2xl">
        <div className="flex items-start justify-between">
          <div>
            <div className="text-xs uppercase tracking-widest text-white/45">{tr(lang, 'online.roomCode')}</div>
            <div className="font-mono text-5xl font-bold tracking-[0.3em] text-gold">{room.code}</div>
          </div>
          <LangToggle />
        </div>
        <div className="mt-3 flex items-center gap-2">
          <input readOnly value={link} className="min-w-0 flex-1 rounded-md border border-edge bg-panel2 px-2 py-1.5 text-xs text-white/70" onFocus={(e) => e.currentTarget.select()} />
          <button className="rounded-md bg-gold px-3 py-1.5 text-sm font-bold text-black" onClick={() => void copy()}>
            {copied ? tr(lang, 'online.copied') : tr(lang, 'online.copyLink')}
          </button>
        </div>

        <div className="mt-4 grid gap-2">
          {CLAN_IDS.map((c: ClanId) => {
            const seat = room.seats[c];
            const me = c === online.seat;
            return (
              <div key={c} className="flex items-center gap-3 rounded-xl border border-edge bg-panel2/60 px-3 py-2" style={{ borderLeft: `4px solid ${CLANS[c].color}` }}>
                <div className="w-24 font-display font-bold" style={{ color: CLANS[c].color }}>
                  {clanName(lang, c)}
                </div>
                <div className="flex-1 text-sm">
                  {seat.kind === 'human' && (
                    <span>
                      👤 {seat.name} {me && <span className="text-gold">({tr(lang, 'dash.you')})</span>} {c === room.hostSeat && <span className="text-white/40">★ host</span>}
                    </span>
                  )}
                  {seat.kind === 'ai' && <span className="text-sky-300">🤖 AI</span>}
                  {seat.kind === 'open' && <span className="animate-pulse text-white/50">{tr(lang, 'online.seatOpen')}</span>}
                </div>
                {isHost && c !== room.hostSeat && (
                  <div className="flex overflow-hidden rounded-md border border-edge text-xs font-bold">
                    <button disabled={busy} onClick={() => void hostSeat(c, 'open')} className={`px-2 py-1 ${seat.kind !== 'ai' ? 'bg-gold text-black' : 'bg-panel hover:bg-panel2'}`}>
                      {tr(lang, 'online.friend')}
                    </button>
                    <button disabled={busy} onClick={() => void hostSeat(c, 'ai')} className={`px-2 py-1 ${seat.kind === 'ai' ? 'bg-gold text-black' : 'bg-panel hover:bg-panel2'}`}>
                      AI
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {isHost ? (
          <div className="mt-4 space-y-3">
            <div className="grid grid-cols-2 gap-3 text-sm">
              <label className="flex flex-col gap-1">
                {tr(lang, 'lobby.first')}
                <select
                  className="rounded-md border border-edge bg-panel2 px-2 py-1.5"
                  value={room.options.firstPlayer}
                  onChange={(e) => void hostOptions({ firstPlayer: e.target.value as ClanId | 'random' })}
                >
                  <option value="random">{tr(lang, 'lobby.random')}</option>
                  {CLAN_IDS.map((c) => (
                    <option key={c} value={c}>
                      {clanName(lang, c)}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-1">
                {tr(lang, 'lobby.speed')}
                <select className="rounded-md border border-edge bg-panel2 px-2 py-1.5" value={room.options.aiSpeed} onChange={(e) => void hostOptions({ aiSpeed: Number(e.target.value) })}>
                  {(Object.keys(SPEEDS) as (keyof typeof SPEEDS)[]).map((k) => (
                    <option key={k} value={SPEEDS[k]}>
                      {tr(lang, `speed.${k}`)}
                    </option>
                  ))}
                </select>
              </label>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input type="checkbox" checked={room.options.includeExpansions} onChange={(e) => void hostOptions({ includeExpansions: e.target.checked })} />
              {tr(lang, 'lobby.expansions')}
            </label>
            {open > 0 && <div className="text-xs text-amber-300">{tr(lang, 'online.openHint', { n: open })}</div>}
            <button
              disabled={busy || open > 0 || humans < 1}
              className="w-full rounded-xl bg-gold px-4 py-2.5 font-display text-lg font-bold text-black hover:brightness-110 disabled:opacity-40"
              onClick={() => void hostStart()}
            >
              {tr(lang, 'lobby.start')}
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-3">
            <div className="rounded-xl border border-edge bg-panel2/60 p-3 text-sm">
              <div className="mb-1 text-xs uppercase tracking-wide text-white/45">{tr(lang, 'online.settings')}</div>
              <div className="flex flex-wrap gap-2 text-xs">
                <span className={`rounded-full px-2 py-0.5 font-bold ${room.options.includeExpansions ? 'bg-fuchsia-900/70 text-fuchsia-200' : 'bg-black/40 text-white/60'}`}>
                  {tr(lang, room.options.includeExpansions ? 'draft.expOn' : 'draft.expOff')}
                </span>
                <span className="rounded-full bg-black/40 px-2 py-0.5 text-white/70">
                  {tr(lang, 'lobby.first')}: {room.options.firstPlayer === 'random' ? tr(lang, 'lobby.random') : clanName(lang, room.options.firstPlayer)}
                </span>
              </div>
            </div>
            <div className="animate-pulse text-center text-sm text-white/60">{tr(lang, 'online.waitHost')}</div>
          </div>
        )}
        <div className="mt-3 flex justify-between text-xs">
          <button className="text-white/50 hover:text-white" onClick={leave}>
            ← {tr(lang, 'online.leave')}
          </button>
        </div>
      </div>
    </div>
  );
}

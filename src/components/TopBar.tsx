import { useState } from 'react';
import { CLANS } from '../data/clans';
import { clanName, placeLabel, tr } from '../i18n';
import { useStore } from '../store/gameStore';
import { LangToggle, SpeedSelect } from './LobbyScreen';

export function TopBar() {
  const game = useStore((s) => s.game)!;
  const lang = useStore((s) => s.lang);
  const online = useStore((s) => s.online);
  const history = useStore((s) => s.history);
  const muted = useStore((s) => s.muted);
  const paused = useStore((s) => s.paused);
  const toggleMuted = useStore((s) => s.toggleMuted);
  const togglePaused = useStore((s) => s.togglePaused);
  const undo = useStore((s) => s.undo);
  const quit = useStore((s) => s.quit);
  const hostToAI = useStore((s) => s.hostToAI);
  const notify = useStore((s) => s.notify);
  const [copied, setCopied] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const pend = game.pending;
  const isHost = !!online && online.seat === online.room.hostSeat;
  const canUndo = online ? online.lastMyVersion === online.room.version : history.length > 0;
  const btn = 'rounded-md border border-edge bg-panel px-2 py-1 text-xs hover:border-gold disabled:opacity-35 disabled:hover:border-edge';

  const copyLink = async () => {
    if (!online) return;
    const link = `${window.location.origin}/?room=${online.code}`;
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 1400);
    } catch {
      notify(link);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-edge bg-panel/90 px-3 py-1.5">
      <div className="font-display text-xl font-bold text-gold">{tr(lang, 'app.title')}</div>
      <span className="rounded bg-black/40 px-2 py-0.5 text-xs font-bold">{tr(lang, 'top.age', { n: game.age })}</span>
      <span className="rounded bg-black/40 px-2 py-0.5 text-xs">{tr(lang, `phase.${game.phase}`)}</span>
      {game.doom && <span className="rounded bg-red-950/70 px-2 py-0.5 text-xs text-red-200">💀 {tr(lang, 'top.doom', { place: placeLabel(lang, game.doom) })}</span>}
      {pend && game.phase !== 'gameover' && game.phase !== 'gods' && (
        <span className="flex items-center gap-1.5 rounded bg-black/40 px-2 py-0.5 text-xs">
          <span className="h-2.5 w-2.5 rounded-full" style={{ background: CLANS[pend.clan].color }} />
          {tr(lang, 'top.turn', { clan: clanName(lang, pend.clan) })}
        </span>
      )}
      {game.phase === 'gods' && game.draft && (
        <span className="rounded bg-black/40 px-2 py-0.5 text-xs">
          ✔ {tr(lang, 'top.ready', { n: game.draft.ready.length, m: game.seats.length })}
        </span>
      )}
      {game.config.includeExpansions && <span className="rounded bg-fuchsia-900/70 px-2 py-0.5 text-xs text-fuchsia-200">EXP</span>}
      {online && (
        <button className="rounded bg-sky-950/70 px-2 py-0.5 font-mono text-xs text-sky-200 hover:bg-sky-900" onClick={() => void copyLink()} title="Copy invite link">
          {copied ? tr(lang, 'online.copied') : tr(lang, 'top.room', { code: online.code })}
        </button>
      )}

      <div className="ml-auto flex flex-wrap items-center gap-1.5">
        {isHost &&
          game.seats
            .filter((c) => c !== online!.seat && game.players[c].control === 'human')
            .map((c) => (
              <button key={c} className={btn} onClick={() => void hostToAI(c)} title={tr(lang, 'online.toAI', { clan: clanName(lang, c) })}>
                🤖 {clanName(lang, c)}
              </button>
            ))}
        <button className={btn} disabled={!canUndo} onClick={undo} title={tr(lang, 'top.undoHint')}>
          ↶ {tr(lang, 'top.undo')}
        </button>
        {(!online || isHost) && <SpeedSelect />}
        {!online && (
          <button className={btn} onClick={togglePaused}>
            {paused ? '▶' : '⏸'} {tr(lang, paused ? 'top.resume' : 'top.pause')}
          </button>
        )}
        <button className={btn} onClick={toggleMuted} title={tr(lang, muted ? 'top.unmute' : 'top.mute')}>
          {muted ? '🔇' : '🔊'}
        </button>
        <LangToggle />
        <button className={btn} onClick={() => (online ? setConfirmLeave(true) : quit())} title={tr(lang, 'top.quit')}>
          ☰ {tr(lang, 'top.menu')}
        </button>
      </div>

      {confirmLeave && (
        <div data-ui className="fixed inset-0 z-[96] grid place-items-center bg-black/70 p-4" onClick={() => setConfirmLeave(false)}>
          <div className="w-[420px] max-w-full rounded-2xl border border-gold/50 bg-panel p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="font-display text-lg font-bold text-gold">{tr(lang, 'online.leaveTitle')}</div>
            <p className="mt-2 text-sm text-white/75">{tr(lang, 'online.leaveBody')}</p>
            <div className="mt-4 flex justify-end gap-2">
              <button className="rounded-lg bg-gold px-4 py-1.5 text-sm font-bold text-black" onClick={() => setConfirmLeave(false)}>
                {tr(lang, 'online.leaveStay')}
              </button>
              <button
                className="rounded-lg border border-white/30 px-4 py-1.5 text-sm hover:bg-white/10"
                onClick={() => {
                  setConfirmLeave(false);
                  quit();
                }}
              >
                {tr(lang, 'online.leaveGo')}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

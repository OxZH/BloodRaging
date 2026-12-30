import { useEffect, useState } from 'react';
import { CLANS } from '../data/clans';
import type { ClanId, Control } from '../engine/types';
import { CLAN_IDS } from '../engine/types';
import { defaultConfig } from '../engine/setup';
import { villageCapsFromGeometry } from '../data/mapOverrides';
import { clanName, tr } from '../i18n';
import { SPEEDS, loadLastRoom, useStore } from '../store/gameStore';
import { useUI } from '../store/uiStore';

export function LangToggle() {
  const lang = useStore((s) => s.lang);
  const setLang = useStore((s) => s.setLang);
  return (
    <div className="flex overflow-hidden rounded-md border border-edge text-xs font-bold">
      {(['en', 'zh'] as const).map((l) => (
        <button key={l} onClick={() => setLang(l)} className={`px-2 py-1 ${lang === l ? 'bg-gold text-black' : 'bg-panel hover:bg-panel2'}`}>
          {l === 'en' ? 'EN' : '中文'}
        </button>
      ))}
    </div>
  );
}

export function SpeedSelect({ className = '' }: { className?: string }) {
  const lang = useStore((s) => s.lang);
  const speed = useStore((s) => s.speed);
  const setSpeed = useStore((s) => s.setSpeed);
  return (
    <select value={speed} onChange={(e) => setSpeed(Number(e.target.value))} className={`rounded-md border border-edge bg-panel px-2 py-1 text-xs ${className}`}>
      {(Object.keys(SPEEDS) as (keyof typeof SPEEDS)[]).map((k) => (
        <option key={k} value={SPEEDS[k]}>
          {tr(lang, `speed.${k}`)} ({SPEEDS[k]}ms)
        </option>
      ))}
    </select>
  );
}

const field = 'rounded-md border border-edge bg-panel2 px-2 py-1.5 text-sm outline-none focus:border-gold';

function LocalSetup() {
  const lang = useStore((s) => s.lang);
  const startGame = useStore((s) => s.startGame);
  const resume = useStore((s) => s.resume);
  const hasSave = useStore((s) => s.hasSave);
  const [controllers, setControllers] = useState<Record<ClanId, Control>>({ wolf: 'human', bear: 'ai', raven: 'ai', serpent: 'ai' });
  const [first, setFirst] = useState<ClanId | 'random'>('random');
  const [exp, setExp] = useState(false);
  const [seed, setSeed] = useState('');
  const humans = CLAN_IDS.filter((c) => controllers[c] === 'human').length;

  return (
    <div className="space-y-4">
      <div className="grid gap-2">
        {CLAN_IDS.map((c) => (
          <div key={c} className="flex items-center gap-3 rounded-xl border border-edge bg-panel2/60 px-3 py-2" style={{ borderLeft: `4px solid ${CLANS[c].color}` }}>
            <div className="w-24 font-display font-bold" style={{ color: CLANS[c].color }}>
              {clanName(lang, c)}
            </div>
            <div className="flex overflow-hidden rounded-md border border-edge text-xs font-bold">
              {(['human', 'ai'] as const).map((k) => (
                <button key={k} onClick={() => setControllers({ ...controllers, [c]: k })} className={`px-3 py-1 ${controllers[c] === k ? 'bg-gold text-black' : 'bg-panel hover:bg-panel2'}`}>
                  {tr(lang, k === 'human' ? 'lobby.human' : 'lobby.ai')}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="text-xs text-white/50">
        {tr(lang, 'lobby.humansHint', { n: humans, m: 4 - humans })} {humans >= 2 && tr(lang, 'lobby.hotseatHint')}
      </div>
      <div className="grid grid-cols-2 gap-3 text-sm">
        <label className="flex flex-col gap-1">
          {tr(lang, 'lobby.first')}
          <select className={field} value={first} onChange={(e) => setFirst(e.target.value as ClanId | 'random')}>
            <option value="random">{tr(lang, 'lobby.random')}</option>
            {CLAN_IDS.map((c) => (
              <option key={c} value={c}>
                {clanName(lang, c)}
              </option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1">
          {tr(lang, 'lobby.seed')}
          <input className={field} value={seed} placeholder="random" onChange={(e) => setSeed(e.target.value.replace(/\D/g, ''))} />
        </label>
      </div>
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" className="mt-1" checked={exp} onChange={(e) => setExp(e.target.checked)} />
        <span>
          {tr(lang, 'lobby.expansions')}
          <span className="block text-xs text-white/45">{tr(lang, 'lobby.expansionsHint')}</span>
        </span>
      </label>
      <div className="flex gap-2">
        <button
          className="flex-1 rounded-xl bg-gold px-4 py-2.5 font-display text-lg font-bold text-black hover:brightness-110"
          onClick={() =>
            startGame({
              ...defaultConfig(seed ? Number(seed) : Math.floor(Math.random() * 2 ** 31)),
              controllers,
              firstPlayer: first,
              includeExpansions: exp,
              villageCaps: villageCapsFromGeometry(),
            })
          }
        >
          {tr(lang, 'lobby.start')}
        </button>
        {hasSave && (
          <button className="rounded-xl border border-gold px-4 py-2.5 font-bold text-gold hover:bg-gold/10" onClick={resume}>
            {tr(lang, 'lobby.resume')}
          </button>
        )}
      </div>
    </div>
  );
}

function OnlineSetup() {
  const lang = useStore((s) => s.lang);
  const name = useStore((s) => s.playerName);
  const setName = useStore((s) => s.setPlayerName);
  const createRoom = useStore((s) => s.createRoom);
  const joinRoom = useStore((s) => s.joinRoom);
  const busy = useStore((s) => s.busy);
  const [code, setCode] = useState('');
  const [linked, setLinked] = useState(false);
  const last = loadLastRoom();

  useEffect(() => {
    const q = new URLSearchParams(window.location.search).get('room');
    if (q) {
      setCode(q.toUpperCase());
      setLinked(true);
    }
  }, []);

  const n = name.trim();
  const canJoin = !busy && !!n && code.length >= 4;
  const joinBtn = linked
    ? 'rounded-xl bg-gold px-4 py-2 font-bold text-black hover:brightness-110 disabled:opacity-40'
    : 'rounded-xl border border-gold px-4 py-2 font-bold text-gold hover:bg-gold/10 disabled:opacity-40';
  const createBtn = linked
    ? 'w-full rounded-xl border border-gold px-4 py-2 font-display font-bold text-gold hover:bg-gold/10 disabled:opacity-50'
    : 'w-full rounded-xl bg-gold px-4 py-2.5 font-display text-lg font-bold text-black hover:brightness-110 disabled:opacity-50';

  return (
    <div className="space-y-4">
      <p className="text-sm text-white/60">{tr(lang, 'online.intro')}</p>
      {last && (
        <button
          disabled={busy}
          className="w-full rounded-xl border border-emerald-400/50 bg-emerald-900/20 px-4 py-2 text-sm font-bold text-emerald-200 hover:bg-emerald-900/40 disabled:opacity-50"
          onClick={() => void joinRoom(last.code, last.name)}
        >
          ↩ {tr(lang, 'online.resume', { code: last.code, name: last.name })}
        </button>
      )}
      <label className="flex flex-col gap-1 text-sm">
        {tr(lang, 'online.yourName')}
        <input className={field} value={name} maxLength={24} placeholder="Ragnar" onChange={(e) => setName(e.target.value)} />
      </label>
      {linked && <p className="rounded-lg border border-gold/30 bg-gold/5 p-2 text-xs text-gold/90">{tr(lang, 'online.resumeHint', { code })}</p>}
      <div className="flex items-end gap-2">
        <label className="flex flex-1 flex-col gap-1 text-sm">
          {tr(lang, 'online.roomCode')}
          <input className={`${field} font-mono uppercase tracking-[0.3em]`} value={code} maxLength={5} placeholder="ABCDE" onChange={(e) => setCode(e.target.value.toUpperCase())} />
        </label>
        <button disabled={!canJoin} title={n ? undefined : tr(lang, 'online.nameRequired')} className={joinBtn} onClick={() => void joinRoom(code, n)}>
          {tr(lang, 'online.join')}
        </button>
      </div>
      <button disabled={busy || !n} title={n ? undefined : tr(lang, 'online.nameRequired')} className={createBtn} onClick={() => void createRoom(n)}>
        {tr(lang, 'online.create')}
      </button>
    </div>
  );
}

export function LobbyScreen() {
  const lang = useStore((s) => s.lang);
  const connecting = useStore((s) => s.connecting);
  const [tab, setTab] = useState<'local' | 'online'>('online');
  const setCalibrating = useUI((s) => s.setCalibrating);

  return (
    <div className="grid h-full place-items-center overflow-y-auto p-4">
      <div className="w-full max-w-xl rounded-2xl border border-edge bg-panel/95 p-6 shadow-2xl">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="font-display text-4xl font-bold tracking-wide text-gold">{tr(lang, 'app.title')}</h1>
            <p className="text-sm text-white/55">{tr(lang, 'app.subtitle')}</p>
          </div>
          <div className="flex items-center gap-2">
            <LangToggle />
            <button className="rounded-md p-1 text-white/30 hover:text-white/70" title={tr(lang, 'lobby.calibrate')} onClick={() => setCalibrating(true)}>
              ⚙
            </button>
          </div>
        </div>

        {connecting && <div className="mt-3 animate-pulse text-sm text-gold">{tr(lang, 'online.connecting')}</div>}

        <div className="mt-4 flex gap-1 rounded-lg bg-black/30 p-1 text-sm font-bold">
          {(['online', 'local'] as const).map((t) => (
            <button key={t} onClick={() => setTab(t)} className={`flex-1 rounded-md px-3 py-1.5 ${tab === t ? 'bg-gold text-black' : 'text-white/70 hover:bg-white/5'}`}>
              {tr(lang, t === 'online' ? 'online.tab' : 'local.tab')}
            </button>
          ))}
        </div>
        <div className="mt-4">{tab === 'local' ? <LocalSetup /> : <OnlineSetup />}</div>

        <div className="mt-4 rounded-lg border border-gold/25 bg-gold/5 p-2 text-[11px] leading-snug text-gold/80">{tr(lang, 'lobby.customRule')}</div>
      </div>
    </div>
  );
}

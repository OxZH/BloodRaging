import { useState } from 'react';
import { CLANS, STAT_TRACKS } from '../data/clans';
import { cardDef } from '../engine/effectRegistry';
import {
  eligibleReserve,
  equippedCards,
  hornsLimit,
  onBoardCount,
  reserveFigures,
  statValue,
  valhallaFigures,
} from '../engine/selectors';
import type { ClanId, FigureKind } from '../engine/types';
import { cardName, clanName, effectText, tr } from '../i18n';
import { useStore, useViewer } from '../store/gameStore';
import { useUI } from '../store/uiStore';
import { cardTheme } from '../ui/cardColors';
import { UnitToken } from './UnitToken';

const KIND_ORDER: FigureKind[] = ['warrior', 'leader', 'ship', 'monster'];

function Stat({ label, value, sub, title }: { label: string; value: React.ReactNode; sub?: string; title?: string }) {
  return (
    <div title={title} className="flex min-w-0 flex-1 flex-col items-center rounded bg-black/30 px-1 py-0.5">
      <div className="text-[9px] uppercase tracking-wide text-white/45">{label}</div>
      <div className="text-sm font-bold leading-tight text-white">{value}</div>
      {sub && <div className="text-[9px] leading-none text-white/45">{sub}</div>}
    </div>
  );
}

function ClanCard({ clan }: { clan: ClanId }) {
  const game = useStore((s) => s.game)!;
  const lang = useStore((s) => s.lang);
  const selection = useStore((s) => s.selection);
  const select = useStore((s) => s.select);
  const online = useStore((s) => s.online);
  const viewer = useViewer();
  const [open, setOpen] = useState(true);
  const p = game.players[clan];
  const info = CLANS[clan];
  const pend = game.pending;
  const active = pend?.clan === clan;
  const mine = viewer === clan;
  const canDrag = mine && active && pend?.t === 'action';
  const reserve = reserveFigures(game, clan);
  const byKind = (k: FigureKind) => reserve.filter((f) => f.kind === k);
  const rageMax = statValue(p, 'rage');
  const horns = hornsLimit(game, clan);
  const equipped = equippedCards(p);
  const name = online?.room.seats[clan]?.name;

  return (
    <div
      className={`rounded-xl border bg-panel/90 p-2 shadow-md transition ${active ? 'border-gold shadow-[0_0_14px_rgba(226,185,77,.35)]' : 'border-edge'}`}
      style={{ borderLeftColor: info.color, borderLeftWidth: 4 }}
    >
      <div className="flex items-center gap-2">
        <button className="text-xs text-white/50 hover:text-white" onClick={() => setOpen(!open)} title={tr(lang, open ? 'dash.collapse' : 'dash.expand')}>
          {open ? '▾' : '▸'}
        </button>
        <div className="font-display font-bold" style={{ color: info.color }}>
          {clanName(lang, clan)}
        </div>
        <div className="text-[10px] text-white/40">{lang === 'zh' ? info.name : info.zh}</div>
        <span className={`ml-auto rounded px-1.5 text-[10px] font-bold ${p.control === 'ai' ? 'bg-sky-900/70 text-sky-200' : 'bg-emerald-900/70 text-emerald-200'}`}>
          {p.control === 'ai' ? 'AI' : (name ?? tr(lang, 'lobby.human'))}
          {mine && ` · ${tr(lang, 'dash.you')}`}
        </span>
        {active && <span className="animate-pulse text-[10px] text-gold">● {tr(lang, 'dash.active')}</span>}
      </div>

      <div className="mt-1.5 flex gap-1">
        <Stat label={tr(lang, 'stat.glory')} value={p.glory} />
        <Stat label={tr(lang, 'stat.rage')} value={`${p.rage}/${rageMax}`} sub={`▸${STAT_TRACKS.rage[Math.min(5, p.steps.rage + 1)]}`} />
        <Stat label={tr(lang, 'stat.axes')} value={STAT_TRACKS.axes[p.steps.axes]} sub={`${p.steps.axes + 1}/6`} />
        <Stat label={tr(lang, 'stat.horns')} value={`${onBoardCount(game, clan)}/${horns}`} sub={tr(lang, 'dash.onBoard')} />
        <Stat label={tr(lang, 'dash.valhalla')} value={valhallaFigures(game, clan).length} />
      </div>

      {open && (
        <>
          <div className="mt-1.5 flex items-center gap-1.5">
            <span className="text-[9px] uppercase text-white/45">{tr(lang, 'dash.reserve')}</span>
            {KIND_ORDER.map((k) => {
              const list = byKind(k);
              const rep = k === 'monster' ? null : eligibleReserve(game, clan, k);
              const figs = k === 'monster' ? list : rep ? [rep] : [];
              return (
                <div key={k} className="flex items-center gap-0.5">
                  {figs.length === 0 && <span className="text-[10px] text-white/30">{tr(lang, `kind.${k}`).slice(0, 1)}0</span>}
                  {figs.map((f) => (
                    <div key={f.id} className="flex items-center">
                      {mine ? (
                        <UnitToken
                          figure={f}
                          size={26}
                          dragId={`res:${f.id}`}
                          dragData={canDrag ? { type: 'reserve', figureId: f.id } : undefined}
                          selected={selection.kind === 'figures' && selection.from === 'reserve' && selection.ids[0] === f.id}
                          onClick={() => canDrag && select({ kind: 'figures', from: 'reserve', ids: [f.id] })}
                        />
                      ) : (
                        <UnitToken figure={f} size={22} />
                      )}
                      {k !== 'monster' && <span className="ml-0.5 text-[10px] font-bold text-white/80">×{list.length}</span>}
                    </div>
                  ))}
                </div>
              );
            })}
          </div>

          <div className="mt-1.5 flex flex-wrap gap-1">
            {equipped.length === 0 && <span className="text-[10px] text-white/30">{tr(lang, 'dash.upgrades')}: —</span>}
            {equipped.map((c) => {
              const theme = cardTheme(cardDef(c.defId));
              return (
                <button
                  key={c.uid}
                  title={`${cardName(lang, c.defId)} — ${effectText(lang, c.defId)}`}
                  onClick={() => useUI.getState().openPreview({ defId: c.defId, actions: [] })}
                  className="rounded px-1.5 text-[10px] font-semibold hover:brightness-110"
                  style={{ background: theme.color, color: theme.text }}
                >
                  {cardName(lang, c.defId)}
                </button>
              );
            })}
          </div>
          <div className="mt-1 flex gap-3 text-[10px] text-white/45">
            <span>
              {tr(lang, 'dash.hand')}: {p.hand.length}
            </span>
            <span>
              {tr(lang, 'dash.quests')}: {p.quests.length}
            </span>
          </div>
        </>
      )}
    </div>
  );
}

export function ClanDashboard() {
  const game = useStore((s) => s.game)!;
  return (
    <div className="scroll-thin flex h-full min-h-0 flex-col gap-2 overflow-y-auto pr-1">
      {game.seats.map((c) => (
        <ClanCard key={c} clan={c} />
      ))}
    </div>
  );
}

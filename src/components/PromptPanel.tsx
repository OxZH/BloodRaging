import { useState } from 'react';
import { CLANS } from '../data/clans';
import { callMovers, hasEffect, onBoardFigures } from '../engine/selectors';
import type { Figure, Pending, StatId } from '../engine/types';
import { postRevealCards } from '../engine/battle';
import { clanName, kindLabel, placeLabel, tr } from '../i18n';
import { useStore, useViewer } from '../store/gameStore';
import { CardView } from './CardView';
import { FigureDisc, UnitToken } from './UnitToken';

function Btn({ children, onClick, primary, disabled, title }: { children: React.ReactNode; onClick: () => void; primary?: boolean; disabled?: boolean; title?: string }) {
  return (
    <button
      title={title}
      disabled={disabled}
      onClick={onClick}
      className={`rounded-lg px-3 py-1.5 text-sm font-bold transition disabled:cursor-not-allowed disabled:opacity-40 ${
        primary ? 'bg-gold text-black hover:brightness-110' : 'border border-white/25 text-white/90 hover:bg-white/10'
      }`}
    >
      {children}
    </button>
  );
}

function figLabel(lang: 'en' | 'zh', f: Figure): string {
  return f.kind === 'monster' && f.cardDefId ? kindLabel(lang, f.cardDefId) : kindLabel(lang, f.kind);
}

/** Contextual prompt bar. Board / hand interactions (drag and drop) live elsewhere; this covers buttons and choices. */
export function PromptPanel() {
  const game = useStore((s) => s.game)!;
  const lang = useStore((s) => s.lang);
  const act = useStore((s) => s.act);
  const online = useStore((s) => s.online);
  const viewer = useViewer();
  const [picked, setPicked] = useState<string[]>([]);
  const [sac, setSac] = useState<{ open: boolean; ids: string[]; stat: StatId }>({ open: false, ids: [], stat: 'axes' });
  const pend: Pending | null = game.pending;
  if (!pend || game.phase === 'gameover' || pend.t === 'draft') return null;

  const clan = pend.clan;
  const mine = viewer === clan && game.players[clan].control === 'human';
  const who = online?.room.seats[clan]?.name ?? clanName(lang, clan);

  if (!mine) {
    return (
      <Shell>
        <span className="h-2.5 w-2.5 animate-pulse rounded-full" style={{ background: CLANS[clan].color }} />
        <span className="text-sm text-white/80">
          {game.players[clan].control === 'ai' ? tr(lang, 'top.waiting', { clan: clanName(lang, clan) }) : tr(lang, 'top.waiting', { clan: who })}
        </span>
      </Shell>
    );
  }

  const toggle = (id: string) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));
  const send = (a: Parameters<typeof act>[0]) => {
    setPicked([]);
    act(a);
  };
  const rage = game.players[clan].rage;

  switch (pend.t) {
    case 'action': {
      const canSac = hasEffect(game, clan, 'frigga_sacrifice');
      const own = onBoardFigures(game, clan);
      return (
        <Shell>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold">{tr(lang, 'prompt.action', { clan: clanName(lang, clan) })}</div>
            <div className="text-[11px] text-white/50">{tr(lang, 'prompt.actionHint')}</div>
          </div>
          {canSac && (
            <Btn onClick={() => setSac((s) => ({ ...s, open: !s.open, ids: [] }))}>{tr(lang, 'prompt.sacrifice')}</Btn>
          )}
          <Btn onClick={() => send({ type: 'PASS', clan })}>{tr(lang, 'prompt.pass', { n: rage })}</Btn>
          {sac.open && (
            <div className="absolute bottom-full left-0 right-0 mb-2 rounded-xl border border-edge bg-panel p-3 shadow-xl">
              <div className="mb-2 text-xs text-white/70">{tr(lang, 'prompt.sacrificeHelp')}</div>
              <div className="flex flex-wrap gap-2">
                {own.map((f) => (
                  <button key={f.id} onClick={() => setSac((s) => ({ ...s, ids: s.ids.includes(f.id) ? s.ids.filter((x) => x !== f.id) : [...s.ids, f.id].slice(-2) }))}>
                    <FigureDisc figure={f} size={30} selected={sac.ids.includes(f.id)} />
                  </button>
                ))}
                {(['rage', 'axes', 'horns'] as StatId[]).map((st) => (
                  <Btn key={st} primary={sac.stat === st} onClick={() => setSac((s) => ({ ...s, stat: st }))}>
                    {tr(lang, `stat.${st}`)}
                  </Btn>
                ))}
                <Btn
                  primary
                  disabled={sac.ids.length !== 2}
                  onClick={() => {
                    send({ type: 'SACRIFICE', clan, figureIds: [sac.ids[0], sac.ids[1]], stat: sac.stat });
                    setSac({ open: false, ids: [], stat: 'axes' });
                  }}
                >
                  {tr(lang, 'prompt.confirm')}
                </Btn>
              </div>
            </div>
          )}
        </Shell>
      );
    }

    case 'freeInvade': {
      const f = game.figures[pend.figureId];
      return (
        <Shell>
          <UnitToken figure={f} size={36} dragId={`free:${f.id}`} dragData={{ type: 'reserve', figureId: f.id }} />
          <div className="flex-1 text-sm font-semibold">{tr(lang, 'prompt.freeInvade', { kind: figLabel(lang, f) })}</div>
          <Btn onClick={() => send({ type: 'FREE_INVADE', clan, place: null })}>{tr(lang, 'prompt.skip')}</Btn>
        </Shell>
      );
    }

    case 'succor':
    case 'thorsDomain':
    case 'lokiBlessing': {
      const key = pend.t === 'succor' ? 'prompt.succor' : pend.t === 'thorsDomain' ? 'prompt.thorsDomain' : 'prompt.lokiBlessing';
      const type = pend.t === 'succor' ? 'SUCCOR' : pend.t === 'thorsDomain' ? 'THORS_DOMAIN' : 'LOKI_BLESSING';
      return (
        <Shell>
          <div className="flex-1 text-sm font-semibold">{tr(lang, key, { place: placeLabel(lang, pend.place) })}</div>
          <Btn primary onClick={() => send({ type, clan, accept: true })}>{tr(lang, 'prompt.accept')}</Btn>
          <Btn onClick={() => send({ type, clan, accept: false })}>{tr(lang, 'prompt.decline')}</Btn>
        </Shell>
      );
    }

    case 'retreat':
      return (
        <Shell>
          <div className="flex-1 text-sm font-semibold">{tr(lang, 'prompt.retreat')}</div>
          <Btn primary onClick={() => send({ type: 'RETREAT', clan, accept: true })}>{tr(lang, 'prompt.accept')}</Btn>
          <Btn onClick={() => send({ type: 'RETREAT', clan, accept: false })}>{tr(lang, 'prompt.decline')}</Btn>
        </Shell>
      );

    case 'callToBattle': {
      const place = game.battle!.place;
      const movers = callMovers(game, clan, place);
      return (
        <Shell>
          <div className="min-w-[200px] flex-1 text-sm font-semibold">{tr(lang, 'prompt.call', { place: placeLabel(lang, place) })}</div>
          <div className="flex flex-wrap items-center gap-2">
            {movers.map((f) => (
              <button
                key={f.id}
                className="flex items-center gap-1 rounded-lg border border-white/20 px-1.5 py-1 hover:border-gold hover:bg-gold/10"
                onClick={() => send({ type: 'CALL_MOVE', clan, figureId: f.id })}
                title={tr(lang, 'prompt.callMove')}
              >
                <FigureDisc figure={f} size={24} />
                <span className="text-[11px]">
                  {figLabel(lang, f)} · {f.loc.t === 'place' ? placeLabel(lang, f.loc.id) : ''}
                </span>
              </button>
            ))}
            <Btn onClick={() => send({ type: 'CALL_MOVE', clan, figureId: null })}>{tr(lang, 'prompt.callDecline')}</Btn>
          </div>
        </Shell>
      );
    }

    case 'battleCard':
      return (
        <Shell>
          <div className="min-w-0 flex-1">
            <div className="text-sm font-semibold">{tr(lang, 'prompt.battleCard', { place: placeLabel(lang, game.battle!.place) })}</div>
            <div className="text-[11px] text-white/50">{tr(lang, 'prompt.battleCardHint')}</div>
          </div>
        </Shell>
      );

    case 'postReveal': {
      const cards = postRevealCards(game, clan);
      return (
        <Shell>
          <div className="flex-1 text-sm font-semibold">{tr(lang, 'prompt.postReveal')}</div>
          {cards.map((c) => (
            <button key={c.uid} onClick={() => send({ type: 'POST_REVEAL', clan, uid: c.uid })} className="rounded-lg border border-gold/60 hover:bg-gold/10">
              <CardView defId={c.defId} size="xs" preview={false} />
            </button>
          ))}
          <Btn onClick={() => send({ type: 'POST_REVEAL', clan, uid: null })}>{tr(lang, 'prompt.skip')}</Btn>
        </Shell>
      );
    }

    case 'protect': {
      const ids = picked.filter((id) => pend.ids.includes(id));
      return (
        <Shell>
          <div className="min-w-[220px] flex-1 text-sm font-semibold">{tr(lang, 'prompt.protect', { cause: tr(lang, `cause.${pend.cause}`) })}</div>
          <div className="flex gap-1.5">
            {pend.ids.map((id) => (
              <button key={id} onClick={() => toggle(id)} title={figLabel(lang, game.figures[id])}>
                <FigureDisc figure={game.figures[id]} size={30} selected={ids.includes(id)} />
              </button>
            ))}
          </div>
          <Btn primary disabled={ids.length > rage} onClick={() => send({ type: 'PROTECT', clan, ids })}>
            {tr(lang, 'prompt.protectConfirm', { n: ids.length })}
          </Btn>
          <Btn onClick={() => send({ type: 'PROTECT', clan, ids: [] })}>{tr(lang, 'prompt.protectNone')}</Btn>
        </Shell>
      );
    }

    case 'odinsTide':
      return (
        <Shell>
          <div className="flex-1 text-sm font-semibold">{tr(lang, 'prompt.tide')}</div>
          <div className="flex gap-2">
            {pend.ids.map((id) => (
              <button key={id} className="rounded-lg border border-white/20 p-1 hover:border-gold" onClick={() => send({ type: 'TIDE_KEEP', clan, keepId: id })}>
                <FigureDisc figure={game.figures[id]} size={32} />
              </button>
            ))}
          </div>
        </Shell>
      );

    case 'keepCards': {
      const uids = picked.filter((u) => pend.uids.includes(u));
      const played = game.battle?.played[clan] ?? [];
      return (
        <Shell>
          <div className="min-w-[200px] flex-1 text-sm font-semibold">{tr(lang, 'prompt.keepCards')}</div>
          <div className="flex gap-1.5">
            {played
              .filter((c) => pend.uids.includes(c.uid))
              .map((c) => (
                <CardView key={c.uid} defId={c.defId} size="xs" selected={uids.includes(c.uid)} onClick={() => toggle(c.uid)} />
              ))}
          </div>
          <Btn primary disabled={uids.length > rage} onClick={() => send({ type: 'KEEP_CARDS', clan, uids })}>
            {tr(lang, 'prompt.keepConfirm', { n: uids.length })}
          </Btn>
          <Btn onClick={() => send({ type: 'KEEP_CARDS', clan, uids: [] })}>{tr(lang, 'prompt.skip')}</Btn>
        </Shell>
      );
    }

    case 'moveLeader':
      return (
        <Shell>
          <div className="flex-1 text-sm font-semibold">{tr(lang, 'prompt.moveLeader')}</div>
          <Btn onClick={() => send({ type: 'MOVE_LEADER', clan, place: null })}>{tr(lang, 'prompt.stay')}</Btn>
        </Shell>
      );

    case 'discard':
      return (
        <Shell>
          <div className="flex-1 text-sm font-semibold">{tr(lang, 'prompt.discard')}</div>
        </Shell>
      );

    default:
      return null;
  }
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div data-ui className="relative flex flex-wrap items-center gap-3 rounded-xl border border-gold/40 bg-panel/95 px-4 py-2 shadow-xl">
      {children}
    </div>
  );
}

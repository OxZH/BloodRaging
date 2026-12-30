import { useDroppable } from '@dnd-kit/core';
import { motion } from 'framer-motion';
import { useEffect, useState } from 'react';
import { sfx } from '../audio/sfx';
import { CLANS } from '../data/clans';
import { playedStrength } from '../engine/battle';
import { clanStrengthIn, figuresInProvinceArea } from '../engine/selectors';
import type { ClanId } from '../engine/types';
import { clanName, placeLabel, tr } from '../i18n';
import { useStore, useViewer } from '../store/gameStore';
import { CardBack, CardView } from './CardView';

function ClanHeader({ clan, pillager }: { clan: ClanId; pillager?: boolean }) {
  const lang = useStore((s) => s.lang);
  return (
    <div className="flex items-center gap-1.5">
      <span className="h-3 w-3 rounded-full" style={{ background: CLANS[clan].color }} />
      <span className="font-display text-sm font-bold" style={{ color: CLANS[clan].color }}>
        {clanName(lang, clan)}
      </span>
      {pillager && <span className="rounded bg-red-900/70 px-1 text-[9px] uppercase text-red-200">{tr(lang, 'battle.pillager')}</span>}
    </div>
  );
}

function BlindSlot({ droppable }: { droppable: boolean }) {
  const lang = useStore((s) => s.lang);
  const { setNodeRef, isOver } = useDroppable({ id: 'blind', disabled: !droppable });
  return (
    <div
      ref={setNodeRef}
      className={`grid h-[104px] w-[74px] place-items-center rounded-lg border-2 border-dashed text-center text-[9px] uppercase transition ${
        droppable ? (isOver ? 'gold-ring border-gold bg-gold/20 text-gold' : 'drop-pulse border-gold/70 text-gold/80') : 'border-white/15 text-white/30'
      }`}
    >
      {tr(lang, 'battle.blind')}
    </div>
  );
}

/** Live battle panel (top of the board) while a pillage is being resolved. */
export function BattleStage() {
  const game = useStore((s) => s.game)!;
  const lang = useStore((s) => s.lang);
  const viewer = useViewer();
  const b = game.battle;
  if (!b) return null;
  const present = b.participants.length
    ? b.participants
    : game.seats.filter((c) => c === b.pillager || figuresInProvinceArea(game, b.place).some((f) => f.owner === c));
  const mustChoose = game.pending?.t === 'battleCard' && game.pending.clan === viewer;

  return (
    <div data-ui className="pointer-events-auto absolute left-1/2 top-2 z-20 -translate-x-1/2 rounded-xl border border-red-700/60 bg-black/85 p-3 shadow-2xl backdrop-blur">
      <div className="mb-2 flex items-center justify-between gap-6">
        <div className="font-display text-base font-bold text-red-300">⚔ {tr(lang, 'battle.title', { place: placeLabel(lang, b.place) })}</div>
        <div className="text-[11px] text-white/50">{b.revealed ? tr(lang, 'battle.revealed') : b.stage === 'call' ? '…' : tr(lang, 'battle.blind')}</div>
      </div>
      <div className="flex gap-4">
        {present.map((c) => {
          const cards = b.played[c];
          const units = clanStrengthIn(game, c, b.place);
          const showCards = b.revealed && cards && cards.length > 0;
          return (
            <div key={c} className="flex flex-col items-center gap-1">
              <ClanHeader clan={c} pillager={c === b.pillager} />
              <div className="text-[11px] text-white/70">
                {tr(lang, 'battle.units')}: <b>{units}</b>
                {b.revealed && (
                  <>
                    {' '}
                    + {tr(lang, 'battle.card')}: <b>{playedStrength(game, b, c)}</b>
                  </>
                )}
              </div>
              {showCards ? (
                <div className="flex">{cards!.map((card) => <CardView key={card.uid} defId={card.defId} size="xs" />)}</div>
              ) : cards !== undefined && cards.length > 0 ? (
                <CardBack size="xs" />
              ) : c === viewer && mustChoose ? (
                <BlindSlot droppable />
              ) : cards !== undefined ? (
                <div className="grid h-[100px] w-[74px] place-items-center rounded-lg border border-white/10 text-[9px] text-white/35">{tr(lang, 'battle.noCard')}</div>
              ) : (
                <BlindSlot droppable={false} />
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

function FlipCard({ defId, delay }: { defId: string; delay: number }) {
  return (
    <div className="relative h-[100px] w-[74px]" style={{ perspective: 600 }}>
      <motion.div
        className="absolute inset-0"
        style={{ transformStyle: 'preserve-3d' }}
        initial={{ rotateY: 180 }}
        animate={{ rotateY: 0 }}
        transition={{ delay, duration: 0.55 }}
      >
        <div className="absolute inset-0" style={{ backfaceVisibility: 'hidden' }}>
          <CardView defId={defId} size="xs" />
        </div>
        <div className="absolute inset-0" style={{ backfaceVisibility: 'hidden', transform: 'rotateY(180deg)' }}>
          <CardBack size="xs" />
        </div>
      </motion.div>
    </div>
  );
}

/** Post-battle report: synchronized flip, STR breakdown, Valhalla flare and winner banner. */
export function BattleReportModal() {
  const report = useStore((s) => s.report);
  const lang = useStore((s) => s.lang);
  const speed = useStore((s) => s.speed);
  const dismiss = useStore((s) => s.dismissReport);
  const [stage, setStage] = useState(0);

  useEffect(() => {
    if (!report) return;
    setStage(0);
    sfx('flip');
    const t1 = setTimeout(() => setStage(1), 1100);
    const t2 = setTimeout(() => {
      setStage(2);
      sfx(report.winner ? 'win' : 'lose');
    }, 1900);
    const t3 = setTimeout(dismiss, Math.max(3600, speed * 4));
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [report, dismiss, speed]);

  if (!report) return null;
  const winner = report.winner;

  return (
    <div data-ui className="absolute inset-0 z-30 grid place-items-center bg-black/55 backdrop-blur-[2px]" onClick={dismiss}>
      <motion.div
        initial={{ scale: 0.9, opacity: 0 }}
        animate={{ scale: 1, opacity: 1 }}
        className="rounded-2xl border border-red-700/60 bg-panel/95 p-5 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="font-display text-lg font-bold text-red-300">⚔ {tr(lang, 'battle.title', { place: placeLabel(lang, report.place) })}</div>
        {report.noContest ? (
          <div className="mt-3 text-sm text-white/80">{tr(lang, 'battle.noContest')} — {clanName(lang, report.pillager)}</div>
        ) : (
          <div className="mt-3 flex gap-5">
            {report.participants.map((c) => {
              const st = report.strength[c];
              const isWinner = winner === c;
              return (
                <div key={c} className={`flex flex-col items-center gap-1.5 rounded-xl p-2 ${stage >= 2 && isWinner ? 'bg-gold/15 ring-2 ring-gold' : ''}`}>
                  <ClanHeader clan={c} pillager={c === report.pillager} />
                  <div className="flex min-h-[100px] gap-1">
                    {(report.played[c] ?? []).length === 0 ? (
                      <div className="grid h-[100px] w-[74px] place-items-center rounded-lg border border-white/10 text-[9px] text-white/35">{tr(lang, 'battle.noCard')}</div>
                    ) : (
                      (report.played[c] ?? []).map((d, i) => <FlipCard key={i} defId={d} delay={0.3 + i * 0.1} />)
                    )}
                  </div>
                  <motion.div initial={{ opacity: 0 }} animate={{ opacity: stage >= 1 ? 1 : 0 }} className="text-center text-xs text-white/80">
                    {tr(lang, 'battle.units')} {st?.units ?? 0} + {tr(lang, 'battle.card')} {st?.card ?? 0}
                    <div className="text-xl font-bold text-gold">{st?.total ?? 0}</div>
                  </motion.div>
                  {stage >= 2 && isWinner && (
                    <motion.div initial={{ y: 8, scale: 0.6, opacity: 0 }} animate={{ y: 0, scale: 1, opacity: 1 }} transition={{ type: 'spring', stiffness: 300 }} className="text-sm font-bold text-gold">
                      ★ {tr(lang, 'battle.winner', { clan: clanName(lang, c) })}
                    </motion.div>
                  )}
                </div>
              );
            })}
          </div>
        )}
        {stage >= 2 && (
          <div className="relative mt-3 text-center text-sm">
            {!winner && !report.noContest && <div className="font-bold text-white/80">{tr(lang, 'battle.tie')}</div>}
            <div className={report.pillageSuccess ? 'text-emerald-300' : 'text-red-300'}>
              {report.pillageSuccess ? tr(lang, 'battle.pillageOk') : tr(lang, 'battle.pillageFail')}
            </div>
            {report.destroyed.length > 0 && (
              <div className="relative text-white/70">
                {tr(lang, 'battle.destroyed', { n: report.destroyed.length })}
                {report.destroyed.slice(0, 6).map((id, i) => (
                  <span key={id} className="flare pointer-events-none absolute left-1/2 top-0 text-xl" style={{ marginLeft: (i - 2.5) * 22, animationDelay: `${i * 0.08}s` }}>
                    ☠
                  </span>
                ))}
              </div>
            )}
          </div>
        )}
        <div className="mt-3 text-right">
          <button className="rounded-lg border border-white/25 px-3 py-1 text-sm hover:bg-white/10" onClick={dismiss}>
            {tr(lang, 'battle.continue')}
          </button>
        </div>
      </motion.div>
    </div>
  );
}

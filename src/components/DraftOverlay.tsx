import { useDraggable, useDroppable } from '@dnd-kit/core';
import { legendaryBonus, STAT_TRACKS } from '../data/clans';
import type { CardInstance, StatId } from '../engine/types';
import { tr } from '../i18n';
import { useStore, useViewer, needsCurtain } from '../store/gameStore';
import { useUI } from '../store/uiStore';
import { CLANS } from '../data/clans';
import { clanName } from '../i18n';
import { CardView } from './CardView';

function PackCard({ card, onPick }: { card: CardInstance; onPick: () => void }) {
  const lang = useStore((s) => s.lang);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: `pack:${card.uid}`, data: { type: 'card', uid: card.uid } });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      onClick={() => useUI.getState().openPreview({ defId: card.defId, actions: [{ label: tr(lang, 'card.take'), primary: true, run: onPick }] })}
      className={`cursor-grab touch-none transition hover:-translate-y-2 ${isDragging ? 'opacity-30' : ''}`}
    >
      <CardView defId={card.defId} size="md" preview={false} />
    </div>
  );
}

/** Gods' Gifts: pick one card per round by dragging it into the Kept slot (or click it, then "Take this card"). */
export function DraftOverlay() {
  const game = useStore((s) => s.game)!;
  const lang = useStore((s) => s.lang);
  const act = useStore((s) => s.act);
  const viewer = useViewer();
  const { setNodeRef, isOver } = useDroppable({ id: 'kept' });
  const pend = game.pending;
  if (game.phase !== 'gods' || !game.draft || !pend || pend.t !== 'draft' || pend.clan !== viewer || !viewer) return null;
  const pack = game.draft.packs[viewer];
  const hand = game.players[viewer].hand;

  return (
    <div data-ui className="absolute inset-0 z-30 flex overflow-y-auto bg-black/80 p-4 backdrop-blur-sm">
      <div className="m-auto flex flex-col items-center gap-3">
      <div className="text-center">
        <div className="font-display text-2xl font-bold text-gold">{tr(lang, 'phase.gods')} · {tr(lang, 'top.age', { n: game.age })}</div>
        <div className="text-sm text-white/80">{tr(lang, 'prompt.draft', { n: pack.length, round: game.draft.round + 1 })}</div>
        <div className="text-xs text-white/50">{tr(lang, 'prompt.draftHint')}</div>
      </div>
      <div className="flex flex-wrap items-end justify-center gap-3">
        {pack.map((c) => (
          <PackCard key={c.uid} card={c} onPick={() => act({ type: 'DRAFT_PICK', clan: viewer, uid: c.uid })} />
        ))}
      </div>
      <div
        ref={setNodeRef}
        className={`grid h-[84px] w-[260px] place-items-center rounded-xl border-2 border-dashed text-sm font-bold uppercase transition ${
          isOver ? 'gold-ring border-gold bg-gold/20 text-gold' : 'border-gold/50 text-gold/70'
        }`}
      >
        ⬇ {tr(lang, 'prompt.kept')}
      </div>
      <div className="flex items-center gap-1">
        <span className="mr-2 text-xs uppercase text-white/50">{tr(lang, 'prompt.yourHand')}</span>
        {hand.map((c) => (
          <CardView key={c.uid} defId={c.defId} size="xs" />
        ))}
      </div>
      </div>
    </div>
  );
}

const STAT_NAMES: StatId[] = ['rage', 'axes', 'horns'];

export function StatChoiceModal() {
  const game = useStore((s) => s.game)!;
  const lang = useStore((s) => s.lang);
  const act = useStore((s) => s.act);
  const viewer = useViewer();
  const pend = game.pending;
  if (!pend || pend.t !== 'statChoice' || pend.clan !== viewer || !viewer) return null;
  const p = game.players[viewer];

  return (
    <div data-ui className="absolute inset-0 z-40 grid place-items-center bg-black/65">
      <div className="w-[420px] rounded-2xl border border-gold/50 bg-panel p-5 shadow-2xl">
        <div className="font-display text-lg font-bold text-gold">{tr(lang, 'prompt.statChoice', { reason: tr(lang, `reason.${pend.reason}`) })}</div>
        <div className="mt-4 grid gap-2">
          {STAT_NAMES.map((st) => {
            const ok = pend.options.includes(st);
            const idx = p.steps[st];
            const next = Math.min(5, idx + 1);
            const bonusNow = legendaryBonus(idx);
            const bonusNext = legendaryBonus(next);
            return (
              <button
                key={st}
                disabled={!ok}
                onClick={() => act({ type: 'STAT_CHOICE', clan: viewer, stat: st })}
                className="flex items-center gap-3 rounded-xl border border-white/20 px-4 py-3 text-left transition hover:border-gold hover:bg-gold/10 disabled:opacity-30"
              >
                <div className="flex-1">
                  <div className="font-bold">{tr(lang, `stat.${st}`)}</div>
                  <div className="text-xs text-white/60">
                    {STAT_TRACKS[st][idx]} → {STAT_TRACKS[st][next]} · {idx + 1}/6 → {next + 1}/6
                  </div>
                </div>
                {bonusNext > bonusNow && <div className="rounded bg-gold px-2 py-0.5 text-xs font-bold text-black">+{bonusNext - bonusNow} ★</div>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

/** Hot-seat privacy curtain: hides hands until the next human takes the device. */
export function PrivacyCurtain() {
  const game = useStore((s) => s.game);
  const lang = useStore((s) => s.lang);
  const unlocked = useStore((s) => s.unlocked);
  const unlock = useStore((s) => s.unlock);
  const online = useStore((s) => s.online);
  const clan = online ? null : needsCurtain(game, unlocked);
  if (!clan) return null;
  return (
    <button
      data-ui
      onClick={() => unlock(clan)}
      className="fixed inset-0 z-[100] grid place-items-center bg-[radial-gradient(circle,#141a25,#05070a)] text-center"
    >
      <div>
        <div className="mx-auto mb-5 h-20 w-20 rounded-full border-4" style={{ background: CLANS[clan].color, borderColor: CLANS[clan].dark }} />
        <div className="font-display text-3xl font-bold" style={{ color: CLANS[clan].color }}>
          {tr(lang, 'curtain.pass', { clan: clanName(lang, clan) })}
        </div>
        <div className="mt-3 animate-pulse text-lg text-white/70">{tr(lang, 'curtain.click')}</div>
      </div>
    </button>
  );
}

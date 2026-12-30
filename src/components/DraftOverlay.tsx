import { useDraggable, useDroppable } from '@dnd-kit/core';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { CLANS } from '../data/clans';
import type { CardInstance, ClanId, DraftState } from '../engine/types';
import { clanName, tr } from '../i18n';
import { useStore, useViewer } from '../store/gameStore';
import { useUI } from '../store/uiStore';
import type { CardSize } from './CardView';
import { CardView } from './CardView';

type Snap = 'peek' | 'half' | 'full';

/** Initial strip height before the header is measured; the handle bar is `HANDLE` tall. */
const PEEK = 124;
const HANDLE = 28;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

function PackCard({
  card,
  size,
  chosen,
  locked,
  onPick,
}: {
  card: CardInstance;
  size: CardSize;
  chosen: boolean;
  locked: boolean;
  onPick: () => void;
}) {
  const lang = useStore((s) => s.lang);
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `pack:${card.uid}`,
    data: { type: 'card', uid: card.uid },
    disabled: locked,
  });
  const actions = locked ? [] : [{ label: tr(lang, 'card.choose'), primary: true, run: onPick }];
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      onClick={() => useUI.getState().openPreview({ defId: card.defId, actions })}
      className={`relative shrink-0 touch-none transition ${locked ? 'cursor-pointer' : 'cursor-grab hover:-translate-y-1'} ${isDragging ? 'opacity-30' : ''}`}
    >
      <CardView defId={card.defId} size={size} preview={false} glow={chosen} dimmed={locked && !chosen} />
      {chosen && (
        <div className="absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-gold px-2 py-0.5 text-[10px] font-bold text-black">
          ✔ {tr(lang, 'draft.yourPick')}
        </div>
      )}
    </div>
  );
}

function ReadyChips({ d, seats }: { d: DraftState; seats: ClanId[] }) {
  const lang = useStore((s) => s.lang);
  const game = useStore((s) => s.game)!;
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
      {seats.map((c) => {
        const isReady = d.ready.includes(c);
        return (
          <span
            key={c}
            className={`flex items-center gap-1 rounded-full border px-2 py-0.5 ${isReady ? 'border-emerald-400/60 bg-emerald-900/40 text-emerald-200' : 'border-white/15 bg-black/40 text-white/60'}`}
          >
            <span className="h-2 w-2 rounded-full" style={{ background: CLANS[c].color }} />
            {clanName(lang, c)}
            {game.players[c].control === 'ai' ? ' 🤖' : ''} {isReady ? '✔' : '…'}
          </span>
        );
      })}
      <span className={`rounded-full px-2 py-0.5 font-bold ${game.config.includeExpansions ? 'bg-fuchsia-900/70 text-fuchsia-200' : 'bg-black/40 text-white/50'}`}>
        {tr(lang, game.config.includeExpansions ? 'draft.expOn' : 'draft.expOff')}
      </span>
    </div>
  );
}

/**
 * Gods' Gifts bottom sheet. The map stays the main screen; drag the handle (or tap it) to slide the sheet between a
 * thin strip, half height and tall. Everyone picks at the same time and presses Ready; the packs pass left once all
 * seats are ready.
 */
function DraftSheet({ viewer }: { viewer: ClanId }) {
  const game = useStore((s) => s.game)!;
  const lang = useStore((s) => s.lang);
  const act = useStore((s) => s.act);
  const setSheetHeight = useUI((s) => s.setSheetHeight);
  const d = game.draft!;
  const { setNodeRef, isOver } = useDroppable({ id: 'kept' });

  const areaRef = useRef<HTMLDivElement>(null);
  const headerRef = useRef<HTMLDivElement>(null);
  const [areaH, setAreaH] = useState(520);
  const [peek, setPeek] = useState(PEEK);
  const [snap, setSnap] = useState<Snap>('half');
  const [dragH, setDragH] = useState<number | null>(null);
  const gesture = useRef<{ startY: number; startH: number; moved: boolean } | null>(null);

  const ready = d.ready.includes(viewer);
  const pack = d.packs[viewer];
  const hand = game.players[viewer].hand;
  const chosenUid = d.chosen[viewer];
  const waitingFor = game.seats.filter((c) => !d.ready.includes(c)).length;

  useLayoutEffect(() => {
    const el = areaRef.current?.parentElement;
    if (!el) return;
    const measure = () => setAreaH(el.clientHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // The collapsed strip is exactly as tall as the handle plus the header, however much that header wraps.
  useLayoutEffect(() => {
    const el = headerRef.current;
    if (!el) return;
    const measure = () => setPeek(HANDLE + el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // A new round opens the sheet; pressing Ready tucks it away so the map is fully visible while waiting.
  useEffect(() => setSnap('half'), [d.round]);
  useEffect(() => setSnap(ready ? 'peek' : 'half'), [ready]);

  // Never taller than the map area, however small the window is.
  const cap = Math.max(areaH, 0);
  const peekH = Math.min(peek, cap);
  const heights: Record<Snap, number> = {
    peek: peekH,
    half: clamp(areaH * 0.5, Math.min(peek + 170, cap), Math.max(Math.min(peek + 170, cap), areaH * 0.72)),
    full: Math.min(cap, Math.max(peek + 240, areaH * 0.92)),
  };
  const height = dragH ?? heights[snap];

  useEffect(() => {
    setSheetHeight(height);
  }, [height, setSheetHeight]);
  useEffect(() => () => setSheetHeight(0), [setSheetHeight]);

  const onHandleDown = (e: React.PointerEvent) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    gesture.current = { startY: e.clientY, startH: height, moved: false };
  };
  const onHandleMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    const dy = g.startY - e.clientY;
    if (Math.abs(dy) > 4) g.moved = true;
    if (g.moved) setDragH(clamp(g.startH + dy, peekH, heights.full));
  };
  const onHandleUp = () => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    if (!g.moved) {
      setSnap(snap === 'peek' ? 'half' : snap === 'half' ? 'full' : 'peek');
    } else {
      const h = dragH ?? height;
      const nearest = (Object.keys(heights) as Snap[]).sort((a, b) => Math.abs(heights[a] - h) - Math.abs(heights[b] - h))[0];
      setSnap(nearest);
    }
    setDragH(null);
  };

  const open = height > peekH + 40;
  const full = height > heights.half + (heights.full - heights.half) / 2;
  const cardSize: CardSize = full ? 'md' : 'sm';

  return (
    <div ref={areaRef} className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex justify-center px-2">
      <div
        data-ui
        className={`pointer-events-auto flex w-full max-w-[1400px] flex-col overflow-hidden rounded-t-2xl border border-b-0 border-gold/40 bg-[#0d121a]/95 shadow-[0_-12px_32px_rgba(0,0,0,0.55)] backdrop-blur ${dragH === null ? 'transition-[height] duration-200' : ''}`}
        style={{ height }}
      >
        <div
          role="button"
          aria-label="Resize"
          tabIndex={0}
          onPointerDown={onHandleDown}
          onPointerMove={onHandleMove}
          onPointerUp={onHandleUp}
          onPointerCancel={onHandleUp}
          className="grid h-7 shrink-0 cursor-grab touch-none place-items-center active:cursor-grabbing"
        >
          <span className="h-1.5 w-14 rounded-full bg-white/30" />
        </div>

        <div ref={headerRef} className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 px-3 pb-2">
          <div className="min-w-[140px] flex-1">
            <div className="font-display text-base font-bold leading-tight text-gold">
              {tr(lang, 'phase.gods')} · {tr(lang, 'top.age', { n: game.age })}
            </div>
            <div className="text-[11px] text-white/60">{tr(lang, 'prompt.draft', { n: pack.length, round: d.round + 1 })}</div>
          </div>
          <div
            ref={setNodeRef}
            className={`grid h-12 min-w-[120px] place-items-center rounded-lg border-2 border-dashed px-3 text-xs font-bold uppercase transition ${
              isOver && !ready ? 'gold-ring border-gold bg-gold/20 text-gold' : chosenUid ? 'border-emerald-400/60 text-emerald-200' : 'border-gold/50 text-gold/70'
            }`}
          >
            {chosenUid ? <span className="normal-case">✔ {tr(lang, 'draft.yourPick')}</span> : <span>⬇ {tr(lang, 'prompt.kept')}</span>}
          </div>
          {ready ? (
            <button className="rounded-lg border border-white/30 px-3 py-2 text-sm font-bold text-white hover:bg-white/10" onClick={() => act({ type: 'DRAFT_UNREADY', clan: viewer })}>
              ↶ {tr(lang, 'draft.change')}
            </button>
          ) : (
            <button
              disabled={!chosenUid}
              title={chosenUid ? undefined : tr(lang, 'draft.pickFirst')}
              className="rounded-lg bg-gold px-4 py-2 text-sm font-bold text-black hover:brightness-110 disabled:opacity-40"
              onClick={() => act({ type: 'DRAFT_READY', clan: viewer })}
            >
              ✔ {tr(lang, 'draft.ready')}
            </button>
          )}
          <div className="order-last w-full">
            <ReadyChips d={d} seats={game.seats} />
          </div>
        </div>

        {open && (
          <div className="scroll-thin min-h-0 flex-1 overflow-y-auto border-t border-white/10 px-3 pb-3 pt-3">
            <div className="mb-2 text-center text-[11px] text-white/50">{tr(lang, 'prompt.draftHint')}</div>
            <div className={full ? 'flex flex-wrap items-end justify-center gap-3 pt-2' : 'scroll-thin flex items-end gap-2 overflow-x-auto px-1 pb-2 pt-3'}>
              {pack.map((c) => (
                <PackCard
                  key={c.uid}
                  card={c}
                  size={cardSize}
                  chosen={c.uid === chosenUid}
                  locked={ready}
                  onPick={() => act({ type: 'DRAFT_PICK', clan: viewer, uid: c.uid })}
                />
              ))}
            </div>
            {ready && (
              <div className="mt-2 animate-pulse text-center text-sm text-white/70">
                {tr(lang, 'draft.waiting')} ({waitingFor})
              </div>
            )}
            {full && (
              <div className="mt-3 flex flex-wrap items-center justify-center gap-1">
                <span className="mr-2 text-xs uppercase text-white/50">{tr(lang, 'prompt.yourHand')}</span>
                {hand.map((c) => (
                  <CardView key={c.uid} defId={c.defId} size="xs" />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function DraftOverlay() {
  const game = useStore((s) => s.game)!;
  const viewer = useViewer();
  if (game.phase !== 'gods' || !game.draft || !viewer) return null;
  return <DraftSheet viewer={viewer} />;
}

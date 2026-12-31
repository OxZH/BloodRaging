import { useEffect, useMemo, useRef, useState } from 'react';
import { CLANS } from '../data/clans';
import { FJORDS, FJORD_IDS, PROVINCES, ALL_PROVINCES, isFjord, supportingFjord } from '../data/map';
import { clanStrengthIn, figuresAt, figuresInProvinceArea, isDestroyed, isShipLike, marchableFigures } from '../engine/selectors';
import type { PlaceId, ProvinceId } from '../engine/types';
import { clanName, placeLabel, tr } from '../i18n';
import { useStore, useViewer } from '../store/gameStore';
import { useUI } from '../store/uiStore';
import { BOARD, anchorsOf, boardApi, nearestPlace, placeCenter, placedFigures, tokenPosition, ALL_PLACES } from '../ui/geometry';
import { cancelMarchTarget, confirmMarch, marchError, stageMarch, stagedMarchTo } from '../ui/marchFlow';
import { adjustMarchGroup, invadeTargets, marchTargets } from '../ui/queries';
import type { DropMap } from '../ui/queries';
import { AgeTrack } from './AgeTrack';
import { FjordLabel, ProvinceOverlay, ProvincePanel, rewardText } from './ProvinceOverlay';
import { FigureDisc, UnitToken } from './UnitToken';

interface View {
  x: number;
  y: number;
  k: number;
}

export function BoardCanvas() {
  const game = useStore((s) => s.game)!;
  const lang = useStore((s) => s.lang);
  const selection = useStore((s) => s.selection);
  const select = useStore((s) => s.select);
  const act = useStore((s) => s.act);
  const viewer = useViewer();
  const { drag, hoverPlace, inspect, focusPlace, focusTick, selectMode, sheetHeight, marchTarget } = useUI();
  const ui = useUI;

  const wrapRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 0, y: 0, k: 1 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const fitK = useRef(1);
  const [imgOk, setImgOk] = useState(true);
  const [box, setBox] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const gesture = useRef<{ mode: 'pan' | 'box' | null; sx: number; sy: number; vx: number; vy: number; moved: boolean }>({
    mode: null,
    sx: 0,
    sy: 0,
    vx: 0,
    vy: 0,
    moved: false,
  });

  const pend = game.pending;
  const acting = !!pend && pend.clan === viewer && game.players[pend.clan].control === 'human';
  const myTurnAction = acting && pend!.t === 'action';

  const fit = () => {
    const el = wrapRef.current;
    if (!el) return;
    const w = el.clientWidth;
    const h = el.clientHeight;
    const k = (Math.min(w, h) / BOARD) * 0.98;
    fitK.current = k;
    setView({ k, x: (w - BOARD * k) / 2, y: (h - BOARD * k) / 2 });
  };

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    fit();
    const ro = new ResizeObserver(() => fit());
    ro.observe(el);
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const v = viewRef.current;
      const k = Math.min(fitK.current * 4, Math.max(fitK.current * 0.7, v.k * (e.deltaY < 0 ? 1.12 : 1 / 1.12)));
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;
      const bx = (px - v.x) / v.k;
      const by = (py - v.y) / v.k;
      setView({ k, x: px - bx * k, y: py - by * k });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    boardApi.toBoard = (cx, cy) => {
      const r = el.getBoundingClientRect();
      const v = viewRef.current;
      return { x: (cx - r.left - v.x) / v.k, y: (cy - r.top - v.y) / v.k };
    };
    boardApi.contains = (cx, cy) => {
      const r = el.getBoundingClientRect();
      return cx >= r.left && cx <= r.right && cy >= r.top && cy <= r.bottom;
    };
    return () => {
      ro.disconnect();
      el.removeEventListener('wheel', onWheel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Camera focus requests (Focus Active Province button / battle start).
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || focusTick === 0) return;
    if (!focusPlace) return fit();
    const c = placeCenter(focusPlace);
    const k = fitK.current * 1.9;
    setView({ k, x: el.clientWidth / 2 - c.x * k, y: el.clientHeight / 2 - c.y * k });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTick]);

  const figures = useMemo(() => placedFigures(game), [game]);

  // A staged march is void once the selection moves elsewhere or the game state changes.
  const selFrom = selection.kind === 'figures' ? selection.from : null;
  useEffect(() => {
    const t = ui.getState().marchTarget;
    if (t && t.from !== selFrom) ui.getState().setMarchTarget(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selFrom, game.actionSeq]);

  // Enter confirms and Escape cancels a staged march.
  const hasStagedMarch = myTurnAction && !!stagedMarchTo(selection, marchTarget);
  useEffect(() => {
    if (!hasStagedMarch || !viewer) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable)) return;
      if (e.key === 'Enter') {
        e.preventDefault();
        confirmMarch(viewer);
      } else if (e.key === 'Escape') {
        cancelMarchTarget();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [hasStagedMarch, viewer]);

  // Legal drop targets for whatever is being dragged / selected / prompted.
  const targets: DropMap | null = useMemo(() => {
    if (!acting || !pend || !viewer) return null;
    if (pend.t === 'freeInvade') return invadeTargets(game, viewer, pend.figureId, true);
    if (pend.t === 'moveLeader') {
      const m: DropMap = {};
      for (const p of pend.options) m[p] = { ok: true, reason: null };
      return m;
    }
    if (pend.t !== 'action') return null;
    if (drag?.type === 'reserve') return invadeTargets(game, viewer, drag.figureId, false);
    if (drag?.type === 'stack') return marchTargets(game, viewer, drag.from, drag.ids);
    if (selection.kind === 'figures') {
      return selection.from === 'reserve'
        ? invadeTargets(game, viewer, selection.ids[0], false)
        : marchTargets(game, viewer, selection.from, selection.ids);
    }
    return null;
  }, [game, acting, pend, viewer, drag, selection]);

  const toBoardPt = (cx: number, cy: number) => boardApi.toBoard(cx, cy);

  const clickPlace = (place: PlaceId) => {
    if (acting && viewer && pend) {
      if (pend.t === 'moveLeader' && !isFjord(place) && pend.options.includes(place as ProvinceId)) {
        act({ type: 'MOVE_LEADER', clan: viewer, place: place as ProvinceId });
        return;
      }
      if (pend.t === 'freeInvade') {
        act({ type: 'FREE_INVADE', clan: viewer, place });
        return;
      }
      if (pend.t === 'action' && selection.kind === 'figures') {
        if (selection.from === 'reserve') act({ type: 'INVADE', clan: viewer, figureId: selection.ids[0], place });
        else if (!isFjord(place) && place !== selection.from) {
          stageMarch(viewer, selection.from as ProvinceId, selection.ids, place as ProvinceId);
        }
        return;
      }
    }
    if (!isFjord(place)) ui.getState().setInspect(place);
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('[data-token],[data-ui]')) return;
    const g = gesture.current;
    g.sx = e.clientX;
    g.sy = e.clientY;
    g.vx = view.x;
    g.vy = view.y;
    g.moved = false;
    g.mode = selectMode || e.shiftKey ? 'box' : 'pan';
    wrapRef.current?.setPointerCapture(e.pointerId);
    if (g.mode === 'box') {
      const p = toBoardPt(e.clientX, e.clientY);
      if (p) setBox({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const g = gesture.current;
    if (g.mode === 'pan') {
      const dx = e.clientX - g.sx;
      const dy = e.clientY - g.sy;
      if (Math.abs(dx) + Math.abs(dy) > 4) g.moved = true;
      if (g.moved) setView({ ...viewRef.current, x: g.vx + dx, y: g.vy + dy });
    } else if (g.mode === 'box') {
      const p = toBoardPt(e.clientX, e.clientY);
      if (p) setBox((b) => (b ? { ...b, x1: p.x, y1: p.y } : b));
      g.moved = true;
    } else if (!drag) {
      const p = toBoardPt(e.clientX, e.clientY);
      ui.getState().setHover(p ? nearestPlace(p, ALL_PLACES, 70) : null);
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const g = gesture.current;
    const mode = g.mode;
    g.mode = null;
    if (mode === 'box' && box && viewer && myTurnAction) {
      const x0 = Math.min(box.x0, box.x1);
      const x1 = Math.max(box.x0, box.x1);
      const y0 = Math.min(box.y0, box.y1);
      const y1 = Math.max(box.y0, box.y1);
      const byProv: Record<string, string[]> = {};
      for (const { figure, place, pos } of figures) {
        if (figure.owner !== viewer || isFjord(place) || isShipLike(figure)) continue;
        if (pos.x >= x0 && pos.x <= x1 && pos.y >= y0 && pos.y <= y1) (byProv[place] ??= []).push(figure.id);
      }
      const best = Object.entries(byProv).sort((a, b) => b[1].length - a[1].length)[0];
      select(best ? { kind: 'figures', from: best[0], ids: best[1] } : { kind: 'none' });
    }
    setBox(null);
    if (mode === 'pan' && !g.moved) {
      const p = toBoardPt(e.clientX, e.clientY);
      const place = p ? nearestPlace(p, targets ? ALL_PLACES : ALL_PROVINCES, targets ? 90 : 60) : null;
      if (place) clickPlace(place);
      else {
        ui.getState().setInspect(null);
        if (selection.kind === 'figures' && selection.from !== 'reserve') select({ kind: 'none' });
      }
    }
  };

  const hovering: PlaceId | null = drag ? hoverPlace : hoverPlace;
  const circle = (pt: { x: number; y: number }, r: number, key: string, ok: boolean, strong: boolean) => (
    <circle
      key={key}
      cx={pt.x}
      cy={pt.y}
      r={r}
      fill={ok ? `rgba(226,185,77,${strong ? 0.5 : 0.28})` : 'rgba(20,10,10,0.5)'}
      stroke={ok ? '#e2b94d' : 'rgba(255,255,255,0.1)'}
      strokeWidth={ok ? 2.5 : 1}
      strokeDasharray={ok ? undefined : '3 4'}
    />
  );

  const selectedIds = selection.kind === 'figures' ? new Set(selection.ids) : new Set<string>();
  const sourcePlace = pend && 'place' in pend ? (pend.place as PlaceId) : game.battle?.place;
  const marchTo = myTurnAction ? stagedMarchTo(selection, marchTarget) : null;
  const marchFrom = marchTo && selection.kind === 'figures' ? (selection.from as ProvinceId) : null;
  const marchErr = marchTo && marchFrom && viewer && selection.kind === 'figures' ? marchError(game, viewer, marchFrom, selection.ids, marchTo) : null;
  const ghostSpots =
    marchTo && selection.kind === 'figures'
      ? selection.ids.map((id, i) => ({ figure: game.figures[id], pos: tokenPosition(marchTo, figuresAt(game, marchTo).length + i) }))
      : [];

  return (
    <div className="relative h-full w-full overflow-hidden rounded-xl border border-edge bg-[#0a0d12]">
      <div
        ref={wrapRef}
        className={`absolute inset-0 touch-none ${selectMode ? 'cursor-crosshair' : 'cursor-grab active:cursor-grabbing'}`}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerLeave={() => !drag && ui.getState().setHover(null)}
      >
        <div
          className="absolute left-0 top-0 origin-top-left"
          style={{ width: BOARD, height: BOARD, transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}
        >
          {imgOk ? (
            <img
              src="/board.jpg"
              alt="Blood Rage board"
              draggable={false}
              className="pointer-events-none absolute inset-0 h-full w-full select-none"
              onError={() => setImgOk(false)}
            />
          ) : (
            <div className="absolute inset-0 grid place-items-center bg-[radial-gradient(circle,#26331f,#10150f)] text-center text-xs text-white/40">
              Place your board image at public/board.jpg
            </div>
          )}

          <svg viewBox={`0 0 ${BOARD} ${BOARD}`} className="pointer-events-none absolute inset-0 h-full w-full">
            {ALL_PROVINCES.filter((p) => isDestroyed(game, p)).flatMap((p) =>
              anchorsOf(p).map((a, i) => <circle key={`d-${p}-${i}`} cx={a.x} cy={a.y} r={52} fill="rgba(0,0,0,0.72)" />),
            )}
            {FJORD_IDS.filter((f) => FJORDS[f].supports.every((s) => isDestroyed(game, s))).flatMap((f) =>
              anchorsOf(f).map((a, i) => <circle key={`df-${f}-${i}`} cx={a.x} cy={a.y} r={40} fill="rgba(0,0,0,0.72)" />),
            )}
            {game.doom && !isDestroyed(game, game.doom) &&
              [
                ...anchorsOf(game.doom).map((a) => ({ a, r: 46 })),
                ...(supportingFjord(game.doom) ? anchorsOf(supportingFjord(game.doom)!).map((a) => ({ a, r: 34 })) : []),
              ].map(({ a, r }, i) => (
                <circle key={`doom-${i}`} cx={a.x} cy={a.y} r={r} fill="rgba(220,38,38,0.2)" stroke="rgba(248,113,113,0.35)" strokeWidth={1.5} />
              ))}
            {sourcePlace && !isFjord(sourcePlace) && (
              <circle cx={placeCenter(sourcePlace).x} cy={placeCenter(sourcePlace).y} r={80} fill="none" stroke="#ff6b4a" strokeWidth={2} strokeDasharray="6 6" />
            )}
            {targets &&
              ALL_PLACES.map((place) => {
                const info = targets[place];
                if (!info) return null;
                const strong = hovering === place;
                const pts = isFjord(place) ? anchorsOf(place).slice(0, 4) : [...PROVINCES[place].villages, ...(PROVINCES[place].slots ?? PROVINCES[place].zone)];
                return <g key={`t-${place}`}>{pts.map((pt, i) => circle(pt, isFjord(place) ? 26 : 32, `${place}-${i}`, info.ok, strong))}</g>;
              })}
            {marchTo && marchFrom && (
              <g>
                <defs>
                  <marker id="march-head" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
                    <path d="M0 0 L10 5 L0 10 z" fill={marchErr ? '#f87171' : '#34d399'} />
                  </marker>
                </defs>
                {anchorsOf(marchTo).map((a, i) => (
                  <circle
                    key={`mt-${i}`}
                    cx={a.x}
                    cy={a.y}
                    r={30}
                    fill={marchErr ? 'rgba(248,113,113,0.18)' : 'rgba(52,211,153,0.22)'}
                    stroke={marchErr ? '#f87171' : '#34d399'}
                    strokeWidth={2}
                  />
                ))}
                <line
                  x1={placeCenter(marchFrom).x}
                  y1={placeCenter(marchFrom).y}
                  x2={placeCenter(marchTo).x}
                  y2={placeCenter(marchTo).y}
                  stroke={marchErr ? '#f87171' : '#34d399'}
                  strokeWidth={5}
                  strokeLinecap="round"
                  strokeDasharray="10 8"
                  markerEnd="url(#march-head)"
                  opacity={0.9}
                />
              </g>
            )}
          </svg>

          {ALL_PROVINCES.map((id) => (
            <ProvinceOverlay
              key={id}
              id={id}
              game={game}
              lang={lang}
              drop={targets?.[id]}
              hovered={hovering === id}
              isDoom={game.doom === id}
              onInspect={() => clickPlace(id)}
            />
          ))}
          {FJORD_IDS.map((id) => (
            <FjordLabel key={id} id={id} game={game} lang={lang} drop={targets?.[id]} />
          ))}

          {figures.map(({ figure, place, pos }) => {
            const own = figure.owner === viewer;
            const canMarch = myTurnAction && own && !isFjord(place) && !isShipLike(figure);
            const inGroup = selectedIds.has(figure.id);
            const ids = inGroup && selection.kind === 'figures' && selection.from === place ? selection.ids : [figure.id];
            return (
              <div
                key={figure.id}
                data-token
                className="absolute"
                style={{ left: pos.x - 15, top: pos.y - 15, transition: 'left .35s ease, top .35s ease' }}
                onDoubleClick={() => {
                  // Double-click selects every figure of yours that can march from this province.
                  if (!canMarch || !viewer) return;
                  const all = marchableFigures(game, viewer, place as ProvinceId).map((f) => f.id);
                  select({ kind: 'figures', from: place, ids: all });
                }}
              >
                <UnitToken
                  figure={figure}
                  size={30}
                  selected={inGroup}
                  dragId={`board:${figure.id}`}
                  dragData={canMarch ? { type: 'stack', from: place, ids } : undefined}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!canMarch) return clickPlace(place);
                    if (selection.kind === 'figures' && selection.from === place) {
                      const next = inGroup ? selection.ids.filter((i) => i !== figure.id) : [...selection.ids, figure.id];
                      select(next.length ? { kind: 'figures', from: place, ids: next } : { kind: 'none' });
                    } else select({ kind: 'figures', from: place, ids: [figure.id] });
                  }}
                />
              </div>
            );
          })}

          {box && (
            <div
              className="pointer-events-none absolute border border-gold bg-gold/15"
              style={{ left: Math.min(box.x0, box.x1), top: Math.min(box.y0, box.y1), width: Math.abs(box.x1 - box.x0), height: Math.abs(box.y1 - box.y0) }}
            />
          )}

          {ghostSpots.map(({ figure, pos }) => (
            <div key={`ghost-${figure.id}`} className="pointer-events-none absolute opacity-60" style={{ left: pos.x - 15, top: pos.y - 15 }}>
              <FigureDisc figure={figure} size={30} />
            </div>
          ))}

          {hoverPlace && !drag && !isFjord(hoverPlace) && (
            <div
              className="pointer-events-none absolute z-10 w-40 rounded-md border border-white/15 bg-black/85 p-1.5 text-[10px] shadow-xl"
              style={{ left: PROVINCES[hoverPlace].label.x + 36, top: PROVINCES[hoverPlace].label.y - 30 }}
            >
              <div className="mb-1 flex items-center gap-1.5 border-b border-white/10 pb-1">
                <span className="flex-1 text-white/70">
                  {tr(lang, 'board.reward')}:{' '}
                  <b className={game.pillage[hoverPlace as ProvinceId].pillaged ? 'text-white/45' : 'text-gold'}>
                    {rewardText(lang, game.pillage[hoverPlace as ProvinceId].reward)}
                  </b>
                </span>
                {game.pillage[hoverPlace as ProvinceId].pillaged && <span className="text-emerald-300">✔</span>}
              </div>
              {game.seats.map((c) => {
                const n = figuresInProvinceArea(game, hoverPlace as ProvinceId).filter((f) => f.owner === c).length;
                return (
                  <div key={c} className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full" style={{ background: CLANS[c].color }} />
                    <span className="flex-1">{clanName(lang, c)}</span>
                    <span className="text-white/60">
                      {n} · {clanStrengthIn(game, c, hoverPlace as ProvinceId)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      <AgeTrack />
      <div data-ui className="absolute left-2 z-10 flex gap-1.5 transition-[bottom] duration-150" style={{ bottom: 8 + sheetHeight }}>
        <button className="rounded-md border border-edge bg-panel/90 px-2 py-1 text-xs hover:border-gold" onClick={fit} title={tr(lang, 'board.fit')}>
          ⤢ {tr(lang, 'board.fit')}
        </button>
        <button
          className="rounded-md border border-edge bg-panel/90 px-2 py-1 text-xs hover:border-gold"
          onClick={() => ui.getState().focus((game.battle?.place ?? game.lastBattle?.place ?? game.doom ?? null) as PlaceId | null)}
        >
          ◎ {tr(lang, 'board.focus')}
        </button>
        <button
          className={`rounded-md border px-2 py-1 text-xs ${selectMode ? 'border-gold bg-gold/20 text-gold' : 'border-edge bg-panel/90 hover:border-gold'}`}
          onClick={() => ui.getState().setSelectMode(!selectMode)}
        >
          ▭ {tr(lang, 'board.select')}
        </button>
      </div>
      {selectMode && (
        <div data-ui className="absolute left-1/2 top-2 z-10 -translate-x-1/2 rounded bg-black/70 px-2 py-1 text-xs text-gold">
          {tr(lang, 'board.selectOn')}
        </div>
      )}
      {selection.kind === 'figures' && selection.from !== 'reserve' && viewer && (() => {
        const from = selection.from as ProvinceId;
        const pool = marchableFigures(game, viewer, from).map((f) => f.id);
        const set = (ids: string[]) => select(ids.length ? { kind: 'figures', from, ids } : { kind: 'none' });
        const chip = 'rounded border border-white/25 px-2 py-0.5 hover:bg-white/10 disabled:opacity-35 disabled:hover:bg-transparent';
        return (
          <div
            data-ui
            className={`absolute left-1/2 top-2 z-10 flex max-w-[92%] -translate-x-1/2 flex-col items-center gap-1 rounded-lg border bg-black/85 px-3 py-1.5 text-xs shadow-xl ${
              marchTo ? (marchErr ? 'border-red-500/70' : 'border-emerald-400/70') : 'border-gold/60'
            }`}
          >
            <div className="flex flex-wrap items-center justify-center gap-1.5">
              <span className="font-bold text-gold">
                {marchTo
                  ? tr(lang, 'march.to', { from: placeLabel(lang, from), to: placeLabel(lang, marchTo), n: selection.ids.length })
                  : tr(lang, 'march.title', { from: placeLabel(lang, from), n: selection.ids.length, total: pool.length })}
              </span>
              <button className={chip} disabled={selection.ids.length <= 1} title={tr(lang, 'march.less')} onClick={() => set(adjustMarchGroup(pool, selection.ids, 'less'))}>
                −
              </button>
              <button className={chip} disabled={selection.ids.length >= pool.length} title={tr(lang, 'march.more')} onClick={() => set(adjustMarchGroup(pool, selection.ids, 'more'))}>
                +
              </button>
              <button className={chip} disabled={selection.ids.length >= pool.length} onClick={() => set(adjustMarchGroup(pool, selection.ids, 'all'))}>
                {tr(lang, 'march.all', { total: pool.length })}
              </button>
              {marchTo ? (
                <>
                  <button
                    disabled={!!marchErr}
                    className="rounded-md bg-emerald-500 px-3 py-1 text-xs font-bold text-black hover:brightness-110 disabled:opacity-40"
                    onClick={() => confirmMarch(viewer)}
                  >
                    ✔ {tr(lang, 'march.confirm')}
                  </button>
                  <button className={chip} onClick={cancelMarchTarget}>
                    ↶ {tr(lang, 'march.changeDest')}
                  </button>
                </>
              ) : null}
              <button className={chip} onClick={() => select({ kind: 'none' })}>
                {tr(lang, 'prompt.clearSel')}
              </button>
            </div>
            <div className={`text-[10px] ${marchErr ? 'font-bold text-red-300' : 'text-white/55'}`}>
              {marchErr ? tr(lang, `err.${marchErr}`) : tr(lang, marchTo ? 'march.keys' : 'march.help')}
            </div>
          </div>
        );
      })()}
      {inspect && !isFjord(inspect) && (
        <div data-ui>
          <ProvincePanel id={inspect as ProvinceId} onClose={() => ui.getState().setInspect(null)} />
        </div>
      )}
    </div>
  );
}

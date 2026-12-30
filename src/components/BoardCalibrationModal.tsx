import { useRef, useState } from 'react';
import { OUTER_PROVINCES, PROVINCES, FJORDS } from '../data/map';
import type { Pt } from '../data/map';
import {
  applyGeometry,
  clearSavedGeometry,
  currentGeometry,
  defaultGeometry,
  saveGeometry,
} from '../data/mapOverrides';
import type { Geometry } from '../data/mapOverrides';
import type { FjordId, OuterProvinceId } from '../engine/types';
import { tr } from '../i18n';
import { useStore } from '../store/gameStore';
import { useUI } from '../store/uiStore';

type PinRef = { group: 'village'; id: OuterProvinceId; i: number } | { group: 'fjord'; id: FjordId; i: number } | { group: 'ygg'; i: number };

const SIZE = 640;

/** Pin editor for village counts / positions, fjord ship slots and Yggdrasil standing slots. */
export function BoardCalibrationModal() {
  const lang = useStore((s) => s.lang);
  const close = useUI((s) => s.setCalibrating);
  const [g, setG] = useState<Geometry>(() => currentGeometry());
  const [sel, setSel] = useState<OuterProvinceId>('myrkulor');
  const [copied, setCopied] = useState(false);
  const drag = useRef<PinRef | null>(null);
  const boardRef = useRef<HTMLDivElement>(null);

  const move = (p: PinRef, pt: Pt) =>
    setG((cur) => {
      const next = structuredClone(cur);
      if (p.group === 'village') next.villages[p.id][p.i] = pt;
      else if (p.group === 'fjord') next.fjordSlots[p.id][p.i] = pt;
      else next.yggdrasilSlots[p.i] = pt;
      return next;
    });

  const onMove = (e: React.PointerEvent) => {
    if (!drag.current || !boardRef.current) return;
    const r = boardRef.current.getBoundingClientRect();
    move(drag.current, {
      x: Math.round(Math.min(700, Math.max(0, ((e.clientX - r.left) / r.width) * 700))),
      y: Math.round(Math.min(700, Math.max(0, ((e.clientY - r.top) / r.height) * 700))),
    });
  };

  const pin = (key: string, pt: Pt, color: string, ref: PinRef, label?: string) => (
    <div
      key={key}
      onPointerDown={(e) => {
        drag.current = ref;
        if (ref.group === 'village') setSel(ref.id);
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
      }}
      onPointerUp={() => (drag.current = null)}
      className="absolute grid h-5 w-5 -translate-x-1/2 -translate-y-1/2 cursor-grab place-items-center rounded-full border-2 border-black text-[9px] font-bold text-black"
      style={{ left: `${(pt.x / 700) * 100}%`, top: `${(pt.y / 700) * 100}%`, background: color }}
    >
      {label}
    </div>
  );

  const json = JSON.stringify(g, null, 2);
  const add = (id: OuterProvinceId) =>
    setG((cur) => {
      const next = structuredClone(cur);
      const l = PROVINCES[id].label;
      next.villages[id].push({ x: l.x + 10 * next.villages[id].length, y: l.y + 24 });
      return next;
    });
  const remove = (id: OuterProvinceId) =>
    setG((cur) => {
      const next = structuredClone(cur);
      if (next.villages[id].length > 1) next.villages[id].pop();
      return next;
    });

  return (
    <div className="fixed inset-0 z-[90] grid place-items-center bg-black/80 p-4" onPointerMove={onMove}>
      <div className="flex max-h-full w-full max-w-5xl gap-4 overflow-auto rounded-2xl border border-edge bg-panel p-4 shadow-2xl">
        <div ref={boardRef} className="relative shrink-0 select-none" style={{ width: SIZE, height: SIZE }}>
          <img src="/board.jpg" alt="" draggable={false} className="absolute inset-0 h-full w-full" />
          {OUTER_PROVINCES.flatMap((id) => g.villages[id].map((pt, i) => pin(`v-${id}-${i}`, pt, id === sel ? '#e2b94d' : '#c7c7c7', { group: 'village', id, i }, String(i + 1))))}
          {(Object.keys(FJORDS) as FjordId[]).flatMap((id) => g.fjordSlots[id].map((pt, i) => pin(`f-${id}-${i}`, pt, '#7cc4ff', { group: 'fjord', id, i }, '⚓')))}
          {g.yggdrasilSlots.map((pt, i) => pin(`y-${i}`, pt, '#7fe07f', { group: 'ygg', i }, 'Y'))}
        </div>
        <div className="flex min-w-[250px] flex-1 flex-col gap-3 text-sm">
          <div className="font-display text-xl font-bold text-gold">{tr(lang, 'cal.title')}</div>
          <p className="text-xs text-white/60">{tr(lang, 'cal.help')}</p>
          <div className="text-[11px] font-bold uppercase text-white/40">{tr(lang, 'cal.villages')}</div>
          <div className="grid gap-1">
            {OUTER_PROVINCES.map((id) => (
              <div key={id} className={`flex items-center gap-2 rounded px-2 py-1 ${sel === id ? 'bg-gold/15' : ''}`} onClick={() => setSel(id)}>
                <span className="flex-1">{lang === 'zh' ? PROVINCES[id].zh : PROVINCES[id].name}</span>
                <button className="h-6 w-6 rounded border border-edge hover:border-gold" onClick={() => remove(id)}>−</button>
                <span className="w-4 text-center font-bold">{g.villages[id].length}</span>
                <button className="h-6 w-6 rounded border border-edge hover:border-gold" onClick={() => add(id)}>+</button>
              </div>
            ))}
          </div>
          <div className="mt-auto flex flex-wrap gap-2">
            <button
              className="rounded-lg bg-gold px-3 py-1.5 font-bold text-black"
              onClick={() => {
                applyGeometry(g);
                saveGeometry(g);
                close(false);
              }}
            >
              {tr(lang, 'cal.apply')}
            </button>
            <button
              className="rounded-lg border border-edge px-3 py-1.5 hover:border-gold"
              onClick={() => {
                const d = defaultGeometry();
                setG(d);
                applyGeometry(d);
                clearSavedGeometry();
              }}
            >
              {tr(lang, 'cal.reset')}
            </button>
            <button
              className="rounded-lg border border-edge px-3 py-1.5 hover:border-gold"
              onClick={() => {
                void navigator.clipboard?.writeText(json);
                setCopied(true);
                setTimeout(() => setCopied(false), 1400);
              }}
            >
              {copied ? tr(lang, 'cal.copied') : tr(lang, 'cal.copy')}
            </button>
            <button
              className="rounded-lg border border-edge px-3 py-1.5 hover:border-gold"
              onClick={() => {
                const a = document.createElement('a');
                a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
                a.download = 'bloodrage-map-geometry.json';
                a.click();
              }}
            >
              {tr(lang, 'cal.download')}
            </button>
            <button className="rounded-lg border border-edge px-3 py-1.5 hover:border-gold" onClick={() => close(false)}>
              {tr(lang, 'cal.close')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

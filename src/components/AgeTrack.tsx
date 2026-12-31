import { useState } from 'react';
import { placeLabel, tr } from '../i18n';
import { useStore } from '../store/gameStore';
import { ragnarokTrack } from '../ui/ragnarokTrack';

const ROMAN = ['', 'I', 'II', 'III'];

/** Ragnarök Age track: which province each Age dooms (known to everyone from the start) and what has burned already. */
export function AgeTrack() {
  const game = useStore((s) => s.game)!;
  const lang = useStore((s) => s.lang);
  const [open, setOpen] = useState(true);
  const { rows, setup } = ragnarokTrack(game);

  return (
    <div data-ui className="absolute left-2 top-2 z-10 w-[168px] rounded-lg border border-white/15 bg-black/75 text-[11px] shadow-lg backdrop-blur-sm">
      <button className="flex w-full items-center gap-1 px-2 py-1 text-left font-display font-bold text-red-300" onClick={() => setOpen(!open)}>
        <span>💀 {tr(lang, 'track.title')}</span>
        <span className="ml-auto text-white/40">{open ? '▾' : '▸'}</span>
      </button>
      {open && (
        <div className="space-y-0.5 border-t border-white/10 px-2 py-1">
          {rows.map((r) => (
            <div
              key={r.age}
              className={`flex items-center gap-1.5 rounded px-1 py-0.5 ${r.state === 'current' ? 'bg-red-900/60 text-white ring-1 ring-red-500/70' : r.state === 'destroyed' ? 'text-red-300/70' : 'text-white/70'}`}
              title={tr(lang, 'track.glory', { n: r.glory })}
            >
              <span className="w-6 font-display font-bold">{ROMAN[r.age]}</span>
              <span className={`flex-1 truncate ${r.state === 'destroyed' ? 'line-through' : ''}`}>{placeLabel(lang, r.province)}</span>
              <span className="text-[9px] text-white/45">+{r.glory}</span>
              <span className="w-4 text-center">{r.state === 'destroyed' ? '✖' : r.state === 'current' ? '💀' : ''}</span>
            </div>
          ))}
          {setup && (
            <div className="flex items-center gap-1.5 px-1 py-0.5 text-red-300/60">
              <span className="w-6 text-[9px] uppercase">{tr(lang, 'track.start')}</span>
              <span className="flex-1 truncate line-through">{placeLabel(lang, setup)}</span>
              <span className="w-4 text-center">✖</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

import { useEffect, useRef } from 'react';
import { CLANS } from '../data/clans';
import { formatLog } from '../i18n';
import { tr } from '../i18n';
import { useStore } from '../store/gameStore';

export function ActionLog() {
  const game = useStore((s) => s.game)!;
  const lang = useStore((s) => s.lang);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [game.logSeq]);

  const colorFor = (params: Record<string, string | number>) => {
    const c = params.clan as keyof typeof CLANS | undefined;
    return c && CLANS[c] ? CLANS[c].color : '#6b7a90';
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col rounded-xl border border-edge bg-panel/90">
      <div className="border-b border-edge px-3 py-1.5 font-display text-sm font-bold text-gold">{tr(lang, 'log.title')}</div>
      <div ref={ref} className="scroll-thin min-h-0 flex-1 space-y-0.5 overflow-y-auto px-2 py-1.5 text-[11px] leading-snug">
        {game.log.slice(-120).map((l) => (
          <div key={l.id} className="flex gap-1.5">
            <span className="mt-1 h-2 w-2 shrink-0 rounded-full" style={{ background: colorFor(l.params) }} />
            <span className="text-white/80">{formatLog(lang, l)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

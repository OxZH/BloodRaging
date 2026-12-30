import { useEffect } from 'react';
import { cardDef } from '../engine/effectRegistry';
import { cardName, tr } from '../i18n';
import { useStore } from '../store/gameStore';
import { useUI } from '../store/uiStore';
import { cardTheme } from '../ui/cardColors';
import { CardView } from './CardView';

/** Large card preview opened by clicking any card; offers context actions (play, keep, select…). */
export function CardPreview() {
  const preview = useUI((s) => s.preview);
  const close = useUI((s) => s.closePreview);
  const lang = useStore((s) => s.lang);

  useEffect(() => {
    if (!preview) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [preview, close]);

  if (!preview) return null;
  const def = cardDef(preview.defId);
  const theme = cardTheme(def);

  return (
    <div data-ui className="fixed inset-0 z-[95] flex overflow-y-auto bg-black/70 p-4 backdrop-blur-sm" onClick={close}>
      <div className="m-auto flex flex-col items-center gap-3" onClick={(e) => e.stopPropagation()}>
        <CardView defId={preview.defId} size="xl" preview={false} glow />
        <div className="text-center text-xs text-white/60">
          <span className="font-bold" style={{ color: theme.color }}>
            {cardName(lang, preview.defId)}
          </span>
          {def.cost !== undefined && <span> · {tr(lang, 'card.cost')} {def.cost}</span>}
          {def.glory !== undefined && <span> · {tr(lang, 'card.glory')} {def.glory}</span>}
        </div>
        <div className="flex flex-wrap justify-center gap-2">
          {preview.actions.map((a) => (
            <button
              key={a.label}
              className={`rounded-lg px-4 py-2 text-sm font-bold ${a.primary ? 'bg-gold text-black hover:brightness-110' : 'border border-white/30 text-white hover:bg-white/10'}`}
              onClick={() => {
                close();
                a.run();
              }}
            >
              {a.label}
            </button>
          ))}
          <button className="rounded-lg border border-white/30 px-4 py-2 text-sm text-white/80 hover:bg-white/10" onClick={close}>
            {tr(lang, 'card.close')}
          </button>
        </div>
      </div>
    </div>
  );
}

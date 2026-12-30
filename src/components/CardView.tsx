import { cardDef } from '../engine/effectRegistry';
import { cardName, cardSubtitle, effectText, tr } from '../i18n';
import type { Lang } from '../i18n';
import { useStore } from '../store/gameStore';
import { useUI } from '../store/uiStore';
import { cardTheme } from '../ui/cardColors';

export type CardSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const DIMS: Record<CardSize, string> = {
  xs: 'w-[74px] h-[100px] text-[9px]',
  sm: 'w-[104px] h-[144px] text-[10px]',
  md: 'w-[142px] h-[200px] text-[11px]',
  lg: 'w-[200px] h-[280px] text-[13px]',
  xl: 'w-[300px] h-[420px] text-[16px] [@media(max-height:760px)]:h-[300px] [@media(max-height:760px)]:w-[214px] [@media(max-height:760px)]:text-[12px]',
};

interface Props {
  defId: string;
  size?: CardSize;
  hidden?: boolean;
  selected?: boolean;
  dimmed?: boolean;
  glow?: boolean;
  lang?: Lang;
  className?: string;
  /** Custom click handler. Without one, clicking opens the large card preview (unless `preview` is false). */
  onClick?: () => void;
  preview?: boolean;
}

export function CardBack({ size = 'md', className = '' }: { size?: CardSize; className?: string }) {
  const lang = useStore((s) => s.lang);
  return (
    <div
      title={tr(lang, 'card.back')}
      className={`${DIMS[size]} ${className} card-shadow shrink-0 rounded-lg border border-[#4b3b1e] bg-[repeating-linear-gradient(45deg,#2b2417,#2b2417_6px,#3a3020_6px,#3a3020_12px)] grid place-items-center`}
    >
      <span className="font-display text-gold/70 text-2xl">ᚱ</span>
    </div>
  );
}

export function CardView({
  defId,
  size = 'md',
  hidden,
  selected,
  dimmed,
  glow,
  lang: langProp,
  className = '',
  onClick,
  preview = true,
}: Props) {
  const storeLang = useStore((s) => s.lang);
  const lang = langProp ?? storeLang;
  if (hidden) return <CardBack size={size} className={className} />;
  const def = cardDef(defId);
  const theme = cardTheme(def);
  const text = effectText(lang, defId);
  const strLabel = def.type === 'battle' ? (def.str === 'X' ? 'X' : `+${def.str}`) : def.type === 'unit' ? `${def.str}` : null;
  const typeLabel =
    def.type === 'unit' ? `${tr(lang, 'card.type.unit')} · ${tr(lang, `card.slot.${def.slot}`)}` : tr(lang, `card.type.${def.type}`);
  const handle = onClick ?? (preview ? () => useUI.getState().openPreview({ defId, actions: [] }) : undefined);
  const textClass =
    size === 'xs' ? 'hidden' : size === 'sm' ? 'line-clamp-6 px-1.5 pt-0.5 text-[9px] leading-[1.15] text-white/90' : 'px-1.5 pt-1 leading-snug text-white/90';
  const big = size === 'xl';

  return (
    <div
      onClick={handle}
      title={`${cardName(lang, defId)} — ${text}`}
      className={`${DIMS[size]} ${className} card-shadow relative shrink-0 overflow-hidden rounded-lg border-2 bg-[#171c25] transition-transform ${
        selected ? 'gold-ring -translate-y-2' : ''
      } ${glow ? 'gold-ring' : ''} ${dimmed ? 'opacity-45 saturate-50' : ''} ${handle ? 'cursor-pointer' : ''}`}
      style={{ borderColor: theme.color }}
    >
      <div className={`flex items-start justify-between gap-1 px-1.5 ${big ? 'py-2' : 'py-1'}`} style={{ background: theme.color, color: theme.text }}>
        <div className="min-w-0 leading-tight">
          <div className={`font-display font-bold ${big ? 'text-xl' : 'truncate'}`}>{cardName(lang, defId)}</div>
          <div className="truncate opacity-75">{cardSubtitle(lang, defId)}</div>
        </div>
        {strLabel !== null && (
          <div className="grid h-6 min-w-6 place-items-center rounded-full bg-black/55 px-1 font-bold text-gold">{strLabel}</div>
        )}
        {def.type === 'quest' && (
          <div className="grid h-6 min-w-6 place-items-center rounded-full bg-black/55 px-1 font-bold text-gold">★{def.glory}</div>
        )}
      </div>
      <div className="px-1.5 pt-1 text-[0.85em] font-bold uppercase tracking-wide" style={{ color: theme.color }}>
        {typeLabel}
      </div>
      <div className={textClass}>{text}</div>
      {def.cost !== undefined && (
        <div
          className="absolute bottom-1 left-1 grid h-6 min-w-6 place-items-center rounded-full border border-gold/70 bg-black/70 px-1 font-bold text-gold"
          title={tr(lang, 'card.cost')}
        >
          {def.cost}
        </div>
      )}
      {def.expansion && <div className="absolute bottom-1 right-1 rounded bg-fuchsia-900/80 px-1 text-[0.8em]">EXP</div>}
    </div>
  );
}

import { useDraggable } from '@dnd-kit/core';
import { CLANS } from '../data/clans';
import { cardDef } from '../engine/effectRegistry';
import type { Figure } from '../engine/types';
import { cardName, kindLabel } from '../i18n';
import { useStore } from '../store/gameStore';
import type { DragData } from '../store/uiStore';

const GLYPH: Record<string, string> = { warrior: '⚔', leader: '♛', ship: '⛵', monster: '☠' };

export function FigureDisc({
  figure,
  size = 30,
  selected,
  ghost,
  pulse,
}: {
  figure: Figure;
  size?: number;
  selected?: boolean;
  ghost?: boolean;
  pulse?: boolean;
}) {
  const lang = useStore((s) => s.lang);
  const clan = CLANS[figure.owner];
  const label = figure.kind === 'monster' && figure.cardDefId ? cardName(lang, figure.cardDefId) : kindLabel(lang, figure.kind);
  const str = figure.kind === 'monster' && figure.cardDefId ? cardDef(figure.cardDefId).str : null;
  return (
    <div
      title={`${clan.name} · ${label}`}
      className={`relative grid place-items-center rounded-full border-2 font-bold text-white shadow-[0_3px_6px_rgba(0,0,0,0.65)] ${
        selected ? 'gold-ring' : ''
      } ${ghost ? 'opacity-30' : ''} ${pulse ? 'drop-pulse' : ''} ${figure.kind === 'leader' ? 'ring-2 ring-white/70' : ''}`}
      style={{
        width: size,
        height: size,
        background: `radial-gradient(circle at 35% 30%, ${clan.color}, ${clan.dark})`,
        borderColor: figure.kind === 'monster' ? '#f1e7c3' : clan.dark,
        fontSize: size * 0.5,
      }}
    >
      <span className="leading-none">{GLYPH[figure.kind]}</span>
      {typeof str === 'number' && (
        <span className="absolute -bottom-1 -right-1 rounded-full bg-black px-[3px] text-[9px] leading-[12px] text-gold">{str}</span>
      )}
    </div>
  );
}

interface TokenProps {
  figure: Figure;
  size?: number;
  dragData?: DragData;
  dragId?: string;
  selected?: boolean;
  onClick?: (e: React.MouseEvent) => void;
}

/** A figure that may be dragged (reserve invade, or board march). */
export function UnitToken({ figure, size = 30, dragData, dragId, selected, onClick }: TokenProps) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: dragId ?? `fig:${figure.id}`,
    data: dragData,
    disabled: !dragData,
  });
  return (
    <div
      ref={setNodeRef}
      {...(dragData ? listeners : {})}
      {...(dragData ? attributes : {})}
      onClick={onClick}
      className={`${dragData ? 'cursor-grab touch-none' : ''} ${isDragging ? 'opacity-30' : ''}`}
      style={{ width: size, height: size }}
    >
      <FigureDisc figure={figure} size={size} selected={selected} />
    </div>
  );
}

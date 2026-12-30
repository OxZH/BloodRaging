import { useDraggable, useDroppable } from '@dnd-kit/core';
import { cardDef, isPlayableUpgrade } from '../engine/effectRegistry';
import type { CardInstance, ClanId } from '../engine/types';
import { cardName, effectText, tr } from '../i18n';
import { useStore, useViewer } from '../store/gameStore';
import { useUI } from '../store/uiStore';
import type { PreviewAction } from '../store/uiStore';
import { SLOT_COLOR, cardTheme } from '../ui/cardColors';
import { cardFitsSlot, equippedAt, freeInvadeOk, slotId } from '../ui/queries';
import type { SlotKey } from '../ui/queries';
import { performUpgrade, requestUpgrade } from '../ui/upgradeFlow';
import { CardBack, CardView } from './CardView';

const isHidden = (c: CardInstance) => c.uid.startsWith('hidden:');

function HandCard({
  card,
  draggable,
  selected,
  dimmed,
  actions,
  spacing,
}: {
  card: CardInstance;
  draggable: boolean;
  selected: boolean;
  dimmed: boolean;
  actions: PreviewAction[];
  spacing: string;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({
    id: `card:${card.uid}`,
    data: { type: 'card', uid: card.uid },
    disabled: !draggable,
  });
  return (
    <div
      ref={setNodeRef}
      {...listeners}
      {...attributes}
      onClick={() => useUI.getState().openPreview({ defId: card.defId, actions })}
      className={`group relative ${spacing} shrink-0 origin-bottom touch-none transition-transform duration-150 hover:z-40 hover:-translate-y-10 hover:scale-[1.45] ${
        isDragging ? 'opacity-30' : ''
      } ${draggable ? 'cursor-grab' : 'cursor-pointer'}`}
    >
      <CardView defId={card.defId} size="sm" selected={selected} dimmed={dimmed} preview={false} />
    </div>
  );
}

export function HandFan() {
  const game = useStore((s) => s.game)!;
  const lang = useStore((s) => s.lang);
  const selection = useStore((s) => s.selection);
  const select = useStore((s) => s.select);
  const act = useStore((s) => s.act);
  const viewer = useViewer();
  if (!viewer) {
    return <div className="grid h-[150px] place-items-center text-xs text-white/35">{tr(lang, 'card.back')}</div>;
  }
  const hand = game.players[viewer].hand;
  // Small hands are laid out side by side so descriptions stay readable; big hands overlap.
  const spacing = hand.length > 7 ? '-mx-4' : 'mx-1';
  const pend = game.pending;
  const mineActing = pend?.clan === viewer;
  const cardsDraggable = mineActing && (pend!.t === 'action' || pend!.t === 'battleCard');

  /** Context actions offered in the large preview of a hand card. */
  const actionsFor = (c: CardInstance, usable: boolean, isSelected: boolean): PreviewAction[] => {
    if (!mineActing || !pend) return [];
    if (pend.t === 'action' && usable) {
      return [
        {
          label: tr(lang, isSelected ? 'card.deselect' : 'card.selectPlace'),
          primary: !isSelected,
          run: () => select(isSelected ? { kind: 'none' } : { kind: 'card', uid: c.uid }),
        },
      ];
    }
    if (pend.t === 'battleCard') {
      return [{ label: tr(lang, 'prompt.play'), primary: true, run: () => act({ type: 'BATTLE_CARD', clan: viewer, uid: c.uid }) }];
    }
    if (pend.t === 'discard') {
      return [{ label: tr(lang, 'card.keep'), primary: true, run: () => act({ type: 'DISCARD_KEEP', clan: viewer, uid: c.uid }) }];
    }
    return [];
  };

  return (
    <div className="flex h-[150px] items-end justify-center overflow-visible px-6 pb-1">
      {hand.length === 0 && <div className="self-center text-xs text-white/35">{tr(lang, 'dash.hand')}: 0</div>}
      {hand.map((c) => {
        const d = cardDef(c.defId);
        const actionPhase = mineActing && pend!.t === 'action';
        const usable = actionPhase ? d.type === 'quest' || isPlayableUpgrade(d) : true;
        const isSelected = selection.kind === 'card' && selection.uid === c.uid;
        return isHidden(c) ? (
          <CardBack key={c.uid} size="sm" className={spacing} />
        ) : (
          <HandCard
            key={c.uid}
            card={c}
            spacing={spacing}
            draggable={cardsDraggable && usable}
            selected={isSelected}
            dimmed={actionPhase && !usable}
            actions={actionsFor(c, usable, isSelected)}
          />
        );
      })}
    </div>
  );
}

const SLOTS: { key: SlotKey; label: string }[] = [
  { key: { kind: 'warrior' }, label: 'warrior' },
  { key: { kind: 'leader' }, label: 'leader' },
  { key: { kind: 'ship' }, label: 'ship' },
  { key: { kind: 'monster', index: 0 }, label: 'monster' },
  { key: { kind: 'monster', index: 1 }, label: 'monster' },
  { key: { kind: 'clan', index: 0 }, label: 'clan' },
  { key: { kind: 'clan', index: 1 }, label: 'clan' },
  { key: { kind: 'clan', index: 2 }, label: 'clan' },
];

function Slot({ clan, k, label }: { clan: ClanId; k: SlotKey; label: string }) {
  const game = useStore((s) => s.game)!;
  const lang = useStore((s) => s.lang);
  const selection = useStore((s) => s.selection);
  const drag = useUI((s) => s.drag);
  const { setNodeRef, isOver } = useDroppable({ id: slotId(k), data: { slot: k } });
  const equipped = equippedAt(game, clan, k);
  const card = drag?.type === 'card' ? game.players[clan].hand.find((c) => c.uid === drag.uid) : selection.kind === 'card' ? game.players[clan].hand.find((c) => c.uid === selection.uid) : undefined;
  const fits = !!card && cardFitsSlot(card, k);
  const free = fits && !!card && freeInvadeOk(game, clan, card);
  const tint = SLOT_COLOR[k.kind];
  const equippedTheme = equipped ? cardTheme(cardDef(equipped.defId)) : null;

  return (
    <div
      ref={setNodeRef}
      onClick={() => {
        if (selection.kind === 'card' && fits) requestUpgrade(clan, selection.uid, k);
        else if (equipped) useUI.getState().openPreview({ defId: equipped.defId, actions: [] });
      }}
      className={`relative grid h-[66px] w-[86px] shrink-0 place-items-center rounded-lg border-2 border-dashed text-center transition ${
        fits ? `${free ? 'bg-gold/15 drop-pulse' : 'bg-white/5'} cursor-pointer` : equipped ? 'cursor-pointer bg-black/20' : 'bg-black/20'
      } ${isOver && fits ? 'gold-ring' : ''}`}
      style={{ borderColor: fits ? (free ? '#e2b94d' : tint) : `${tint}66` }}
      title={equipped ? `${cardName(lang, equipped.defId)} — ${effectText(lang, equipped.defId)}` : tr(lang, `card.slot.${label}`)}
    >
      {equipped && equippedTheme ? (
        <div
          className="flex h-full w-full flex-col justify-between overflow-hidden rounded-md px-1 py-0.5 text-left"
          style={{ background: equippedTheme.color, color: equippedTheme.text }}
        >
          <span className="line-clamp-2 font-display text-[10px] font-bold leading-tight">{cardName(lang, equipped.defId)}</span>
          <span className="text-[8px] font-bold uppercase opacity-75">{tr(lang, `card.slot.${label}`)}</span>
        </div>
      ) : (
        <span className="px-1 text-[9px] font-bold uppercase" style={{ color: `${tint}cc` }}>
          {tr(lang, `card.slot.${label}`)}
        </span>
      )}
      {free && <span className="absolute -top-2 left-1/2 -translate-x-1/2 whitespace-nowrap rounded bg-gold px-1 text-[8px] font-bold text-black">{tr(lang, 'prompt.freeInvadeBonus')}</span>}
    </div>
  );
}

export function UpgradeStrip() {
  const game = useStore((s) => s.game)!;
  const lang = useStore((s) => s.lang);
  const selection = useStore((s) => s.selection);
  const drag = useUI((s) => s.drag);
  const viewer = useViewer();
  const { setNodeRef, isOver } = useDroppable({ id: 'totem' });
  if (!viewer) return null;
  const hand = game.players[viewer].hand;
  const dragging = drag?.type === 'card' ? hand.find((c) => c.uid === drag.uid) : selection.kind === 'card' ? hand.find((c) => c.uid === selection.uid) : undefined;
  const isQuest = !!dragging && cardDef(dragging.defId).type === 'quest';
  const committed = game.players[viewer].quests.length;

  return (
    <div className="flex items-center gap-2 overflow-x-auto">
      <div
        ref={setNodeRef}
        onClick={() => selection.kind === 'card' && isQuest && useStore.getState().act({ type: 'COMMIT_QUEST', clan: viewer, uid: selection.uid })}
        title={tr(lang, 'prompt.questTotem')}
        className={`relative grid h-[66px] w-[92px] shrink-0 place-items-center rounded-lg border-2 border-dashed px-1 text-center text-[9px] transition ${
          isQuest ? 'drop-pulse border-[#2f9e4f] bg-[#2f9e4f]/20 text-[#7be39a]' : 'border-[#2f9e4f]/40 bg-black/20 text-[#7be39a]/60'
        } ${isOver && isQuest ? 'gold-ring' : ''}`}
      >
        <div>
          <div className="text-lg leading-none">🗿</div>
          <div className="font-bold uppercase">{tr(lang, 'prompt.totem')}</div>
          <div>
            {tr(lang, 'dash.quests')}: {committed}
          </div>
        </div>
      </div>
      {SLOTS.map(({ key, label }) => (
        <Slot key={slotId(key)} clan={viewer} k={key} label={label} />
      ))}
    </div>
  );
}

export function ReplaceModal() {
  const game = useStore((s) => s.game)!;
  const lang = useStore((s) => s.lang);
  const replace = useUI((s) => s.replace);
  const setReplace = useUI((s) => s.setReplace);
  const viewer = useViewer();
  if (!replace || !viewer) return null;
  const card = game.players[viewer].hand.find((c) => c.uid === replace.uid);
  const old = equippedAt(game, viewer, replace.slot);
  if (!card || !old) return null;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/60" data-ui>
      <div className="w-[420px] rounded-2xl border border-gold/50 bg-panel p-5 shadow-2xl">
        <div className="font-display text-lg font-bold text-gold">{tr(lang, 'prompt.replaceTitle')}</div>
        <div className="mt-1 text-sm text-white/70">{tr(lang, 'prompt.replaceBody')}</div>
        <div className="mt-4 flex items-center justify-center gap-4">
          <CardView defId={old.defId} size="md" dimmed />
          <div className="text-3xl text-gold">→</div>
          <CardView defId={card.defId} size="md" glow />
        </div>
        <div className="mt-4 flex justify-end gap-2">
          <button className="rounded-lg border border-white/20 px-3 py-1.5 text-sm hover:bg-white/10" onClick={() => setReplace(null)}>
            {tr(lang, 'prompt.cancel')}
          </button>
          <button
            className="rounded-lg bg-gold px-3 py-1.5 text-sm font-bold text-black hover:brightness-110"
            onClick={() => {
              performUpgrade(viewer, replace.uid, replace.slot);
              setReplace(null);
            }}
          >
            {tr(lang, 'prompt.replaceWith', { old: cardName(lang, old.defId) })}
          </button>
        </div>
      </div>
    </div>
  );
}

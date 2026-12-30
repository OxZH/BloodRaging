import { defOf } from '../engine/effectRegistry';
import type { ClanId } from '../engine/types';
import { tr } from '../i18n';
import { useStore } from '../store/gameStore';
import { useUI } from '../store/uiStore';
import { cardFitsSlot, equippedAt } from './queries';
import type { SlotKey } from './queries';

/** Index passed to the engine for array slots; undefined for single warrior / leader / ship slots. */
function replaceIndexOf(slot: SlotKey): number | undefined {
  return 'index' in slot ? slot.index : undefined;
}

export function performUpgrade(clan: ClanId, uid: string, slot: SlotKey): void {
  useStore.getState().act({ type: 'UPGRADE', clan, uid, replaceIndex: replaceIndexOf(slot) });
}

/**
 * Handle "this upgrade card was dropped / clicked onto this slot".
 * Occupied slots ask for confirmation first; empty ones upgrade immediately.
 */
export function requestUpgrade(clan: ClanId, uid: string, slot: SlotKey): void {
  const { game, lang, notify } = useStore.getState();
  if (!game) return;
  const card = game.players[clan].hand.find((c) => c.uid === uid);
  if (!card) return;
  if (!cardFitsSlot(card, slot)) {
    const d = defOf(card);
    notify(tr(lang, 'toast.invalid', { reason: tr(lang, 'err.badCard') + ` (${tr(lang, d.type === 'clan' ? 'card.slot.clan' : `card.slot.${d.slot}`)})` }));
    return;
  }
  if (equippedAt(game, clan, slot)) {
    useUI.getState().setReplace({ uid, slot });
    return;
  }
  performUpgrade(clan, uid, slot);
}

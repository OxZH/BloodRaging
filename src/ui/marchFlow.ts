import { sfx } from '../audio/sfx';
import { validate } from '../engine/validators';
import type { ClanId, GameState, ProvinceId } from '../engine/types';
import { tr } from '../i18n';
import type { Selection } from '../store/gameStore';
import { useStore } from '../store/gameStore';
import { useUI } from '../store/uiStore';

/**
 * Marching is two-step: picking a destination (drag the group or click a gold province) only stages the move and
 * shows a preview; nothing happens until the player presses Confirm. This keeps a mis-drop from costing Rage.
 */

/** The staged destination, if it still belongs to the current selection. */
export function stagedMarchTo(selection: Selection, target: { from: string; to: ProvinceId } | null): ProvinceId | null {
  if (!target || selection.kind !== 'figures' || selection.from === 'reserve') return null;
  return selection.from === target.from ? target.to : null;
}

/** Engine error for marching the current selection to `to` (null when legal). */
export function marchError(game: GameState, clan: ClanId, from: ProvinceId, ids: string[], to: ProvinceId): string | null {
  return validate(game, { type: 'MARCH', clan, from, figureIds: ids, to });
}

/** Select `ids` and stage a march to `to`. Shows the reason and stages nothing when the move is illegal. */
export function stageMarch(clan: ClanId, from: ProvinceId, ids: string[], to: ProvinceId): boolean {
  const { game, lang, notify, select } = useStore.getState();
  if (!game || from === to) return false;
  select({ kind: 'figures', from, ids });
  const err = marchError(game, clan, from, ids, to);
  if (err) {
    sfx('error');
    notify(tr(lang, 'toast.invalid', { reason: tr(lang, `err.${err}`) }));
    useUI.getState().setMarchTarget(null);
    return false;
  }
  useUI.getState().setMarchTarget({ from, to });
  return true;
}

/** Carry out the staged march. */
export function confirmMarch(clan: ClanId): void {
  const { selection, act } = useStore.getState();
  const to = stagedMarchTo(selection, useUI.getState().marchTarget);
  if (!to || selection.kind !== 'figures') return;
  useUI.getState().setMarchTarget(null);
  act({ type: 'MARCH', clan, from: selection.from as ProvinceId, figureIds: selection.ids, to });
}

export function cancelMarchTarget(): void {
  useUI.getState().setMarchTarget(null);
}

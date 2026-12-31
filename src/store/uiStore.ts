import { create } from 'zustand';
import type { PlaceId, ProvinceId } from '../engine/types';
import type { SlotKey } from '../ui/queries';

export type DragData =
  | { type: 'reserve'; figureId: string }
  | { type: 'stack'; from: string; ids: string[] }
  | { type: 'card'; uid: string };

export interface PreviewAction {
  label: string;
  primary?: boolean;
  run: () => void;
}

interface UIStore {
  /** A march whose destination was picked but not confirmed yet (origin kept so a re-selection elsewhere voids it). */
  marchTarget: { from: string; to: ProvinceId } | null;
  setMarchTarget: (t: { from: string; to: ProvinceId } | null) => void;
  /** Height (px) of the draft bottom sheet covering the board, so board controls can stay above it. */
  sheetHeight: number;
  setSheetHeight: (h: number) => void;
  preview: { defId: string; actions: PreviewAction[] } | null;
  openPreview: (p: { defId: string; actions: PreviewAction[] }) => void;
  closePreview: () => void;
  drag: DragData | null;
  hoverPlace: PlaceId | null;
  /** Province whose info popover is open. */
  inspect: PlaceId | null;
  focusPlace: PlaceId | null;
  focusTick: number;
  selectMode: boolean;
  calibrating: boolean;
  /** Upgrade card dropped on an occupied slot, awaiting replacement confirmation. */
  replace: { uid: string; slot: SlotKey } | null;
  setReplace: (r: { uid: string; slot: SlotKey } | null) => void;
  setDrag: (d: DragData | null) => void;
  setHover: (p: PlaceId | null) => void;
  setInspect: (p: PlaceId | null) => void;
  focus: (p: PlaceId | null) => void;
  setSelectMode: (v: boolean) => void;
  setCalibrating: (v: boolean) => void;
}

export const useUI = create<UIStore>((set) => ({
  marchTarget: null,
  setMarchTarget: (marchTarget) => set({ marchTarget }),
  sheetHeight: 0,
  setSheetHeight: (sheetHeight) => set({ sheetHeight }),
  preview: null,
  openPreview: (preview) => set({ preview }),
  closePreview: () => set({ preview: null }),
  drag: null,
  hoverPlace: null,
  inspect: null,
  focusPlace: null,
  focusTick: 0,
  selectMode: false,
  calibrating: false,
  replace: null,
  setReplace: (replace) => set({ replace }),
  setDrag: (drag) => set({ drag }),
  setHover: (hoverPlace) => set((s) => (s.hoverPlace === hoverPlace ? s : { hoverPlace })),
  setInspect: (inspect) => set({ inspect }),
  focus: (focusPlace) => set((s) => ({ focusPlace, focusTick: s.focusTick + 1 })),
  setSelectMode: (selectMode) => set({ selectMode }),
  setCalibrating: (calibrating) => set({ calibrating }),
}));

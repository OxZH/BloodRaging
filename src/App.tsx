import { DndContext, DragOverlay, PointerSensor, pointerWithin, useSensor, useSensors } from '@dnd-kit/core';
import type { DragEndEvent, DragMoveEvent, DragStartEvent } from '@dnd-kit/core';
import { useEffect } from 'react';
import { CLANS } from './data/clans';
import { ALL_PROVINCES } from './data/map';
import { cardDef } from './engine/effectRegistry';
import type { PlaceId, ProvinceId } from './engine/types';
import { clanName, tr } from './i18n';
import { useStore, useViewer } from './store/gameStore';
import type { DragData } from './store/uiStore';
import { useUI } from './store/uiStore';
import { ALL_PLACES, boardApi, nearestPlace } from './ui/geometry';
import { parseSlotId } from './ui/queries';
import { stageMarch } from './ui/marchFlow';
import { requestUpgrade } from './ui/upgradeFlow';
import { ActionLog } from './components/ActionLog';
import { BattleReportModal, BattleStage } from './components/BattleStage';
import { BoardCalibrationModal } from './components/BoardCalibrationModal';
import { BoardCanvas } from './components/BoardCanvas';
import { CardView } from './components/CardView';
import { CardPreview } from './components/CardPreview';
import { ClanDashboard } from './components/ClanDashboard';
import { DraftOverlay } from './components/DraftOverlay';
import { PrivacyCurtain, StatChoiceModal } from './components/Modals';
import { HandFan, ReplaceModal, UpgradeStrip } from './components/HandFan';
import { LobbyScreen } from './components/LobbyScreen';
import { PromptPanel } from './components/PromptPanel';
import { RoomLobby } from './components/RoomLobby';
import { TopBar } from './components/TopBar';
import { FigureDisc } from './components/UnitToken';

function pointerOf(e: DragEndEvent | DragMoveEvent): { x: number; y: number } | null {
  const ev = e.activatorEvent as PointerEvent | undefined;
  if (!ev || typeof ev.clientX !== 'number') return null;
  return { x: ev.clientX + e.delta.x, y: ev.clientY + e.delta.y };
}

function GameOver() {
  const game = useStore((s) => s.game)!;
  const lang = useStore((s) => s.lang);
  const quit = useStore((s) => s.quit);
  if (game.phase !== 'gameover' || !game.finalScores || !game.winner) return null;
  const rows = [...game.seats].sort((a, b) => game.finalScores![b].total - game.finalScores![a].total);
  return (
    <div className="fixed inset-0 z-[80] grid place-items-center bg-black/75">
      <div className="w-[480px] rounded-2xl border border-gold/60 bg-panel p-6 text-center shadow-2xl">
        <div className="font-display text-3xl font-bold text-gold">{tr(lang, 'gameover.title')}</div>
        <div className="mt-1 text-xl font-bold" style={{ color: CLANS[game.winner].color }}>
          {tr(lang, 'gameover.winner', { clan: clanName(lang, game.winner) })}
        </div>
        <table className="mt-4 w-full text-sm">
          <thead className="text-xs uppercase text-white/45">
            <tr>
              <th className="text-left"> </th>
              <th>{tr(lang, 'gameover.glory')}</th>
              <th>{tr(lang, 'gameover.bonus')}</th>
              <th>{tr(lang, 'gameover.total')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c} className={c === game.winner ? 'font-bold text-gold' : ''}>
                <td className="py-1 text-left" style={{ color: CLANS[c].color }}>
                  {clanName(lang, c)}
                </td>
                <td>{game.finalScores![c].glory - game.finalScores![c].bonus}</td>
                <td>+{game.finalScores![c].bonus}</td>
                <td className="text-lg">{game.finalScores![c].total}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <button className="mt-5 rounded-xl bg-gold px-5 py-2 font-bold text-black" onClick={quit}>
          {tr(lang, 'gameover.again')}
        </button>
      </div>
    </div>
  );
}

function GameScreen() {
  const game = useStore((s) => s.game)!;
  const act = useStore((s) => s.act);
  const notify = useStore((s) => s.notify);
  const lang = useStore((s) => s.lang);
  const viewer = useViewer();
  const ui = useUI;
  const drag = useUI((s) => s.drag);
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }));

  // Bring the camera to a battle as it starts.
  const battlePlace = game.battle?.place;
  useEffect(() => {
    if (battlePlace) ui.getState().focus(battlePlace);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [battlePlace]);

  const onDragStart = (e: DragStartEvent) => ui.getState().setDrag((e.active.data.current as DragData) ?? null);

  const onDragMove = (e: DragMoveEvent) => {
    const p = pointerOf(e);
    if (!p || !boardApi.contains(p.x, p.y)) return ui.getState().setHover(null);
    const b = boardApi.toBoard(p.x, p.y);
    ui.getState().setHover(b ? nearestPlace(b, ALL_PLACES, 110) : null);
  };

  const onDragEnd = (e: DragEndEvent) => {
    ui.getState().setDrag(null);
    ui.getState().setHover(null);
    const data = e.active.data.current as DragData | undefined;
    if (!data || !viewer) return;
    const over = e.over?.id ? String(e.over.id) : null;
    const p = pointerOf(e);
    const pend = game.pending;

    if (data.type === 'reserve' || data.type === 'stack') {
      if (!p || !boardApi.contains(p.x, p.y)) return;
      const pt = boardApi.toBoard(p.x, p.y);
      if (!pt) return;
      if (data.type === 'reserve') {
        const place = nearestPlace(pt, ALL_PLACES, 130) as PlaceId | null;
        if (!place) return notify(tr(lang, 'toast.invalid', { reason: tr(lang, 'err.illegal') }));
        if (pend?.t === 'freeInvade') act({ type: 'FREE_INVADE', clan: viewer, place });
        else act({ type: 'INVADE', clan: viewer, figureId: data.figureId, place });
      } else {
        const place = nearestPlace(pt, ALL_PROVINCES, 130);
        if (!place || place === data.from) return;
        // Dropping only stages the march; the March bar's Confirm button (or Enter) carries it out.
        stageMarch(viewer, data.from as ProvinceId, data.ids, place as ProvinceId);
      }
      return;
    }

    if (data.type === 'card' && over) {
      const card = [...game.players[viewer].hand, ...(game.draft?.packs[viewer] ?? [])].find((c) => c.uid === data.uid);
      if (!card) return;
      if (over === 'totem') {
        if (cardDef(card.defId).type !== 'quest') return notify(tr(lang, 'toast.invalid', { reason: tr(lang, 'err.badCard') }));
        act({ type: 'COMMIT_QUEST', clan: viewer, uid: card.uid });
      } else if (over === 'blind') act({ type: 'BATTLE_CARD', clan: viewer, uid: card.uid });
      else if (over === 'kept') act({ type: 'DRAFT_PICK', clan: viewer, uid: card.uid });
      else {
        const slot = parseSlotId(over);
        if (slot) requestUpgrade(viewer, card.uid, slot);
      }
    }
  };

  const dragPreview = () => {
    if (!drag) return null;
    if (drag.type === 'card') {
      const card = [...(viewer ? game.players[viewer].hand : []), ...(viewer && game.draft ? game.draft.packs[viewer] : [])].find((c) => c.uid === drag.uid);
      return card ? <CardView defId={card.defId} size="sm" glow /> : null;
    }
    if (drag.type === 'reserve') return <FigureDisc figure={game.figures[drag.figureId]} size={38} selected />;
    const first = game.figures[drag.ids[0]];
    return (
      <div className="relative">
        <FigureDisc figure={first} size={38} selected />
        {drag.ids.length > 1 && <span className="absolute -right-2 -top-2 rounded-full bg-gold px-1.5 text-xs font-bold text-black">×{drag.ids.length}</span>}
      </div>
    );
  };

  return (
    <DndContext sensors={sensors} collisionDetection={pointerWithin} onDragStart={onDragStart} onDragMove={onDragMove} onDragEnd={onDragEnd} onDragCancel={() => ui.getState().setDrag(null)}>
      <div className="flex h-full min-h-[640px] flex-col gap-2 p-2">
        <TopBar />
        <div className="flex min-h-0 flex-1 gap-2">
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="relative min-h-0 flex-1">
              <BoardCanvas />
              <BattleStage />
              <DraftOverlay />
              <StatChoiceModal />
              <BattleReportModal />
            </div>
            <PromptPanel />
            <div className="flex flex-col gap-1 rounded-xl border border-edge bg-panel/80 px-2 pt-2">
              <UpgradeStrip />
              <HandFan />
            </div>
          </div>
          <div className="flex min-h-0 w-[340px] shrink-0 flex-col gap-2">
            <div className="min-h-0 flex-[3] overflow-hidden">
              <ClanDashboard />
            </div>
            <div className="flex min-h-[120px] flex-[2] flex-col">
              <ActionLog />
            </div>
          </div>
        </div>
      </div>
      <DragOverlay dropAnimation={null}>{dragPreview()}</DragOverlay>
      <ReplaceModal />
      <CardPreview />
      <PrivacyCurtain />
      <GameOver />
    </DndContext>
  );
}

/** How often online clients ask the server for changes (each request costs hosting credits). */
const POLL_MS = 2000;
/** Extra wait before a non-host client nudges the AI, so normally only the host's client does. */
const AI_FALLBACK_MS = 3000;

export default function App() {
  const game = useStore((s) => s.game);
  const online = useStore((s) => s.online);
  const toast = useStore((s) => s.toast);
  const paused = useStore((s) => s.paused);
  const speed = useStore((s) => s.speed);
  const report = useStore((s) => s.report);
  const stepAI = useStore((s) => s.stepAI);
  const pollOnce = useStore((s) => s.pollOnce);
  const onlineAiStep = useStore((s) => s.onlineAiStep);
  const rejoin = useStore((s) => s.rejoin);
  const calibrating = useUI((s) => s.calibrating);

  useEffect(() => {
    void rejoin();
  }, [rejoin]);

  // Online: poll for changes from other players. Every request costs hosting credits and Redis commands, so
  // poll every 2 s and not at all while the tab is hidden (it catches up the moment the tab is shown again).
  const joined = !!online;
  useEffect(() => {
    if (!joined) return;
    const tick = () => {
      if (!document.hidden) void pollOnce();
    };
    const id = setInterval(tick, POLL_MS);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [joined, pollOnce]);

  // Local AI pacing.
  const pending = game?.pending ?? null;
  const aiTurn = !!pending && !!game && game.players[pending.clan].control === 'ai' && game.phase !== 'gameover';
  useEffect(() => {
    if (online || !aiTurn || paused || report) return;
    const id = setTimeout(stepAI, speed);
    return () => clearTimeout(id);
  }, [online, aiTurn, paused, report, speed, game?.actionSeq, stepAI]);

  // Online AI pacing: the host's client drives the AI; the other clients only step in after a grace period, in
  // case the host is away. Stale `expectVersion` calls are harmless no-ops, so this only saves requests.
  const roomVersion = online?.room.version;
  const aiSpeed = online?.room.options.aiSpeed ?? 700;
  const isHost = !!online && online.seat === online.room.hostSeat;
  useEffect(() => {
    if (!online || !aiTurn || report) return;
    const delay = aiSpeed + Math.random() * 180 + (isHost ? 0 : AI_FALLBACK_MS);
    const id = setTimeout(() => void onlineAiStep(), delay);
    return () => clearTimeout(id);
  }, [online, aiTurn, report, aiSpeed, isHost, roomVersion, onlineAiStep]);

  let body: React.ReactNode;
  if (online && !online.room.started) body = <RoomLobby />;
  else if (game) body = <GameScreen />;
  else body = <LobbyScreen />;

  return (
    <div className="h-full min-h-[640px] overflow-auto">
      {body}
      {calibrating && <BoardCalibrationModal />}
      {toast && (
        <div className="pointer-events-none fixed bottom-6 left-1/2 z-[120] -translate-x-1/2 rounded-lg border border-red-500/50 bg-black/90 px-4 py-2 text-sm text-red-100 shadow-xl">
          {toast.text}
        </div>
      )}
    </div>
  );
}

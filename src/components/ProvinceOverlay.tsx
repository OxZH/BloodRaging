import { CLANS } from '../data/clans';
import { PROVINCES, REGION_NAMES, FJORDS } from '../data/map';
import { clanStrengthIn, emptyVillages, figuresInProvinceArea, hasEffect, isDestroyed, isFjordAlive, villageCap } from '../engine/selectors';
import { validate } from '../engine/validators';
import type { ClanId, FjordId, GameState, PillageReward, PlaceId, ProvinceId } from '../engine/types';
import { clanName, placeLabel, tr } from '../i18n';
import type { Lang } from '../i18n';
import { useStore } from '../store/gameStore';
import type { DropInfo } from '../ui/queries';
import { RewardToken } from './RewardToken';

export function rewardText(lang: Lang, r: PillageReward): string {
  if (r.kind === 'stat') return tr(lang, 'reward.stat', { stat: tr(lang, `stat.${r.stat}`) });
  if (r.kind === 'glory') return tr(lang, 'reward.glory', { n: r.amount });
  return tr(lang, 'reward.all');
}

const REWARD_COLOR: Record<string, string> = { rage: '#d9534f', axes: '#c9d1d9', horns: '#e0b84c', glory: '#e2b94d', all: '#59c07a' };

function rewardColor(r: PillageReward): string {
  return r.kind === 'stat' ? REWARD_COLOR[r.stat] : REWARD_COLOR[r.kind];
}

const BADGE_KEY: Record<string, string> = {
  full: 'badge.full',
  yggdrasil: 'badge.yggdrasil',
  horns: 'badge.horns',
  lowRage: 'badge.lowRage',
  zeroRage: 'badge.lowRage',
  destroyed: 'badge.destroyed',
  fjordOnly: 'badge.fjordOnly',
  landOnly: 'badge.landOnly',
};

interface Props {
  id: ProvinceId;
  game: GameState;
  lang: Lang;
  drop?: DropInfo;
  hovered: boolean;
  isDoom: boolean;
  onInspect: () => void;
}

/** Name chip, reward token and doom badge for a province (board pixel space). */
export function ProvinceOverlay({ id, game, lang, drop, hovered, isDoom, onInspect }: Props) {
  const p = PROVINCES[id];
  const destroyed = isDestroyed(game, id);
  const pill = game.pillage[id];
  const used = figuresInProvinceArea(game, id).filter((f) => f.loc.t === 'place' && f.loc.id === id).length;
  const cap = villageCap(game, id);
  const badge = drop && !drop.ok && drop.reason ? tr(lang, BADGE_KEY[drop.reason] ?? 'badge.full') : null;
  const sub = lang === 'zh' ? p.name : p.zh;
  const doomed = isDoom && !destroyed;

  return (
    <>
      <div
        className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
        style={{ left: p.tokenPos.x, top: p.tokenPos.y }}
      >
        <RewardToken reward={pill.reward} pillaged={pill.pillaged} destroyed={destroyed} />
      </div>

      <div className="pointer-events-none absolute" style={{ left: p.label.x, top: p.label.y }}>
        <div
          className={`-translate-x-1/2 -translate-y-1/2 pointer-events-auto relative flex cursor-pointer flex-col items-center rounded-md border px-1.5 py-0.5 text-center shadow-lg backdrop-blur-sm transition ${
            destroyed
              ? 'border-red-900 bg-black/80 opacity-90'
              : doomed
                ? 'border-red-500 bg-red-950/80'
                : hovered
                  ? 'border-gold bg-black/80'
                  : 'border-white/20 bg-black/55'
          }`}
          onClick={(e) => {
            e.stopPropagation();
            onInspect();
          }}
        >
          <div className={`whitespace-nowrap font-display text-[11px] font-bold leading-tight ${destroyed ? 'text-red-300 line-through' : 'text-white'}`}>
            {doomed && <span className="mr-0.5">💀</span>}
            {lang === 'zh' ? p.zh : p.name}
            {!destroyed && id !== 'yggdrasil' && (
              <span className="ml-1 text-[8px] font-normal text-white/60">
                {used}/{cap}
              </span>
            )}
          </div>
          <div className="text-[8px] leading-none text-white/55">{destroyed ? tr(lang, 'board.destroyed') : sub}</div>
          {badge && <div className="mt-0.5 rounded bg-red-950/90 px-1 text-[8px] font-bold uppercase text-red-300">{badge}</div>}
          {doomed && (
            <div className="absolute left-1/2 top-full z-10 -mt-px -translate-x-1/2 whitespace-nowrap rounded-b bg-red-600 px-1.5 text-[8px] font-bold uppercase leading-[11px] tracking-wide text-white">
              {tr(lang, 'board.doomBadge')}
            </div>
          )}
        </div>
      </div>
    </>
  );
}

export function FjordLabel({ id, game, lang, drop }: { id: FjordId; game: GameState; lang: Lang; drop?: DropInfo }) {
  const f = FJORDS[id];
  const alive = isFjordAlive(game, id);
  const badge = drop && !drop.ok && drop.reason ? tr(lang, BADGE_KEY[drop.reason] ?? 'badge.full') : null;
  return (
    <div className="pointer-events-none absolute" style={{ left: f.label.x, top: f.label.y }}>
      <div
        className={`-translate-x-1/2 -translate-y-1/2 rounded border px-1 text-[9px] font-semibold ${
          alive ? 'border-sky-300/40 bg-sky-950/70 text-sky-100' : 'border-red-900 bg-black/80 text-red-300 line-through'
        }`}
      >
        ⚓ {placeLabel(lang, id)}
        {badge && <span className="ml-1 text-red-300">· {badge}</span>}
      </div>
    </div>
  );
}

/** Detail popover for a province: strengths per clan, reward and pillage actions. */
export function ProvincePanel({ id, onClose }: { id: ProvinceId; onClose: () => void }) {
  const game = useStore((s) => s.game)!;
  const lang = useStore((s) => s.lang);
  const act = useStore((s) => s.act);
  const p = PROVINCES[id];
  const pill = game.pillage[id];
  const destroyed = isDestroyed(game, id);
  const pend = game.pending;
  const viewerActing = pend?.t === 'action' && game.players[pend.clan].control === 'human';
  const clan = pend?.clan as ClanId | undefined;
  const canPillage = viewerActing && clan && validate(game, { type: 'PILLAGE', clan, place: id }) === null;
  const canChallenge =
    viewerActing && clan && hasEffect(game, clan, 'tyr_challenge') && validate(game, { type: 'PILLAGE', clan, place: id, challenge: true }) === null;

  return (
    <div className="absolute right-3 top-3 z-20 w-64 rounded-xl border border-edge bg-panel/95 p-3 text-sm shadow-2xl">
      <div className="flex items-start justify-between">
        <div>
          <div className="font-display text-lg font-bold">{lang === 'zh' ? p.zh : p.name}</div>
          <div className="text-xs text-white/50">
            {lang === 'zh' ? p.name : p.zh} · {REGION_NAMES[p.region][lang]}
          </div>
        </div>
        <button className="text-white/50 hover:text-white" onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="mt-2 space-y-1 text-xs text-white/80">
        {destroyed ? (
          <div className="font-bold text-red-400">{tr(lang, 'board.destroyed')}</div>
        ) : (
          <>
            <div>
              {tr(lang, 'board.reward')}: <b style={{ color: rewardColor(pill.reward) }}>{rewardText(lang, pill.reward)}</b>{' '}
              {pill.pillaged && <span className="text-white/50">({tr(lang, 'board.pillaged')})</span>}
            </div>
            {id !== 'yggdrasil' && (
              <div>
                {tr(lang, 'board.villages', { used: villageCap(game, id) - emptyVillages(game, id), cap: villageCap(game, id) })}
              </div>
            )}
            <div className="mt-2 space-y-1">
              {game.seats.map((c) => {
                const n = figuresInProvinceArea(game, id).filter((f) => f.owner === c).length;
                return (
                  <div key={c} className="flex items-center gap-2">
                    <span className="h-3 w-3 rounded-full" style={{ background: CLANS[c].color }} />
                    <span className="flex-1">{clanName(lang, c)}</span>
                    <span className="text-white/60">
                      {n} · STR {clanStrengthIn(game, c, id)}
                    </span>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>
      {(canPillage || canChallenge) && clan && (
        <div className="mt-3 flex flex-col gap-1.5">
          {canPillage && (
            <button
              className="rounded-lg bg-gold px-3 py-1.5 text-sm font-bold text-black hover:brightness-110"
              onClick={() => {
                act({ type: 'PILLAGE', clan, place: id });
                onClose();
              }}
            >
              ⚔ {tr(lang, 'prompt.pillage', { place: placeLabel(lang, id) })}
            </button>
          )}
          {canChallenge && (
            <button
              className="rounded-lg border border-gold px-3 py-1.5 text-sm font-bold text-gold hover:bg-gold/10"
              onClick={() => {
                act({ type: 'PILLAGE', clan, place: id, challenge: true });
                onClose();
              }}
            >
              {tr(lang, 'prompt.challenge')}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

export type { PlaceId };

import { isFjord } from '../data/map';
import { execBattleStep, startPillage } from './battle';
import { addLog, canRaise, gainGlory, pushFront, shipGloryFor, startDestroy } from './mutators';
import { advance, execPhaseStep, ragnarokGlory } from './phases';
import {
  eligibleReserve,
  emptyVillages,
  figuresAt,
  hasEffect,
  hasPresence,
  isDestroyed,
  isHornsFull,
  monsterMeta,
} from './selectors';
import type { DestroyCause, GameState, Step } from './types';
import { STAT_IDS } from './types';

/** Causes that Frigga's Protection may prevent (involuntary, non-Ragnarök destruction). */
const PROTECTABLE: ReadonlySet<DestroyCause> = new Set(['battle_loss', 'smite', 'troll', 'fire_giant']);
/** Causes from which a Völur Witch may retreat to Yggdrasil. */
const RETREATABLE: ReadonlySet<DestroyCause> = new Set(['battle_loss', 'smite', 'troll', 'fire_giant', 'ragnarok']);

type DestroyStep = Extract<Step, { k: 'destroy' }>;
type InvadeStep = Extract<Step, { k: 'invadeEffects' }>;

export function runQueue(s: GameState): void {
  let guard = 0;
  while (!s.pending && s.phase !== 'gameover') {
    if (++guard > 20000) throw new Error('Engine loop guard tripped');
    const step = s.queue.shift();
    if (step) {
      execStep(s, step);
    } else {
      const before = `${s.phase}|${s.queue.length}`;
      advance(s);
      if (!s.pending && s.queue.length === 0 && before === `${s.phase}|0`) {
        // advance() made no progress: avoid spinning forever.
        break;
      }
    }
  }
}

function execStep(s: GameState, step: Step): void {
  switch (step.k) {
    case 'destroy':
      return execDestroy(s, step);
    case 'invadeEffects':
      return execInvadeEffects(s, step);
    case 'statChoice': {
      let options = STAT_IDS.filter((st) => canRaise(s, step.clan, st) && !(step.exclude ?? []).includes(st));
      if (!options.length) options = STAT_IDS.filter((st) => canRaise(s, step.clan, st));
      if (!options.length) return;
      s.pending = { t: 'statChoice', clan: step.clan, reason: step.reason, options };
      return;
    }
    case 'battle':
    case 'bSmite':
    case 'bTide':
    case 'bCompare':
    case 'bLosers':
    case 'bBlessing':
    case 'bRewards':
    case 'bGlory':
    case 'bCards':
    case 'bEnd':
      return execBattleStep(s, step);
    default:
      return execPhaseStep(s, step);
  }
}

// ---------------------------------------------------------------------------------------------
// Destruction pipeline: protect -> retreat -> apply
// ---------------------------------------------------------------------------------------------

function execDestroy(s: GameState, step: DestroyStep): void {
  step.ids = step.ids.filter((id) => s.figures[id].loc.t === 'place');
  if (step.ids.length === 0) return;

  if (step.stage === 'protect') {
    if (PROTECTABLE.has(step.cause)) {
      for (const clan of s.seats) {
        if (step.asked.includes(clan)) continue;
        step.asked.push(clan);
        const mine = step.ids.filter((id) => s.figures[id].owner === clan);
        if (mine.length && hasEffect(s, clan, 'frigga_protection') && s.players[clan].rage >= 1) {
          s.pending = { t: 'protect', clan, ids: mine, cause: step.cause };
          pushFront(s, step);
          return;
        }
      }
    }
    step.stage = 'retreat';
    step.asked = [];
  }

  if (step.stage === 'retreat') {
    if (RETREATABLE.has(step.cause)) {
      for (const id of step.ids) {
        if (step.asked.includes(id)) continue;
        const f = s.figures[id];
        if (monsterMeta(f)?.retreat && f.loc.t === 'place' && f.loc.id !== 'yggdrasil' && !isFjord(f.loc.id)) {
          step.asked.push(id);
          s.pending = { t: 'retreat', clan: f.owner, figureId: id };
          pushFront(s, step);
          return;
        }
      }
    }
    step.stage = 'apply';
  }

  const perOwner: Record<string, number> = {};
  for (const id of step.ids) {
    const f = s.figures[id];
    const dragon = shipGloryFor(s, f);
    f.loc = { t: 'valhalla' };
    perOwner[f.owner] = (perOwner[f.owner] ?? 0) + 1;
    let g = dragon;
    if (step.cause === 'ragnarok') {
      g += ragnarokGlory(s.age) * (hasEffect(s, f.owner, 'odin_inspiration') ? 2 : 1);
    }
    if (g > 0) {
      gainGlory(s, f.owner, g);
      addLog(s, 'log.gloryGain', { clan: f.owner, n: g });
    }
  }
  if (s.battle) s.battle.destroyedIds.push(...step.ids);
  for (const [clan, n] of Object.entries(perOwner)) addLog(s, 'log.destroyed', { clan, n, cause: step.cause });
}

// ---------------------------------------------------------------------------------------------
// Invade side effects: Troll / Fire Giant, Frigga's Succor, Thor's Domain
// ---------------------------------------------------------------------------------------------

function execInvadeEffects(s: GameState, step: InvadeStep): void {
  const fig = s.figures[step.figureId];
  const place = step.place;
  if (fig.loc.t !== 'place' || fig.loc.id !== place) return;

  if (step.stage === 0) {
    const mode = monsterMeta(fig)?.onInvade;
    if (mode && !isFjord(place)) {
      const enemies = figuresAt(s, place).filter(
        (f) => f.owner !== step.clan && (mode === 'warriors' ? f.kind === 'warrior' : f.kind !== 'monster'),
      );
      pushFront(s, { ...step, stage: 1 });
      startDestroy(s, enemies.map((f) => f.id), mode === 'warriors' ? 'troll' : 'fire_giant');
      return;
    }
    step.stage = 1;
  }

  if (step.stage === 1) {
    if (
      !isFjord(place) &&
      hasEffect(s, step.clan, 'frigga_succor') &&
      eligibleReserve(s, step.clan, 'warrior') &&
      emptyVillages(s, place) > 0 &&
      !isHornsFull(s, step.clan)
    ) {
      s.pending = { t: 'succor', clan: step.clan, place };
      pushFront(s, { ...step, stage: 2 });
      return;
    }
    step.stage = 2;
  }

  if (step.stage === 2) {
    if (
      !isFjord(place) &&
      hasEffect(s, step.clan, 'thor_domain') &&
      s.players[step.clan].rage >= 2 &&
      !isDestroyed(s, place) &&
      !s.pillage[place].pillaged &&
      hasPresence(s, step.clan, place)
    ) {
      s.pending = { t: 'thorsDomain', clan: step.clan, place };
    }
  }
}

export { startPillage };

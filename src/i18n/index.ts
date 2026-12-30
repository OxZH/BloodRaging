import { CLANS } from '../data/clans';
import { PROVINCES, isFjord } from '../data/map';
import { cardDef } from '../engine/effectRegistry';
import type { ClanId, LogEntry, PlaceId } from '../engine/types';
import { en } from './en';
import { zh } from './zh';

export type Lang = 'en' | 'zh';

const DICTS: Record<Lang, Record<string, string>> = { en, zh };

export function tr(lang: Lang, key: string, params?: Record<string, string | number>): string {
  const raw = DICTS[lang][key] ?? en[key] ?? key;
  if (!params) return raw;
  return raw.replace(/\{(\w+)\}/g, (_, k: string) => (k in params ? String(params[k]) : `{${k}}`));
}

export function clanName(lang: Lang, clan: ClanId): string {
  return lang === 'zh' ? CLANS[clan].zh : CLANS[clan].name;
}

export function placeLabel(lang: Lang, id: PlaceId): string {
  if (isFjord(id)) {
    const dir = id.slice(6);
    const zhDir: Record<string, string> = { west: '西部', north: '北部', sw: '西南', se: '东南' };
    return lang === 'zh' ? `${zhDir[dir] ?? dir}峡湾` : `Fjord ${dir.toUpperCase()}`;
  }
  return lang === 'zh' ? PROVINCES[id].zh : PROVINCES[id].name;
}

export function cardName(lang: Lang, defId: string): string {
  const d = cardDef(defId);
  return lang === 'zh' ? d.zh : d.name;
}

/** Secondary-language subtitle (English names stay visible while playing in Chinese and vice versa). */
export function cardSubtitle(lang: Lang, defId: string): string {
  const d = cardDef(defId);
  return lang === 'zh' ? d.name : d.zh;
}

export function effectText(lang: Lang, defId: string): string {
  return tr(lang, `fx.${cardDef(defId).effect}`);
}

export function kindLabel(lang: Lang, kind: string): string {
  if (kind in { warrior: 1, leader: 1, ship: 1, monster: 1 }) return tr(lang, `kind.${kind}`);
  try {
    return cardName(lang, kind);
  } catch {
    return kind;
  }
}

/** Render a structured log entry into a localized sentence. */
export function formatLog(lang: Lang, entry: LogEntry): string {
  const p: Record<string, string | number> = {};
  for (const [k, v] of Object.entries(entry.params)) {
    if (k === 'clan' || k === 'from' && entry.key !== 'log.march') p[k] = clanName(lang, v as ClanId);
    else if (k === 'place' || (k === 'from' && entry.key === 'log.march') || k === 'to') p[k] = placeLabel(lang, v as PlaceId);
    else if (k === 'card') p[k] = cardName(lang, String(v));
    else if (k === 'kind') p[k] = kindLabel(lang, String(v));
    else if (k === 'stat') p[k] = tr(lang, `stat.${v}`);
    else if (k === 'cause') p[k] = tr(lang, `cause.${v}`);
    else p[k] = v;
  }
  return tr(lang, entry.key, p);
}

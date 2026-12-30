import type { Age, CardDef, CardType, EffectId, UnitSlot } from '../engine/types';

/**
 * Base game card data: 3 x 34 = 102 cards for the 4-player game (9 Monsters total).
 * Every card is driven through `effect` (see engine/effectRegistry.ts); never by name.
 */

interface Opts {
  copies?: number;
  str?: number | 'X';
  cost?: number;
  glory?: number;
  slot?: UnitSlot;
}

function mk(age: Age, type: CardType, name: string, zh: string, effect: EffectId, o: Opts = {}): CardDef {
  const slug = name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
  return { id: `a${age}-${slug}`, name, zh, age, type, effect, copies: o.copies ?? 1, ...o } as CardDef;
}

const battle = (age: Age, name: string, zh: string, effect: EffectId, str: number | 'X', copies = 1) =>
  mk(age, 'battle', name, zh, effect, { str, copies });
const clan = (age: Age, name: string, zh: string, effect: EffectId, cost: number) =>
  mk(age, 'clan', name, zh, effect, { cost });
const unit = (age: Age, name: string, zh: string, effect: EffectId, slot: UnitSlot, str: number, cost: number) =>
  mk(age, 'unit', name, zh, effect, { slot, str, cost });
const quest = (age: Age, name: string, zh: string, effect: EffectId, glory: number, copies = 1) =>
  mk(age, 'quest', name, zh, effect, { glory, copies });

const questSet = (age: Age, g: [number, number, number, number, number]): CardDef[] => [
  quest(age, 'AlfHeim!', '亚尔夫海姆！', 'quest_alfheim', g[0], 2),
  quest(age, 'Glorious Death!', '光荣之死！', 'quest_death', g[1], 2),
  quest(age, 'Jotunheim!', '约顿海姆！', 'quest_jotunheim', g[2], 2),
  quest(age, 'Manheim!', '曼海姆！', 'quest_manheim', g[3], 2),
  quest(age, 'Yggdrasil!', '世界树！', 'quest_yggdrasil', g[4], 1),
];

export const AGE1_CARDS: CardDef[] = [
  // Battle (13)
  battle(1, "Frigga's Grace", '弗丽嘉的恩典', 'frigga_grace', 2, 2),
  battle(1, "Heimdall's Sight", '海姆达尔的视线', 'heimdall_sight', 'X'),
  battle(1, "Loki's Trickery", '洛基的诡计', 'loki_trickery', 0, 2),
  battle(1, "Odin's Smite", '奥丁的惩击', 'odin_smite', 1, 2),
  battle(1, "Thor's Hammer", '索尔之锤', 'thor_hammer', 2),
  battle(1, "Tyr's Bash", '提尔重击', 'vanilla', 2),
  battle(1, "Tyr's Crush", '提尔粉碎', 'vanilla', 4),
  battle(1, "Tyr's Smash", '提尔猛击', 'vanilla', 3, 2),
  battle(1, "Tyr's Smite", '提尔痛击', 'vanilla', 5),
  // Clan upgrades (6)
  clan(1, "Frigga's Charm", '弗丽嘉的魅力', 'frigga_charm', 0),
  clan(1, "Frigga's Succor", '弗丽嘉的援助', 'frigga_succor', 2),
  clan(1, "Loki's Blessing", '洛基的祝福', 'loki_blessing', 1),
  clan(1, "Loki's Domain", '洛基的领域', 'loki_domain', 1),
  clan(1, "Thor's Glory", '索尔的荣耀', 'thor_glory', 2),
  clan(1, "Tyr's Domain", '提尔的领域', 'tyr_domain', 0),
  // Unit upgrades (6)
  unit(1, 'Dwarf Chieftain', '矮人酋长', 'dwarf_chieftain', 'monster', 2, 0),
  unit(1, 'Sea Serpent', '海蛇', 'sea_serpent', 'monster', 3, 3),
  unit(1, 'Troll', '巨魔', 'troll', 'monster', 2, 2),
  unit(1, "Loki's Dragons", '洛基之龙', 'loki_dragons', 'ship', 2, 2),
  unit(1, 'Brothers in Arms', '兄弟连', 'brothers_in_arms', 'warrior', 1, 1),
  unit(1, 'Lord of Hammers', '战锤领主', 'lord_hammers', 'leader', 3, 3),
  // Quests (9)
  ...questSet(1, [5, 6, 5, 5, 6]),
];

export const AGE2_CARDS: CardDef[] = [
  // Battle (13)
  battle(2, "Heimdall's Eye", '海姆达尔之眼', 'heimdall_eye', 2, 3),
  battle(2, "Heimdall's Watch", '海姆达尔的守望', 'heimdall_watch', 0),
  battle(2, "Loki's Backstab", '洛基的背刺', 'loki_backstab', 0, 2),
  battle(2, "Odin's Tide", '奥丁之潮', 'odin_tide', 1, 2),
  battle(2, "Thor's Oath", '索尔的誓言', 'thor_oath', 1),
  battle(2, "Tyr's Crush", '提尔粉碎', 'vanilla', 4),
  battle(2, "Tyr's Rage", '提尔之怒', 'vanilla', 6),
  battle(2, "Tyr's Smash", '提尔猛击', 'vanilla', 3),
  battle(2, "Tyr's Smite", '提尔痛击', 'vanilla', 5),
  // Clan upgrades (6)
  clan(2, "Frigga's Protection", '弗丽嘉的庇护', 'frigga_protection', 0),
  clan(2, "Loki's Eminence", '洛基的显赫', 'loki_eminence', 2),
  clan(2, "Odin's Inspiration", '奥丁的启示', 'odin_inspiration', 2),
  clan(2, "Thor's Domain", '索尔的领地', 'thor_domain', 1),
  clan(2, "Tyr's Challenge", '提尔的挑战', 'tyr_challenge', 0),
  clan(2, "Tyr's Prowess", '提尔的勇武', 'tyr_prowess', 2),
  // Unit upgrades (6)
  unit(2, 'Dark Elf', '黑暗精灵', 'dark_elf', 'monster', 1, 1),
  unit(2, 'Fire Giant', '火巨人', 'fire_giant', 'monster', 4, 4),
  unit(2, 'Valkyrie', '女武神', 'valkyrie', 'monster', 2, 2),
  unit(2, 'Fire Dragons', '火龙', 'fire_dragons', 'ship', 2, 2),
  unit(2, 'Experts in Arms', '精锐战士', 'experts_in_arms', 'warrior', 2, 2),
  unit(2, 'Lord of Axes', '战斧领主', 'lord_axes', 'leader', 3, 3),
  // Quests (9)
  ...questSet(2, [7, 8, 7, 7, 8]),
];

export const AGE3_CARDS: CardDef[] = [
  // Battle (13)
  battle(3, "Heimdall's Gaze", '海姆达尔的凝视', 'heimdall_gaze', 3, 2),
  battle(3, "Heimdall's Watch", '海姆达尔的守望', 'heimdall_watch', 0),
  battle(3, "Loki's Poison", '洛基的毒药', 'loki_poison', 0),
  battle(3, "Odin's Judgement", '奥丁的审判', 'odin_judgement', 2, 2),
  battle(3, "Thor's Ascension", '索尔的升华', 'thor_ascension', 1, 2),
  battle(3, "Thor's Primacy", '索尔的至尊', 'thor_primacy', 3, 2),
  battle(3, "Tyr's Crush", '提尔粉碎', 'vanilla', 4),
  battle(3, "Tyr's Rage", '提尔之怒', 'vanilla', 6),
  battle(3, "Tyr's Smite", '提尔痛击', 'vanilla', 5),
  // Clan upgrades (6)
  clan(3, "Frigga's Domain", '弗丽嘉的领地', 'frigga_domain', 0),
  clan(3, "Frigga's Sacrifice", '弗丽嘉的献祭', 'frigga_sacrifice', 1),
  clan(3, "Loki's Wrath", '洛基的愤怒', 'loki_wrath', 3),
  clan(3, "Odin's Throne", '奥丁的王座', 'odin_throne', 2),
  clan(3, "Thor's Conquest", '索尔的征服', 'thor_conquest', 3),
  clan(3, "Tyr's Wrath", '提尔的怒火', 'tyr_wrath', 1),
  // Unit upgrades (6)
  unit(3, 'Frost Giant', '霜巨人', 'frost_giant', 'monster', 4, 4),
  unit(3, 'Soldier of Hel', '海拉战士', 'soldier_hel', 'monster', 3, 0),
  unit(3, 'Völur Witch', '沃卢女巫', 'volur_witch', 'monster', 3, 3),
  unit(3, 'Eternal Dragons', '永恒之龙', 'eternal_dragons', 'ship', 2, 2),
  unit(3, 'Masters in Arms', '武艺大师', 'masters_in_arms', 'warrior', 2, 2),
  unit(3, 'Lord of Spears', '长矛领主', 'lord_spears', 'leader', 3, 3),
  // Quests (9)
  ...questSet(3, [9, 11, 9, 9, 10]),
];

export const BASE_CARDS: CardDef[] = [...AGE1_CARDS, ...AGE2_CARDS, ...AGE3_CARDS];

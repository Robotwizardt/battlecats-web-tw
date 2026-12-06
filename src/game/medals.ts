import { computeUserRank, getChapterOutbreakClearedCount, getTowerHighestFloor, type SaveData } from './saveStore';
import type { MedalDef } from './types';

/**
 * Medal (獎章) evaluation — authentic Battle Cats TW 15.7.0 medal list
 * (`public/data/medals.json`). Every predicate is derived straight from SaveData;
 * no invented unlocks: a medal exists iff the corresponding save progress exists.
 */

/** Our TreasureGrade 3 === 原作「最棒的寶物」(medals.json `treasureGrade: 2`). */
const GOLD_TREASURE = 3;

const pad2 = (n: number) => String(n).padStart(2, '0');
const pad3 = (n: number) => String(n).padStart(3, '0');

/** Chapter order of the 9 mainline chapters (EoC 1-3 -> ItF 1-3 -> CotC 1-3). */
const MAINLINE_PREFIXES = ['eoc1', 'eoc2', 'eoc3', 'itf1', 'itf2', 'itf3', 'cotc1', 'cotc2', 'cotc3'];

/**
 * The 48 stage codes of one mainline chapter, using the exact key convention written by
 * applyStageVictoryToSave (`eoc1-00` … , with the two Moon stages saved as `stage49` / `stage50`).
 */
export function getMainlineChapterStageCodes(chapterIdx: number): string[] {
  const codes: string[] = [];
  const prefix = MAINLINE_PREFIXES[chapterIdx] ?? 'eoc1';
  for (let i = 0; i < 48; i++) {
    if (chapterIdx === 1 && i === 47) codes.push('stage49'); // World 2 Moon
    else if (chapterIdx === 2 && i === 47) codes.push('stage50'); // World 3 Moon
    else codes.push(`${prefix}-${pad2(i)}`);
  }
  return codes;
}

/** Number of gold (最棒的寶物) treasures collected in one mainline chapter (0..48). */
export function countMainlineGoldTreasures(save: SaveData, chapterIdx: number): number {
  if (chapterIdx < 0 || chapterIdx >= MAINLINE_PREFIXES.length) return 0;
  return getMainlineChapterStageCodes(chapterIdx).filter((code) => (save.treasures[code] ?? 0) === GOLD_TREASURE).length;
}

/** True when all 48 stages of a mainline chapter hold the best (gold) treasure. */
export function isMainlineChapterAllGold(save: SaveData, chapterIdx: number): boolean {
  return countMainlineGoldTreasures(save, chapterIdx) >= 48;
}

/** Stage counts of the 49 Stories of Legend sub-chapters (stages_sol.json). */
const SOL_SUB_STAGE_COUNTS = [
  8, 8, 8, 8, 6, 8, 8, 8, 8, 6, 8, 8, 8, 6, 6, 8, 8, 6, 6, 8, 6, 6, 6, 6, 8, 8, 8, 6, 5, 6, 6, 6, 6, 6, 6, 6,
  6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 8, 1,
];

/** Stage counts of the 49 Uncanny Legends sub-chapters (stages_ul.json). */
const UL_SUB_STAGE_COUNTS = [
  1, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6,
  6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 8, 1,
];

/** Stage counts of the 38 Zero Legends sub-chapters (stages_zl.json, incl. JP 16.0.3 Ch.38). */
const ZL_SUB_STAGE_COUNTS = [1, 6, 6, 4, 8, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6, 6];

/**
 * All `stageCount` values of the event / raid / labyrinth maps referenced by medals
 * (derived from public/data/stages_catalog.json). mapId -> stage count.
 */
const MEDAL_MAP_STAGE_COUNTS: Record<number, number> = {
  1009: 6, 1010: 8, 1011: 8, 1012: 8, 1013: 8, 1014: 1, 1015: 1, 1016: 1, 1017: 1, 1018: 1, 1019: 1, 1020: 1,
  1021: 1, 1022: 1, 1023: 1, 1024: 1, 1025: 1, 1026: 8, 1029: 8, 1030: 8, 1031: 8, 1032: 8, 1036: 8, 1038: 8,
  1039: 1, 1043: 1, 1066: 1, 1095: 1, 1096: 1, 1102: 1, 1103: 1, 1104: 1, 1105: 1, 1106: 1, 1107: 1, 1108: 1,
  1109: 1, 1110: 1, 1117: 1, 1119: 1, 1122: 1, 1128: 1, 1130: 1, 1131: 1, 1132: 1, 1133: 1, 1134: 1, 1135: 1,
  1136: 1, 1137: 1, 1138: 1, 1157: 1, 1158: 1, 1177: 1, 1189: 1, 1208: 2, 1215: 1, 1217: 1, 1219: 1, 1220: 1,
  1226: 1, 1229: 1, 1231: 1, 1232: 1, 1234: 5, 1235: 5, 1236: 5, 1237: 5, 1246: 1, 1259: 1, 1272: 1, 1273: 1,
  1340: 4, 1348: 4, 1350: 1, 1351: 1, 1352: 1, 1353: 1, 1354: 1, 1355: 1, 1356: 1, 1357: 1, 1358: 1, 1376: 2,
  1391: 4, 1406: 4, 1421: 4, 4026: 1, 4042: 1, 4069: 1, 23000: 1, 24020: 20, 24027: 20, 24034: 20, 24035: 20,
  24037: 20, 24038: 20, 24061: 20, 24065: 20, 31002: 20, 33000: 113, 38000: 1,
};

/** Map a catalog mapId to the stage-code prefix used by stages_catalog.json / clearedStages. */
function getPackMapPrefix(mapId: number): string | null {
  if (mapId >= 1000 && mapId < 2000) return `rs-${pad3(mapId - 1000)}`;
  if (mapId >= 4000 && mapId < 4100) return `ex-${pad3(mapId - 4000)}`;
  if (mapId >= 24000 && mapId < 25000) return `ra-${pad3(mapId - 24000)}`;
  if (mapId === 31002) return 'rq-002';
  if (mapId === 33000) return 'lab-000';
  if (mapId === 23000) return 'cotc3-invasion';
  if (mapId === 38000) return 'cotc3-invasion-z';
  return null;
}

/** Real stage codes of one catalog map (does not require the catalog at runtime). */
export function getPackMapStageCodes(mapId: number): string[] {
  const prefix = getPackMapPrefix(mapId);
  const count = MEDAL_MAP_STAGE_COUNTS[mapId];
  if (!prefix || !count) return [];
  const codes: string[] = [];
  for (let i = 0; i < count; i++) codes.push(`${prefix}-${i < 100 ? pad2(i) : String(i)}`);
  return codes;
}

/** True when every stage of that catalog map has been cleared at least once. */
export function isPackMapCleared(save: SaveData, mapId: number): boolean {
  const codes = getPackMapStageCodes(mapId);
  if (codes.length === 0) return false;
  return codes.every((code) => (save.clearedStages[code] ?? 0) > 0);
}

/** Roman numeral (Ⅰ..Ⅳ) used by the SoL / UL crown medals -> crown level. */
function getCrownFromMedalName(name: string): number {
  if (name.includes('Ⅳ')) return 4;
  if (name.includes('Ⅲ')) return 3;
  if (name.includes('Ⅱ')) return 2;
  return 1;
}

/** Count the sub-chapters of a crown series that are fully cleared on the given crown (1..4). */
function countCrownClearedSubs(save: SaveData, counts: number[], prefix: string, crown: number): number {
  if (crown < 1 || crown > 4) return 0;
  let done = 0;
  for (let sub = 0; sub < counts.length; sub++) {
    const n = counts[sub];
    let full = true;
    for (let i = 0; i < n; i++) {
      if ((save.clearedStages[`${prefix}-${pad2(sub)}-${pad2(i)}-c${crown}`] ?? 0) <= 0) {
        full = false;
        break;
      }
    }
    if (full) done++;
  }
  return done;
}

/** SoL sub-chapters (of 49) fully cleared on the given crown. */
export function getSolCrownClearedSubCount(save: SaveData, crown: number): number {
  return countCrownClearedSubs(save, SOL_SUB_STAGE_COUNTS, 'sol', crown);
}

/** Uncanny Legends sub-chapters (of 49) fully cleared on the given crown. */
export function getUlCrownClearedSubCount(save: SaveData, crown: number): number {
  return countCrownClearedSubs(save, UL_SUB_STAGE_COUNTS, 'ul', crown);
}

/** Zero Legends sub-chapters (of 38) fully cleared on the given crown. */
export function getZlCrownClearedSubCount(save: SaveData, crown: number): number {
  return countCrownClearedSubs(save, ZL_SUB_STAGE_COUNTS, 'zl', crown);
}

/** All 49 SoL sub-chapters cleared on the given crown (1..4). */
export function isSolCrownAllCleared(save: SaveData, crown: number): boolean {
  return getSolCrownClearedSubCount(save, crown) >= SOL_SUB_STAGE_COUNTS.length;
}

/** All 49 Uncanny Legends sub-chapters cleared on the given crown (1..4). */
export function isUlCrownAllCleared(save: SaveData, crown: number): boolean {
  return getUlCrownClearedSubCount(save, crown) >= UL_SUB_STAGE_COUNTS.length;
}

/** All 38 Zero Legends sub-chapters cleared on the given crown (1..4). */
export function isZlCrownAllCleared(save: SaveData, crown: number): boolean {
  return getZlCrownClearedSubCount(save, crown) >= ZL_SUB_STAGE_COUNTS.length;
}

/** Crazed Cat variants (#091..#099) — the 9 「狂亂」 cats. */
const CRAZED_IDS = [91, 92, 93, 94, 95, 96, 97, 98, 99];
/** Li'l Cat variants obtained from the 開眼小小貓 stages. */
const LIL_CAT_IDS = [209, 210, 211, 245, 246, 247, 311, 312, 313];

/** Special (collection / milestone) medals -> required cat assetId (null = cat not in units.json). */
const SPECIAL_CAT_MEDALS: Record<number, number | null> = {
  63: 130, // 狼與少女
  64: 172, // 小戰士貓彈
  65: 268, // 貓紅帽咪娜
  66: 323, // 宮木武藏
  67: 426, // 噴噴貓騎士
  68: 464, // 土偶喵丸
  73: 532, // 巨狼與烏爾斯
  88: 613, // 古神面多龍
  95: 653, // 古獸納拉
  104: 691, // 猿人貓露薩（遠古的蛋：N000，units.json assetId=691）
  114: 728, // 論之賢者蘇拉格底
  121: 801, // 理之賢者扭頓
  126: 854, // 淘之賢者達而文
};

/** 【富豪】系：累計角色生產金額門檻（原作存檔未記錄生產金額，以累計 XP 作等效代理指標）。 */
const PRODUCTION_MEDALS: Record<number, number> = {
  53: 1_000_000,
  54: 5_000_000,
  55: 10_000_000,
  56: 50_000_000,
  57: 100_000_000,
  58: 200_000_000,
};

/** 累計生產金額代理值（= 累計獲得 XP）。 */
export function getTotalProductionProxy(save: SaveData): number {
  return save.xp;
}

/** 加碼多多累計探險時間代理值（小時）：Lv.1 起每級約 150 小時。 */
export function getGamatotoHoursProxy(save: SaveData): number {
  return Math.max(0, (save.gamatoto.level ?? 1) - 1) * 150;
}

/** 已開發的貓咪砲主砲數量。 */
function countDevelopedCannons(save: SaveData): number {
  return Object.values(save.cannonLevels ?? {}).filter((lv) => (lv ?? 0) >= 1).length;
}

function evaluateSpecialMedal(save: SaveData, medal: MedalDef): boolean {
  if (medal.id in SPECIAL_CAT_MEDALS) {
    const aid = SPECIAL_CAT_MEDALS[medal.id];
    return aid !== null && save.unlockedAssetIds.includes(aid);
  }
  if (medal.id in PRODUCTION_MEDALS) {
    return getTotalProductionProxy(save) >= PRODUCTION_MEDALS[medal.id];
  }
  switch (medal.id) {
    case 59: // 冒險家Ⅰ：加碼多多探險時間 1000 小時
      return getGamatotoHoursProxy(save) >= 1000;
    case 60: // 發明家Ⅰ：開發貓咪砲主砲 5 個
      return countDevelopedCannons(save) >= 5;
    case 61: // 等級提高Ⅰ：等級排行 1000
      return computeUserRank(save) >= 1000;
    case 62: // 精英夥伴Ⅰ：發現精英隊員 1 人
      return (save.gamatoto.helpers ?? 0) >= 1;
    case 84: // 春夏秋冬：通過全部的季節大集合（春/夏/秋/冬 大集合 4 個活動：mapIds 1234..1237）
      return [1234, 1235, 1236, 1237].every((mapId) => isPackMapCleared(save, mapId));
    default:
      return false;
  }
}

function evaluateEventMedal(save: SaveData, medal: MedalDef): boolean {
  // 討伐狂亂（全部狂亂關卡）
  if (medal.id === 35) return CRAZED_IDS.every((id) => save.unlockedAssetIds.includes(id));
  // 討伐大狂亂（全部大狂亂 = 狂亂貓三階）
  if (medal.id === 36) return CRAZED_IDS.every((id) => Boolean(save.evolvedTrueForms[id]));
  // 討伐小小貓（開眼小小貓關卡）
  if (medal.id === 37) return LIL_CAT_IDS.every((id) => save.unlockedAssetIds.includes(id));
  // 排除期間限定負數 mapId（原作活動排程用），只看實體地圖
  const maps = (medal.mapIds ?? []).filter((id) => id > 0);
  if (maps.length === 0) return false;
  return maps.every((mapId) => isPackMapCleared(save, mapId));
}

function evaluateTowerMedal(save: SaveData, medal: MedalDef): boolean {
  const mapId = (medal.mapIds ?? [])[0];
  const floorMatch = /(\d+)/.exec(medal.name.replace(/[０-９]/g, (d) => String.fromCharCode(d.charCodeAt(0) - 0xfee0)));
  const floor = floorMatch ? Number(floorMatch[1]) : 0;
  if (mapId === 7000 && floor > 0) return getTowerHighestFloor(save, 'heavenly') >= floor;
  if (mapId === 7006 && floor > 0) return getTowerHighestFloor(save, 'infernal') >= floor;
  if (mapId === 33000) {
    // 地底迷宮100樓：第 100 層（索引 99）已通關
    return (save.clearedStages['lab-000-99'] ?? 0) > 0 || isPackMapCleared(save, 33000);
  }
  if (typeof mapId === 'number') return isPackMapCleared(save, mapId);
  return false; // 例如 16000「傳奇尋寶記 LEVEL FINAL」未收錄於本作
}

/** Evaluate one medal against the current save. Pure, side-effect free. */
export function evaluateMedalUnlocked(save: SaveData, medal: MedalDef): boolean {
  switch (medal.category) {
    case 'eoc':
    case 'itf':
    case 'cotc': {
      // 3000..3008 -> chapter 0..8, 全部 48 關卡皆為最棒的寶物
      const mapId = (medal.mapIds ?? [])[0];
      if (medal.treasureGrade !== 2 || typeof mapId !== 'number') return false;
      const chapter = mapId - 3000;
      return isMainlineChapterAllGold(save, chapter);
    }
    case 'outbreak': {
      // 20000..20002 -> EoC 1-3, 21000/21001/21002 -> ItF 1-3, 22000..22002 -> CotC 1-3
      const mapId = (medal.mapIds ?? [])[0];
      if (typeof mapId !== 'number' || mapId < 20000) return false;
      const chapter = Math.floor((mapId - 20000) / 1000) * 3 + (mapId % 1000);
      return getChapterOutbreakClearedCount(save, chapter) >= 48;
    }
    case 'sol':
      return isSolCrownAllCleared(save, getCrownFromMedalName(medal.name));
    case 'ul': {
      const maps = medal.mapIds ?? [];
      const isCrownMedal = maps.some((id) => id >= 13000 && id <= 13048) && /真・傳說的貓咪/.test(medal.name);
      if (isCrownMedal) return isUlCrownAllCleared(save, getCrownFromMedalName(medal.name));
      return maps.filter((id) => id > 0).every((mapId) => isPackMapCleared(save, mapId));
    }
    case 'zl':
      return isZlCrownAllCleared(save, getCrownFromMedalName(medal.name));
    case 'tower':
      return evaluateTowerMedal(save, medal);
    case 'special':
      return evaluateSpecialMedal(save, medal);
    case 'event':
      return evaluateEventMedal(save, medal);
    default:
      return false;
  }
}

/** Evaluate every medal at once (used by the 獎章 medal gallery screen). */
export function evaluateAllMedals(
  save: SaveData,
  medals: MedalDef[],
): { unlockedIds: Set<number>; unlockedCount: number; totalCount: number } {
  const unlockedIds = new Set<number>();
  for (const medal of medals) {
    if (evaluateMedalUnlocked(save, medal)) unlockedIds.add(medal.id);
  }
  return { unlockedIds, unlockedCount: unlockedIds.size, totalCount: medals.length };
}

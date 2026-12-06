import {
  computeUserRank,
  getAkuClearedCount,
  getTowerHighestFloor,
  getTreasureSummary,
  type SaveData,
} from './saveStore.ts';
import { countMainlineGoldTreasures, getSolCrownClearedSubCount, getUlCrownClearedSubCount } from './medals.ts';
import type { OfficialMissionDef } from './types';

export interface MissionReward {
  label: string;
  catfood?: number;
  xp?: number;
  np?: number;
  rareTickets?: number;
  normalTickets?: number;
  platinumTickets?: number;
  leadership?: number;
  itemId?: number;
  itemCount?: number;
  unlockUnitAssetId?: number;
  unlockTrueFormAssetId?: number;
}

export interface MissionDef {
  id: string;
  category: 'story' | 'growth' | 'endgame';
  title: string;
  description: string;
  target: number;
  progress: (save: SaveData) => number;
  reward: MissionReward;
}

const countCrazed = (s: SaveData) => [91, 92, 93, 94, 95, 96, 97, 98, 99].filter((id) => s.unlockedAssetIds.includes(id)).length;
const countManic = (s: SaveData) => [91, 92, 93, 94, 95, 96, 97, 98, 99].filter((id) => Boolean(s.evolvedTrueForms[id])).length;
const countTalents = (s: SaveData) =>
  Object.values(s.catTalents).reduce((sum, slots) => sum + Object.values(slots).reduce((a, b) => a + b, 0), 0);
const countCannons = (s: SaveData) => Object.values(s.cannonLevels).filter((lv) => lv >= 1).length;

export const CATNIP_MISSIONS: MissionDef[] = [
  // Story & Treasures
  {
    id: 'clear_5',
    category: 'story',
    title: '初試啼聲',
    description: '累計通關任意 5 個關卡',
    target: 5,
    progress: (s) => Object.keys(s.clearedStages).length,
    reward: { label: '貓罐頭 +30 · 加速 ×3', catfood: 30, itemId: 0, itemCount: 3 },
  },
  {
    id: 'clear_25',
    category: 'story',
    title: '遠征小隊',
    description: '累計通關任意 25 個關卡',
    target: 25,
    progress: (s) => Object.keys(s.clearedStages).length,
    reward: { label: '稀有轉蛋券 ×1 · XP +50,000', rareTickets: 1, xp: 50000 },
  },
  {
    id: 'clear_100',
    category: 'story',
    title: '百戰雄師',
    description: '累計通關任意 100 個關卡',
    target: 100,
    progress: (s) => Object.keys(s.clearedStages).length,
    reward: { label: '貓罐頭 +150 · 首領旗 ×3', catfood: 150, leadership: 3 },
  },
  {
    id: 'eoc1_moon',
    category: 'story',
    title: '制霸世界篇 第1章',
    description: '通關「世界篇 第1章・月球」',
    target: 1,
    progress: (s) => ((s.clearedStages['eoc1-47'] ?? 0) > 0 ? 1 : 0),
    reward: { label: '稀有轉蛋券 ×2 · 貓罐頭 +50', rareTickets: 2, catfood: 50 },
  },
  {
    id: 'eoc2_moon',
    category: 'story',
    title: '制霸世界篇 第2章',
    description: '通關「世界篇 第2章・月球」',
    target: 1,
    progress: (s) => ((s.clearedStages['stage49'] ?? 0) > 0 ? 1 : 0),
    reward: { label: '稀有轉蛋券 ×2 · 土豪貓 ×3', rareTickets: 2, itemId: 2, itemCount: 3 },
  },
  {
    id: 'eoc3_moon',
    category: 'story',
    title: '擊敗噴噴老師',
    description: '通關「世界篇 第3章・月球」',
    target: 1,
    progress: (s) => ((s.clearedStages['stage50'] ?? 0) > 0 ? 1 : 0),
    reward: { label: '稀有轉蛋券 ×3 · 貓罐頭 +100 · 白金券 ×1', rareTickets: 3, catfood: 100, platinumTickets: 1 },
  },
  {
    id: 'itf1_moon',
    category: 'story',
    title: '未來侵略開始',
    description: '通關「未來篇 第1章・月球」',
    target: 1,
    progress: (s) => ((s.clearedStages['itf1-47'] ?? 0) > 0 ? 1 : 0),
    reward: { label: '稀有轉蛋券 ×2 · 寶物雷達 ×2', rareTickets: 2, itemId: 1, itemCount: 2 },
  },
  {
    id: 'itf3_moon',
    category: 'story',
    title: '覺醒巴哈姆特之路',
    description: '通關「未來篇 第3章・月球」',
    target: 1,
    progress: (s) => ((s.clearedStages['itf3-47'] ?? 0) > 0 ? 1 : 0),
    reward: { label: '貓罐頭 +150 · 彩虹貓薄荷 ×2 · 白金券 ×1', catfood: 150, itemId: 40, itemCount: 2, platinumTickets: 1 },
  },
  {
    id: 'cotc1_bb',
    category: 'story',
    title: '突破大霹靂',
    description: '通關「宇宙篇 第1章・大霹靂」',
    target: 1,
    progress: (s) => ((s.clearedStages['cotc1-47'] ?? 0) > 0 ? 1 : 0),
    reward: { label: '稀有轉蛋券 ×3 · 貓罐頭 +100 · 白金券 ×1', rareTickets: 3, catfood: 100, platinumTickets: 1 },
  },
  {
    id: 'cotc3_bb',
    category: 'story',
    title: '宇宙制霸者',
    description: '通關「宇宙篇 第3章・大霹靂」',
    target: 1,
    progress: (s) => ((s.clearedStages['cotc3-47'] ?? 0) > 0 ? 1 : 0),
    reward: { label: '暗黑貓眼石 ×3 · 貓罐頭 +200', itemId: 58, itemCount: 3, catfood: 200 },
  },
  {
    id: 'gold_treas_5',
    category: 'story',
    title: '尋寶獵人',
    description: '收集 5 個最高級寶物（金）',
    target: 5,
    progress: (s) => getTreasureSummary(s).goldCount,
    reward: { label: '寶物雷達 ×2 · XP +30,000', itemId: 1, itemCount: 2, xp: 30000 },
  },
  {
    id: 'gold_treas_48',
    category: 'story',
    title: '世界篇金寶全收集',
    description: '累計收集 48 個最高級寶物（金）',
    target: 48,
    progress: (s) => getTreasureSummary(s).goldCount,
    reward: { label: '稀有轉蛋券 ×3 · 首領旗 ×3', rareTickets: 3, leadership: 3 },
  },

  // Growth & Progression
  {
    id: 'ur_100',
    category: 'growth',
    title: '使用者等級 100',
    description: '使用者等級達到 100',
    target: 100,
    progress: (s) => computeUserRank(s),
    reward: { label: '貓罐頭 +50 · XP +50,000', catfood: 50, xp: 50000 },
  },
  {
    id: 'ur_500',
    category: 'growth',
    title: '使用者等級 500',
    description: '使用者等級達到 500',
    target: 500,
    progress: (s) => computeUserRank(s),
    reward: { label: '稀有轉蛋券 ×2 · NP +30', rareTickets: 2, np: 30 },
  },
  {
    id: 'ur_2000',
    category: 'growth',
    title: '資深指揮官',
    description: '使用者等級達到 2,000',
    target: 2000,
    progress: (s) => computeUserRank(s),
    reward: { label: '暗黑貓眼石 ×2 · 貓罐頭 +150', itemId: 58, itemCount: 2, catfood: 150 },
  },
  {
    id: 'ur_10000',
    category: 'growth',
    title: '傳說指揮官',
    description: '使用者等級達到 10,000',
    target: 10000,
    progress: (s) => computeUserRank(s),
    reward: { label: '白金轉蛋券 ×1 · 貓罐頭 +100', platinumTickets: 1, catfood: 100 },
  },
  {
    id: 'own_20',
    category: 'growth',
    title: '貓咪大家庭',
    description: '持有 20 隻不同貓咪',
    target: 20,
    progress: (s) => s.unlockedAssetIds.length,
    reward: { label: '稀有轉蛋券 ×1 · XP +100,000', rareTickets: 1, xp: 100000 },
  },
  {
    id: 'own_50',
    category: 'growth',
    title: '五十貓軍團',
    description: '持有 50 隻不同貓咪',
    target: 50,
    progress: (s) => s.unlockedAssetIds.length,
    reward: { label: '貓罐頭 +150 · 稀有轉蛋券 ×2', catfood: 150, rareTickets: 2 },
  },
  {
    id: 'tf_1',
    category: 'growth',
    title: '三階覺醒',
    description: '完成 1 隻角色的貓薄荷三階進化',
    target: 1,
    progress: (s) => Object.values(s.evolvedTrueForms).filter(Boolean).length,
    reward: { label: 'NP +50 · 彩虹貓薄荷 ×1', np: 50, itemId: 40, itemCount: 1 },
  },
  {
    id: 'tf_10',
    category: 'growth',
    title: '進化大師',
    description: '完成 10 隻角色的三階進化',
    target: 10,
    progress: (s) => Object.values(s.evolvedTrueForms).filter(Boolean).length,
    reward: { label: 'NP +100 · 超激貓眼石 ×5', np: 100, itemId: 53, itemCount: 5 },
  },
  {
    id: 'uf_1',
    category: 'growth',
    title: '終極四階降臨',
    description: '完成 1 隻角色的 Lv.60 四階終極進化',
    target: 1,
    progress: (s) => Object.values(s.evolvedUltraForms).filter(Boolean).length,
    reward: { label: '暗黑貓眼石 ×5 · 貓罐頭 +200', itemId: 58, itemCount: 5, catfood: 200 },
  },
  {
    id: 'talent_10',
    category: 'growth',
    title: '本能解放者',
    description: '累計強化本能等級達 10 級',
    target: 10,
    progress: (s) => countTalents(s),
    reward: { label: 'NP +75 · 首領旗 ×2', np: 75, leadership: 2 },
  },
  {
    id: 'ototo_3',
    category: 'growth',
    title: '開發隊工程師',
    description: '開發解鎖 3 種不同貓咪砲',
    target: 3,
    progress: (s) => countCannons(s),
    reward: { label: '貓罐頭 +60 · 黃金建材 ×10', catfood: 60, itemId: 89, itemCount: 10 },
  },
  {
    id: 'ototo_8',
    category: 'growth',
    title: '全砲制霸開發隊',
    description: '開發解鎖全部 8 種官方貓咪砲',
    target: 8,
    progress: (s) => countCannons(s),
    reward: { label: '稀有轉蛋券 ×3 · 暗黑貓眼石 ×2', rareTickets: 3, itemId: 58, itemCount: 2 },
  },
  {
    id: 'gama_lv5',
    category: 'growth',
    title: '探險老手',
    description: '加碼多多探險隊達到 Lv.5',
    target: 5,
    progress: (s) => s.gamatoto.level,
    reward: { label: '貓眼石【稀有】×5 · 首領旗 ×2', itemId: 51, itemCount: 5, leadership: 2 },
  },
  {
    id: 'shrine_1',
    category: 'growth',
    title: '初次參拜神社',
    description: '在貓咪神社供奉 1 次 XP',
    target: 1,
    progress: (s) => s.shrineOfferings,
    reward: { label: '貓罐頭 +30 · 洞悉先機 ×2', catfood: 30, itemId: 4, itemCount: 2 },
  },
  {
    id: 'shrine_10',
    category: 'growth',
    title: '虔誠信徒',
    description: '在貓咪神社累計供奉 10 次',
    target: 10,
    progress: (s) => s.shrineOfferings,
    reward: { label: '黃金貓薄荷種子 ×2 · 稀有券 ×2', itemId: 164, itemCount: 2, rareTickets: 2 },
  },

  // Endgame: Crazed / Manic / Aku / Tower
  {
    id: 'crazed_1',
    category: 'endgame',
    title: '初戰狂亂',
    description: '通關任一狂亂降臨並獲得 1 隻狂亂貓',
    target: 1,
    progress: (s) => countCrazed(s),
    reward: { label: '貓罐頭 +50 · XP +150,000', catfood: 50, xp: 150000 },
  },
  {
    id: 'crazed_9',
    category: 'endgame',
    title: '狂亂九貓集結',
    description: '集齊全部 9 隻狂亂基本貓',
    target: 9,
    progress: (s) => countCrazed(s),
    reward: { label: '稀有轉蛋券 ×3 · 首領旗 ×3', rareTickets: 3, leadership: 3 },
  },
  {
    id: 'manic_9',
    category: 'endgame',
    title: '大狂亂制霸',
    description: '解鎖全部 9 隻狂亂貓三階大狂亂形態',
    target: 9,
    progress: (s) => countManic(s),
    reward: { label: '暗黑貓眼石 ×3 · 貓罐頭 +200', itemId: 58, itemCount: 3, catfood: 200 },
  },
  {
    id: 'aku_10',
    category: 'endgame',
    title: '魔界先鋒',
    description: '解放魔界篇 10 個城池',
    target: 10,
    progress: (s) => getAkuClearedCount(s),
    reward: { label: '惡貓薄荷 ×2 · 貓罐頭 +60', itemId: 161, itemCount: 2, catfood: 60 },
  },
  {
    id: 'aku_49',
    category: 'endgame',
    title: '惡魔祭壇破封者',
    description: '通關魔界篇全部 49 關徹底破封',
    target: 49,
    progress: (s) => getAkuClearedCount(s),
    reward: { label: '暗黑貓眼石 ×5 · 稀有券 ×5', itemId: 58, itemCount: 5, rareTickets: 5 },
  },
  {
    id: 'tower_h30',
    category: 'endgame',
    title: '登頂風雲 30 樓',
    description: '制霸風雲貓咪塔第 30 樓擊敗貓咪仙人',
    target: 30,
    progress: (s) => getTowerHighestFloor(s, 'heavenly'),
    reward: { label: '貓罐頭 +100 · 首領旗 ×3', catfood: 100, leadership: 3 },
  },
  {
    id: 'tower_i50',
    category: 'endgame',
    title: '異界貓咪塔制霸',
    description: '制霸異界貓咪塔全部 50 層',
    target: 50,
    progress: (s) => getTowerHighestFloor(s, 'infernal'),
    reward: { label: '暗黑貓眼石 ×10 · 貓罐頭 +300', itemId: 58, itemCount: 10, catfood: 300 },
  },
];

export function getMissionProgress(save: SaveData, m: MissionDef): { current: number; target: number; done: boolean } {
  const current = Math.min(m.target, Math.max(0, m.progress(save)));
  return { current, target: m.target, done: current >= m.target };
}

export function getClaimableMissionCount(save: SaveData): number {
  let c = 0;
  for (const m of CATNIP_MISSIONS) {
    if (save.claimedMissions.includes(m.id)) continue;
    if (save.sandboxMode || getMissionProgress(save, m).done) c++;
  }
  return c;
}

// ==================== Official Missions (public/data/missions_official.json, 1,120 entries) ====================
//
// conditionsType follows the authentic PONOS mission condition table. Values that the save
// cannot observe (tutorial UI clicks, quiz answers, account binding, collaboration banners…)
// evaluate to 0 on purpose — nothing is ever granted for free.

/** Save key used by `claimedMissions` for an official mission (`'off_' + id`). */
export function getOfficialMissionSaveId(id: number): string {
  return `off_${id}`;
}

const pad2n = (n: number) => String(n).padStart(2, '0');

/**
 * Stage reference encoding used by official missions: `mapId * 100 + stageIdx`, where the mainline
 * chapters are mapId 3000..3008 → 300047 = World 1 Moon, 300147 = World 2 Moon, 300847 = CotC 3 Moon.
 * Non-mainline maps (魔界篇/超獸/活動…) are not part of this build and decode to `null`.
 */
export function decodeMainlineStageRef(ref: number): { chapterIdx: number; stageIdx: number } | null {
  if (!Number.isFinite(ref) || ref < 300000 || ref >= 300900) return null;
  const mapId = Math.floor(ref / 100);
  const chapterIdx = mapId - 3000;
  const stageIdx = ref % 100;
  if (chapterIdx < 0 || chapterIdx > 8 || stageIdx < 0 || stageIdx > 99) return null;
  return { chapterIdx, stageIdx };
}

const MAINLINE_CODE_PREFIX = ['eoc1', 'eoc2', 'eoc3', 'itf1', 'itf2', 'itf3', 'cotc1', 'cotc2', 'cotc3'];

/** clearedStages key of a mainline stage (World 2/3 Moon use `stage49` / `stage50`). */
export function getMainlineStageCode(chapterIdx: number, stageIdx: number): string {
  if (chapterIdx === 1 && stageIdx === 47) return 'stage49';
  if (chapterIdx === 2 && stageIdx === 47) return 'stage50';
  return `${MAINLINE_CODE_PREFIX[chapterIdx] ?? 'eoc1'}-${pad2n(stageIdx)}`;
}

/** Display names of the reward items whose id the mission reward table reuses as currency. */
const OFFICIAL_REWARD_ITEM_NAMES: Record<number, string> = {
  0: '加速',
  1: '寶物雷達',
  2: '土豪貓',
  3: '貓型電腦',
  4: '洞悉先機',
  5: '狙擊手',
  50: '貓眼石【特別】',
  51: '貓眼石【稀有】',
  52: '貓眼石【激稀有】',
  53: '貓眼石【超激】',
  54: '貓眼石【傳說】',
  58: '暗黑貓眼石',
  55: '喵力達A',
  56: '喵力達B',
  57: '喵力達C',
  85: '紅磚',
  86: '羽毛',
  87: '備長炭',
  88: '鋼製齒輪',
  89: '黃金',
  90: '宇宙石',
  91: '神秘骨頭',
  140: '菊石',
  29: '白金券',
  145: '傳說券',
  157: '白金券碎片',
  167: '紫獸石',
  168: '紅獸石',
};

/** Official reward item IDs that correspond to real currencies or items in `items.json`. */
const VALID_OFFICIAL_REWARD_ITEM_IDS = new Set<number>([
  0, 1, 2, 3, 4, 5, 6, 20, 21, 22, 29,
  30, 31, 32, 33, 34, 35, 36, 37, 38, 39, 40, 41, 42, 43, 44,
  50, 51, 52, 53, 54, 55, 56, 57, 58,
  85, 86, 87, 88, 89, 90, 91, 105, 140,
  160, 161, 164, 167, 168, 169, 170, 171, 179, 180, 181, 182, 183, 184,
  187, 188, 189, 190, 191, 192, 193, 194,
]);

/** Convert an official mission's single-item reward into the shared MissionReward shape. */
export function buildOfficialMissionReward(m: OfficialMissionDef): MissionReward {
  const n = Math.max(0, Math.floor(m.rewardCount ?? 0));
  const id = m.rewardItemId;
  // rewardCategory 1 = 解鎖角色, 2 = 解鎖三階, 4 = 活動入場券 (handled before the plain item table)
  if (m.rewardCategory === 1) {
    return { label: m.rewardLabel || '解鎖角色 #' + id, unlockUnitAssetId: id };
  }
  if (m.rewardCategory === 2) {
    return { label: m.rewardLabel || '解鎖三階 #' + id, unlockTrueFormAssetId: id };
  }
  if (m.rewardCategory === 4) {
    return { label: m.rewardLabel || '活動入場券 ×1', itemId: id, itemCount: Math.max(1, n || 1) };
  }
  if (n <= 0) return { label: '特殊獎勵' };
  if (id === 6) return { label: `XP +${n.toLocaleString()}`, xp: n };
  if (id === 20) return { label: `貓咪轉蛋券 ×${n}`, normalTickets: n };
  if (id === 21) return { label: `稀有轉蛋券 ×${n}`, rareTickets: n };
  if (id === 22) return { label: `貓罐頭 +${n}`, catfood: n };
  if (id === 29) return { label: `白金轉蛋券 ×${n}`, platinumTickets: n };
  if (id === 105) return { label: `首領旗 ×${n}`, leadership: n };
  const name = OFFICIAL_REWARD_ITEM_NAMES[id];
  return { label: m.rewardLabel || (name ? `${name} ×${n}` : `道具 #${id} ×${n}`), itemId: id, itemCount: n };
}

/** Cumulative clears across Stories of Legend / Uncanny Legends / Zero Legends (`sol-*` / `ul-*` / `zl-*`). */
function countLegendStageClears(save: SaveData): number {
  let total = 0;
  for (const [code, v] of Object.entries(save.clearedStages)) {
    if (/^(sol|ul|zl)-/.test(code)) total += Math.max(0, v ?? 0);
  }
  return total;
}

/** Highest recorded Dojo/ranking score. */
function getBestDojoScore(save: SaveData): number {
  let best = 0;
  for (const v of Object.values(save.dojoBestScores ?? {})) best = Math.max(best, v ?? 0);
  return best;
}

/** Number of Dojo stages cleared at least once (score recorded). */
function countDojoStagesCleared(save: SaveData): number {
  return Object.values(save.dojoBestScores ?? {}).filter((v) => (v ?? 0) > 0).length;
}

/** Number of distinct Behemoth Culling stages (`rq-000-*` / `rq-001-*` / `rq-002-*`) cleared at least once. */
function countBehemothStagesCleared(save: SaveData): number {
  let count = 0;
  for (const [code, clears] of Object.entries(save.clearedStages)) {
    if ((clears ?? 0) > 0 && /^rq-00[0-2]-\d+$/.test(code)) count++;
  }
  return count;
}

/** Consecutive owned cats starting at `firstAssetId` (used by 「獲得 N 隻〇〇」 missions). */
function countOwnedFrom(save: SaveData, firstAssetId: number, max: number): number {
  const owned = new Set(save.unlockedAssetIds);
  let c = 0;
  for (let i = 0; i < max; i++) if (owned.has(firstAssetId + i)) c++;
  return c;
}

/**
 * Evaluate one official mission (main / monthly / special / weekly) against the save.
 * `done` uses the same sandbox bypass convention as the Catnip missions.
 */
export function evaluateOfficialMission(
  save: SaveData,
  m: OfficialMissionDef,
): { current: number; target: number; done: boolean; reward: MissionReward } {
  let target = Math.max(1, Math.floor(m.progressTarget ?? 1));
  const vals = m.conditionValues ?? [];
  const v0 = vals[0] ?? 0;

  // Expired seasonal event-token campaigns whose reward item does not exist in items.json stay inactive.
  if (
    m.category === 'monthly' &&
    (m.rewardCategory ?? 0) === 0 &&
    !VALID_OFFICIAL_REWARD_ITEM_IDS.has(m.rewardItemId)
  ) {
    return { current: 0, target, done: false, reward: buildOfficialMissionReward(m) };
  }

  let raw = 0;

  switch (m.conditionsType) {
    // 1: clear a specific stage — `mapId * 100 + stageIdx` (3000xx..3008xx = World/Future/Cosmos chapters)
    case 1: {
      let clears = 0;
      for (const value of vals) {
        const ref = decodeMainlineStageRef(value);
        if (!ref) continue;
        clears += save.clearedStages[getMainlineStageCode(ref.chapterIdx, ref.stageIdx)] ?? 0;
      }
      raw = clears;
      break;
    }
    // 2: obtain `progressTarget` cats of the series starting at conditionValues[0]
    case 2:
      raw = countOwnedFrom(save, v0, target);
      break;
    // 3: 通過傳奇故事全部的「關卡等級N」關卡 (PONOS conditionValues[0] is 0-based crown: 1 -> 2★, 2 -> 3★)
    case 3:
      raw = getSolCrownClearedSubCount(save, v0 + 1);
      break;
    // 29: 通過真傳奇故事全部的「關卡等級N」關卡 (Uncanny Legends, 0-based crown: 1 -> 2★, 2 -> 3★)
    case 29:
      raw = getUlCrownClearedSubCount(save, v0 + 1);
      break;
    // 5: basic cats total level 30 + a third form unlocked
    case 5: {
      let lvSum = 0;
      for (let id = 0; id <= 8; id++) lvSum += save.catLevels[id] ?? 0;
      const hasThird = Array.from({ length: 9 }, (_, id) => (save.catForms[id] ?? 0) >= 2).some(Boolean);
      raw = lvSum >= 30 && hasThird ? target : 0;
      break;
    }
    // 7: send Gamatoto on an expedition once (no expedition counter in the save: any progress counts)
    case 7: {
      const started = save.gamatoto.level > 1 || save.gamatoto.xp > 0 || save.gamatoto.activeAreaId !== null;
      raw = started ? target : 0;
      break;
    }
    // 8: evolve a specific cat (conditionValues[0] = assetId)
    case 8:
      raw = (save.catForms[v0] ?? 0) >= 1 ? target : 0;
      break;
    // 9: category-scoped clear count (id=6 Dojo, weekly=Legend stages; expired monthly returnee/campaign clears stay inactive)
    case 9:
      if (m.id === 6 || v0 === 6) {
        raw = countDojoStagesCleared(save);
      } else if (m.category === 'weekly') {
        raw = countLegendStageClears(save);
      } else {
        raw = 0;
      }
      break;
    // 11: collect the treasures of the first `progressTarget` areas of World 1
    case 11: {
      let gold = 0;
      for (let i = 0; i < target; i++) if ((save.treasures[getMainlineStageCode(0, i)] ?? 0) === 3) gold++;
      raw = gold;
      break;
    }
    // 16: discover a new Gamatoto helper
    case 16:
      raw = (save.gamatoto.helpers ?? 0) >= 1 ? target : 0;
      break;
    // 17: reach User Rank `progressTarget`
    case 17:
      raw = computeUserRank(save);
      break;
    // 18 / 21: Dojo (貓咪道場) ranking score threshold
    case 18:
    case 21:
      raw = getBestDojoScore(save);
      break;
    // 23: complete `progressTarget` monthly missions (only count monthly IDs 9000..9999, never main/weekly/self 17001..17008)
    case 23:
      raw = save.claimedMissions.filter((id) => {
        if (!id.startsWith('off_')) return false;
        const num = Number(id.slice(4));
        return Number.isFinite(num) && num >= 9000 && num < 10000;
      }).length;
      break;
    // 25: collect every gold treasure (48/48) of one mainline chapter (conditionValues[0] = 3000 + chapter; progressTarget in CSV is 1)
    case 25:
      target = 48;
      raw = countMainlineGoldTreasures(save, v0 - 3000);
      break;
    // 28: clear `progressTarget` stages of quest group conditionValues[0]
    //     (37 = Cat Dojo 貓咪道場 / 31 = Behemoth Culling 超獸討伐 rq-000..002)
    case 28:
      raw = v0 === 37 ? countDojoStagesCleared(save) : v0 === 31 ? countBehemothStagesCleared(save) : 0;
      break;
    // 0 挑戰指定關卡 N 次 / 6 降臨關卡 / 10 轉蛋次數 / 15 聯組 / 19 邀請 / 20 貓咪券關卡 /
    // 22 測驗 / 24 EX 編成 / 26 活動轉蛋 / 27 基地問答 / 30 異次元競技場 / 31 帳號綁定 /
    // 32 購物節 / 33 教學操作…: not observable from SaveData -> stays 0 (never falsely granted)
    default:
      raw = 0;
      break;
  }

  const current = Math.min(target, Math.max(0, raw));
  return {
    current,
    target,
    done: current >= target,
    reward: buildOfficialMissionReward(m),
  };
}

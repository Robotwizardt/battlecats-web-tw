import {
  computeUserRank,
  getAkuClearedCount,
  getTowerHighestFloor,
  getTreasureSummary,
  type SaveData,
} from './saveStore.ts';

export interface MissionReward {
  label: string;
  catfood?: number;
  xp?: number;
  np?: number;
  rareTickets?: number;
  leadership?: number;
  itemId?: number;
  itemCount?: number;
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
    reward: { label: '稀有轉蛋券 ×3 · 貓罐頭 +100', rareTickets: 3, catfood: 100 },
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
    reward: { label: '貓罐頭 +150 · 彩虹貓薄荷 ×2', catfood: 150, itemId: 40, itemCount: 2 },
  },
  {
    id: 'cotc1_bb',
    category: 'story',
    title: '突破大霹靂',
    description: '通關「宇宙篇 第1章・大霹靂」',
    target: 1,
    progress: (s) => ((s.clearedStages['cotc1-47'] ?? 0) > 0 ? 1 : 0),
    reward: { label: '稀有轉蛋券 ×3 · 貓罐頭 +100', rareTickets: 3, catfood: 100 },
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

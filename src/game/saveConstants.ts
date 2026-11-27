import type { TechLevels } from './combos';
import type { BattleItemsLoadout } from './types';

export const SAVE_STORAGE_KEY = 'nyanko_web_tw_1570_save_v1';
export const EMPTY_ORB_SLOT = -1;
export const TALENT_ORB_TYPE_COUNT = 62; // 62 orb types × 5 grades (D=0..S=4) = 310 orbs in talent_orbs.json
export const TALENT_ORB_GRADE_LABELS = ['D', 'C', 'B', 'A', 'S'] as const;
export const BASE_CAT_LEVEL_CAP = 30;
export const MAX_CATSEYE_CAP = 50;
export const MAX_DARK_CATSEYE_CAP = 60;
export const MAX_TECH_LEVEL = 20;

// Official NP exchange values by rarity when trading from Cat Storage
export const RARITY_NP_VALUE: Record<string, number> = {
  normal: 1,
  special: 5,
  rare: 5,
  super_rare: 15,
  uber_rare: 50,
  legend_rare: 150,
};

export const RARITY_XP_VALUE: Record<string, number> = {
  normal: 3000,
  special: 15000,
  rare: 30000,
  super_rare: 120000,
  uber_rare: 1000000,
  legend_rare: 3000000,
};

// Matching Catseye itemId by unit rarity (items 50..54, Dark Catseye 58 for Lv51-60)
export const RARITY_CATSEYE_ID: Record<string, number | null> = {
  normal: null,
  special: 50,
  rare: 51,
  super_rare: 52,
  uber_rare: 53,
  legend_rare: 54,
};

// Seed -> Fruit synthesis mapping (5 seeds -> 1 fruit)
export const SEED_TO_FRUIT: Record<number, number> = {
  30: 35, // Purple
  31: 36, // Red
  32: 37, // Blue
  33: 38, // Green
  34: 39, // Yellow
  41: 42, // Elder
  43: 40, // Epic Seed -> Epic Catfruit
};

export const EMPTY_BATTLE_LOADOUT: BattleItemsLoadout = {
  speedUp: false,
  treasureRadar: false,
  richCat: false,
  catCpu: false,
  catJobs: false,
  sniperCat: false,
};

export const BATTLE_ITEM_LIST: {
  key: keyof BattleItemsLoadout;
  itemId: number;
  name: string;
  short: string;
}[] = [
  { key: 'speedUp', itemId: 0, name: '加速', short: '2×/3×' },
  { key: 'treasureRadar', itemId: 1, name: '寶物雷達', short: '獎勵加倍' },
  { key: 'richCat', itemId: 2, name: '土豪貓', short: '滿級錢包' },
  { key: 'catCpu', itemId: 3, name: '貓型電腦', short: 'AI出兵' },
  { key: 'catJobs', itemId: 4, name: '洞悉先機', short: 'XP×1.5' },
  { key: 'sniperCat', itemId: 5, name: '狙擊手', short: '遠程擊退' },
];

export const OTOTO_MATERIAL_IDS = [85, 86, 87, 88, 89, 90, 91];
/** Every regular Ototo Base material (7 base mats + 菊石 #140). */
export const OTOTO_ALL_REGULAR_IDS = [85, 86, 87, 88, 89, 90, 91, 140];
/** Z-materials (Z材) made at the Ototo Base by mixing 5 regular materials. */
export const OTOTO_Z_MATERIAL_IDS = [187, 188, 189, 190, 191, 192, 193, 194];

export interface TechMetaDef {
  key: keyof TechLevels;
  label: string;
  desc: string;
  baseCost: number;
  maxLv: number;
  maxPlus: number;
}

/** All 10 official PONOS Base Techs in exact DataLocal/AbilityData.csv order. */
export const TECH_META: TechMetaDef[] = [
  { key: 'cannonPower', label: '貓咪砲攻擊力', desc: '每級 +50 貓咪砲基礎傷害（搭配能源寶物再大幅提升）', baseCost: 500, maxLv: 20, maxPlus: 10 },
  { key: 'cannonRange', label: '貓咪砲射程', desc: '擴大貓咪砲覆蓋距離（Lv.1 700 → Lv.10 1,780，無藍球）', baseCost: 600, maxLv: 10, maxPlus: 0 },
  { key: 'cannonCharge', label: '貓咪砲充電', desc: '縮短貓咪砲充能時間（50s 逐步縮短至最低 31.7s）', baseCost: 500, maxLv: 20, maxPlus: 10 },
  { key: 'efficiency', label: '工作狂貓工作效率', desc: '提升戰鬥中每秒產錢速度（Lv.1 15元/s 起）', baseCost: 400, maxLv: 20, maxPlus: 10 },
  { key: 'wallet', label: '工作狂貓錢包', desc: '提升戰鬥錢包上限（Lv.1 100元 → 滿配 16,500元）', baseCost: 400, maxLv: 20, maxPlus: 10 },
  { key: 'baseHp', label: '貓咪城堡體力', desc: '每級大幅增加我方城堡體力（Lv.1 1,000 → Lv.30 50,000）', baseCost: 500, maxLv: 20, maxPlus: 10 },
  { key: 'research', label: '研究力', desc: '每級縮短全體貓咪再生產時間 0.2 秒（下限 2.0 秒）', baseCost: 500, maxLv: 20, maxPlus: 10 },
  { key: 'accounting', label: '會計能力', desc: '每級 +5% 擊殺敵人賞金收入', baseCost: 450, maxLv: 20, maxPlus: 10 },
  { key: 'study', label: '學習力', desc: '每級 +5% 關卡結算經驗值 XP', baseCost: 450, maxLv: 20, maxPlus: 10 },
  { key: 'energy', label: '統率力', desc: '每級 +10 統率力上限（Lv.1 100 → 滿配含寶物/襲來 1,200）', baseCost: 450, maxLv: 20, maxPlus: 10 },
];

export const MAX_TECH_PLUS = 10;

export const EMPTY_TECH_PLUS: TechLevels = {
  cannonPower: 0,
  cannonRange: 0,
  cannonCharge: 0,
  efficiency: 0,
  wallet: 0,
  baseHp: 0,
  research: 0,
  accounting: 0,
  study: 0,
  energy: 0,
};

export const DEFAULT_TECH_LEVELS: TechLevels = {
  cannonPower: 1,
  cannonRange: 1,
  cannonCharge: 1,
  efficiency: 1,
  wallet: 1,
  baseHp: 1,
  research: 1,
  accounting: 1,
  study: 1,
  energy: 1,
};

/** Official DataLocal/unitexp.csv 10-level tier multipliers (divided by 10). */
export const UNIT_EXP_TIER_MULTS = [10, 20, 30, 35, 40, 45, 50, 55, 60, 65] as const;

/** Authentic Day-1 zero-start save: begins with only Lv.1 Cat (#000) and progresses step-by-step like the real game! */

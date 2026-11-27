import { useCallback, useEffect, useState } from 'react';
import type { TechLevels } from './combos';
import { getAuthenticCatLevelCap, getEoc1ClearedCount, getFeatureUnlocks } from './progression';
import type { ArchiveStageDef, BattleItemsLoadout, CannonDef, CastleMixRecipeDef, CatfruitStageDef, DojoStageDef, EventStageDef, GamatotoAreaDef, GamatotoData, GamatotoState, ShopItemDef, SolSubChapterDef, StageDef, TalentDef, TalentOrbDef, TalentOrbsData, TimedScoreRewardDef, TowerFloorDef, Unit, UserRankRewardDef } from './types';

export type TreasureGrade = 0 | 1 | 2 | 3;

export interface SaveData {
  version: number;
  xp: number;
  np: number;
  catfood: number;
  normalTickets: number;
  rareTickets: number;
  sandboxMode: boolean;
  unlockedAssetIds: number[];
  storage: number[]; // Pulled cats waiting in Cat Storage (assetId list)
  blueOrbStorage: (keyof TechLevels)[]; // Normal Gacha Blue Orbs waiting in Storage (+1 base tech / 5 -> 1 Rare Ticket)
  items: Record<number, number>; // itemId (30..44 Catfruits, 50..58 Catseyes) -> count
  catLevels: Record<number, number>; // assetId -> 1..cap
  catPlusLevels: Record<number, number>; // assetId -> +0..+90
  catLevelCaps: Record<number, number>; // assetId -> 30..60 (via Catseyes)
  catForms: Record<number, number>; // assetId -> 0..2
  evolvedTrueForms: Record<number, boolean>; // assetId -> true once Catfruit TF unlocked
  evolvedUltraForms: Record<number, boolean>; // assetId -> true once Lv.60 Ultra Form unlocked
  catTalents: Record<number, Record<number, number>>; // assetId -> { slotIndex -> level }
  lineup: (number | null)[];
  activeLineupSlot: number;
  lineupSlots: (number | null)[][];
  lineupNames: string[];
  tech: TechLevels;
  techPlus: TechLevels; // Normal Gacha Blue Orb +0..+10 bonus per base tech
  clearedStages: Record<string, number>;
  treasures: Record<string, TreasureGrade>;
  energy: number;
  energyUpdatedAt: number;
  leadership: number;
  activeBattleItems: BattleItemsLoadout;
  claimedRankRewards: number[];
  equippedCannon: number;
  cannonLevels: Record<number, number>;
  gamatoto: GamatotoState;
  claimedMissions: string[];
  shrineXp: number;
  shrineOfferings: number;
  shrineGoldPity: number;
  dojoBestScores: Record<string, number>;
  // ===== Save v11 (Milestone C: Ototo Base parts / Talent Orbs / ItF timed scores / Fusuma Door) =====
  equippedFoundation: number; // 0..7 — equipped Ototo Base foundation (基座)
  foundationLevels: Record<number, number>; // cannonId -> foundation Lv (0 = not developed)
  equippedStyle: number; // 0..7 — equipped Ototo Base style (裝飾)
  styleLevels: Record<number, number>; // cannonId -> style Lv (0 = not developed)
  talentOrbsOwned: Record<number, number>; // orbId -> owned count
  catEquippedOrbs: Record<number, number[]>; // assetId -> [(slot) orbId] (-1 = empty slot)
  claimedTimedRewards: Record<string, number[]>; // stageCode -> claimed score thresholds
  stageBestTimedScores: Record<string, number>; // stageCode -> best ItF timed score
  doorPullCount: number; // 福引拉繩 count -> Flower Cat at 100 pulls
  flowerCatUnlocked: boolean;
  // ===== Save v12 (Platinum Tickets / daily login / free Baby Boom) =====
  platinumTickets: number; // 白金轉蛋券
  freeBabyBoomUsed: boolean; // one-time free Baby Boom (free continues) already used
  lastDailyClaimDate: string | null; // local YYYY-MM-DD of the last daily login claim
}

export const SAVE_STORAGE_KEY = 'nyanko_web_tw_1570_save_v1';
export const EMPTY_ORB_SLOT = -1;
const TALENT_ORB_TYPE_COUNT = 62; // 62 orb types × 5 grades (D=0..S=4) = 310 orbs in talent_orbs.json
const TALENT_ORB_GRADE_LABELS = ['D', 'C', 'B', 'A', 'S'] as const;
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

const DEFAULT_TECH_LEVELS: TechLevels = {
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
const UNIT_EXP_TIER_MULTS = [10, 20, 30, 35, 40, 45, 50, 55, 60, 65] as const;

/** Authentic Day-1 zero-start save: begins with only Lv.1 Cat (#000) and progresses step-by-step like the real game! */
export function createDefaultSave(): SaveData {
  return {
    version: 13,
    xp: 0,
    np: 0,
    catfood: 30,
    normalTickets: 1,
    rareTickets: 0,
    sandboxMode: false,
    unlockedAssetIds: [0],
    storage: [],
    blueOrbStorage: [],
    items: {},
    catLevels: { 0: 1 },
    catPlusLevels: { 0: 0 },
    catLevelCaps: {},
    catForms: { 0: 0 },
    evolvedTrueForms: {},
    evolvedUltraForms: {},
    catTalents: {},
    lineup: [0, null, null, null, null, null, null, null, null, null],
    activeLineupSlot: 0,
    lineupSlots: [
      [0, null, null, null, null, null, null, null, null, null],
      ...Array.from({ length: 9 }, () => Array(10).fill(null) as (number | null)[]),
    ],
    lineupNames: ['主力編隊', '4★傳奇隊', '宇宙星際隊', '鋼鐵爆擊隊', '魔界破盾隊', '編隊 6', '編隊 7', '編隊 8', '編隊 9', '編隊 10'],
    tech: { ...DEFAULT_TECH_LEVELS },
    techPlus: { ...EMPTY_TECH_PLUS },
    clearedStages: {},
    treasures: {},
    energy: 100,
    energyUpdatedAt: Date.now(),
    leadership: 1,
    activeBattleItems: { ...EMPTY_BATTLE_LOADOUT },
    claimedRankRewards: [],
    equippedCannon: 0,
    cannonLevels: { 0: 1 },
    gamatoto: {
      level: 1,
      xp: 0,
      helpers: 0,
      activeAreaId: null,
      durationHours: 1,
      startedAt: null,
      endsAt: null,
    },
    claimedMissions: [],
    shrineXp: 0,
    shrineOfferings: 0,
    shrineGoldPity: 0,
    dojoBestScores: {},
    equippedFoundation: 0,
    foundationLevels: { 0: 1 },
    equippedStyle: 0,
    styleLevels: { 0: 1 },
    talentOrbsOwned: {},
    catEquippedOrbs: {},
    claimedTimedRewards: {},
    stageBestTimedScores: {},
    doorPullCount: 0,
    flowerCatUnlocked: false,
    platinumTickets: 0,
    freeBabyBoomUsed: false,
    lastDailyClaimDate: null,
  };
}

/** Optional instant Sandbox preset for testing endgame content freely (full gold treasures + maxed base tech). */
export function createSandboxSave(): SaveData {
  const base = createDefaultSave();
  const basicIds = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  const catLevels: Record<number, number> = {};
  const catPlusLevels: Record<number, number> = {};
  const catForms: Record<number, number> = {};
  for (const id of basicIds) {
    catLevels[id] = 20;
    catPlusLevels[id] = 10;
    catForms[id] = 1;
  }
  const treasures: Record<string, TreasureGrade> = {};
  const prefixes = ['eoc1', 'eoc2', 'eoc3', 'itf1', 'itf2', 'itf3', 'cotc1', 'cotc2', 'cotc3'];
  // Authentic cats that actually own Talent Orb slots (1 & 2 slots) so orb UIs are testable.
  const orbCatIds = [30, 83];
  for (const id of orbCatIds) {
    catLevels[id] = 20;
    catPlusLevels[id] = 10;
    catForms[id] = 1;
  }
  // Real starter Talent Orbs: D-rank ×3 (synthesis D→C needs 2) + S-rank ×2 (equip / unequip / sell for NP)
  const talentOrbsOwned: Record<number, number> = {};
  for (const orbId of [0, 5, 10]) talentOrbsOwned[orbId] = 3;
  for (const orbId of [4, 9, 14, 24, 39, 49, 59, 69, 74, 79, 209, 239, 244, 249, 254, 274, 279]) talentOrbsOwned[orbId] = 2;
  // Z-materials only exist after mixing 5 regular mats — grant both for testing.
  const zMaterials: Record<number, number> = {};
  for (const zid of OTOTO_Z_MATERIAL_IDS) zMaterials[zid] = 10;
  for (let ch = 0; ch < prefixes.length; ch++) {
    for (let i = 0; i < 48; i++) {
      const code =
        ch === 1 && i === 47 ? 'stage49' : ch === 2 && i === 47 ? 'stage50' : `${prefixes[ch]}-${String(i).padStart(2, '0')}`;
      treasures[code] = 3;
    }
  }
  return {
    ...base,
    xp: 500000,
    np: 200,
    catfood: 3000,
    normalTickets: 20,
    rareTickets: 10,
    platinumTickets: 5,
    sandboxMode: true,
    unlockedAssetIds: [...basicIds, ...orbCatIds].sort((a, b) => a - b),
    items: {
      0: 10, 1: 10, 2: 10, 3: 10, 4: 10, 5: 10,
      30: 5, 31: 5, 32: 5, 33: 5, 34: 5,
      35: 3, 36: 3, 37: 3, 38: 3, 39: 3, 40: 3,
      50: 5, 51: 5, 52: 5, 53: 5, 58: 3,
      55: 10, 56: 10, 57: 10, 140: 25,
      85: 25, 86: 25, 87: 25, 88: 25, 89: 25, 90: 25, 91: 25,
      ...zMaterials,
    },
    catLevels,
    catPlusLevels,
    catForms,
    tech: {
      cannonPower: 20,
      cannonRange: 10,
      cannonCharge: 20,
      efficiency: 20,
      wallet: 20,
      baseHp: 20,
      research: 20,
      accounting: 20,
      study: 20,
      energy: 20,
    },
    techPlus: {
      cannonPower: 10,
      cannonRange: 0,
      cannonCharge: 10,
      efficiency: 10,
      wallet: 10,
      baseHp: 10,
      research: 10,
      accounting: 10,
      study: 10,
      energy: 10,
    },
    treasures,
    lineup: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    lineupSlots: [
      [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
      ...base.lineupSlots.slice(1),
    ],
    energy: 750,
    leadership: 20,
    foundationLevels: { 0: 10 },
    styleLevels: { 0: 10 },
    talentOrbsOwned,
  };
}

export function normalizeSave(raw: unknown): SaveData {
  const def = createDefaultSave();
  if (!raw || typeof raw !== 'object') return def;
  const r = raw as Partial<SaveData>;
  const lineup = Array.isArray(r.lineup) ? r.lineup.slice(0, 10) : def.lineup;
  while (lineup.length < 10) lineup.push(null);

  return {
    version: 13,
    xp: typeof r.xp === 'number' && Number.isFinite(r.xp) ? Math.max(0, Math.floor(r.xp)) : def.xp,
    np: typeof r.np === 'number' && Number.isFinite(r.np) ? Math.max(0, Math.floor(r.np)) : def.np,
    catfood: typeof r.catfood === 'number' && Number.isFinite(r.catfood) ? Math.max(0, Math.floor(r.catfood)) : def.catfood,
    normalTickets:
      typeof r.normalTickets === 'number' && Number.isFinite(r.normalTickets)
        ? Math.max(0, Math.floor(r.normalTickets))
        : def.normalTickets,
    rareTickets:
      typeof r.rareTickets === 'number' && Number.isFinite(r.rareTickets)
        ? Math.max(0, Math.floor(r.rareTickets))
        : def.rareTickets,
    sandboxMode: Boolean(r.sandboxMode),
    unlockedAssetIds:
      Array.isArray(r.unlockedAssetIds) && r.unlockedAssetIds.length > 0
        ? [...new Set(r.unlockedAssetIds.filter((n) => typeof n === 'number'))]
        : def.unlockedAssetIds,
    storage: Array.isArray(r.storage) ? r.storage.filter((n) => typeof n === 'number') : [],
    blueOrbStorage: Array.isArray(r.blueOrbStorage)
      ? r.blueOrbStorage.filter((k): k is keyof TechLevels => typeof k === 'string' && k in EMPTY_TECH_PLUS)
      : [],
    items: r.items && typeof r.items === 'object' ? { ...r.items } : def.items,
    catLevels: r.catLevels && typeof r.catLevels === 'object' ? { ...def.catLevels, ...r.catLevels } : def.catLevels,
    catPlusLevels:
      r.catPlusLevels && typeof r.catPlusLevels === 'object'
        ? { ...def.catPlusLevels, ...r.catPlusLevels }
        : def.catPlusLevels,
    catLevelCaps: r.catLevelCaps && typeof r.catLevelCaps === 'object' ? { ...r.catLevelCaps } : {},
    catForms: r.catForms && typeof r.catForms === 'object' ? { ...def.catForms, ...r.catForms } : def.catForms,
    evolvedTrueForms: r.evolvedTrueForms && typeof r.evolvedTrueForms === 'object' ? { ...r.evolvedTrueForms } : {},
    evolvedUltraForms: r.evolvedUltraForms && typeof r.evolvedUltraForms === 'object' ? { ...r.evolvedUltraForms } : {},
    catTalents: r.catTalents && typeof r.catTalents === 'object' ? { ...r.catTalents } : {},
    lineup: lineup.map((v) => (typeof v === 'number' ? v : null)),
    activeLineupSlot:
      typeof r.activeLineupSlot === 'number' && r.activeLineupSlot >= 0 && r.activeLineupSlot < 10
        ? Math.floor(r.activeLineupSlot)
        : 0,
    lineupSlots:
      Array.isArray(r.lineupSlots) && r.lineupSlots.length === 10
        ? r.lineupSlots.map((slot) => {
            const arr = Array.isArray(slot) ? slot.slice(0, 10).map((v) => (typeof v === 'number' ? v : null)) : [];
            while (arr.length < 10) arr.push(null);
            return arr;
          })
        : [lineup.map((v) => (typeof v === 'number' ? v : null)), ...def.lineupSlots.slice(1)],
    lineupNames:
      Array.isArray(r.lineupNames) && r.lineupNames.length === 10
        ? r.lineupNames.map((n, i) => (typeof n === 'string' && n.trim() ? n.trim() : def.lineupNames[i]))
        : def.lineupNames,
    tech: r.tech && typeof r.tech === 'object' ? { ...def.tech, ...r.tech } : def.tech,
    techPlus: r.techPlus && typeof r.techPlus === 'object' ? { ...EMPTY_TECH_PLUS, ...r.techPlus } : { ...EMPTY_TECH_PLUS },
    clearedStages: r.clearedStages && typeof r.clearedStages === 'object' ? { ...r.clearedStages } : {},
    treasures: r.treasures && typeof r.treasures === 'object' ? { ...r.treasures } : {},
    energy: typeof r.energy === 'number' && Number.isFinite(r.energy) ? Math.max(0, Math.floor(r.energy)) : def.energy,
    energyUpdatedAt:
      typeof r.energyUpdatedAt === 'number' && Number.isFinite(r.energyUpdatedAt)
        ? r.energyUpdatedAt
        : def.energyUpdatedAt,
    leadership:
      typeof r.leadership === 'number' && Number.isFinite(r.leadership)
        ? Math.max(0, Math.floor(r.leadership))
        : def.leadership,
    activeBattleItems:
      r.activeBattleItems && typeof r.activeBattleItems === 'object'
        ? { ...EMPTY_BATTLE_LOADOUT, ...r.activeBattleItems }
        : { ...EMPTY_BATTLE_LOADOUT },
    claimedRankRewards: Array.isArray(r.claimedRankRewards)
      ? [...new Set(r.claimedRankRewards.filter((n) => typeof n === 'number'))]
      : [],
    equippedCannon:
      typeof r.equippedCannon === 'number' && r.equippedCannon >= 0 && r.equippedCannon <= 7
        ? Math.floor(r.equippedCannon)
        : 0,
    cannonLevels:
      r.cannonLevels && typeof r.cannonLevels === 'object'
        ? { 0: 1, ...r.cannonLevels }
        : { 0: 1 },
    gamatoto:
      r.gamatoto && typeof r.gamatoto === 'object'
        ? {
            level: Math.max(1, Math.floor(r.gamatoto.level ?? 1)),
            xp: Math.max(0, Math.floor(r.gamatoto.xp ?? 0)),
            helpers: Math.max(0, Math.min(10, Math.floor(r.gamatoto.helpers ?? 0))),
            activeAreaId: typeof r.gamatoto.activeAreaId === 'number' ? r.gamatoto.activeAreaId : null,
            durationHours: r.gamatoto.durationHours === 3 || r.gamatoto.durationHours === 6 ? r.gamatoto.durationHours : 1,
            startedAt: typeof r.gamatoto.startedAt === 'number' ? r.gamatoto.startedAt : null,
            endsAt: typeof r.gamatoto.endsAt === 'number' ? r.gamatoto.endsAt : null,
          }
        : def.gamatoto,
    claimedMissions: Array.isArray(r.claimedMissions)
      ? [...new Set(r.claimedMissions.filter((s): s is string => typeof s === 'string'))]
      : [],
    shrineXp: typeof r.shrineXp === 'number' && Number.isFinite(r.shrineXp) ? Math.max(0, Math.floor(r.shrineXp)) : 0,
    shrineOfferings:
      typeof r.shrineOfferings === 'number' && Number.isFinite(r.shrineOfferings)
        ? Math.max(0, Math.floor(r.shrineOfferings))
        : 0,
    shrineGoldPity:
      typeof r.shrineGoldPity === 'number' && Number.isFinite(r.shrineGoldPity)
        ? Math.max(0, Math.min(30, Math.floor(r.shrineGoldPity)))
        : 0,
    dojoBestScores: r.dojoBestScores && typeof r.dojoBestScores === 'object' ? { ...r.dojoBestScores } : {},
    // ===== Save v11 (Milestone C) — every field falls back to the v10 default, so old saves keep working =====
    equippedFoundation:
      typeof r.equippedFoundation === 'number' && r.equippedFoundation >= 0 && r.equippedFoundation <= 7
        ? Math.floor(r.equippedFoundation)
        : def.equippedFoundation,
    foundationLevels:
      r.foundationLevels && typeof r.foundationLevels === 'object'
        ? { ...def.foundationLevels, ...r.foundationLevels }
        : def.foundationLevels,
    equippedStyle:
      typeof r.equippedStyle === 'number' && r.equippedStyle >= 0 && r.equippedStyle <= 7
        ? Math.floor(r.equippedStyle)
        : def.equippedStyle,
    styleLevels:
      r.styleLevels && typeof r.styleLevels === 'object' ? { ...def.styleLevels, ...r.styleLevels } : def.styleLevels,
    talentOrbsOwned:
      r.talentOrbsOwned && typeof r.talentOrbsOwned === 'object' ? { ...r.talentOrbsOwned } : def.talentOrbsOwned,
    catEquippedOrbs: (() => {
      const src = r.catEquippedOrbs;
      if (!src || typeof src !== 'object') return {} as Record<number, number[]>;
      const isLegacyZeroEmpty = typeof r.version !== 'number' || r.version < 13;
      const out: Record<number, number[]> = {};
      for (const [key, value] of Object.entries(src)) {
        const assetId = Number(key);
        if (!Number.isFinite(assetId) || !Array.isArray(value)) continue;
        const mapped = value.map((n) => {
          if (typeof n !== 'number' || !Number.isFinite(n)) return EMPTY_ORB_SLOT;
          const id = Math.trunc(n);
          if (isLegacyZeroEmpty && id === 0) return EMPTY_ORB_SLOT;
          return id >= 0 ? id : EMPTY_ORB_SLOT;
        });
        if (mapped.some((id) => id >= 0)) out[assetId] = mapped;
      }
      return out;
    })(),
    claimedTimedRewards: (() => {
      const src = r.claimedTimedRewards;
      if (!src || typeof src !== 'object') return {} as Record<string, number[]>;
      const out: Record<string, number[]> = {};
      for (const [key, value] of Object.entries(src)) {
        if (!Array.isArray(value)) continue;
        out[key] = [...new Set(value.filter((n) => typeof n === 'number' && Number.isFinite(n)))].sort((a, b) => a - b);
      }
      return out;
    })(),
    stageBestTimedScores:
      r.stageBestTimedScores && typeof r.stageBestTimedScores === 'object' ? { ...r.stageBestTimedScores } : {},
    doorPullCount:
      typeof r.doorPullCount === 'number' && Number.isFinite(r.doorPullCount)
        ? Math.max(0, Math.floor(r.doorPullCount))
        : def.doorPullCount,
    flowerCatUnlocked: Boolean(r.flowerCatUnlocked),
    platinumTickets:
      typeof r.platinumTickets === 'number' && Number.isFinite(r.platinumTickets)
        ? Math.max(0, Math.floor(r.platinumTickets))
        : def.platinumTickets,
    freeBabyBoomUsed: Boolean(r.freeBabyBoomUsed),
    lastDailyClaimDate: typeof r.lastDailyClaimDate === 'string' ? r.lastDailyClaimDate : def.lastDailyClaimDate,
  };
}

export function loadSave(): SaveData {
  if (typeof window === 'undefined') return createDefaultSave();
  try {
    const text = window.localStorage.getItem(SAVE_STORAGE_KEY);
    if (!text) return createDefaultSave();
    return normalizeSave(JSON.parse(text));
  } catch {
    return createDefaultSave();
  }
}

export function persistSave(save: SaveData): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SAVE_STORAGE_KEY, JSON.stringify(save));
  } catch {
    // ignore
  }
}

/** Sandbox mode is an admin-only capability; guests and regular users always get an immutable-off copy. */
export function sanitizeSaveForRole(save: SaveData, isAdmin: boolean): SaveData {
  if (!isAdmin && save.sandboxMode) return { ...save, sandboxMode: false };
  return save;
}

/** Per-account local cache key used while logged in (never mixes with the guest save). */
export function userCacheStorageKey(userId: number): string {
  return `${SAVE_STORAGE_KEY}_u_${userId}`;
}

export function persistUserCache(userId: number, save: SaveData): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(userCacheStorageKey(userId), JSON.stringify(save));
  } catch {
    // ignore
  }
}

export function loadUserCache(userId: number): SaveData | null {
  if (typeof window === 'undefined') return null;
  try {
    const text = window.localStorage.getItem(userCacheStorageKey(userId));
    if (!text) return null;
    return normalizeSave(JSON.parse(text));
  } catch {
    return null;
  }
}

export function getEffectiveCatLevel(save: SaveData, assetId: number): number {
  return (save.catLevels[assetId] ?? 1) + (save.catPlusLevels[assetId] ?? 0);
}

export function getCatLevelCap(save: SaveData, unit: Unit): number {
  return getAuthenticCatLevelCap(save, unit, computeUserRank(save));
}

/** True if this cat has unlocked True Form (formIndex 2). */
export function hasTrueFormUnlocked(save: SaveData, unit: Unit): boolean {
  if (unit.forms.length < 3) return false;
  if (save.sandboxMode) return true;
  if (unit.trueFormEvolve || (unit.assetId >= 91 && unit.assetId <= 99) || unit.assetId === 352 || unit.assetId === 383 || unit.assetId === 554) {
    return Boolean(save.evolvedTrueForms[unit.assetId]);
  }
  // Authentic PONOS rule: Basic cats & non-catfruit cats unlock True Form at effective Lv.30 (20+10)!
  return getEffectiveCatLevel(save, unit.assetId) >= 30;
}

export function hasUltraFormUnlocked(save: SaveData, unit: Unit): boolean {
  if (unit.forms.length < 4) return false;
  if (save.sandboxMode) return true;
  return Boolean(save.evolvedUltraForms[unit.assetId]);
}

export function getUnlockedMaxForm(
  effectiveLevel: number,
  totalForms: number,
  sandboxMode: boolean,
  unit?: Unit,
  save?: SaveData,
): number {
  const maxIdx = Math.max(0, totalForms - 1);
  if (sandboxMode) return maxIdx;
  if (unit && save) {
    if (hasUltraFormUnlocked(save, unit)) return Math.min(3, maxIdx);
    if (hasTrueFormUnlocked(save, unit)) return Math.min(2, maxIdx);
    if (effectiveLevel >= 10) return Math.min(1, maxIdx);
    return 0;
  }
  if (effectiveLevel >= 30) return Math.min(2, maxIdx);
  if (effectiveLevel >= 10) return Math.min(1, maxIdx);
  return 0;
}

/** Authentic PONOS cat upgrade XP cost using unitbuy.csv 10-step table * unitexp.csv tier multiplier. */
export function getCatUpgradeCost(unit: Unit, currentLevel: number, cap = BASE_CAT_LEVEL_CAP): number | null {
  if (currentLevel >= cap) return null;
  const costs = unit.upgradeCosts;
  if (costs && costs.length > 0) {
    const lv0 = Math.max(0, currentLevel - 1);
    const idx = lv0 % costs.length;
    const tier = Math.floor(lv0 / costs.length);
    const tierMult = (UNIT_EXP_TIER_MULTS[Math.min(tier, UNIT_EXP_TIER_MULTS.length - 1)] ?? 65) / 10;
    const base = Math.max(100, costs[idx] || 400);
    return Math.round(base * tierMult);
  }
  return Math.round(300 * Math.pow(1.22, currentLevel - 1));
}

/** Authentic AbilityData.csv tech level cap: Lv.10 before clearing EoC Ch1 Moon (or always Lv.10 for Cannon Range). */
export function getTechLevelCap(save: SaveData, key: keyof TechLevels): number {
  const meta = TECH_META.find((t) => t.key === key);
  const maxAllowed = meta?.maxLv ?? MAX_TECH_LEVEL;
  if (maxAllowed <= 10) return maxAllowed;
  if (save.sandboxMode) return maxAllowed;
  const eoc1Done = (save.clearedStages['eoc1-47'] ?? 0) > 0;
  return eoc1Done ? maxAllowed : 10;
}

export function getTechUpgradeCost(key: keyof TechLevels, currentLevel: number, cap?: number): number | null {
  const meta = TECH_META.find((t) => t.key === key);
  const limit = Math.min(meta?.maxLv ?? MAX_TECH_LEVEL, cap ?? (meta?.maxLv ?? MAX_TECH_LEVEL));
  if (currentLevel >= limit) return null;
  const base = meta?.baseCost ?? 500;
  const lv0 = Math.max(0, currentLevel - 1);
  const stepIdx = lv0 % 10;
  const tier = Math.floor(lv0 / 10);
  const tierMult = tier === 0 ? 1 : 2;
  const ladder = [1, 2, 3.5, 5.5, 8, 11, 14.5, 18.5, 23, 28];
  return Math.round(base * (ladder[stepIdx] ?? 28) * tierMult);
}

export function upgradeCatInSave(save: SaveData, unit: Unit): { next: SaveData; ok: boolean } {
  const aid = unit.assetId;
  const curLv = save.catLevels[aid] ?? 1;
  const cap = getCatLevelCap(save, unit);
  const cost = getCatUpgradeCost(unit, curLv, cap);
  if (cost === null || (!save.sandboxMode && save.xp < cost)) {
    return { next: save, ok: false };
  }
  const nextLv = curLv + 1;
  const effLv = nextLv + (save.catPlusLevels[aid] ?? 0);
  const curForm = save.catForms[aid] ?? 0;
  const nextForm =
    effLv === 10 && unit.forms.length > 1
      ? Math.max(curForm, 1)
      : effLv === 30 && !unit.trueFormEvolve && unit.forms.length > 2
        ? Math.max(curForm, 2)
        : curForm;

  return {
    ok: true,
    next: {
      ...save,
      xp: save.sandboxMode ? save.xp : save.xp - cost,
      catLevels: { ...save.catLevels, [aid]: nextLv },
      catForms: { ...save.catForms, [aid]: nextForm },
    },
  };
}

/** Synthesize 5 Catfruit Seeds into 1 Catfruit of the same color. */
export function synthesizeCatfruitInSave(save: SaveData, seedId: number): { next: SaveData; ok: boolean } {
  const fruitId = SEED_TO_FRUIT[seedId];
  if (!fruitId) return { next: save, ok: false };
  const have = save.items[seedId] ?? 0;
  if (!save.sandboxMode && have < 5) return { next: save, ok: false };
  return {
    ok: true,
    next: {
      ...save,
      items: {
        ...save.items,
        [seedId]: save.sandboxMode ? have : have - 5,
        [fruitId]: (save.items[fruitId] ?? 0) + 1,
      },
    },
  };
}

/** Evolve a cat to True Form using its exact unitbuy.csv Catfruit & XP recipe! */
export function evolveTrueFormInSave(save: SaveData, unit: Unit): { next: SaveData; ok: boolean; error?: string } {
  const req = unit.trueFormEvolve;
  if (!req || unit.forms.length < 3) return { next: save, ok: false, error: '此角色無貓薄荷三階配方' };
  if (save.evolvedTrueForms[unit.assetId]) return { next: save, ok: false, error: '已完成三階進化' };

  const effLv = getEffectiveCatLevel(save, unit.assetId);
  if (!save.sandboxMode) {
    if (effLv < req.reqLevel) return { next: save, ok: false, error: `需要等級 Lv.${req.reqLevel}` };
    if (save.xp < req.xp) return { next: save, ok: false, error: `需要 ${req.xp.toLocaleString()} XP` };
    for (const m of req.materials) {
      if ((save.items[m.itemId] ?? 0) < m.count) {
        return { next: save, ok: false, error: '貓薄荷素材不足' };
      }
    }
  }

  const nextItems = { ...save.items };
  if (!save.sandboxMode) {
    for (const m of req.materials) {
      nextItems[m.itemId] = Math.max(0, (nextItems[m.itemId] ?? 0) - m.count);
    }
  }

  return {
    ok: true,
    next: {
      ...save,
      xp: save.sandboxMode ? save.xp : save.xp - req.xp,
      items: nextItems,
      evolvedTrueForms: { ...save.evolvedTrueForms, [unit.assetId]: true },
      catForms: { ...save.catForms, [unit.assetId]: 2 },
    },
  };
}

/** Evolve a Lv.60+ True Form cat into its 4th Ultra Form using Behemoth Stones/Gems & XP. */
export function evolveUltraFormInSave(save: SaveData, unit: Unit): { next: SaveData; ok: boolean; error?: string } {
  const req = unit.ultraFormEvolve;
  if (!req || unit.forms.length < 4) return { next: save, ok: false, error: '此角色無四階終極形態配方' };
  if (save.evolvedUltraForms[unit.assetId]) return { next: save, ok: false, error: '已完成四階終極進化' };
  if (!hasTrueFormUnlocked(save, unit)) return { next: save, ok: false, error: '需先完成三階進化' };

  const effLv = getEffectiveCatLevel(save, unit.assetId);
  if (!save.sandboxMode) {
    if (effLv < req.reqLevel) return { next: save, ok: false, error: `需要等級 Lv.${req.reqLevel}` };
    if (save.xp < req.xp) return { next: save, ok: false, error: `XP 不足（需要 ${req.xp.toLocaleString()}）` };
    for (const mat of req.materials) {
      if ((save.items[mat.itemId] ?? 0) < mat.count) {
        return { next: save, ok: false, error: `進化素材不足（需要道具 #${mat.itemId} ×${mat.count}）` };
      }
    }
  }

  const nextItems = { ...save.items };
  if (!save.sandboxMode) {
    for (const mat of req.materials) {
      nextItems[mat.itemId] = (nextItems[mat.itemId] ?? 0) - mat.count;
    }
  }

  return {
    ok: true,
    next: {
      ...save,
      xp: save.sandboxMode ? save.xp : save.xp - req.xp,
      items: nextItems,
      evolvedUltraForms: { ...save.evolvedUltraForms, [unit.assetId]: true },
      catForms: { ...save.catForms, [unit.assetId]: 3 },
    },
  };
}

/** Use a Catseye (or Dark Catseye for Lv51..60) to raise a cat's level cap by +1. */
export function useCatseyeInSave(save: SaveData, unit: Unit): { next: SaveData; ok: boolean; error?: string } {
  const baseEye = RARITY_CATSEYE_ID[unit.rarity];
  if (!baseEye) return { next: save, ok: false, error: '基本貓無法使用貓眼石' };
  const curCap = getCatLevelCap(save, unit);
  if (!save.sandboxMode && curCap < 30) return { next: save, ok: false, error: '需先解鎖等級上限至 Lv.30 才可使用貓眼石' };
  const maxAllowed = unit.rarity === 'uber_rare' ? MAX_DARK_CATSEYE_CAP : MAX_CATSEYE_CAP;
  if (curCap >= maxAllowed) return { next: save, ok: false, error: '已達貓眼石上限' };

  const needItem = curCap >= MAX_CATSEYE_CAP ? 58 : baseEye;
  const needCount = curCap >= 50 ? (curCap >= 55 ? 2 : 1) : (curCap >= 45 ? 2 : 1);
  const have = save.items[needItem] ?? 0;
  if (!save.sandboxMode && have < needCount) {
    return { next: save, ok: false, error: `貓眼石不足（需要 ×${needCount}）` };
  }

  return {
    ok: true,
    next: {
      ...save,
      items: {
        ...save.items,
        [needItem]: save.sandboxMode ? have : have - needCount,
      },
      catLevelCaps: { ...save.catLevelCaps, [unit.assetId]: curCap + 1 },
    },
  };
}

/** Upgrade a specific Talent slot on a True Form cat using NP. */
export function upgradeTalentInSave(
  save: SaveData,
  unit: Unit,
  talent: TalentDef,
): { next: SaveData; ok: boolean; error?: string } {
  if (!hasTrueFormUnlocked(save, unit)) {
    return { next: save, ok: false, error: '需先進化為三階形態才能解放本能' };
  }
  if (talent.isUltra && !save.sandboxMode && getEffectiveCatLevel(save, unit.assetId) < 60) {
    return { next: save, ok: false, error: '超本能需角色達 Lv.60 才可解放' };
  }
  const aid = unit.assetId;
  const unitTalents = save.catTalents[aid] ?? {};
  const curLv = unitTalents[talent.slotIndex] ?? 0;
  if (curLv >= talent.maxLv) return { next: save, ok: false, error: '該本能已滿級' };

  const cost = talent.npCosts[curLv] ?? 25;
  if (!save.sandboxMode && save.np < cost) {
    return { next: save, ok: false, error: `NP 不足（需要 ${cost} NP）` };
  }

  return {
    ok: true,
    next: {
      ...save,
      np: save.sandboxMode ? save.np : save.np - cost,
      catTalents: {
        ...save.catTalents,
        [aid]: { ...unitTalents, [talent.slotIndex]: curLv + 1 },
      },
    },
  };
}

/** Resolve one item in Cat Storage: 'use' (unlock/+1), 'xp' (sell for XP), or 'np' (sell for NP). */
export function resolveStorageItemInSave(
  save: SaveData,
  storageIdx: number,
  action: 'use' | 'xp' | 'np',
  unitByAsset: Map<number, Unit>,
): { next: SaveData; ok: boolean; gained?: number } {
  if (storageIdx < 0 || storageIdx >= save.storage.length) return { next: save, ok: false };
  const aid = save.storage[storageIdx];
  const unit = unitByAsset.get(aid);
  const rarity = unit?.rarity ?? 'rare';
  const nextStorage = save.storage.filter((_, i) => i !== storageIdx);

  if (action === 'xp') {
    const gain = RARITY_XP_VALUE[rarity] ?? 30000;
    return { ok: true, gained: gain, next: { ...save, storage: nextStorage, xp: save.xp + gain } };
  }
  if (action === 'np') {
    if (!getFeatureUnlocks(save).talents) return { next: save, ok: false };
    const gain = RARITY_NP_VALUE[rarity] ?? 5;
    return { ok: true, gained: gain, next: { ...save, storage: nextStorage, np: save.np + gain } };
  }

  // 'use': unlock if new, else +1
  const unlockedSet = new Set(save.unlockedAssetIds);
  const isNew = !unlockedSet.has(aid);
  unlockedSet.add(aid);
  return {
    ok: true,
    gained: isNew ? 0 : 1,
    next: {
      ...save,
      storage: nextStorage,
      unlockedAssetIds: [...unlockedSet].sort((a, b) => a - b),
      catLevels: isNew ? { ...save.catLevels, [aid]: 1 } : save.catLevels,
      catPlusLevels: isNew
        ? { ...save.catPlusLevels, [aid]: 0 }
        : { ...save.catPlusLevels, [aid]: (save.catPlusLevels[aid] ?? 0) + 1 },
      catForms: isNew ? { ...save.catForms, [aid]: 0 } : save.catForms,
    },
  };
}

export function upgradeTechInSave(save: SaveData, key: keyof TechLevels): { next: SaveData; ok: boolean } {
  const curLv = save.tech[key] ?? 1;
  const cap = getTechLevelCap(save, key);
  const cost = getTechUpgradeCost(key, curLv, cap);
  if (cost === null || (!save.sandboxMode && save.xp < cost)) {
    return { next: save, ok: false };
  }
  return {
    ok: true,
    next: {
      ...save,
      xp: save.sandboxMode ? save.xp : save.xp - cost,
      tech: { ...save.tech, [key]: curLv + 1 },
    },
  };
}

export function getTreasureSummary(save: SaveData): {
  totalPoints: number;
  maxPoints: number;
  pct: number;
  goldCount: number;
  silverCount: number;
  bronzeCount: number;
} {
  let goldCount = 0;
  let silverCount = 0;
  let bronzeCount = 0;
  let totalPoints = 0;
  for (const grade of Object.values(save.treasures)) {
    if (grade === 3) goldCount++;
    else if (grade === 2) silverCount++;
    else if (grade === 1) bronzeCount++;
    totalPoints += grade;
  }
  // All 9 mainline chapters (EoC 1-3, ItF 1-3, CotC 1-3): 9 * 48 stages * 3 points = 1,296 max points
  const maxPoints = 9 * 48 * 3;
  return {
    totalPoints,
    maxPoints,
    pct: Math.min(100, Math.round((totalPoints / maxPoints) * 100)),
    goldCount,
    silverCount,
    bronzeCount,
  };
}

export interface StageRewardResult {
  xpEarned: number;
  catfoodEarned: number;
  ticketEarned: boolean;
  rareTicketsEarned?: number;
  firstClear: boolean;
  treasureDropped: TreasureGrade;
  treasureUpgraded: boolean;
  droppedItemIds?: number[];
  droppedOrbId?: number;
  unlockedCatAssetId?: number;
  unlockedTrueFormAssetId?: number;
  dojoScore?: number;
  dojoNewRecord?: boolean;
  dojoRankLabel?: string;
  /** ItF timed-score result (only for stages that carry `timedRewards`). */
  timedScore?: number;
  /** Timed-score reward tiers newly claimed by this clear. */
  timedRewardsClaimed?: TimedScoreRewardDef[];
}

/** Pick a Talent Orb id (0..309) of grade `minGrade..maxGrade` (0=D..4=S), only once Talents are unlocked (ItF3 Moon). */
function rollTalentOrbDrop(
  save: SaveData,
  minGrade: number,
  maxGrade: number,
  rollFn: () => number,
  radarBoost = false,
): number | undefined {
  if (!getFeatureUnlocks(save).talents) return undefined;
  const lo = Math.max(0, Math.min(4, minGrade));
  const hi = Math.max(lo, Math.min(4, maxGrade));
  const span = hi - lo + 1;
  const rawGrade = lo + (Math.floor(Math.max(0, rollFn()) * span) % span);
  const gradeId = Math.min(4, rawGrade + (radarBoost ? 1 : 0));
  const typeIdx = Math.floor(Math.max(0, rollFn()) * TALENT_ORB_TYPE_COUNT) % TALENT_ORB_TYPE_COUNT;
  return typeIdx * 5 + gradeId;
}

export function applyStageVictoryToSave(
  save: SaveData,
  chapter: number,
  stage: StageDef,
  xpMult: number,
  rollFn: () => number = Math.random,
  loadout?: BattleItemsLoadout,
  clearFrames?: number,
): { next: SaveData; reward: StageRewardResult } {
  const prevClears = save.clearedStages[stage.code] ?? 0;
  const firstClear = prevClears === 0;
  const baseXp = Math.max(400, (stage.id + 1) * 320 * chapter + (stage.energy || 10) * 40);
  const jobMult = loadout?.catJobs ? 1.5 : 1.0;
  const radarXpMult = loadout?.treasureRadar ? 1.5 : 1.0;
  const xpEarned = Math.round(baseXp * (firstClear ? 1.5 : 1.0) * xpMult * jobMult * radarXpMult);
  const catfoodEarned = firstClear && stage.id === 47 ? 30 : 0;
  const leadershipBonus = firstClear && stage.id === 47 ? 1 : 0;
  const ticketEarned = firstClear && stage.id === 47;

  const prevGrade: TreasureGrade = save.treasures[stage.code] ?? 0;
  // Treasure Festival: every mainline victory drops a Superior Gold Treasure (100%).
  const dropped: TreasureGrade = 3;

  const newGrade = Math.max(prevGrade, dropped) as TreasureGrade;
  const treasureUpgraded = newGrade > prevGrade;

  // Ototo material drop (bricks..bones) on victory — Treasure Radar doubles the haul.
  const droppedItemIds: number[] = [];
  const nextItems = { ...save.items };
  const matId = OTOTO_MATERIAL_IDS[Math.floor(rollFn() * OTOTO_MATERIAL_IDS.length) % OTOTO_MATERIAL_IDS.length];
  const matCount = loadout?.treasureRadar ? 2 : 1;
  for (let i = 0; i < matCount; i++) droppedItemIds.push(matId);
  nextItems[matId] = (nextItems[matId] ?? 0) + matCount;

  // Authentic free story cat unlocks (Tank #1 after EoC1-00, Axe #2 after EoC1-02, Gross #3 after EoC1-04, Valkyrie #24 after EoC2 Moon, Bahamut #25 after EoC3 Moon)
  const STORY_UNLOCK_BY_STAGE: Record<string, number> = {
    'eoc1-00': 1,
    'eoc1-02': 2,
    'eoc1-04': 3,
    stage49: 24,
    stage50: 25,
  };
  let unlockedAssetIds = save.unlockedAssetIds;
  let catLevels = save.catLevels;
  let catPlusLevels = save.catPlusLevels;
  let catForms = save.catForms;
  let lineup = save.lineup;
  let lineupSlots = save.lineupSlots;
  let unlockedCatAssetId: number | undefined;

  const storyCatId = STORY_UNLOCK_BY_STAGE[stage.code];
  if (typeof storyCatId === 'number' && !unlockedAssetIds.includes(storyCatId)) {
    unlockedAssetIds = [...unlockedAssetIds, storyCatId].sort((a, b) => a - b);
    catLevels = { ...catLevels, [storyCatId]: 1 };
    catPlusLevels = { ...catPlusLevels, [storyCatId]: 0 };
    catForms = { ...catForms, [storyCatId]: 0 };
    unlockedCatAssetId = storyCatId;
    const emptyIdx = lineup.findIndex((x) => x === null);
    if (emptyIdx >= 0) {
      lineup = lineup.map((v, i) => (i === emptyIdx ? storyCatId : v));
      lineupSlots = lineupSlots.map((slot, i) => (i === save.activeLineupSlot ? lineup : slot));
    }
  }

  const reward: StageRewardResult = {
    xpEarned,
    catfoodEarned,
    ticketEarned,
    firstClear,
    treasureDropped: dropped,
    treasureUpgraded,
    droppedItemIds,
    unlockedCatAssetId,
  };
  const next: SaveData = {
    ...save,
    xp: save.xp + xpEarned,
    catfood: save.catfood + catfoodEarned,
    normalTickets: save.normalTickets + (ticketEarned ? 1 : 0),
    leadership: save.leadership + leadershipBonus,
    items: nextItems,
    unlockedAssetIds,
    catLevels,
    catPlusLevels,
    catForms,
    lineup,
    lineupSlots,
    clearedStages: { ...save.clearedStages, [stage.code]: prevClears + 1 },
    treasures: treasureUpgraded ? { ...save.treasures, [stage.code]: newGrade } : save.treasures,
  };

  // ItF timed-score rewards (authentic: the faster the clear, the higher the score tier)
  if (stage.timedRewards && stage.timedRewards.length > 0 && typeof clearFrames === 'number') {
    const timed = applyTimedScoreRewardsInSave(next, stage, clearFrames);
    reward.timedScore = timed.score;
    if (timed.newlyClaimed.length > 0) reward.timedRewardsClaimed = timed.newlyClaimed;
    return { reward, next: timed.next };
  }

  return { reward, next };
}

/** Award Catfruit Seed/Fruit/Epic drops on clearing a Weekday Catfruit Stage! */
export function applyCatfruitVictoryToSave(
  save: SaveData,
  stage: CatfruitStageDef,
  xpMult: number,
  _rollFn: () => number = Math.random,
  loadout?: BattleItemsLoadout,
): { next: SaveData; reward: StageRewardResult } {
  const prevClears = save.clearedStages[stage.code] ?? 0;
  const firstClear = prevClears === 0;
  const jobMult = loadout?.catJobs ? 1.5 : 1.0;
  const xpEarned = Math.round((8000 + stage.energy * 60) * xpMult * jobMult);
  const catfoodEarned = firstClear ? 30 : 0;

  const droppedItemIds: number[] = [];
  const nextItems = { ...save.items };

  // Deterministic weekday tier drops (no RNG grind):
  // 初級 → Seed ×1 / 上級 → Fruit ×1 / 超上級 → Fruit ×1 + Epic ×1.
  let primaryDrop = stage.seedItemId;
  let extraEpic = false;
  if (stage.difficulty === '初級') {
    primaryDrop = stage.seedItemId;
  } else if (stage.difficulty === '上級') {
    primaryDrop = stage.fruitItemId;
  } else if (stage.difficulty === '超上級') {
    primaryDrop = stage.fruitItemId;
    extraEpic = true;
  } else if (stage.epicChance >= 0.2) {
    primaryDrop = stage.fruitItemId;
    extraEpic = true;
  } else if (stage.fruitChance >= 0.5) {
    primaryDrop = stage.fruitItemId;
  }

  // Treasure Radar doubles the primary drop.
  const primaryCount = loadout?.treasureRadar ? 2 : 1;
  for (let i = 0; i < primaryCount; i++) droppedItemIds.push(primaryDrop);
  nextItems[primaryDrop] = (nextItems[primaryDrop] ?? 0) + primaryCount;

  if (extraEpic) {
    droppedItemIds.push(stage.epicItemId);
    nextItems[stage.epicItemId] = (nextItems[stage.epicItemId] ?? 0) + 1;
  }

  return {
    reward: {
      xpEarned,
      catfoodEarned,
      ticketEarned: false,
      firstClear,
      treasureDropped: 0,
      treasureUpgraded: false,
      droppedItemIds,
    },
    next: {
      ...save,
      xp: save.xp + xpEarned,
      catfood: save.catfood + catfoodEarned,
      items: nextItems,
      clearedStages: { ...save.clearedStages, [stage.code]: prevClears + 1 },
    },
  };
}


export function isStageUnlocked(save: SaveData, chapter: number, stageId: number): boolean {
  if (save.sandboxMode) return true;
  if (chapter === 1 && stageId === 0) return true;
  if (stageId > 0) {
    const prefix = chapter <= 3 ? `eoc${chapter}` : chapter <= 6 ? `itf${chapter - 3}` : `cotc${chapter - 6}`;
    const prevCode = `${prefix}-${String(stageId - 1).padStart(2, '0')}`;
    return (save.clearedStages[prevCode] ?? 0) > 0;
  }
  if (chapter === 2 || chapter === 4) return (save.clearedStages['eoc1-47'] ?? 0) > 0;
  if (chapter === 3) return (save.clearedStages['stage49'] ?? 0) > 0;
  if (chapter === 5) return (save.clearedStages['itf1-47'] ?? 0) > 0;
  if (chapter === 6) return (save.clearedStages['itf2-47'] ?? 0) > 0;
  if (chapter === 7) return (save.clearedStages['itf1-47'] ?? 0) > 0;
  if (chapter === 8) return (save.clearedStages['cotc1-47'] ?? 0) > 0;
  if (chapter === 9) return (save.clearedStages['cotc2-47'] ?? 0) > 0;
  return false;
}

export function useSaveStore() {
  const [save, setSaveState] = useState<SaveData>(() => sanitizeSaveForRole(loadSave(), false));

  const updateSave = useCallback((updater: (prev: SaveData) => SaveData) => {
    setSaveState((prev) => {
      const next = sanitizeSaveForRole(updater(prev), false);
      persistSave(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === SAVE_STORAGE_KEY && e.newValue) {
        try {
          setSaveState(sanitizeSaveForRole(normalizeSave(JSON.parse(e.newValue)), false));
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  return { save, updateSave };
}

// ==================== R6: Energy, Leadership, Battle Items, User Rank & Ototo Cannons ====================

export const ENERGY_RECOVER_MS = 60_000; // 1 Energy per minute (authentic PONOS rate)

export function getChapterOutbreakClearedCount(save: SaveData, chapterIdx: number): number {
  let c = 0;
  for (let i = 0; i < 48; i++) {
    const code = `z${chapterIdx}-${String(i).padStart(2, '0')}`;
    if ((save.clearedStages[code] ?? 0) > 0) c++;
  }
  return c;
}

export function getTotalOutbreakEnergyBonus(save: SaveData): number {
  let bonus = 0;
  for (let ch = 0; ch < 9; ch++) {
    const c = getChapterOutbreakClearedCount(save, ch);
    bonus += c >= 48 ? 50 : c;
  }
  return bonus;
}

export function getMaxEnergy(save: SaveData, treasureEnergyBonus?: number): number {
  const energyLv = Math.max(1, (save.tech.energy ?? 1) + (save.techPlus?.energy ?? 0));
  const tBonus = typeof treasureEnergyBonus === 'number' ? treasureEnergyBonus : 0;
  return 100 + (energyLv - 1) * 10 + tBonus + getTotalOutbreakEnergyBonus(save);
}

export function syncEnergyInSave(
  save: SaveData,
  nowMs: number = Date.now(),
  treasureEnergyBonus?: number,
  recoveryMs: number = ENERGY_RECOVER_MS,
): SaveData {
  const maxE = getMaxEnergy(save, treasureEnergyBonus);
  if (save.energy >= maxE) {
    return save;
  }
  const stepMs = Math.max(10_000, recoveryMs);
  const elapsed = Math.max(0, nowMs - save.energyUpdatedAt);
  const gained = Math.floor(elapsed / stepMs);
  if (gained <= 0) return save;
  const nextEnergy = Math.min(maxE, save.energy + gained);
  const nextTimestamp = nextEnergy >= maxE ? nowMs : save.energyUpdatedAt + gained * stepMs;
  return { ...save, energy: nextEnergy, energyUpdatedAt: nextTimestamp };
}

export function useLeadershipInSave(
  save: SaveData,
  nowMs: number = Date.now(),
  treasureEnergyBonus?: number,
  recoveryMs: number = ENERGY_RECOVER_MS,
): { next: SaveData; ok: boolean; error?: string } {
  const synced = syncEnergyInSave(save, nowMs, treasureEnergyBonus, recoveryMs);
  if (!synced.sandboxMode && synced.leadership < 1) {
    return { next: synced, ok: false, error: '首領旗不足' };
  }
  const maxE = getMaxEnergy(synced, treasureEnergyBonus);
  return {
    ok: true,
    next: {
      ...synced,
      leadership: synced.sandboxMode ? synced.leadership : synced.leadership - 1,
      energy: synced.energy + maxE,
      energyUpdatedAt: nowMs,
    },
  };
}

export function toggleBattleItemInSave(save: SaveData, key: keyof BattleItemsLoadout): SaveData {
  const meta = BATTLE_ITEM_LIST.find((b) => b.key === key);
  const cur = save.activeBattleItems[key];
  if (!cur && !save.sandboxMode && meta && (save.items[meta.itemId] ?? 0) <= 0) {
    return save;
  }
  return {
    ...save,
    activeBattleItems: { ...save.activeBattleItems, [key]: !cur },
  };
}

export function spendEnergyAndItemsForStage(
  save: SaveData,
  energyCost: number,
  nowMs: number = Date.now(),
  treasureEnergyBonus?: number,
  recoveryMs: number = ENERGY_RECOVER_MS,
): { next: SaveData; ok: boolean; error?: string; loadout: BattleItemsLoadout } {
  const synced = syncEnergyInSave(save, nowMs, treasureEnergyBonus, recoveryMs);
  const cost = Math.max(0, Math.floor(energyCost));
  if (!synced.sandboxMode && synced.energy < cost) {
    return {
      next: synced,
      ok: false,
      error: `統率力不足（需要 ${cost}，目前 ${synced.energy}）`,
      loadout: { ...EMPTY_BATTLE_LOADOUT },
    };
  }

  const nextItems = { ...synced.items };
  const nextActive = { ...synced.activeBattleItems };
  const loadout: BattleItemsLoadout = { ...EMPTY_BATTLE_LOADOUT };

  for (const b of BATTLE_ITEM_LIST) {
    if (!synced.activeBattleItems[b.key]) continue;
    const have = nextItems[b.itemId] ?? 0;
    if (synced.sandboxMode) {
      loadout[b.key] = true;
    } else if (have > 0) {
      loadout[b.key] = true;
      nextItems[b.itemId] = have - 1;
      if (nextItems[b.itemId] <= 0) {
        nextActive[b.key] = false;
      }
    } else {
      nextActive[b.key] = false;
    }
  }

  return {
    ok: true,
    loadout,
    next: {
      ...synced,
      energy: synced.sandboxMode ? synced.energy : synced.energy - cost,
      energyUpdatedAt: nowMs,
      items: nextItems,
      activeBattleItems: nextActive,
    },
  };
}

/** Authentic Battle Cats 10-second battle retreat refund: restores spent Energy & battle items when retreating within 10s (<=300F). */
export function refundRetreatEnergyAndItemsInSave(
  save: SaveData,
  energyCost: number,
  loadout: BattleItemsLoadout,
  treasureEnergyBonus?: number,
): SaveData {
  if (save.sandboxMode) return save;
  const maxE = getMaxEnergy(save, treasureEnergyBonus);
  const nextItems = { ...save.items };
  for (const b of BATTLE_ITEM_LIST) {
    if (loadout[b.key]) {
      nextItems[b.itemId] = (nextItems[b.itemId] ?? 0) + 1;
    }
  }
  return {
    ...save,
    energy: Math.min(maxE, save.energy + Math.max(0, Math.floor(energyCost))),
    items: nextItems,
  };
}

export function computeUserRank(save: SaveData): number {
  let total = 0;
  for (const aid of save.unlockedAssetIds) {
    total += (save.catLevels[aid] ?? 1) + (save.catPlusLevels[aid] ?? 0);
  }
  for (const v of Object.values(save.tech)) {
    total += v;
  }
  if (save.techPlus) {
    for (const v of Object.values(save.techPlus)) {
      total += v;
    }
  }
  return total;
}

export function claimUserRankRewardInSave(
  save: SaveData,
  milestone: UserRankRewardDef,
): { next: SaveData; ok: boolean; error?: string; summary?: string } {
  const curRank = computeUserRank(save);
  if (!save.sandboxMode && curRank < milestone.rank) {
    return { next: save, ok: false, error: `需達使用者等級 ${milestone.rank}` };
  }
  if (save.claimedRankRewards.includes(milestone.rank)) {
    return { next: save, ok: false, error: '已領取此等級獎勵' };
  }

  let xp = save.xp;
  let catfood = save.catfood;
  let normalTickets = save.normalTickets;
  let rareTickets = save.rareTickets;
  let platinumTickets = save.platinumTickets;
  let leadership = save.leadership + 1; // Every User Rank milestone grants +1 Leadership flag!
  const items = { ...save.items };

  const rid = milestone.rewardId;
  const amt = Math.max(1, milestone.amount);
  let extraNote = '';

  if (rid === 6) {
    xp += amt;
  } else if (rid === 20) {
    normalTickets += amt;
  } else if (rid === 21) {
    rareTickets += amt;
  } else if (rid === 22) {
    catfood += amt;
  } else if (rid === 29) {
    platinumTickets += amt;
  } else if (rid === 105) {
    leadership += amt;
  } else if (rid === 145) {
    // Legend Ticket -> granted as Platinum Ticket usable in Platinum Gacha
    platinumTickets += amt;
    extraNote = `，已折算白金轉蛋券 ×${amt}`;
  } else if (rid === 157) {
    // Platinum Shards: every 10 shards auto-synthesize 1 Platinum Ticket
    items[157] = (items[157] ?? 0) + amt;
    if (items[157] >= 10) {
      const crafted = Math.floor(items[157] / 10);
      items[157] -= crafted * 10;
      platinumTickets += crafted;
      extraNote = `，集滿 10 碎片自動合成白金券 ×${crafted}`;
    }
  } else if (
    (rid >= 0 && rid <= 5) ||
    (rid >= 30 && rid <= 44) ||
    (rid >= 50 && rid <= 58) ||
    (rid >= 85 && rid <= 91) ||
    rid === 140 ||
    (rid >= 187 && rid <= 194)
  ) {
    items[rid] = (items[rid] ?? 0) + amt;
  } else {
    // Milestone unlock rewards (cap unlocks / combo unlocks / special): bonus +10,000 XP alongside +1 Leadership
    xp += 10000;
  }

  return {
    ok: true,
    summary: `${milestone.message}（另附首領旗 ×1${extraNote}）`,
    next: {
      ...save,
      xp,
      catfood,
      normalTickets,
      rareTickets,
      platinumTickets,
      leadership,
      items,
      claimedRankRewards: [...save.claimedRankRewards, milestone.rank].sort((a, b) => a - b),
    },
  };
}

export function upgradeCannonInSave(
  save: SaveData,
  cannon: CannonDef,
): { next: SaveData; ok: boolean; error?: string } {
  if (cannon.id === 0) {
    return { next: save, ok: false, error: '普通貓咪砲請於「升級 → 貓咪城科技」強化' };
  }
  const curLv = save.cannonLevels[cannon.id] ?? 0;
  if (curLv >= cannon.maxLevel) {
    return { next: save, ok: false, error: '已達最高等級' };
  }
  const recipe = cannon.levels[curLv];
  const nextItems = { ...save.items };
  if (!save.sandboxMode && recipe) {
    for (const mat of recipe.materials) {
      const have = nextItems[mat.itemId] ?? 0;
      if (have < mat.count) {
        return { next: save, ok: false, error: `開發素材不足（需要道具 #${mat.itemId} ×${mat.count}）` };
      }
    }
    for (const mat of recipe.materials) {
      nextItems[mat.itemId] = (nextItems[mat.itemId] ?? 0) - mat.count;
    }
  }
  const nextLv = curLv + 1;
  return {
    ok: true,
    next: {
      ...save,
      items: nextItems,
      cannonLevels: { ...save.cannonLevels, [cannon.id]: nextLv },
      equippedCannon: curLv === 0 ? cannon.id : save.equippedCannon,
    },
  };
}

export function equipCannonInSave(
  save: SaveData,
  cannonId: number,
): { next: SaveData; ok: boolean; error?: string } {
  if (cannonId < 0 || cannonId > 7) return { next: save, ok: false, error: '無效砲型' };
  if (!save.sandboxMode && (save.cannonLevels[cannonId] ?? 0) < 1) {
    return { next: save, ok: false, error: '尚未開發此貓咪砲' };
  }
  return {
    ok: true,
    next: { ...save, equippedCannon: cannonId },
  };
}

// ==================== R7: Stories of Legend (傳奇關卡) Crown Progression ====================

export function getSolStageClearKey(stageCode: string, crown: number): string {
  return `${stageCode}-c${crown}`;
}

export function getSolCrownClearedCount(save: SaveData, sub: SolSubChapterDef, crown: number): number {
  let count = 0;
  for (const st of sub.stages) {
    if ((save.clearedStages[getSolStageClearKey(st.code, crown)] ?? 0) > 0) count++;
  }
  return count;
}

export function isSolCrownUnlocked(save: SaveData, sub: SolSubChapterDef, crown: number): boolean {
  if (save.sandboxMode || crown <= 1) return true;
  return getSolCrownClearedCount(save, sub, crown - 1) >= sub.stages.length;
}

export function applySolVictoryToSave(
  save: SaveData,
  sub: SolSubChapterDef,
  stage: StageDef,
  crown: number,
  xpMult: number,
  rollFn: () => number = Math.random,
  loadout?: BattleItemsLoadout,
): { next: SaveData; reward: StageRewardResult } {
  const clearKey = getSolStageClearKey(stage.code, crown);
  const prevClears = save.clearedStages[clearKey] ?? 0;
  const firstClear = prevClears === 0;
  const isFinalStage = stage.id === sub.stages[sub.stages.length - 1]?.id;
  const crownMult = (sub.crownMults[crown - 1] ?? 100) / 100;
  const jobMult = loadout?.catJobs ? 1.5 : 1.0;

  const baseXp = Math.max(2500, (sub.id + 1) * 1400 + (stage.energy || 50) * 65);
  const xpEarned = Math.round(baseXp * crownMult * (firstClear ? 1.4 : 1.0) * xpMult * jobMult);
  // Authentic PONOS SoL reward: clearing a sub-chapter's final stage on a crown for the first time grants +30 Cat Food + 1 Leadership!
  const catfoodEarned = firstClear && isFinalStage ? 30 : 0;
  const leadershipBonus = firstClear && isFinalStage ? 1 : 0;

  const droppedItemIds: number[] = [];
  const nextItems = { ...save.items };
  const matId = OTOTO_MATERIAL_IDS[Math.floor(rollFn() * OTOTO_MATERIAL_IDS.length) % OTOTO_MATERIAL_IDS.length];
  const matCount = loadout?.treasureRadar ? 2 : 1;
  for (let i = 0; i < matCount; i++) droppedItemIds.push(matId);
  nextItems[matId] = (nextItems[matId] ?? 0) + matCount;

  // Authentic drop_chara.csv Legend Cat drop (Ururun 130, Lil Nyandam 172, Mina 268, Musashi 323, Mecha-Bun 426, etc.)
  let unlockedAssetIds = save.unlockedAssetIds;
  let catLevels = save.catLevels;
  let catPlusLevels = save.catPlusLevels;
  let catForms = save.catForms;
  let storage = save.storage;
  let unlockedCatAssetId: number | undefined;
  if (typeof stage.dropUnitAssetId === 'number') {
    // 100% guaranteed Legend Cat drop — no RNG grind.
    const hit = true;
    if (hit) {
      const aid = stage.dropUnitAssetId;
      if (!unlockedAssetIds.includes(aid)) {
        unlockedAssetIds = [...unlockedAssetIds, aid];
        catLevels = { ...catLevels, [aid]: 1 };
        catPlusLevels = { ...catPlusLevels, [aid]: 0 };
        catForms = { ...catForms, [aid]: 0 };
        unlockedCatAssetId = aid;
      } else {
        storage = [...storage, aid];
      }
    }
  }

  return {
    reward: {
      xpEarned,
      catfoodEarned,
      ticketEarned: false,
      firstClear,
      treasureDropped: 0,
      treasureUpgraded: false,
      droppedItemIds,
      unlockedCatAssetId,
    },
    next: {
      ...save,
      xp: save.xp + xpEarned,
      catfood: save.catfood + catfoodEarned,
      leadership: save.leadership + leadershipBonus,
      items: nextItems,
      unlockedAssetIds,
      catLevels,
      catPlusLevels,
      catForms,
      storage,
      clearedStages: { ...save.clearedStages, [clearKey]: prevClears + 1 },
    },
  };
}

// ==================== R8: Gamatoto Expedition & Cat God Miracles ====================

export interface GamatotoClaimReport {
  areaName: string;
  xpEarned: number;
  catfoodEarned: number;
  gamatotoXpEarned: number;
  leveledUp: boolean;
  newLevel: number;
  helperFound: boolean;
  droppedItems: { itemId: number; count: number }[];
  logs: string[];
}

export function startGamatotoExpeditionInSave(
  save: SaveData,
  area: GamatotoAreaDef,
  durationHours: 1 | 3 | 6,
  nowMs: number = Date.now(),
): { next: SaveData; ok: boolean; error?: string } {
  if (save.gamatoto.activeAreaId !== null) {
    return { next: save, ok: false, error: '探險隊目前正在出勤中' };
  }
  if (!save.sandboxMode && save.gamatoto.level < area.unlockLevel) {
    return { next: save, ok: false, error: `需達探險隊 Lv.${area.unlockLevel} 解鎖此區域` };
  }
  return {
    ok: true,
    next: {
      ...save,
      gamatoto: {
        ...save.gamatoto,
        activeAreaId: area.id,
        durationHours,
        startedAt: nowMs,
        endsAt: nowMs + durationHours * 3_600_000,
      },
    },
  };
}

export function claimGamatotoExpeditionInSave(
  save: SaveData,
  data: GamatotoData,
  nowMs: number = Date.now(),
  forceInstant: boolean = false,
  rng: () => number = Math.random,
): { next: SaveData; ok: boolean; error?: string; report?: GamatotoClaimReport } {
  const g = save.gamatoto;
  if (g.activeAreaId === null || g.endsAt === null) {
    return { next: save, ok: false, error: '目前沒有出勤中的探險隊' };
  }
  if (!forceInstant && !save.sandboxMode && nowMs < g.endsAt) {
    return { next: save, ok: false, error: '探險隊尚未歸來' };
  }

  const area = data.areas.find((a) => a.id === g.activeAreaId) ?? data.areas[0];
  const durMult = g.durationHours === 6 ? 4.2 : g.durationHours === 3 ? 2.4 : 1.0;
  const helperMult = 1 + g.helpers * 0.08;

  const xpBase = area.xpMin + Math.round((area.xpMax - area.xpMin) * rng());
  const xpEarned = Math.round(xpBase * durMult * helperMult);
  const catfoodEarned = Math.max(1, Math.round((1 + rng() * 3) * (g.durationHours === 6 ? 2.5 : g.durationHours === 3 ? 1.6 : 1)));
  const gamatotoXpEarned = Math.round(area.gamatotoXp * durMult);

  let nextLevel = g.level;
  const nextGXp = g.xp + gamatotoXpEarned;
  const maxLv = Math.max(1, data.levelXp.length);
  while (nextLevel < maxLv && nextGXp >= (data.levelXp[nextLevel - 1] ?? Infinity)) {
    nextLevel++;
  }
  const leveledUp = nextLevel > g.level;

  // Helper recruitment chance (up to 10 helpers)
  const helperFound = g.helpers < 10 && rng() < (area.id === 15 ? 0.45 : 0.16);
  const nextHelpers = helperFound ? g.helpers + 1 : g.helpers;

  // Item drops from area's real dropItemIds (filter out 22=catfood since handled above)
  const nextItems = { ...save.items };
  const dropCounts = new Map<number, number>();
  const validPool = area.dropItemIds.filter((id) => id !== 22 && id >= 0);
  const rolls = g.durationHours === 6 ? 3 : g.durationHours === 3 ? 2 : 1;
  for (let i = 0; i < rolls; i++) {
    if (validPool.length > 0) {
      const iid = validPool[Math.floor(rng() * validPool.length) % validPool.length];
      nextItems[iid] = (nextItems[iid] ?? 0) + 1;
      dropCounts.set(iid, (dropCounts.get(iid) ?? 0) + 1);
    }
  }
  // Always find 1 Ototo material along the way!
  const matId = OTOTO_MATERIAL_IDS[Math.floor(rng() * OTOTO_MATERIAL_IDS.length) % OTOTO_MATERIAL_IDS.length];
  nextItems[matId] = (nextItems[matId] ?? 0) + 1;
  dropCounts.set(matId, (dropCounts.get(matId) ?? 0) + 1);

  const droppedItems = Array.from(dropCounts.entries()).map(([itemId, count]) => ({ itemId, count }));

  // Generate 3 authentic TW mad-libs adventure log entries
  const logs: string[] = [];
  for (let i = 0; i < 3; i++) {
    const p = data.logPrefixes[Math.floor(rng() * data.logPrefixes.length) % Math.max(1, data.logPrefixes.length)] ?? '在神秘草叢中';
    const a = data.logActions[Math.floor(rng() * data.logActions.length) % Math.max(1, data.logActions.length)] ?? '發現了閃亮寶物';
    logs.push(`探險隊${p}${a}！`);
  }

  return {
    ok: true,
    report: {
      areaName: area.name,
      xpEarned,
      catfoodEarned,
      gamatotoXpEarned,
      leveledUp,
      newLevel: nextLevel,
      helperFound,
      droppedItems,
      logs,
    },
    next: {
      ...save,
      xp: save.xp + xpEarned,
      catfood: save.catfood + catfoodEarned,
      items: nextItems,
      gamatoto: {
        level: nextLevel,
        xp: nextGXp,
        helpers: nextHelpers,
        activeAreaId: null,
        durationHours: g.durationHours,
        startedAt: null,
        endsAt: null,
      },
    },
  };
}

/** 喵力達 (Catamin) item ids usable to shorten a Gamatoto expedition (55=A 1h, 56=B 3h, 57=C 6h). */
export const CATAMIN_GAMATOTO_HOURS: Record<55 | 56 | 57, number> = { 55: 1, 56: 3, 57: 6 };

/**
 * Spend one 喵力達 to cut `n` hours off the running Gamatoto expedition.
 * Fails when no expedition is running or the 喵力達 count is empty (bypassed in sandbox mode).
 */
export function useCataminForGamatotoInSave(
  save: SaveData,
  cataminItemId: 55 | 56 | 57,
  nowMs: number = Date.now(),
): { ok: boolean; error?: string; next: SaveData; reducedHours?: number; finishedNow?: boolean } {
  if (save.gamatoto.activeAreaId === null || save.gamatoto.endsAt === null || save.gamatoto.endsAt <= nowMs) {
    return { ok: false, error: '目前沒有進行中的探險', next: save };
  }
  if (!save.sandboxMode && (save.items[cataminItemId] ?? 0) < 1) {
    return { ok: false, error: '喵力達數量不足', next: save };
  }

  const reducedHours = CATAMIN_GAMATOTO_HOURS[cataminItemId];
  const nextEndsAt = Math.max(nowMs, save.gamatoto.endsAt - reducedHours * 3600_000);

  const nextItems = { ...save.items };
  if (!save.sandboxMode) {
    nextItems[cataminItemId] = Math.max(0, (nextItems[cataminItemId] ?? 0) - 1);
  }

  return {
    ok: true,
    next: {
      ...save,
      items: nextItems,
      gamatoto: { ...save.gamatoto, endsAt: nextEndsAt },
    },
    reducedHours,
    finishedNow: nextEndsAt <= nowMs,
  };
}

export function spendCatfoodForMiracleInSave(
  save: SaveData,
  cost: number,
): { next: SaveData; ok: boolean; error?: string } {
  if (save.sandboxMode) return { ok: true, next: save };
  if (save.catfood < cost) {
    return { ok: false, next: save, error: `貓罐頭不足（需要 ${cost}，目前 ${save.catfood}）` };
  }
  return {
    ok: true,
    next: { ...save, catfood: save.catfood - cost },
  };
}

// ==================== R9: Event Stages (Crazed / Manic / XP) Rewards ====================

export function applyEventVictoryToSave(
  save: SaveData,
  ev: EventStageDef,
  xpMult: number,
  rollFn: () => number = Math.random,
  loadout?: BattleItemsLoadout,
): { next: SaveData; reward: StageRewardResult } {
  const prevClears = save.clearedStages[ev.code] ?? 0;
  const firstClear = prevClears === 0;
  const jobMult = loadout?.catJobs ? 1.5 : 1.0;
  const xpEarned = Math.round(ev.bonusXp * (firstClear ? 1.25 : 1.0) * xpMult * jobMult);
  const catfoodEarned = firstClear ? 30 : 0;
  const leadershipBonus = firstClear ? 1 : 0;

  let unlockedAssetIds = save.unlockedAssetIds;
  let catLevels = save.catLevels;
  let catPlusLevels = save.catPlusLevels;
  let catForms = save.catForms;
  let evolvedTrueForms = save.evolvedTrueForms;
  let unlockedCatAssetId: number | undefined;
  let unlockedTrueFormAssetId: number | undefined;

  if (typeof ev.unlockUnitAssetId === 'number') {
    const aid = ev.unlockUnitAssetId;
    if (!unlockedAssetIds.includes(aid)) {
      unlockedAssetIds = [...unlockedAssetIds, aid];
      catLevels = { ...catLevels, [aid]: 1 };
      catPlusLevels = { ...catPlusLevels, [aid]: 0 };
      catForms = { ...catForms, [aid]: 0 };
      unlockedCatAssetId = aid;
    }
  }

  if (typeof ev.unlockTrueFormAssetId === 'number') {
    const aid = ev.unlockTrueFormAssetId;
    if (!evolvedTrueForms[aid]) {
      evolvedTrueForms = { ...evolvedTrueForms, [aid]: true };
      unlockedTrueFormAssetId = aid;
      if (unlockedAssetIds.includes(aid)) {
        catForms = { ...catForms, [aid]: 2 };
      }
    }
  }

  const droppedItemIds: number[] = [];
  const nextItems = { ...save.items };
  if (ev.dropItemPool && ev.dropItemPool.length > 0) {
    const stoneId = ev.dropItemPool[Math.floor(rollFn() * ev.dropItemPool.length) % ev.dropItemPool.length];
    const stoneCount = loadout?.treasureRadar ? 2 : 1;
    for (let i = 0; i < stoneCount; i++) droppedItemIds.push(stoneId);
    nextItems[stoneId] = (nextItems[stoneId] ?? 0) + stoneCount;
    // Behemoth rare gems are a guaranteed drop too (no 35% RNG).
    if (ev.rareDropItemPool && ev.rareDropItemPool.length > 0) {
      const gemId = ev.rareDropItemPool[Math.floor(rollFn() * ev.rareDropItemPool.length) % ev.rareDropItemPool.length];
      droppedItemIds.push(gemId);
      nextItems[gemId] = (nextItems[gemId] ?? 0) + 1;
    }
  }
  const matId = OTOTO_MATERIAL_IDS[Math.floor(rollFn() * OTOTO_MATERIAL_IDS.length) % OTOTO_MATERIAL_IDS.length];
  droppedItemIds.push(matId);
  nextItems[matId] = (nextItems[matId] ?? 0) + 1;

  const droppedOrbId = rollTalentOrbDrop(save, 0, 2, rollFn, Boolean(loadout?.treasureRadar));
  const nextOrbsOwned =
    typeof droppedOrbId === 'number'
      ? { ...save.talentOrbsOwned, [droppedOrbId]: (save.talentOrbsOwned[droppedOrbId] ?? 0) + 1 }
      : save.talentOrbsOwned;

  return {
    reward: {
      xpEarned,
      catfoodEarned,
      ticketEarned: false,
      firstClear,
      treasureDropped: 0,
      treasureUpgraded: false,
      droppedItemIds,
      droppedOrbId,
      unlockedCatAssetId,
      unlockedTrueFormAssetId,
    },
    next: {
      ...save,
      xp: save.xp + xpEarned,
      catfood: save.catfood + catfoodEarned,
      leadership: save.leadership + leadershipBonus,
      items: nextItems,
      talentOrbsOwned: nextOrbsOwned,
      unlockedAssetIds,
      catLevels,
      catPlusLevels,
      catForms,
      evolvedTrueForms,
      clearedStages: { ...save.clearedStages, [ev.code]: prevClears + 1 },
    },
  };
}

// ==================== R11: Aku Realms (魔界篇) Altar Seal & Rewards ====================

export function getAkuClearedCount(save: SaveData): number {
  let count = 0;
  for (let i = 0; i < 49; i++) {
    const code = `aku-${String(i).padStart(2, '0')}`;
    if ((save.clearedStages[code] ?? 0) > 0) count++;
  }
  return count;
}

/**
 * Returns the Aku Altar cat level cap (1..49), or null once Mount Aku (aku-48) is cleared (seal broken) or in sandbox mode.
 */
export function getAkuAltarCap(save: SaveData): number | null {
  if (save.sandboxMode) return null;
  if ((save.clearedStages['aku-48'] ?? 0) > 0) return null;
  return Math.min(49, 1 + getAkuClearedCount(save));
}

export function getAkuEffectiveCatLevel(save: SaveData, assetId: number): number {
  const base = getEffectiveCatLevel(save, assetId);
  const cap = getAkuAltarCap(save);
  return cap === null ? base : Math.min(base, cap);
}

export function isAkuStageUnlocked(save: SaveData, stageId: number): boolean {
  if (save.sandboxMode || stageId === 0) return true;
  const prevCode = `aku-${String(stageId - 1).padStart(2, '0')}`;
  return (save.clearedStages[prevCode] ?? 0) > 0;
}

export function applyAkuVictoryToSave(
  save: SaveData,
  stage: StageDef,
  xpMult: number,
  rollFn: () => number = Math.random,
  loadout?: BattleItemsLoadout,
): { next: SaveData; reward: StageRewardResult } {
  const prevClears = save.clearedStages[stage.code] ?? 0;
  const firstClear = prevClears === 0;
  const jobMult = loadout?.catJobs ? 1.5 : 1.0;
  const xpEarned = Math.round((15000 + stage.id * 2200) * (firstClear ? 1.4 : 1.0) * xpMult * jobMult);
  const catfoodEarned = firstClear ? 30 : 0;
  const leadershipBonus = firstClear ? 1 : 0;

  const droppedItemIds: number[] = [];
  const nextItems = { ...save.items };
  // Drop Aku Catfruit (161) or Aku Catfruit Seed (160)
  const akuDrop = loadout?.treasureRadar || rollFn() < 0.35 ? 161 : 160;
  droppedItemIds.push(akuDrop);
  nextItems[akuDrop] = (nextItems[akuDrop] ?? 0) + 1;

  // Bonus Ototo material
  const matId = OTOTO_MATERIAL_IDS[Math.floor(rollFn() * OTOTO_MATERIAL_IDS.length) % OTOTO_MATERIAL_IDS.length];
  droppedItemIds.push(matId);
  nextItems[matId] = (nextItems[matId] ?? 0) + 1;

  const droppedOrbId = rollTalentOrbDrop(save, 1, 2, rollFn, Boolean(loadout?.treasureRadar));
  const nextOrbsOwned =
    typeof droppedOrbId === 'number'
      ? { ...save.talentOrbsOwned, [droppedOrbId]: (save.talentOrbsOwned[droppedOrbId] ?? 0) + 1 }
      : save.talentOrbsOwned;

  return {
    reward: {
      xpEarned,
      catfoodEarned,
      ticketEarned: false,
      firstClear,
      treasureDropped: 0,
      treasureUpgraded: false,
      droppedItemIds,
      droppedOrbId,
    },
    next: {
      ...save,
      xp: save.xp + xpEarned,
      catfood: save.catfood + catfoodEarned,
      leadership: save.leadership + leadershipBonus,
      items: nextItems,
      talentOrbsOwned: nextOrbsOwned,
      clearedStages: { ...save.clearedStages, [stage.code]: prevClears + 1 },
    },
  };
}


// ==================== R12/R15: All 12 Official Towers (260 Floors) ====================

export function getTowerHighestFloor(save: SaveData, tower: string, maxFloors: number = 50): number {
  let highest = 0;
  for (let f = 1; f <= maxFloors; f++) {
    const code = `tower-${tower}-${String(f).padStart(2, '0')}`;
    if ((save.clearedStages[code] ?? 0) > 0) highest = f;
  }
  return highest;
}

export function isTowerFloorUnlocked(save: SaveData, tower: string, floorNum: number): boolean {
  if (save.sandboxMode) return true;
  if (tower === 'infernal' && getTowerHighestFloor(save, 'heavenly', 50) < 40) return false;
  if (floorNum <= 1) return true;
  const prevCode = `tower-${tower}-${String(floorNum - 1).padStart(2, '0')}`;
  return (save.clearedStages[prevCode] ?? 0) > 0;
}

export function applyTowerVictoryToSave(
  save: SaveData,
  fl: TowerFloorDef,
  xpMult: number,
  rollFn: () => number = Math.random,
  loadout?: BattleItemsLoadout,
): { next: SaveData; reward: StageRewardResult } {
  const prevClears = save.clearedStages[fl.code] ?? 0;
  const firstClear = prevClears === 0;
  const jobMult = loadout?.catJobs ? 1.5 : 1.0;

  let xpEarned = Math.round(((fl.tower === 'infernal' ? 28000 : 12000) + fl.floor * 2500) * xpMult * jobMult);
  let catfoodEarned = 0;
  let rareTicketsGain = 0;
  let leadershipGain = 0;
  const droppedItemIds: number[] = [];
  const nextItems = { ...save.items };

  let unlockedAssetIds = save.unlockedAssetIds;
  let catLevels = save.catLevels;
  let catPlusLevels = save.catPlusLevels;
  let catForms = save.catForms;
  let evolvedTrueForms = save.evolvedTrueForms;
  let unlockedCatAssetId: number | undefined;
  let unlockedTrueFormAssetId: number | undefined;

  if (firstClear) {
    const r = fl.reward;
    if (r.xp) xpEarned += r.xp;
    if (r.catfood) catfoodEarned += r.catfood;
    if (r.rareTickets) rareTicketsGain += r.rareTickets;
    if (r.leadership) leadershipGain += r.leadership;
    if (typeof r.itemId === 'number' && r.itemCount) {
      nextItems[r.itemId] = (nextItems[r.itemId] ?? 0) + r.itemCount;
      for (let i = 0; i < r.itemCount; i++) droppedItemIds.push(r.itemId);
    }
    if (typeof r.unlockUnitAssetId === 'number' && !unlockedAssetIds.includes(r.unlockUnitAssetId)) {
      const aid = r.unlockUnitAssetId;
      unlockedAssetIds = [...unlockedAssetIds, aid];
      catLevels = { ...catLevels, [aid]: 1 };
      catPlusLevels = { ...catPlusLevels, [aid]: 0 };
      catForms = { ...catForms, [aid]: 0 };
      unlockedCatAssetId = aid;
    }
    if (typeof r.unlockTrueFormAssetId === 'number' && !evolvedTrueForms[r.unlockTrueFormAssetId]) {
      const aid = r.unlockTrueFormAssetId;
      evolvedTrueForms = { ...evolvedTrueForms, [aid]: true };
      unlockedTrueFormAssetId = aid;
      if (unlockedAssetIds.includes(aid)) {
        catForms = { ...catForms, [aid]: 2 };
      }
    }
  }

  const matId = OTOTO_MATERIAL_IDS[Math.floor(rollFn() * OTOTO_MATERIAL_IDS.length) % OTOTO_MATERIAL_IDS.length];
  droppedItemIds.push(matId);
  nextItems[matId] = (nextItems[matId] ?? 0) + 1;

  const isHighTower = fl.tower === 'infernal' || fl.floor >= 30;
  const droppedOrbId = rollTalentOrbDrop(save, isHighTower ? 2 : 0, isHighTower ? 4 : 2, rollFn, Boolean(loadout?.treasureRadar));
  const nextOrbsOwned =
    typeof droppedOrbId === 'number'
      ? { ...save.talentOrbsOwned, [droppedOrbId]: (save.talentOrbsOwned[droppedOrbId] ?? 0) + 1 }
      : save.talentOrbsOwned;

  return {
    reward: {
      xpEarned,
      catfoodEarned,
      ticketEarned: rareTicketsGain > 0,
      rareTicketsEarned: rareTicketsGain > 0 ? rareTicketsGain : undefined,
      firstClear,
      treasureDropped: 0,
      treasureUpgraded: false,
      droppedItemIds,
      droppedOrbId,
      unlockedCatAssetId,
      unlockedTrueFormAssetId,
    },
    next: {
      ...save,
      xp: save.xp + xpEarned,
      catfood: save.catfood + catfoodEarned,
      rareTickets: save.rareTickets + rareTicketsGain,
      leadership: save.leadership + leadershipGain,
      items: nextItems,
      talentOrbsOwned: nextOrbsOwned,
      unlockedAssetIds,
      catLevels,
      catPlusLevels,
      catForms,
      evolvedTrueForms,
      clearedStages: { ...save.clearedStages, [fl.code]: prevClears + 1 },
    },
  };
}

// ==================== R13: 10 Lineup Slots, Catnip Missions & Cat Shrine ====================

export function updateActiveLineupInSave(save: SaveData, nextLineup: (number | null)[]): SaveData {
  const padded = nextLineup.slice(0, 10);
  while (padded.length < 10) padded.push(null);
  const nextSlots = save.lineupSlots.map((slot, idx) => (idx === save.activeLineupSlot ? padded : slot));
  return { ...save, lineup: padded, lineupSlots: nextSlots };
}

export function switchLineupSlotInSave(save: SaveData, slotIdx: number): SaveData {
  if (slotIdx < 0 || slotIdx >= 10 || slotIdx === save.activeLineupSlot) return save;
  const savedSlots = save.lineupSlots.map((slot, idx) => (idx === save.activeLineupSlot ? [...save.lineup] : slot));
  const target = [...(savedSlots[slotIdx] ?? Array(10).fill(null))];
  return { ...save, activeLineupSlot: slotIdx, lineup: target, lineupSlots: savedSlots };
}

export function renameLineupSlotInSave(save: SaveData, slotIdx: number, name: string): SaveData {
  if (slotIdx < 0 || slotIdx >= 10) return save;
  const clean = name.trim().slice(0, 14) || `編隊 ${slotIdx + 1}`;
  const nextNames = save.lineupNames.map((n, i) => (i === slotIdx ? clean : n));
  return { ...save, lineupNames: nextNames };
}

export function copyLineupSlotInSave(save: SaveData, fromIdx: number, toIdx: number): SaveData {
  if (fromIdx < 0 || fromIdx >= 10 || toIdx < 0 || toIdx >= 10 || fromIdx === toIdx) return save;
  const src = fromIdx === save.activeLineupSlot ? [...save.lineup] : [...save.lineupSlots[fromIdx]];
  const nextSlots = save.lineupSlots.map((slot, idx) => (idx === toIdx ? src : slot));
  return {
    ...save,
    lineupSlots: nextSlots,
    lineup: toIdx === save.activeLineupSlot ? src : save.lineup,
  };
}

export function claimMissionRewardInSave(
  save: SaveData,
  missionId: string,
  isDone: boolean,
  reward: {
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
  },
): { next: SaveData; ok: boolean; error?: string } {
  if (save.claimedMissions.includes(missionId)) {
    return { next: save, ok: false, error: '已領取此任務獎勵' };
  }
  if (!save.sandboxMode && !isDone) {
    return { next: save, ok: false, error: '尚未達成任務條件' };
  }
  const nextItems = { ...save.items };
  if (typeof reward.itemId === 'number' && reward.itemCount) {
    nextItems[reward.itemId] = (nextItems[reward.itemId] ?? 0) + reward.itemCount;
  }

  // Rare mission rewards that hand over a unit or unlock its third form outright.
  let unlockedAssetIds = save.unlockedAssetIds;
  let catLevels = save.catLevels;
  let catForms = save.catForms;
  let evolvedTrueForms = save.evolvedTrueForms;

  const unlockUnit = reward.unlockUnitAssetId;
  if (Number.isFinite(unlockUnit) && (unlockUnit as number) >= 0 && !unlockedAssetIds.includes(unlockUnit as number)) {
    const aid = unlockUnit as number;
    unlockedAssetIds = [...unlockedAssetIds, aid].sort((a, b) => a - b);
    catLevels = { ...catLevels, [aid]: catLevels[aid] ?? 1 };
    catForms = { ...catForms, [aid]: catForms[aid] ?? 0 };
  }

  const unlockTrueForm = reward.unlockTrueFormAssetId;
  if (Number.isFinite(unlockTrueForm) && (unlockTrueForm as number) >= 0) {
    const aid = unlockTrueForm as number;
    if (!unlockedAssetIds.includes(aid)) {
      unlockedAssetIds = [...unlockedAssetIds, aid].sort((a, b) => a - b);
      catLevels = { ...catLevels, [aid]: catLevels[aid] ?? 1 };
    }
    evolvedTrueForms = { ...evolvedTrueForms, [aid]: true };
    catForms = { ...catForms, [aid]: 2 };
  }

  return {
    ok: true,
    next: {
      ...save,
      xp: save.xp + (reward.xp ?? 0),
      np: save.np + (reward.np ?? 0),
      catfood: save.catfood + (reward.catfood ?? 0),
      rareTickets: save.rareTickets + (reward.rareTickets ?? 0),
      normalTickets: save.normalTickets + (reward.normalTickets ?? 0),
      platinumTickets: save.platinumTickets + (reward.platinumTickets ?? 0),
      leadership: save.leadership + (reward.leadership ?? 0),
      items: nextItems,
      unlockedAssetIds,
      catLevels,
      catForms,
      evolvedTrueForms,
      claimedMissions: [...save.claimedMissions, missionId],
    },
  };
}

/** Local (not UTC) date key in YYYY-MM-DD format. */
export function getLocalDateKey(nowMs: number = Date.now()): string {
  const d = new Date(nowMs);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function canClaimDailyLoginReward(save: SaveData, nowMs: number = Date.now()): boolean {
  return save.lastDailyClaimDate !== getLocalDateKey(nowMs);
}

export function claimDailyLoginRewardInSave(
  save: SaveData,
  nowMs: number = Date.now(),
): { next: SaveData; ok: boolean; error?: string; catfoodEarned: number; normalTicketsEarned: number } {
  const today = getLocalDateKey(nowMs);
  if (save.lastDailyClaimDate === today) {
    return { next: save, ok: false, error: '今日已領取每日簽到獎勵', catfoodEarned: 0, normalTicketsEarned: 0 };
  }
  return {
    ok: true,
    catfoodEarned: 30,
    normalTicketsEarned: 1,
    next: {
      ...save,
      catfood: save.catfood + 30,
      normalTickets: save.normalTickets + 1,
      lastDailyClaimDate: today,
    },
  };
}

export function applyDefeatXpToSave(
  save: SaveData,
  energyCost: number,
  damageRatio: number,
  xpMult: number,
): { next: SaveData; xpEarned: number } {
  const r = Math.max(0, Math.min(1, damageRatio));
  const xpEarned = Math.max(
    100,
    Math.round(Math.max(150, (energyCost || 10) * 35) * (0.15 + 0.85 * r) * Math.max(1, xpMult)),
  );
  return { xpEarned, next: { ...save, xp: save.xp + xpEarned } };
}

export function useFreeBabyBoomInSave(save: SaveData): { next: SaveData; ok: boolean } {
  if (save.freeBabyBoomUsed) return { next: save, ok: false };
  return { ok: true, next: { ...save, freeBabyBoomUsed: true } };
}

export type ShrineTier = '100k' | '1m' | '3m' | '5m';

export interface ShrineOfferingResult {
  fortune: string;
  rewardLabel: string;
  itemId?: number;
  itemCount?: number;
  droppedOrbId?: number;
  rareTickets?: number;
  catfood?: number;
  goldPityTriggered: boolean;
  shrineLevel: number;
}

export const SHRINE_TIER_COST: Record<ShrineTier, number> = {
  '100k': 100_000,
  '1m': 1_000_000,
  '3m': 3_000_000,
  '5m': 5_000_000,
};

export function getShrineLevel(shrineXp: number): number {
  return Math.min(60, 1 + Math.floor(shrineXp / 5_000_000));
}

export function offerToShrineInSave(
  save: SaveData,
  tier: ShrineTier,
  rng: () => number = Math.random,
): { next: SaveData; ok: boolean; error?: string; result?: ShrineOfferingResult } {
  const cost = SHRINE_TIER_COST[tier];
  if (!save.sandboxMode && save.xp < cost) {
    return { next: save, ok: false, error: `XP 不足（需要 ${cost.toLocaleString()} XP）` };
  }

  const nextShrineXp = save.shrineXp + cost;
  const nextOfferings = save.shrineOfferings + 1;
  const shrineLevel = getShrineLevel(nextShrineXp);
  const countsForPity = tier !== '100k';
  const rawPity = countsForPity ? save.shrineGoldPity + 1 : save.shrineGoldPity;
  const goldPityTriggered = countsForPity && rawPity >= 30;
  const nextPity = goldPityTriggered ? 0 : rawPity;

  const fortunes = ['大吉・貓神保佑喵！', '中吉・好運即將來臨！', '小吉・穩紮穩打最可靠！', '超貓吉・神跡降臨！'];
  const fortune = goldPityTriggered ? fortunes[3] : fortunes[Math.floor(rng() * 3) % 3];

  const nextItems = { ...save.items };
  let rareTickets = save.rareTickets;
  let catfood = save.catfood;
  let itemId: number | undefined;
  let itemCount: number | undefined;
  let rareTicketsGain: number | undefined;
  let catfoodGain: number | undefined;
  let rewardLabel = '';

  const roll = rng();
  if (goldPityTriggered) {
    itemId = 44; // 黃金貓薄荷 (pity guarantee!)
    itemCount = 1;
    nextItems[44] = (nextItems[44] ?? 0) + 1;
    rewardLabel = '保底顯靈！黃金貓薄荷 ×1';
  } else if (tier === '100k') {
    const bi = Math.floor(roll * 6) % 6;
    itemId = bi;
    itemCount = 2;
    nextItems[bi] = (nextItems[bi] ?? 0) + 2;
    rewardLabel = `戰鬥道具 #${bi} ×2`;
  } else if (tier === '1m') {
    if (roll < 0.08) {
      itemId = 44;
      itemCount = 1;
      nextItems[44] = (nextItems[44] ?? 0) + 1;
      rewardLabel = '奇蹟！黃金貓薄荷 ×1';
    } else if (roll < 0.3) {
      rareTickets += 1;
      rareTicketsGain = 1;
      rewardLabel = '稀有轉蛋券 ×1';
    } else {
      const eye = 50 + (Math.floor(rng() * 4) % 4);
      itemId = eye;
      itemCount = 2;
      nextItems[eye] = (nextItems[eye] ?? 0) + 2;
      rewardLabel = '貓眼石 ×2';
    }
  } else if (tier === '3m') {
    if (roll < 0.25) {
      itemId = 58;
      itemCount = 1;
      nextItems[58] = (nextItems[58] ?? 0) + 1;
      rewardLabel = '暗黑貓眼石 ×1';
    } else if (roll < 0.65) {
      rareTickets += 1;
      rareTicketsGain = 1;
      rewardLabel = '稀有轉蛋券 ×1';
    } else {
      const eye = 50 + (Math.floor(rng() * 5) % 5);
      itemId = eye;
      itemCount = 3;
      nextItems[eye] = (nextItems[eye] ?? 0) + 3;
      rewardLabel = '貓眼石 ×3';
    }
  } else {
    // 5m tier: Gold Catfruit / Gold Seed / Dark Catseye
    if (roll < 0.3) {
      itemId = 44;
      itemCount = 1;
      nextItems[44] = (nextItems[44] ?? 0) + 1;
      rewardLabel = '黃金貓薄荷 ×1';
    } else if (roll < 0.7) {
      itemId = 164;
      itemCount = 1;
      nextItems[164] = (nextItems[164] ?? 0) + 1;
      rewardLabel = '黃金貓薄荷種子 ×1';
    } else {
      itemId = 58;
      itemCount = 2;
      nextItems[58] = (nextItems[58] ?? 0) + 2;
      catfood += 30;
      catfoodGain = 30;
      rewardLabel = '暗黑貓眼石 ×2 + 貓罐頭 +30';
    }
  }

  // Bonus Talent Orb drop on 1m/3m/5m Shrine offerings once ItF Ch.3 Moon (Talents) is unlocked
  let droppedOrbId: number | undefined;
  let nextOrbsOwned = save.talentOrbsOwned;
  if (tier !== '100k') {
    const [minG, maxG] = tier === '5m' ? [2, 3] : tier === '3m' ? [1, 2] : [0, 1];
    droppedOrbId = rollTalentOrbDrop(save, minG, maxG, rng, false);
    if (typeof droppedOrbId === 'number') {
      nextOrbsOwned = { ...save.talentOrbsOwned, [droppedOrbId]: (save.talentOrbsOwned[droppedOrbId] ?? 0) + 1 };
      const gLabel = TALENT_ORB_GRADE_LABELS[droppedOrbId % 5] ?? 'D';
      rewardLabel = `${rewardLabel} + 本能玉【${gLabel}】`;
    }
  }

  return {
    ok: true,
    result: {
      fortune,
      rewardLabel,
      itemId,
      itemCount,
      droppedOrbId,
      rareTickets: rareTicketsGain,
      catfood: catfoodGain,
      goldPityTriggered,
      shrineLevel,
    },
    next: {
      ...save,
      xp: save.sandboxMode ? save.xp : save.xp - cost,
      catfood,
      rareTickets,
      items: nextItems,
      talentOrbsOwned: nextOrbsOwned,
      shrineXp: nextShrineXp,
      shrineOfferings: nextOfferings,
      shrineGoldPity: nextPity,
    },
  };
}

// ==================== R14: Catclaw Dojo (貓咪道場) Timed Score Ranking ====================

export function getDojoRankLabel(score: number): string {
  if (score >= 250000) return '貓神免許皆傳';
  if (score >= 180000) return '十段・傳說師範';
  if (score >= 130000) return '八段・武林宗師';
  if (score >= 90000) return '六段・猛貓達人';
  if (score >= 60000) return '四段・熟練武者';
  if (score >= 30000) return '二段・新銳拳士';
  if (score >= 10000) return '初段・道場門生';
  return '見習貓咪';
}

export function applyDojoResultToSave(
  save: SaveData,
  dojo: DojoStageDef,
  score: number,
  xpMult: number,
  loadout?: BattleItemsLoadout,
): { next: SaveData; reward: StageRewardResult } {
  const cleanScore = Math.max(0, Math.floor(score));
  const prevBest = save.dojoBestScores[dojo.code] ?? 0;
  const dojoNewRecord = cleanScore > prevBest;
  const dojoRankLabel = getDojoRankLabel(cleanScore);
  const jobMult = loadout?.catJobs ? 1.5 : 1.0;
  const xpEarned = Math.round((5000 + cleanScore * 0.45) * xpMult * jobMult);
  const catfoodEarned = dojoNewRecord ? (prevBest === 0 ? 30 : 15) : 0;

  return {
    reward: {
      xpEarned,
      catfoodEarned,
      ticketEarned: false,
      firstClear: prevBest === 0,
      treasureDropped: 0,
      treasureUpgraded: false,
      dojoScore: cleanScore,
      dojoNewRecord,
      dojoRankLabel,
    },
    next: {
      ...save,
      xp: save.xp + xpEarned,
      catfood: save.catfood + catfoodEarned,
      dojoBestScores: dojoNewRecord
        ? { ...save.dojoBestScores, [dojo.code]: cleanScore }
        : save.dojoBestScores,
      clearedStages: { ...save.clearedStages, [dojo.code]: (save.clearedStages[dojo.code] ?? 0) + 1 },
    },
  };
}

// ==================== R15: Full 6,400+ Stage Archive & Zombie Outbreaks ====================

export function applyArchiveVictoryToSave(
  save: SaveData,
  stage: ArchiveStageDef,
  xpMult: number,
  rollFn: () => number = Math.random,
  loadout?: BattleItemsLoadout,
): { next: SaveData; reward: StageRewardResult } {
  const prevClears = save.clearedStages[stage.code] ?? 0;
  const firstClear = prevClears === 0;
  const jobMult = loadout?.catJobs ? 1.5 : 1.0;
  const isOutbreak = stage.category === 'outbreaks' && typeof stage.outbreakChapter === 'number';

  const baseXp = Math.max(3000, (stage.energy || 50) * 90 + (stage.bonusXp ?? 0));
  const xpEarned = Math.round(baseXp * (firstClear ? 1.35 : 1.0) * xpMult * jobMult);
  // Authentic PONOS rewards: +10 Catfood per Zombie Outbreak first clear; +30 Catfood on Archive/Event first clear
  const catfoodEarned = firstClear ? (isOutbreak ? 10 : 30) : 0;

  let unlockedAssetIds = save.unlockedAssetIds;
  let catLevels = save.catLevels;
  let catPlusLevels = save.catPlusLevels;
  let catForms = save.catForms;
  let storage = save.storage;
  let unlockedCatAssetId: number | undefined;

  if (typeof stage.dropUnitAssetId === 'number') {
    // 100% guaranteed unit drop — no RNG grind.
    const hit = true;
    if (hit) {
      const aid = stage.dropUnitAssetId;
      if (!unlockedAssetIds.includes(aid)) {
        unlockedAssetIds = [...unlockedAssetIds, aid];
        catLevels = { ...catLevels, [aid]: 1 };
        catPlusLevels = { ...catPlusLevels, [aid]: 0 };
        catForms = { ...catForms, [aid]: 0 };
        unlockedCatAssetId = aid;
      } else {
        storage = [...storage, aid];
      }
    }
  }

  const droppedItemIds: number[] = [];
  const nextItems = { ...save.items };
  if (typeof stage.dropItemId === 'number') {
    // 100% guaranteed item drop — no RNG grind.
    const cnt = Math.max(1, stage.dropItemCount ?? 1);
    nextItems[stage.dropItemId] = (nextItems[stage.dropItemId] ?? 0) + cnt;
    for (let i = 0; i < Math.min(cnt, 5); i++) droppedItemIds.push(stage.dropItemId);
  }

  const matId = OTOTO_MATERIAL_IDS[Math.floor(rollFn() * OTOTO_MATERIAL_IDS.length) % OTOTO_MATERIAL_IDS.length];
  const matCount = loadout?.treasureRadar ? 2 : 1;
  for (let i = 0; i < matCount; i++) droppedItemIds.push(matId);
  nextItems[matId] = (nextItems[matId] ?? 0) + matCount;

  const droppedOrbId = rollTalentOrbDrop(save, 0, 1, rollFn, Boolean(loadout?.treasureRadar));
  const nextOrbsOwned =
    typeof droppedOrbId === 'number'
      ? { ...save.talentOrbsOwned, [droppedOrbId]: (save.talentOrbsOwned[droppedOrbId] ?? 0) + 1 }
      : save.talentOrbsOwned;

  return {
    reward: {
      xpEarned,
      catfoodEarned,
      ticketEarned: false,
      firstClear,
      treasureDropped: 0,
      treasureUpgraded: false,
      droppedItemIds,
      droppedOrbId,
      unlockedCatAssetId,
    },
    next: {
      ...save,
      xp: save.xp + xpEarned,
      catfood: save.catfood + catfoodEarned,
      items: nextItems,
      talentOrbsOwned: nextOrbsOwned,
      unlockedAssetIds,
      catLevels,
      catPlusLevels,
      catForms,
      storage,
      clearedStages: { ...save.clearedStages, [stage.code]: prevClears + 1 },
    },
  };
}

// ==================== R16: Cat Shop (Basic XP & EX Catfood) + Blue Orb Storage (5 -> 1 Rare Ticket) ====================

/** Purchase an unlocked Basic Cat (4..8, XP) or EX Catfood Shop Cat (13 official cats, Catfood). */
export function buyCatFromShopInSave(
  save: SaveData,
  unit: Unit,
): { next: SaveData; ok: boolean; error?: string } {
  const aid = unit.assetId;
  if (save.unlockedAssetIds.includes(aid)) {
    return { next: save, ok: false, error: '已持有此貓咪' };
  }
  const reqStage = unit.unlockStage ?? 0;
  const eoc1Cleared = getEoc1ClearedCount(save);
  if (!save.sandboxMode && eoc1Cleared < reqStage) {
    return { next: save, ok: false, error: `需先通關世界篇第1章第 ${reqStage} 關解鎖購買資格` };
  }
  const isCatfood = unit.unlockType === 1;
  const price = Math.max(0, unit.buyPrice ?? 0);
  if (!save.sandboxMode) {
    if (isCatfood && save.catfood < price) {
      return { next: save, ok: false, error: `貓罐頭不足（需要 ${price} 罐頭）` };
    }
    if (!isCatfood && save.xp < price) {
      return { next: save, ok: false, error: `XP 不足（需要 ${price.toLocaleString()} XP）` };
    }
  }

  let lineup = save.lineup;
  let lineupSlots = save.lineupSlots;
  const emptyIdx = lineup.findIndex((x) => x === null);
  if (emptyIdx >= 0) {
    lineup = lineup.map((v, i) => (i === emptyIdx ? aid : v));
    lineupSlots = lineupSlots.map((slot, i) => (i === save.activeLineupSlot ? lineup : slot));
  }

  return {
    ok: true,
    next: {
      ...save,
      xp: !save.sandboxMode && !isCatfood ? save.xp - price : save.xp,
      catfood: !save.sandboxMode && isCatfood ? save.catfood - price : save.catfood,
      unlockedAssetIds: [...save.unlockedAssetIds, aid].sort((a, b) => a - b),
      catLevels: { ...save.catLevels, [aid]: 1 },
      catPlusLevels: { ...save.catPlusLevels, [aid]: 0 },
      catForms: { ...save.catForms, [aid]: 0 },
      lineup,
      lineupSlots,
    },
  };
}

/** Use one Blue Orb from Storage to permanently raise that base tech by +1 (up to meta.maxPlus). */
export function useBlueOrbInSave(
  save: SaveData,
  orbIdx: number,
): { next: SaveData; ok: boolean; error?: string; techKey?: keyof TechLevels } {
  if (orbIdx < 0 || orbIdx >= save.blueOrbStorage.length) {
    return { next: save, ok: false, error: '找不到此藍球' };
  }
  const key = save.blueOrbStorage[orbIdx];
  const meta = TECH_META.find((t) => t.key === key);
  const maxPlus = meta?.maxPlus ?? MAX_TECH_PLUS;
  const curPlus = save.techPlus[key] ?? 0;
  if (maxPlus <= 0 || curPlus >= maxPlus) {
    return { next: save, ok: false, error: `此科技藍球已達上限 +${maxPlus}，可改用「5 顆藍球換 1 張稀有券」！` };
  }
  const nextOrbs = save.blueOrbStorage.filter((_, i) => i !== orbIdx);
  return {
    ok: true,
    techKey: key,
    next: {
      ...save,
      blueOrbStorage: nextOrbs,
      techPlus: { ...save.techPlus, [key]: curPlus + 1 },
    },
  };
}

/** Authentic Battle Cats Blue Orb exchange: trade 5 Blue Orbs from Storage -> +1 Rare Ticket! */
export function exchangeBlueOrbsForRareTicketInSave(
  save: SaveData,
): { next: SaveData; ok: boolean; error?: string } {
  if (!save.sandboxMode && save.blueOrbStorage.length < 5) {
    return { next: save, ok: false, error: `藍球不足（需要 5 顆，目前 ${save.blueOrbStorage.length} 顆）` };
  }
  const nextOrbs = save.sandboxMode ? save.blueOrbStorage : save.blueOrbStorage.slice(5);
  return {
    ok: true,
    next: {
      ...save,
      blueOrbStorage: nextOrbs,
      rareTickets: save.rareTickets + 1,
    },
  };
}

// ==================== R17: Milestone C — Item Shop / Ototo Base Parts / Castle Mix ====================

/** Buy one Item Shop entry with Catfood. XP entries apply the authentic 學習力 +5% / level bonus. */
export function buyShopItemInSave(
  save: SaveData,
  item: ShopItemDef,
): { ok: boolean; error?: string; next: SaveData; gainedLabel?: string } {
  const price = Math.max(0, Math.floor(item.priceCatfood ?? 0));
  if (!save.sandboxMode && save.catfood < price) {
    return { ok: false, error: `貓罐頭不足（需要 ${price}，目前 ${save.catfood}）`, next: save };
  }
  const nextCatfood = save.sandboxMode ? save.catfood : save.catfood - price;

  if (item.category === 'xp') {
    const studyLevels = (save.tech.study ?? 1) + (save.techPlus?.study ?? 0);
    const xpGain = Math.round((item.xpAmount ?? 10000) * (1 + studyLevels * 0.05));
    return {
      ok: true,
      next: { ...save, catfood: nextCatfood, xp: save.xp + xpGain },
      gainedLabel: `XP +${xpGain.toLocaleString()}`,
    };
  }

  const bundle = Math.max(1, Math.floor(item.bundleCount ?? 1));
  const nextItems = { ...save.items };
  nextItems[item.itemId] = (nextItems[item.itemId] ?? 0) + bundle;
  return {
    ok: true,
    next: { ...save, catfood: nextCatfood, items: nextItems },
    gainedLabel: `${item.name} ×${bundle}`,
  };
}

type OtotoPartRecipe = { level: number; materials: { itemId: number; count: number }[] };

/**
 * Upgrade one Ototo Base part: the Cat Cannon itself (`gun`), its foundation (基座) or its style (裝飾).
 * Consumes the official material recipe of `public/data/cannons.json` unless in sandbox mode.
 */
export function upgradeOtotoPartInSave(
  save: SaveData,
  cannon: CannonDef,
  part: 'gun' | 'foundation' | 'style',
): { ok: boolean; error?: string; next: SaveData; newLevel?: number } {
  let curLv: number;
  let maxLv: number;
  let recipes: OtotoPartRecipe[] | undefined;
  let label: string;

  if (part === 'gun') {
    if (cannon.id === 0) {
      return { ok: false, error: '普通貓咪砲請於「升級 → 貓咪城科技」強化', next: save };
    }
    curLv = save.cannonLevels[cannon.id] ?? 0;
    maxLv = cannon.maxLevel ?? cannon.levels?.length ?? 0;
    recipes = cannon.levels;
    label = '貓咪砲';
  } else if (part === 'foundation') {
    curLv = save.foundationLevels[cannon.id] ?? 0;
    recipes = cannon.foundationLevels ?? [];
    maxLv = cannon.foundationMaxLevel ?? recipes.length;
    label = '基座';
  } else {
    curLv = save.styleLevels[cannon.id] ?? 0;
    recipes = cannon.styleLevels ?? [];
    maxLv = cannon.styleMaxLevel ?? recipes.length;
    label = '裝飾';
  }

  if (maxLv <= 0) return { ok: false, error: `此貓咪砲沒有${label}`, next: save };
  if (curLv >= maxLv) return { ok: false, error: `${label}已達最高等級`, next: save };

  const recipe = recipes?.[curLv];
  const nextItems = { ...save.items };
  if (!save.sandboxMode && recipe) {
    for (const mat of recipe.materials) {
      if ((nextItems[mat.itemId] ?? 0) < mat.count) {
        return { ok: false, error: `${label}開發素材不足（需要道具 #${mat.itemId} ×${mat.count}）`, next: save };
      }
    }
    for (const mat of recipe.materials) nextItems[mat.itemId] = (nextItems[mat.itemId] ?? 0) - mat.count;
  }

  const newLevel = curLv + 1;
  const next: SaveData = { ...save, items: nextItems };
  if (part === 'gun') {
    next.cannonLevels = { ...save.cannonLevels, [cannon.id]: newLevel };
    if (curLv === 0) next.equippedCannon = cannon.id;
  } else if (part === 'foundation') {
    next.foundationLevels = { ...save.foundationLevels, [cannon.id]: newLevel };
    if (curLv === 0) next.equippedFoundation = cannon.id;
  } else {
    next.styleLevels = { ...save.styleLevels, [cannon.id]: newLevel };
    if (curLv === 0) next.equippedStyle = cannon.id;
  }
  return { ok: true, next, newLevel };
}

/** Equip an already-developed Ototo Base part (cat cannon / foundation / style). */
export function equipOtotoPartInSave(
  save: SaveData,
  partId: number,
  part: 'gun' | 'foundation' | 'style',
): { ok: boolean; error?: string; next: SaveData } {
  if (!Number.isFinite(partId) || partId < 0 || partId > 7) {
    return { ok: false, error: '無效砲型', next: save };
  }
  if (part === 'gun') {
    if (!save.sandboxMode && (save.cannonLevels[partId] ?? 0) < 1) {
      return { ok: false, error: '尚未開發此貓咪砲', next: save };
    }
    return { ok: true, next: { ...save, equippedCannon: partId } };
  }
  if (part === 'foundation') {
    if (!save.sandboxMode && (save.foundationLevels[partId] ?? 0) < 1) {
      return { ok: false, error: '尚未開發此基座', next: save };
    }
    return { ok: true, next: { ...save, equippedFoundation: partId } };
  }
  if (!save.sandboxMode && (save.styleLevels[partId] ?? 0) < 1) {
    return { ok: false, error: '尚未開發此裝飾', next: save };
  }
  return { ok: true, next: { ...save, equippedStyle: partId } };
}

/** 城寶混和 — mix 5 regular Ototo materials into 1 Z-material (`public/data/castle_mix.json`). */
export function mixCastleMaterialInSave(
  save: SaveData,
  recipe: CastleMixRecipeDef,
  times = 1,
): { ok: boolean; error?: string; next: SaveData } {
  const n = Math.max(1, Math.floor(times));
  const needSource = recipe.sourceCount * n;
  const nextItems = { ...save.items };
  if (!save.sandboxMode) {
    const have = nextItems[recipe.sourceItemId] ?? 0;
    if (have < needSource) {
      return { ok: false, error: `${recipe.sourceName}不足（需要 ${needSource}，目前 ${have}）`, next: save };
    }
    nextItems[recipe.sourceItemId] = have - needSource;
  }
  const gained = recipe.resultCount * n;
  nextItems[recipe.resultItemId] = (nextItems[recipe.resultItemId] ?? 0) + gained;
  return { ok: true, next: { ...save, items: nextItems } };
}

// ==================== R17: Milestone C — Talent Orbs (本能玉) ====================

function getOrbSlotCount(assetId: number, orbsData: TalentOrbsData): number {
  const slots = orbsData?.slotsByAsset?.[String(assetId)];
  return typeof slots === 'number' && slots > 0 ? slots : 0;
}

function getOrbGrade(orbId: number, orbsData: TalentOrbsData) {
  const orb = orbsData.orbs.find((o) => o.id === orbId);
  if (!orb) return { orb: undefined, grade: undefined };
  const grade = orbsData.grades.find((g) => g.gradeId === orb.gradeId);
  return { orb, grade };
}

/** D→C→B→A→S synthesis: 2 / 2 / 3 / 3 orbs of the same trait become 1 of the next grade. */
export function combineTalentOrbsInSave(
  save: SaveData,
  orb: TalentOrbDef,
  orbsData: TalentOrbsData,
): { ok: boolean; error?: string; next: SaveData; nextOrb?: TalentOrbDef } {
  const grade = orbsData.grades.find((g) => g.gradeId === orb.gradeId);
  const mergeCount = grade?.mergeCount ?? -1;
  if (!grade || mergeCount < 0) {
    return { ok: false, error: '此本能玉已達最高階級', next: save };
  }
  const owned = save.talentOrbsOwned[orb.id] ?? 0;
  if (!save.sandboxMode && owned < mergeCount) {
    return { ok: false, error: `本能玉數量不足（需要 ${mergeCount} 個，目前 ${owned} 個）`, next: save };
  }
  const nextOrb = orbsData.orbs.find(
    (o) => o.gradeId === orb.gradeId + 1 && o.content === orb.content && (o.attribute ?? null) === (orb.attribute ?? null),
  );
  if (!nextOrb) {
    return { ok: false, error: '找不到可合成的本能玉', next: save };
  }
  const nextOwned: Record<number, number> = { ...save.talentOrbsOwned };
  const left = save.sandboxMode ? owned : owned - mergeCount;
  if (left > 0) nextOwned[orb.id] = left;
  else delete nextOwned[orb.id];
  nextOwned[nextOrb.id] = (nextOwned[nextOrb.id] ?? 0) + 1;
  return { ok: true, next: { ...save, talentOrbsOwned: nextOwned }, nextOrb };
}

/** Equip an owned Talent Orb into a cat's orb slot (replacing an existing orb costs the grade's removeNp). */
export function equipTalentOrbInSave(
  save: SaveData,
  assetId: number,
  slotIndex: number,
  orbId: number,
  orbsData: TalentOrbsData,
): { ok: boolean; error?: string; next: SaveData } {
  const maxSlots = getOrbSlotCount(assetId, orbsData);
  if (slotIndex < 0 || slotIndex >= maxSlots) {
    return { ok: false, error: '此角色未開放本能玉欄位', next: save };
  }
  const { orb } = getOrbGrade(orbId, orbsData);
  if (!orb) return { ok: false, error: '無效的本能玉', next: save };
  if (!save.sandboxMode && (save.talentOrbsOwned[orbId] ?? 0) < 1) {
    return { ok: false, error: '沒有這個本能玉', next: save };
  }

  const slots = [...(save.catEquippedOrbs[assetId] ?? [])];
  while (slots.length < maxSlots) slots.push(EMPTY_ORB_SLOT);
  const prevOrbId = slots[slotIndex] ?? EMPTY_ORB_SLOT;
  if (prevOrbId === orbId) {
    return { ok: false, error: '此欄位已裝著相同的本能玉', next: save };
  }

  const nextOwned: Record<number, number> = { ...save.talentOrbsOwned };
  let nextNp = save.np;
  if (!save.sandboxMode) {
    if (prevOrbId >= 0) {
      const { grade: prevGrade } = getOrbGrade(prevOrbId, orbsData);
      const removeCost = prevGrade?.removeNp ?? 10;
      if (nextNp < removeCost) {
        return { ok: false, error: `NP 不足（更換本能玉需要 ${removeCost} NP）`, next: save };
      }
      nextNp -= removeCost;
      nextOwned[prevOrbId] = (nextOwned[prevOrbId] ?? 0) + 1;
    }
    const left = (nextOwned[orbId] ?? 0) - 1;
    if (left > 0) nextOwned[orbId] = left;
    else delete nextOwned[orbId];
  }
  slots[slotIndex] = orbId;

  return {
    ok: true,
    next: {
      ...save,
      np: nextNp,
      talentOrbsOwned: nextOwned,
      catEquippedOrbs: { ...save.catEquippedOrbs, [assetId]: slots },
    },
  };
}

/** Remove an equipped Talent Orb (costs the grade's removeNp) and return it to the inventory. */
export function unequipTalentOrbInSave(
  save: SaveData,
  assetId: number,
  slotIndex: number,
  orbsData: TalentOrbsData,
): { ok: boolean; error?: string; next: SaveData } {
  const slots = [...(save.catEquippedOrbs[assetId] ?? [])];
  const orbId = slots[slotIndex] ?? EMPTY_ORB_SLOT;
  if (orbId < 0) return { ok: false, error: '此欄位沒有本能玉', next: save };
  const { grade } = getOrbGrade(orbId, orbsData);
  const cost = save.sandboxMode ? 0 : (grade?.removeNp ?? 10);
  if (save.np < cost) {
    return { ok: false, error: `NP 不足（拆卸本能玉需要 ${cost} NP）`, next: save };
  }
  slots[slotIndex] = EMPTY_ORB_SLOT;
  const nextOwned = { ...save.talentOrbsOwned };
  nextOwned[orbId] = (nextOwned[orbId] ?? 0) + 1;
  const nextEquipped = { ...save.catEquippedOrbs };
  if (slots.some((id) => id >= 0)) nextEquipped[assetId] = slots;
  else delete nextEquipped[assetId];
  return {
    ok: true,
    next: {
      ...save,
      np: save.np - cost,
      talentOrbsOwned: nextOwned,
      catEquippedOrbs: nextEquipped,
    },
  };
}

/** Trade Talent Orbs for NP (authentic sell values: D 1 / C 1 / B 2 / A 7 / S 25 NP). */
export function sellTalentOrbForNpInSave(
  save: SaveData,
  orbId: number,
  count: number,
  orbsData: TalentOrbsData,
): { ok: boolean; error?: string; next: SaveData; gainedNp?: number } {
  const n = Math.max(1, Math.floor(count));
  const owned = save.talentOrbsOwned[orbId] ?? 0;
  if (owned < n) {
    return { ok: false, error: `本能玉數量不足（需要 ${n} 個，目前 ${owned} 個）`, next: save };
  }
  const { orb, grade } = getOrbGrade(orbId, orbsData);
  if (!orb || !grade) return { ok: false, error: '無效的本能玉', next: save };
  const gainedNp = grade.sellNp * n;
  const nextOwned = { ...save.talentOrbsOwned };
  const left = owned - n;
  if (left > 0) nextOwned[orbId] = left;
  else delete nextOwned[orbId];
  return {
    ok: true,
    gainedNp,
    next: { ...save, talentOrbsOwned: nextOwned, np: save.np + gainedNp },
  };
}

// ==================== R17: Milestone C — 福引 (Fusuma Door) / ItF timed scores ====================

/** Asset id of the authentic Flower Cat (花盆貓) unlocked by the 100-pull 福引 door. */
export const FLOWER_CAT_ASSET_ID = 127;
export const FUSUMA_DOOR_UNLOCK_PULLS = 100;

/**
 * Pull the 福引 (Fusuma Door) rope once. The 100th pull unlocks Flower Cat (#127).
 */
export function pullFusumaDoorInSave(save: SaveData): {
  next: SaveData;
  unlockedFlowerCat: boolean;
  doorPullCount: number;
} {
  const doorPullCount = save.doorPullCount + 1;
  let unlockedFlowerCat = false;
  let next: SaveData = { ...save, doorPullCount };

  if (doorPullCount >= FUSUMA_DOOR_UNLOCK_PULLS && !save.flowerCatUnlocked) {
    unlockedFlowerCat = true;
    const unlockedAssetIds = next.unlockedAssetIds.includes(FLOWER_CAT_ASSET_ID)
      ? next.unlockedAssetIds
      : [...next.unlockedAssetIds, FLOWER_CAT_ASSET_ID].sort((a, b) => a - b);
    next = {
      ...next,
      unlockedAssetIds,
      catLevels: { ...next.catLevels, [FLOWER_CAT_ASSET_ID]: next.catLevels[FLOWER_CAT_ASSET_ID] ?? 1 },
      catForms: { ...next.catForms, [FLOWER_CAT_ASSET_ID]: next.catForms[FLOWER_CAT_ASSET_ID] ?? 0 },
      flowerCatUnlocked: true,
    };
  }

  return { next, unlockedFlowerCat, doorPullCount };
}

/** ItF timed score: 9999 at 0s, −35 per second of clear time, clamped to 1000..9999. */
export function computeItfTimedScore(clearFrames: number): number {
  return Math.max(1000, Math.min(9999, Math.round(9999 - (Math.max(0, clearFrames) / 30) * 35)));
}

/**
 * Award every `stage.timedRewards` tier reached by the clear time and record the new best score.
 * Reward `itemId` enum (stageNormal1): 13 → catfood, 12 → rare tickets, 11 → normal tickets,
 * 6 → XP, 0..5 → battle items.
 */
export function applyTimedScoreRewardsInSave(
  save: SaveData,
  stage: StageDef,
  clearFrames: number,
): { next: SaveData; score: number; newBest: boolean; newlyClaimed: TimedScoreRewardDef[] } {
  const score = computeItfTimedScore(clearFrames);
  const prevBest = save.stageBestTimedScores[stage.code] ?? 0;
  const newBest = score > prevBest;
  const already = save.claimedTimedRewards[stage.code] ?? [];
  const claimedSet = new Set(already);
  const newlyClaimed: TimedScoreRewardDef[] = [];

  let nextXp = save.xp;
  let nextCatfood = save.catfood;
  let nextNormalTickets = save.normalTickets;
  let nextRareTickets = save.rareTickets;
  const nextItems = { ...save.items };

  for (const tier of stage.timedRewards ?? []) {
    if (score < tier.score) continue;
    if (claimedSet.has(tier.score)) continue;
    claimedSet.add(tier.score);
    newlyClaimed.push(tier);
    const count = Math.max(1, Math.floor(tier.count ?? 1));
    switch (tier.itemId) {
      case 13:
        nextCatfood += count;
        break;
      case 12:
        nextRareTickets += count;
        break;
      case 11:
        nextNormalTickets += count;
        break;
      case 6:
        nextXp += count;
        break;
      default:
        nextItems[tier.itemId] = (nextItems[tier.itemId] ?? 0) + count;
        break;
    }
  }

  const next: SaveData = {
    ...save,
    xp: nextXp,
    catfood: nextCatfood,
    normalTickets: nextNormalTickets,
    rareTickets: nextRareTickets,
    items: nextItems,
    stageBestTimedScores: { ...save.stageBestTimedScores, [stage.code]: Math.max(prevBest, score) },
    claimedTimedRewards:
      newlyClaimed.length > 0
        ? { ...save.claimedTimedRewards, [stage.code]: [...claimedSet].sort((a, b) => a - b) }
        : save.claimedTimedRewards,
  };

  return { next, score, newBest, newlyClaimed };
}

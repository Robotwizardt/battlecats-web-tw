import { useCallback, useEffect, useState } from 'react';
import type { TechLevels } from './combos';
import type { StageDef, Unit } from './types';

export type TreasureGrade = 0 | 1 | 2 | 3;

export interface SaveData {
  version: number;
  xp: number;
  catfood: number;
  normalTickets: number;
  rareTickets: number;
  sandboxMode: boolean;
  unlockedAssetIds: number[];
  catLevels: Record<number, number>; // assetId -> 1..30
  catPlusLevels: Record<number, number>; // assetId -> +0..+90 from gacha duplicates
  catForms: Record<number, number>; // assetId -> 0..2
  lineup: (number | null)[]; // 10 slots of assetId or null
  tech: TechLevels;
  clearedStages: Record<string, number>;
  treasures: Record<string, TreasureGrade>;
}

export const SAVE_STORAGE_KEY = 'nyanko_web_tw_1570_save_v1';
export const MAX_CAT_LEVEL = 30;
export const MAX_TECH_LEVEL = 20;

export const TECH_META: { key: keyof TechLevels; label: string; desc: string; baseCost: number }[] = [
  { key: 'efficiency', label: '工作狂貓效率', desc: '每級 +8% 產錢速度', baseCost: 600 },
  { key: 'wallet', label: '工作狂貓錢包', desc: '每級 +10% 錢包上限', baseCost: 600 },
  { key: 'baseHp', label: '貓咪城堡體力', desc: '每級 +20% 基地 HP', baseCost: 700 },
  { key: 'cannonPower', label: '貓咪砲攻擊力', desc: '每級 +15% 砲擊傷害', baseCost: 750 },
  { key: 'cannonCharge', label: '貓咪砲充能', desc: '每級 +6% 充能速度', baseCost: 750 },
  { key: 'accounting', label: '會計能力', desc: '每級 +5% 擊殺賞金', baseCost: 650 },
  { key: 'study', label: '學習力', desc: '每級 +5% 結算 XP', baseCost: 650 },
];

export function createDefaultSave(): SaveData {
  const basicIds = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];
  const catLevels: Record<number, number> = {};
  const catPlusLevels: Record<number, number> = {};
  const catForms: Record<number, number> = {};
  for (const id of basicIds) {
    catLevels[id] = id === 0 ? 3 : 1;
    catPlusLevels[id] = 0;
    catForms[id] = 0;
  }
  return {
    version: 2,
    xp: 5000,
    catfood: 1500,
    normalTickets: 5,
    rareTickets: 3,
    sandboxMode: false,
    unlockedAssetIds: basicIds,
    catLevels,
    catPlusLevels,
    catForms,
    lineup: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
    tech: {
      efficiency: 1,
      wallet: 1,
      baseHp: 1,
      cannonPower: 1,
      cannonCharge: 1,
      study: 1,
      accounting: 1,
    },
    clearedStages: {},
    treasures: {},
  };
}

export function normalizeSave(raw: unknown): SaveData {
  const def = createDefaultSave();
  if (!raw || typeof raw !== 'object') return def;
  const r = raw as Partial<SaveData>;
  const lineup = Array.isArray(r.lineup) ? r.lineup.slice(0, 10) : def.lineup;
  while (lineup.length < 10) lineup.push(null);

  return {
    version: 2,
    xp: typeof r.xp === 'number' && Number.isFinite(r.xp) ? Math.max(0, Math.floor(r.xp)) : def.xp,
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
    catLevels: r.catLevels && typeof r.catLevels === 'object' ? { ...def.catLevels, ...r.catLevels } : def.catLevels,
    catPlusLevels:
      r.catPlusLevels && typeof r.catPlusLevels === 'object'
        ? { ...def.catPlusLevels, ...r.catPlusLevels }
        : def.catPlusLevels,
    catForms: r.catForms && typeof r.catForms === 'object' ? { ...def.catForms, ...r.catForms } : def.catForms,
    lineup: lineup.map((v) => (typeof v === 'number' ? v : null)),
    tech: r.tech && typeof r.tech === 'object' ? { ...def.tech, ...r.tech } : def.tech,
    clearedStages: r.clearedStages && typeof r.clearedStages === 'object' ? { ...r.clearedStages } : {},
    treasures: r.treasures && typeof r.treasures === 'object' ? { ...r.treasures } : {},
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
    // ignore quota errors
  }
}

export function getEffectiveCatLevel(save: SaveData, assetId: number): number {
  return (save.catLevels[assetId] ?? 1) + (save.catPlusLevels[assetId] ?? 0);
}

export function getUnlockedMaxForm(effectiveLevel: number, totalForms: number, sandboxMode: boolean): number {
  const maxIdx = Math.max(0, totalForms - 1);
  if (sandboxMode) return maxIdx;
  if (effectiveLevel >= 20) return Math.min(2, maxIdx);
  if (effectiveLevel >= 10) return Math.min(1, maxIdx);
  return 0;
}

export function getCatUpgradeCost(unit: Unit, currentLevel: number): number | null {
  if (currentLevel >= MAX_CAT_LEVEL) return null;
  const costs = unit.upgradeCosts;
  if (costs && costs.length > 0) {
    const idx = Math.min(costs.length - 1, Math.max(0, currentLevel - 1));
    const base = Math.max(100, costs[idx] || 400);
    const extraScale = currentLevel > 10 ? 1 + (currentLevel - 10) * 0.25 : 1;
    return Math.round(base * extraScale);
  }
  return Math.round(300 * Math.pow(1.22, currentLevel - 1));
}

export function getTechUpgradeCost(key: keyof TechLevels, currentLevel: number): number | null {
  if (currentLevel >= MAX_TECH_LEVEL) return null;
  const meta = TECH_META.find((t) => t.key === key);
  const base = meta?.baseCost ?? 600;
  return Math.round(base * currentLevel * (1 + (currentLevel - 1) * 0.12));
}

export function upgradeCatInSave(save: SaveData, unit: Unit): { next: SaveData; ok: boolean } {
  const aid = unit.assetId;
  const curLv = save.catLevels[aid] ?? 1;
  const cost = getCatUpgradeCost(unit, curLv);
  if (cost === null || (!save.sandboxMode && save.xp < cost)) {
    return { next: save, ok: false };
  }
  const nextLv = curLv + 1;
  const effLv = nextLv + (save.catPlusLevels[aid] ?? 0);
  const maxForm = getUnlockedMaxForm(effLv, unit.forms.length, save.sandboxMode);
  const curForm = save.catForms[aid] ?? 0;
  const nextForm = effLv === 10 || effLv === 20 ? Math.max(curForm, maxForm) : curForm;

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

export function upgradeTechInSave(save: SaveData, key: keyof TechLevels): { next: SaveData; ok: boolean } {
  const curLv = save.tech[key] ?? 1;
  const cost = getTechUpgradeCost(key, curLv);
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
  const maxPoints = 48 * 3 * 3;
  return {
    totalPoints,
    maxPoints,
    pct: Math.round((totalPoints / maxPoints) * 100),
    goldCount,
    silverCount,
    bronzeCount,
  };
}

export interface StageRewardResult {
  xpEarned: number;
  catfoodEarned: number;
  ticketEarned: boolean;
  firstClear: boolean;
  treasureDropped: TreasureGrade;
  treasureUpgraded: boolean;
}

export function applyStageVictoryToSave(
  save: SaveData,
  chapter: number,
  stage: StageDef,
  xpMult: number,
  rollFn: () => number = Math.random,
): { next: SaveData; reward: StageRewardResult } {
  const prevClears = save.clearedStages[stage.code] ?? 0;
  const firstClear = prevClears === 0;
  const baseXp = Math.max(400, (stage.id + 1) * 320 * chapter + (stage.energy || 10) * 40);
  const xpEarned = Math.round(baseXp * (firstClear ? 1.5 : 1.0) * xpMult);
  const catfoodEarned = firstClear ? 30 : 0;
  const ticketEarned = firstClear && (stage.id === 47 || (stage.id + 1) % 8 === 0);

  const prevGrade: TreasureGrade = save.treasures[stage.code] ?? 0;
  let dropped: TreasureGrade = 0;
  const r = rollFn();
  if (r < 0.25) dropped = 3;
  else if (r < 0.48) dropped = 2;
  else if (r < 0.7) dropped = 1;

  const newGrade = Math.max(prevGrade, dropped) as TreasureGrade;
  const treasureUpgraded = newGrade > prevGrade;

  return {
    reward: {
      xpEarned,
      catfoodEarned,
      ticketEarned,
      firstClear,
      treasureDropped: dropped,
      treasureUpgraded,
    },
    next: {
      ...save,
      xp: save.xp + xpEarned,
      catfood: save.catfood + catfoodEarned,
      normalTickets: save.normalTickets + (ticketEarned ? 1 : 0),
      clearedStages: { ...save.clearedStages, [stage.code]: prevClears + 1 },
      treasures: treasureUpgraded ? { ...save.treasures, [stage.code]: newGrade } : save.treasures,
    },
  };
}

export function isStageUnlocked(save: SaveData, chapter: number, stageId: number): boolean {
  if (save.sandboxMode) return true;
  if (chapter === 1 && stageId === 0) return true;
  if (stageId > 0) {
    const prefix = chapter <= 3 ? `eoc${chapter}` : `itf${chapter - 3}`;
    const prevCode = `${prefix}-${String(stageId - 1).padStart(2, '0')}`;
    return (save.clearedStages[prevCode] ?? 0) > 0;
  }
  // Chapter 2 & Future Chapter 1 both unlock after clearing EoC Chapter 1 Moon (official Battle Cats rule!)
  if (chapter === 2 || chapter === 4) return (save.clearedStages['eoc1-47'] ?? 0) > 0;
  if (chapter === 3) return (save.clearedStages['stage49'] ?? 0) > 0;
  if (chapter === 5) return (save.clearedStages['itf1-47'] ?? 0) > 0;
  if (chapter === 6) return (save.clearedStages['itf2-47'] ?? 0) > 0;
  return false;
}

export function useSaveStore() {
  const [save, setSaveState] = useState<SaveData>(() => loadSave());

  const updateSave = useCallback((updater: (prev: SaveData) => SaveData) => {
    setSaveState((prev) => {
      const next = updater(prev);
      persistSave(next);
      return next;
    });
  }, []);

  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key === SAVE_STORAGE_KEY && e.newValue) {
        try {
          setSaveState(normalizeSave(JSON.parse(e.newValue)));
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

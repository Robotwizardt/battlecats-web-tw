import type { TechLevels } from './combos';
import { TECH_META, type SaveData } from './saveStore';
import type { GachaPoolDef, Unit } from './types';

export interface GachaPullItem {
  assetId: number;
  unitId: number;
  name: string;
  rarity: string;
  rarityLabel: string;
  icon: string | null;
  isNew: boolean;
  newPlusLevel: number;
  sentToStorage: boolean;
  blueOrbTechKey?: keyof TechLevels;
}

export interface GachaRollResult {
  ok: boolean;
  error?: string;
  items: GachaPullItem[];
  nextSave: SaveData;
}

function pickRarity(rates: Record<string, number>, r: number): string {
  const entries = Object.entries(rates).filter(([, weight]) => weight > 0);
  if (entries.length === 0) return Object.keys(rates)[0] ?? 'rare';
  let acc = 0;
  const pct = r * 100;
  for (const [rarity, weight] of entries) {
    acc += weight;
    if (pct < acc) return rarity;
  }
  return entries[entries.length - 1][0];
}

/** Rarities ordered by weight (highest first) — used when a rolled rarity has an empty pool. */
function raritiesByWeight(rates: Record<string, number>): string[] {
  return Object.entries(rates)
    .filter(([, weight]) => weight > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([rarity]) => rarity);
}

export function executeGachaRoll(
  save: SaveData,
  pool: GachaPoolDef,
  unitByAsset: Map<number, Unit>,
  mode: 'single' | 'multi',
  useTicket: boolean,
  rng: () => number = Math.random,
  sendToStorage = true,
): GachaRollResult {
  const count = mode === 'multi' ? pool.multiCount : 1;
  let nextCatfood = save.catfood;
  let nextNormalTickets = save.normalTickets;
  let nextRareTickets = save.rareTickets;
  let nextPlatinumTickets = save.platinumTickets;

  if (!save.sandboxMode) {
    if (pool.currency === 'normalTicket') {
      // 貓咪轉蛋 (Normal Gacha) is paid with normal Cat Tickets only.
      const need = mode === 'multi' ? pool.multiCost : pool.singleCost;
      if (nextNormalTickets < need) {
        return { ok: false, error: '貓咪轉蛋券不足', items: [], nextSave: save };
      }
      nextNormalTickets -= need;
    } else if (pool.currency === 'platinumTicket') {
      // 白金轉蛋 is strictly paid with Platinum Tickets — never Catfood or Rare Tickets.
      const need = mode === 'multi' ? pool.multiCost : pool.singleCost;
      if (nextPlatinumTickets < need) {
        return {
          ok: false,
          error: '白金轉蛋券不足（可透過世界3/未來3/宇宙1等里程碑取得）',
          items: [],
          nextSave: save,
        };
      }
      nextPlatinumTickets -= need;
    } else if (useTicket && pool.ticketType === 'rareTicket') {
      // Every non-normal banner (rare / uberfest / epicfest / 9 series / platinum / legend selection)
      // accepts a Rare Ticket per pull instead of Catfood.
      const needTickets = count;
      if (nextRareTickets < needTickets) {
        return { ok: false, error: '稀有轉蛋券不足', items: [], nextSave: save };
      }
      nextRareTickets -= needTickets;
    } else {
      const need = mode === 'multi' ? pool.multiCost : pool.singleCost;
      if (nextCatfood < need) {
        return { ok: false, error: '貓罐頭不足', items: [], nextSave: save };
      }
      nextCatfood -= need;
    }
  }

  const unlockedSet = new Set(save.unlockedAssetIds);
  const nextLevels = { ...save.catLevels };
  const nextPlus = { ...save.catPlusLevels };
  const nextForms = { ...save.catForms };
  const nextStorage = [...save.storage];
  const nextBlueOrbs = [...save.blueOrbStorage];
  const items: GachaPullItem[] = [];

  for (let i = 0; i < count; i++) {
    // Authentic Normal Gacha: 50% Basic Cat (0..8) / 50% Blue Orb Base Tech Upgrade (9 eligible techs; Cannon Range has no Blue Orb!)
    if (pool.id === 'normal' && rng() < 0.5) {
      const orbPool = TECH_META.filter((t) => t.maxPlus > 0);
      const techItem = orbPool[Math.floor(rng() * orbPool.length) % orbPool.length];
      nextBlueOrbs.push(techItem.key);
      items.push({
        assetId: -1,
        unitId: 0,
        name: `藍球・${techItem.label}`,
        rarity: 'blue_orb',
        rarityLabel: '基礎科技 (+1 / 5換1金券)',
        icon: null,
        isNew: false,
        newPlusLevel: (save.techPlus[techItem.key] ?? 0) + 1,
        sentToStorage: true,
        blueOrbTechKey: techItem.key,
      });
      continue;
    }

    let rarity = pickRarity(pool.rates, rng());
    // 11-pull guaranteed Uber (authentic: the last slot of an 11-pull is always an Uber Rare or better).
    if (mode === 'multi' && pool.guaranteedUber && i === count - 1 && rarity !== 'legend_rare' && (pool.pools.uber_rare?.length ?? 0) > 0) {
      rarity = 'uber_rare';
    }
    let candidates = pool.pools[rarity] ?? [];
    if (candidates.length === 0) {
      for (const fallbackRarity of raritiesByWeight(pool.rates)) {
        const list = pool.pools[fallbackRarity];
        if (list && list.length > 0) {
          rarity = fallbackRarity;
          candidates = list;
          break;
        }
      }
    }
    if (candidates.length === 0) {
      candidates = Object.values(pool.pools).find((a) => a.length > 0) ?? [0];
    }
    const assetId = candidates[Math.floor(rng() * candidates.length) % candidates.length];
    const unit = unitByAsset.get(assetId);
    const isNew = !unlockedSet.has(assetId);

    if (sendToStorage) {
      nextStorage.push(assetId);
    } else if (isNew) {
      unlockedSet.add(assetId);
      nextLevels[assetId] = 1;
      nextPlus[assetId] = 0;
      nextForms[assetId] = 0;
    } else {
      nextPlus[assetId] = (nextPlus[assetId] ?? 0) + 1;
    }

    items.push({
      assetId,
      unitId: unit?.id ?? assetId + 1,
      name: unit?.name ?? `貓咪 #${assetId + 1}`,
      rarity: unit?.rarity ?? rarity,
      rarityLabel: unit?.rarityLabel ?? rarity,
      icon: unit?.icon ?? null,
      isNew,
      newPlusLevel: nextPlus[assetId] ?? 0,
      sentToStorage: sendToStorage,
    });
  }

  return {
    ok: true,
    items,
    nextSave: {
      ...save,
      catfood: nextCatfood,
      normalTickets: nextNormalTickets,
      rareTickets: nextRareTickets,
      platinumTickets: nextPlatinumTickets,
      storage: nextStorage,
      blueOrbStorage: nextBlueOrbs,
      unlockedAssetIds: [...unlockedSet].sort((a, b) => a - b),
      catLevels: nextLevels,
      catPlusLevels: nextPlus,
      catForms: nextForms,
    },
  };
}

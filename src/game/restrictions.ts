import type { CharaGroupDef, StageRestriction, Unit } from './types';

const RARITY_BITS: Record<string, number> = {
  normal: 1,
  special: 2,
  rare: 4,
  super_rare: 8,
  uber_rare: 16,
  legend_rare: 32,
};

const RARITY_SHORT: [number, string][] = [
  [1, '基本'],
  [2, 'EX'],
  [4, '稀有'],
  [8, '激稀有'],
  [16, '超激稀有'],
  [32, '傳說稀有'],
];

export function describeRestriction(
  r?: StageRestriction | null,
  charaGroups?: Record<string, CharaGroupDef> | null,
): string[] {
  if (!r) return [];
  const tags: string[] = [];
  if (r.rarityMask > 0 && r.rarityMask < 63) {
    const allowed = RARITY_SHORT.filter(([bit]) => (r.rarityMask & bit) !== 0).map(([, name]) => name);
    tags.push(`僅限：${allowed.join('/')}`);
  }
  if (r.onlyRow1) {
    tags.push('僅限第 1 排（最多 5 格）');
  }
  if (r.maxDeploy > 0) {
    tags.push(`同時出擊上限 ${r.maxDeploy} 隻`);
  }
  if (r.minCost > 0 && r.maxCost > 0) {
    tags.push(`費用 ${r.minCost}～${r.maxCost}円`);
  } else if (r.minCost > 0) {
    tags.push(`費用 ≥ ${r.minCost}円`);
  } else if (r.maxCost > 0) {
    tags.push(`費用 ≤ ${r.maxCost}円`);
  }
  if (r.groupId && r.groupId > 0) {
    const grp = charaGroups?.[String(r.groupId)];
    if (grp) {
      tags.push(grp.groupType === 2 ? `禁止出擊：${grp.name}` : `指定角色群組：${grp.name}`);
    } else {
      tags.push(`指定角色群組 #${r.groupId}`);
    }
  }
  return tags;
}

export interface RestrictionCheckResult {
  ok: boolean;
  errors: string[];
}

export function validateLineupForRestriction(
  lineup: (number | null)[],
  catForms: Record<number, number>,
  unitByAsset: Map<number, Unit>,
  chapterCostMult: number,
  restriction?: StageRestriction | null,
  charaGroups?: Record<string, CharaGroupDef> | null,
): RestrictionCheckResult {
  if (!restriction) return { ok: true, errors: [] };
  const errors: string[] = [];
  const grp = restriction.groupId && restriction.groupId > 0 ? charaGroups?.[String(restriction.groupId)] : null;
  const grpSet = grp ? new Set(grp.assetIds) : null;

  for (let i = 0; i < lineup.length; i++) {
    const aid = lineup[i];
    if (aid === null) continue;
    const unit = unitByAsset.get(aid);
    if (!unit) continue;
    const fi = Math.min(catForms[aid] ?? 0, unit.forms.length - 1);
    const form = unit.forms[fi];
    const name = form?.name ?? `貓咪 #${aid}`;

    if (restriction.onlyRow1 && i >= 5) {
      errors.push(`「${name}」位於第 2 排（本關僅限第 1 排）`);
    }

    if (restriction.rarityMask > 0 && restriction.rarityMask < 63) {
      const bit = RARITY_BITS[unit.rarity] ?? 0;
      if ((restriction.rarityMask & bit) === 0) {
        errors.push(`「${name}」稀有度不符合限制`);
      }
    }

    const baseCost = form?.cost ?? 0;
    const stageCost = Math.round(baseCost * chapterCostMult);
    if (restriction.minCost > 0 && stageCost < restriction.minCost) {
      errors.push(`「${name}」費用 ${stageCost}円 低於下限 ${restriction.minCost}円`);
    }
    if (restriction.maxCost > 0 && stageCost > restriction.maxCost) {
      errors.push(`「${name}」費用 ${stageCost}円 超過上限 ${restriction.maxCost}円`);
    }

    if (grp && grpSet) {
      if (grp.groupType === 0 && !grpSet.has(aid)) {
        errors.push(`「${name}」不在允許群組「${grp.name}」內`);
      } else if (grp.groupType === 2 && grpSet.has(aid)) {
        errors.push(`「${name}」屬於禁止出擊群組「${grp.name}」`);
      }
    }
  }

  return { ok: errors.length === 0, errors };
}

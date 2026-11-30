import type { CombatAbilities, OrbCombatEffects, TalentOrbDef, TalentOrbsData, Unit, UnitForm } from './types';

/**
 * Talent Orbs (本能玉) runtime helpers — authentic Battle Cats TW 15.7.0
 * (`public/data/talent_orbs.json`: 5 grades × 26 contents, 310 orbs, `slotsByAsset`).
 *
 * An orb's `attribute` is already the exact engine trait string used by
 * `EnemyDef.traits` / `bestOrbTraitValue()` — '红' '浮' '黑' '钢' '天' '异星' '僵尸' '古代' '魔'
 * — or `undefined` for the trait-less utility contents (5, 11..19).
 */

/** How many Talent Orb slots a cat has (0 when the cat cannot hold orbs). */
export function getCatOrbSlots(assetId: number, orbsData: TalentOrbsData | null | undefined): number {
  if (!orbsData || !orbsData.slotsByAsset) return 0;
  const slots = orbsData.slotsByAsset[String(assetId)];
  return typeof slots === 'number' && slots > 0 ? slots : 0;
}

function addTraitValue(target: Record<string, number>, trait: string, amount: number): void {
  if (!Number.isFinite(amount) || amount === 0) return;
  target[trait] = (target[trait] ?? 0) + amount;
}

/** Aggregate one orb into an OrbCombatEffects accumulator (official content table). */
function applyOrbEffect(acc: OrbCombatEffects, orb: TalentOrbDef): void {
  const values = orb.values ?? [];
  const v0 = values[0] ?? 0;
  const trait = typeof orb.attribute === 'string' && orb.attribute.length > 0 ? orb.attribute : null;

  switch (orb.content) {
    case 0: // 攻擊力上升
      if (trait) addTraitValue((acc.atkUpByTrait ??= {}), trait, v0);
      break;
    case 1: // 傷害減輕
      if (trait) addTraitValue((acc.defUpByTrait ??= {}), trait, v0);
      break;
    case 2: // 善於攻擊 (values[0] = 攻擊強化 /1000, values[1] = 減傷 %)
      if (trait) {
        addTraitValue((acc.strongAtkByTrait ??= {}), trait, v0 / 1000);
        addTraitValue((acc.strongDefByTrait ??= {}), trait, values[1] ?? 0);
      }
      break;
    case 3: // 超大傷害 (values[0] / 300)
      if (trait) addTraitValue((acc.massiveByTrait ??= {}), trait, v0 / 300);
      break;
    case 4: // 很耐打 (減傷 %)
      if (trait) addTraitValue((acc.resistantByTrait ??= {}), trait, v0);
      break;
    case 5: // 生產金額減輕 (%)
      acc.costDownPct = (acc.costDownPct ?? 0) + v0;
      break;
    case 11: // 移動速度上升 (%)
      acc.speedUp = (acc.speedUp ?? 0) + v0;
      break;
    case 12: // 抗波動傷害 (%)
      acc.waveResistPct = (acc.waveResistPct ?? 0) + v0;
      break;
    case 13: // 死後小烈波 (values[0] = 發動率, values[1] = 持續幀數)
      acc.deathSurgeProb = (acc.deathSurgeProb ?? 0) + v0;
      break;
    case 14: // 抗烈波傷害 (%)
      acc.surgeResistPct = (acc.surgeResistPct ?? 0) + v0;
      break;
    case 18: // 死亡返還金錢 (%)
      acc.cashBackPct = (acc.cashBackPct ?? 0) + v0;
      break;
    case 6: // 抗擊退 (%)
      acc.kbResistPct = (acc.kbResistPct ?? 0) + v0;
      break;
    case 7: // 抗動作停止 (%)
      acc.freezeResistPct = (acc.freezeResistPct ?? 0) + v0;
      break;
    case 8: // 抗動作變慢 (%)
      acc.slowResistPct = (acc.slowResistPct ?? 0) + v0;
      break;
    case 9: // 抗攻擊力下降 (%)
      acc.weakenResistPct = (acc.weakenResistPct ?? 0) + v0;
      break;
    case 10: { // 體力低時攻防強化 (values[0]=總攻擊倍率 105..160, values[1]=血量閾值 95..70)
      const extraPct = Math.max(0, v0 - 100);
      const th = values[1] ?? 80;
      acc.lowHpAtkBonusPct = (acc.lowHpAtkBonusPct ?? 0) + extraPct;
      acc.lowHpThresholdPct = Math.max(acc.lowHpThresholdPct ?? 0, th);
      break;
    }
    case 15: // 抗古代詛咒 (%)
      acc.curseResistPct = (acc.curseResistPct ?? 0) + v0;
      break;
    case 16: // 抗毒擊傷害 (%)
      acc.toxicResistPct = (acc.toxicResistPct ?? 0) + v0;
      break;
    case 17: // 擊破護盾強化 (%)
      acc.shieldBreakUpPct = (acc.shieldBreakUpPct ?? 0) + v0;
      break;
    case 19: // 再生產時間縮短 (%)
      acc.cooldownDownPct = (acc.cooldownDownPct ?? 0) + v0;
      break;
    case 20: // 抗傳送 (%)
      acc.warpResistPct = (acc.warpResistPct ?? 0) + v0;
      break;
    case 21: // 抗爆波傷害 (%)
      acc.explosionResistPct = (acc.explosionResistPct ?? 0) + v0;
      break;
    case 22: // 擊倒敵人金錢增加 (%)
      acc.killMoneyUpPct = (acc.killMoneyUpPct ?? 0) + v0;
      break;
    case 23: // 死前存活 (%)
      acc.surviveProb = (acc.surviveProb ?? 0) + v0;
      break;
    case 24: // 會心一擊率上升 (%)
      acc.critUpPct = (acc.critUpPct ?? 0) + v0;
      break;
    case 25: // 渾身一擊率上升 (%)
      acc.savageUpPct = (acc.savageUpPct ?? 0) + v0;
      break;
    default:
      break;
  }
}

/**
 * Return a NEW `Unit` whose `forms[formIndex]` carries the aggregated `orbEffects` of the
 * equipped Talent Orbs. The original `unit` (and its forms / combatAbilities) is never mutated.
 */
export function applyTalentOrbsToUnit(
  unit: Unit,
  formIndex: number,
  equippedOrbIds: number[] | undefined,
  orbsData: TalentOrbsData | null | undefined,
): Unit {
  // Talent Orbs only take effect on True Form / Ultra Form (formIndex >= 2)
  if (formIndex < 2 || !orbsData || !Array.isArray(equippedOrbIds) || equippedOrbIds.length === 0) return unit;
  const form = unit.forms?.[formIndex];
  if (!form) return unit;

  const orbById = new Map<number, TalentOrbDef>();
  for (const orb of orbsData.orbs ?? []) orbById.set(orb.id, orb);

  const acc: OrbCombatEffects = {};
  let applied = 0;
  for (const orbId of equippedOrbIds) {
    if (typeof orbId !== 'number' || orbId < 0) continue;
    const orb = orbById.get(orbId);
    if (!orb) continue;
    applyOrbEffect(acc, orb);
    applied++;
  }
  if (applied === 0) return unit;

  const baseAbilities: CombatAbilities = form.combatAbilities ?? ({} as CombatAbilities);
  const mergedAbilities: CombatAbilities = { ...baseAbilities };
  // Merge with any orbEffects already present on the form (talents / combos may pre-seed them).
  const existing = baseAbilities.orbEffects;
  if (existing) {
    const merged: OrbCombatEffects = { ...existing };
    for (const key of Object.keys(acc) as (keyof OrbCombatEffects)[]) {
      const value = acc[key];
      if (typeof value === 'number') {
        const prev = merged[key] as number | undefined;
        if (key === 'lowHpThresholdPct') {
          (merged[key] as number | undefined) = Math.max(prev ?? 0, value);
        } else {
          (merged[key] as number | undefined) = (prev ?? 0) + value;
        }
      } else if (value && typeof value === 'object') {
        const map = { ...((merged[key] as Record<string, number> | undefined) ?? {}) };
        for (const [trait, amount] of Object.entries(value as Record<string, number>)) {
          map[trait] = (map[trait] ?? 0) + amount;
        }
        (merged[key] as Record<string, number> | undefined) = map;
      }
    }
    mergedAbilities.orbEffects = merged;
  } else {
    mergedAbilities.orbEffects = acc;
  }

  const nextForm: UnitForm = { ...form, combatAbilities: mergedAbilities };
  const nextForms = unit.forms.map((f, idx) => (idx === formIndex ? nextForm : f));
  return { ...unit, forms: nextForms };
}

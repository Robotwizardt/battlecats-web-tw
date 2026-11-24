import type { CombatAbilities, TalentDef, Unit, UnitForm } from './types';

/** Linear interpolation across talent level 1..maxLv, matching BCU PCoin.java. */
export function getTalentParam(minVal: number, maxVal: number, level: number, maxLv: number): number {
  if (level <= 0) return 0;
  if (maxLv <= 1) return maxVal || minVal;
  const clamped = Math.max(1, Math.min(maxLv, level));
  return Math.round(minVal + ((maxVal - minVal) * (clamped - 1)) / (maxLv - 1));
}

const TARGET_BY_ABILITY: Record<number, string> = {
  33: '红',
  34: '浮',
  35: '黑',
  36: '钢',
  37: '天',
  38: '异星',
  39: '僵尸',
  40: '古代',
  41: '无属性',
};

/**
 * Apply unlocked Talents (NP upgrades) to a True Form UnitForm for battle simulation.
 * Returns a fresh cloned Unit with talent-modified stats & abilities on the selected form.
 */
export function applyTalentsToUnit(
  unit: Unit,
  formIndex: number,
  talentDefs: TalentDef[] | undefined,
  talentLevels: Record<number, number> | undefined,
): Unit {
  // Talents only apply to True Form (formIndex >= 2)
  if (formIndex < 2 || !talentDefs || !talentLevels) return unit;

  const activeEntries = talentDefs
    .map((def) => ({ def, lv: talentLevels[def.slotIndex] ?? 0 }))
    .filter((x) => x.lv > 0);
  if (activeEntries.length === 0) return unit;

  const baseForm = unit.forms[formIndex];
  if (!baseForm) return unit;

  let hpPctBonus = 0;
  let atkPctBonus = 0;
  let speedAdd = 0;
  let costSub = 0;
  let rechargeSub = 0;
  const targets = new Set(baseForm.targets);
  const ab: CombatAbilities = { ...baseForm.combatAbilities };

  for (const { def, lv } of activeEntries) {
    const p1 = getTalentParam(def.min1, def.max1, lv, def.maxLv);
    const p2 = getTalentParam(def.min2, def.max2, lv, def.maxLv);
    const p3 = getTalentParam(def.min3, def.max3, lv, def.maxLv);

    switch (def.abilityId) {
      case 1: // Weaken
        ab.weaken = {
          prob: Math.max(ab.weaken?.prob ?? 0, p1 || 50),
          duration: (ab.weaken?.duration ?? 0) + p2,
          multiplier: p3 > 0 ? p3 : (ab.weaken?.multiplier ?? 50),
        };
        break;
      case 2: // Freeze
        ab.freeze = {
          prob: Math.max(ab.freeze?.prob ?? 0, p1 || 30),
          duration: (ab.freeze?.duration ?? 0) + p2,
        };
        break;
      case 3: // Slow
        ab.slow = {
          prob: Math.max(ab.slow?.prob ?? 0, p1 || 30),
          duration: (ab.slow?.duration ?? 0) + p2,
        };
        break;
      case 4:
        ab.attacksOnly = true;
        break;
      case 5:
        ab.strong = true;
        break;
      case 6:
        ab.resistant = true;
        break;
      case 7:
        ab.massiveDamage = true;
        break;
      case 8: // Knockback
        ab.knockback = { prob: (ab.knockback?.prob ?? 0) + p1 };
        break;
      case 10: // Strengthen
        ab.strengthen = {
          hpPercent: ab.strengthen?.hpPercent ?? (p1 || 50),
          multiplier: (ab.strengthen?.multiplier ?? 0) + p2,
        };
        break;
      case 11: // Survive
        ab.survive = { prob: Math.min(100, (ab.survive?.prob ?? 0) + p1) };
        break;
      case 12:
        ab.baseDestroyer = true;
        break;
      case 13: // Crit
        ab.crit = { prob: Math.min(100, (ab.crit?.prob ?? 0) + p1) };
        break;
      case 14:
        ab.zombieKiller = true;
        break;
      case 15: // Barrier Breaker
        ab.barrierBreaker = { prob: Math.min(100, (ab.barrierBreaker?.prob ?? 0) + p1) };
        break;
      case 16:
        ab.extraMoney = true;
        break;
      case 17: // Wave
        ab.wave = {
          prob: Math.min(100, (ab.wave?.prob ?? 0) + p1),
          level: Math.max(ab.wave?.level ?? 1, p2 || 1),
          isMini: false,
        };
        break;
      case 23:
        ab.waveBlocker = true;
        break;
      case 25: // Cost down
        costSub += p1;
        break;
      case 26: // Recharge down
        rechargeSub += p1;
        break;
      case 27: // Speed up
        speedAdd += p1;
        break;
      case 29:
        ab.curseImmunity = true;
        break;
      case 31: // Attack Up %
        atkPctBonus += p1;
        break;
      case 32: // Defense / HP Up %
        hpPctBonus += p1;
        break;
      case 44:
        ab.weakenImmunity = true;
        break;
      case 45:
        ab.freezeImmunity = true;
        break;
      case 46:
        ab.slowImmunity = true;
        break;
      case 47:
        ab.knockbackImmunity = true;
        break;
      case 48:
        ab.waveImmunity = true;
        break;
      case 49:
        ab.warpBlocker = true;
        break;
      case 50: // Savage Blow
        ab.savageBlow = { prob: Math.min(100, (ab.savageBlow?.prob ?? 0) + p1), multiplier: p2 || 200 };
        break;
      case 51: // Dodge
        ab.dodge = { prob: Math.min(100, (ab.dodge?.prob ?? 0) + p1), duration: p2 || 30 };
        break;
      case 55:
        ab.surgeImmunity = true;
        break;
      case 56: // Surge
        ab.surge = {
          prob: Math.min(100, (ab.surge?.prob ?? 0) + p1),
          level: Math.max(1, p2 || 1),
          start: Math.round((p3 || 600) / 4),
          range: 200,
        };
        break;
      case 58: // Shield Pierce
        ab.shieldPierce = { prob: Math.min(100, (ab.shieldPierce?.prob ?? 0) + p1) };
        break;
      case 62: // Mini-Wave
        ab.wave = {
          prob: Math.min(100, (ab.wave?.prob ?? 0) + p1),
          level: Math.max(ab.wave?.level ?? 1, p2 || 1),
          isMini: true,
        };
        break;
      default: {
        const addedTrait = TARGET_BY_ABILITY[def.abilityId];
        if (addedTrait) targets.add(addedTrait);
        break;
      }
    }
  }

  const hpMult = 1 + hpPctBonus / 100;
  const atkMult = 1 + atkPctBonus / 100;

  const enhancedForm: UnitForm = {
    ...baseForm,
    hp: baseForm.hp !== null ? Math.max(1, Math.round(baseForm.hp * hpMult)) : null,
    damage: baseForm.damage !== null ? Math.max(1, Math.round(baseForm.damage * atkMult)) : null,
    speed: baseForm.speed !== null ? Math.max(1, baseForm.speed + speedAdd) : null,
    cost: baseForm.cost !== null ? Math.max(15, baseForm.cost - costSub) : null,
    cooldownFrames:
      baseForm.cooldownFrames !== null ? Math.max(60, baseForm.cooldownFrames - rechargeSub) : null,
    attacks: baseForm.attacks.map((a) => ({
      ...a,
      damage: Math.max(0, Math.round(a.damage * atkMult)),
    })),
    targets: [...targets],
    combatAbilities: ab,
  };

  const nextForms = [...unit.forms];
  nextForms[formIndex] = enhancedForm;
  return { ...unit, forms: nextForms };
}

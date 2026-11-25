import type { CombatAbilities } from '../../game/types';
import type { SeededRng } from './rng.ts';
import type { BattleEntity, TraitFruitBonuses } from './types';

/** True if cat targets overlap enemy traits (or false if cursed). */
export function matchesTrait(targets: string[], traits: string[], cursed: boolean): boolean {
  if (cursed || targets.length === 0 || traits.length === 0) return false;
  for (const t of targets) {
    if (traits.includes(t)) return true;
  }
  return false;
}

/**
 * Returns the highest Fruit Treasure completion (0..1 across 3 chapters) matching overlapping cat targets & enemy traits.
 * Official PONOS Fruit effects: Red(12), Black(13), Floating(14), Angel(15), Metal(19), Zombie(20), Alien(21).
 */
export function getFruitFactor(
  targets: string[],
  traits: string[],
  fruits?: TraitFruitBonuses | null,
): number {
  if (!fruits || targets.length === 0 || traits.length === 0) return 0;
  let best = 0;
  for (const t of targets) {
    if (!traits.includes(t)) continue;
    let val = 0;
    if (t === '红') val = fruits.red;
    else if (t === '黑') val = fruits.black;
    else if (t === '浮') val = fruits.floating;
    else if (t === '天') val = fruits.angel;
    else if (t === '钢') val = fruits.metal;
    else if (t === '僵尸') val = fruits.zombie;
    else if (t === '异星' || t === '异星(星)') val = fruits.alien;
    if (val > best) best = val;
  }
  return Math.max(0, Math.min(1, best));
}

export function canEntityTargetOpponent(attacker: BattleEntity, target: BattleEntity): boolean {
  if (!attacker.abilities.attacksOnly) return true;
  if (attacker.side !== 'cat') return true;
  return matchesTrait(attacker.targets, target.traits, attacker.curseTimer > 0);
}

export interface DamageCalcResult {
  damage: number;
  isCrit: boolean;
  isSavage: boolean;
  isMetalReduced: boolean;
}

/**
 * BCU/Official damage formula with trait multipliers (including Fruit Treasures), weaken, strengthen, crit, savage blow, and metal.
 */
export function calculateHitDamage(
  rawDamage: number,
  attackerSide: 'cat' | 'enemy',
  attackerAbilities: CombatAbilities,
  attackerTargets: string[],
  attackerCursed: boolean,
  attackerStrengthened: boolean,
  attackerWeakenMult: number | null,
  target: BattleEntity,
  rng: SeededRng,
  useAbility: boolean,
  traitFruits?: TraitFruitBonuses | null,
): DamageCalcResult {
  let dmg = rawDamage;

  // 1. Strengthen (additive % boost, e.g. multiplier=100 -> 2.0x)
  if (attackerStrengthened && attackerAbilities.strengthen) {
    dmg *= (100 + attackerAbilities.strengthen.multiplier) / 100;
  }

  // 2. Weaken debuff on attacker
  if (attackerWeakenMult !== null) {
    dmg *= attackerWeakenMult / 100;
  }

  // 3. Offensive trait multipliers (cat -> enemy), boosted by ItF/CotC Fruit Treasures!
  if (attackerSide === 'cat' && matchesTrait(attackerTargets, target.traits, attackerCursed)) {
    const f = getFruitFactor(attackerTargets, target.traits, traitFruits);
    if (attackerAbilities.insaneDamage) {
      dmg *= 5.0 + 1.0 * f; // 5.0x -> 6.0x
    } else if (attackerAbilities.massiveDamage) {
      dmg *= 3.0 + 1.0 * f; // 3.0x -> 4.0x
    } else if (attackerAbilities.strong) {
      dmg *= 1.5 + 0.3 * f; // 1.5x -> 1.8x
    }
  }

  // 3b. Modern BCU Sub-Trait Slayers (Behemoth 2.5x, Colossus 1.6x, Sage 1.2x)
  if (attackerSide === 'cat') {
    if (attackerAbilities.behemothSlayer && target.traits.includes('超兽')) {
      dmg *= 2.5;
    }
    if (attackerAbilities.colossusSlayer && target.traits.includes('超生命体')) {
      dmg *= 1.6;
    }
    if (attackerAbilities.sageSlayer && target.traits.includes('超贤者')) {
      dmg *= 1.2;
    }
  }

  // 4. Critical hit & Savage blow (only when attack triggers abilities)
  let isCrit = false;
  let isSavage = false;
  if (useAbility) {
    if (attackerAbilities.crit && rng.chance(attackerAbilities.crit.prob)) {
      isCrit = true;
      dmg *= 2.0;
    }
    if (attackerAbilities.savageBlow && rng.chance(attackerAbilities.savageBlow.prob)) {
      isSavage = true;
      dmg *= (100 + attackerAbilities.savageBlow.multiplier) / 100;
    }
  }

  // 5. Metal trait reduces all non-crit damage to 1
  const isMetal = Boolean(target.abilities.metal || target.traits.includes('钢'));
  let isMetalReduced = false;
  if (isMetal && !isCrit) {
    dmg = 1;
    isMetalReduced = true;
  }

  return {
    damage: Math.max(1, Math.round(dmg)),
    isCrit,
    isSavage,
    isMetalReduced,
  };
}

/** Apply defender's trait-based damage reduction (strong / resistant / insanelyTough + Fruit Treasures) for cat defenders. */
export function applyDefenderResistance(
  dmg: number,
  attackerTraits: string[],
  defender: BattleEntity,
  traitFruits?: TraitFruitBonuses | null,
): number {
  if (defender.side !== 'cat') return dmg;
  let out = dmg;
  if (matchesTrait(defender.targets, attackerTraits, defender.curseTimer > 0)) {
    const f = getFruitFactor(defender.targets, attackerTraits, traitFruits);
    if (defender.abilities.insanelyTough) {
      out /= 6.0 + 1.0 * f; // 1/6 -> 1/7
    } else if (defender.abilities.resistant) {
      out /= 4.0 + 1.0 * f; // 1/4 -> 1/5
    } else if (defender.abilities.strong) {
      out *= 0.5 - 0.1 * f; // 0.5x -> 0.4x
    }
  }
  if (defender.abilities.behemothSlayer && attackerTraits.includes('超兽')) {
    out *= 0.6;
  }
  if (defender.abilities.colossusSlayer && attackerTraits.includes('超生命体')) {
    out *= 0.7;
  }
  if (defender.abilities.sageSlayer && attackerTraits.includes('超贤者')) {
    out *= 0.5;
  }
  return Math.max(1, Math.round(out));
}

export interface ProcResult {
  triggeredKb: boolean;
}

/**
 * Apply status procs (knockback, freeze, slow, weaken, curse) respecting target trait match, immunities, and Fruit Treasures (+20% CC duration).
 */
export function applyOnHitProcs(
  attackerSide: 'cat' | 'enemy',
  attackerAbilities: CombatAbilities,
  attackerTargets: string[],
  attackerCursed: boolean,
  target: BattleEntity,
  rng: SeededRng,
  traitFruits?: TraitFruitBonuses | null,
): ProcResult {
  const res: ProcResult = { triggeredKb: false };

  // Cats only proc trait-based CC against matching traits (unless enemy attacking cat, which always applies)
  if (attackerSide === 'cat' && !matchesTrait(attackerTargets, target.traits, attackerCursed)) {
    return res;
  }

  const fruitDurMult =
    attackerSide === 'cat' ? 1 + 0.2 * getFruitFactor(attackerTargets, target.traits, traitFruits) : 1;

  if (
    attackerAbilities.knockback &&
    !target.abilities.knockbackImmunity &&
    rng.chance(attackerAbilities.knockback.prob)
  ) {
    res.triggeredKb = true;
  }

  if (
    attackerAbilities.freeze &&
    !target.abilities.freezeImmunity &&
    rng.chance(attackerAbilities.freeze.prob)
  ) {
    const dur = Math.round(attackerAbilities.freeze.duration * fruitDurMult);
    target.freezeTimer = Math.max(target.freezeTimer, dur);
  }

  if (
    attackerAbilities.slow &&
    !target.abilities.slowImmunity &&
    rng.chance(attackerAbilities.slow.prob)
  ) {
    const dur = Math.round(attackerAbilities.slow.duration * fruitDurMult);
    target.slowTimer = Math.max(target.slowTimer, dur);
  }

  if (
    attackerAbilities.weaken &&
    !target.abilities.weakenImmunity &&
    rng.chance(attackerAbilities.weaken.prob)
  ) {
    const dur = Math.round(attackerAbilities.weaken.duration * fruitDurMult);
    target.weakenTimer = Math.max(target.weakenTimer, dur);
    target.weakenMultiplier = attackerAbilities.weaken.multiplier;
  }

  if (
    attackerAbilities.curse &&
    !target.abilities.curseImmunity &&
    rng.chance(attackerAbilities.curse.prob)
  ) {
    const dur = Math.round(attackerAbilities.curse.duration * fruitDurMult);
    target.curseTimer = Math.max(target.curseTimer, dur);
  }

  return res;
}

import type { CombatAbilities } from '../../game/types';
import type { SeededRng } from './rng.ts';
import type { BattleEntity } from './types';

/** True if cat targets overlap enemy traits (or false if cursed). */
export function matchesTrait(targets: string[], traits: string[], cursed: boolean): boolean {
  if (cursed || targets.length === 0 || traits.length === 0) return false;
  for (const t of targets) {
    if (traits.includes(t)) return true;
  }
  return false;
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
 * BCU/Official damage formula with trait multipliers, weaken, strengthen, crit, savage blow, and metal.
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

  // 3. Offensive trait multipliers (cat -> enemy)
  if (attackerSide === 'cat' && matchesTrait(attackerTargets, target.traits, attackerCursed)) {
    if (attackerAbilities.insaneDamage) {
      dmg *= 5.0;
    } else if (attackerAbilities.massiveDamage) {
      dmg *= 3.0;
    } else if (attackerAbilities.strong) {
      dmg *= 1.5;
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

  // 4. Defensive trait resistance (enemy -> cat)
  if (target.side === 'cat' && attackerSide === 'enemy') {
    const defCursed = target.curseTimer > 0;
    if (!defCursed) {
      // Check if cat targets any trait of the attacking enemy? Note: passed via attackerTargets when enemy->cat isn't used;
      // defensive resistance uses defender's targets against attacker's traits (handled in overload below).
    }
  }

  // 5. Critical hit & Savage blow (only when attack triggers abilities)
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

  // 6. Metal trait reduces all non-crit damage to 1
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

/** Apply defender's trait-based damage reduction (strong / resistant / insanelyTough) for cat defenders. */
export function applyDefenderResistance(dmg: number, attackerTraits: string[], defender: BattleEntity): number {
  if (defender.side !== 'cat') return dmg;
  let out = dmg;
  if (matchesTrait(defender.targets, attackerTraits, defender.curseTimer > 0)) {
    if (defender.abilities.insanelyTough) {
      out /= 6;
    } else if (defender.abilities.resistant) {
      out *= 0.25;
    } else if (defender.abilities.strong) {
      out *= 0.5;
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
 * Apply status procs (knockback, freeze, slow, weaken, curse) respecting target trait match and immunities.
 */
export function applyOnHitProcs(
  attackerSide: 'cat' | 'enemy',
  attackerAbilities: CombatAbilities,
  attackerTargets: string[],
  attackerCursed: boolean,
  target: BattleEntity,
  rng: SeededRng,
): ProcResult {
  const res: ProcResult = { triggeredKb: false };

  // Cats only proc trait-based CC against matching traits (unless enemy attacking cat, which always applies)
  if (attackerSide === 'cat' && !matchesTrait(attackerTargets, target.traits, attackerCursed)) {
    return res;
  }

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
    target.freezeTimer = Math.max(target.freezeTimer, attackerAbilities.freeze.duration);
  }

  if (
    attackerAbilities.slow &&
    !target.abilities.slowImmunity &&
    rng.chance(attackerAbilities.slow.prob)
  ) {
    target.slowTimer = Math.max(target.slowTimer, attackerAbilities.slow.duration);
  }

  if (
    attackerAbilities.weaken &&
    !target.abilities.weakenImmunity &&
    rng.chance(attackerAbilities.weaken.prob)
  ) {
    target.weakenTimer = Math.max(target.weakenTimer, attackerAbilities.weaken.duration);
    target.weakenMultiplier = attackerAbilities.weaken.multiplier;
  }

  if (
    attackerAbilities.curse &&
    !target.abilities.curseImmunity &&
    rng.chance(attackerAbilities.curse.prob)
  ) {
    target.curseTimer = Math.max(target.curseTimer, attackerAbilities.curse.duration);
  }

  return res;
}

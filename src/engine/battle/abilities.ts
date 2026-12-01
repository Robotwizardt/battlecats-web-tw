import type { CombatAbilities } from '../../game/types';
import type { SeededRng } from './rng.ts';
import type { BattleBonuses, BattleEntity, OtotoStyleEffect, TraitFruitBonuses } from './types';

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

/** Best (highest) Talent Orb trait value among the traits the enemy actually has. */
export function bestOrbTraitValue(map: Record<string, number> | undefined | null, traits: string[]): number {
  if (!map || traits.length === 0) return 0;
  let best = 0;
  for (const t of traits) {
    const v = map[t];
    if (typeof v === 'number' && v > best) best = v;
  }
  return best;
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
  isMetalKiller: boolean;
}

/**
 * BCU/Official 15.7.0 damage formula with trait multipliers (Fruit Treasures + Cat Combos 14..25),
 * sub-trait slayers (Behemoth/Colossus/Sage/Witch/EVA/Villain), weaken, strengthen, crit, savage blow, metal & Metal Killer.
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
  bonuses?: BattleBonuses | null,
): DamageCalcResult {
  let dmg = rawDamage;

  // 1. Strengthen (additive % boost + Cat Combo 21)
  if (attackerStrengthened && attackerAbilities.strengthen) {
    const comboStr = attackerSide === 'cat' ? (bonuses?.strengthenUpPct ?? 0) : 0;
    dmg *= (100 + attackerAbilities.strengthen.multiplier + comboStr) / 100;
  }

  // 2. Weaken debuff on attacker
  if (attackerWeakenMult !== null) {
    dmg *= attackerWeakenMult / 100;
  }

  // Talent Orb offensive effects (only for un-cursed cats holding a Talent Orb)
  const orb = attackerSide === 'cat' && !attackerCursed ? attackerAbilities.orbEffects : undefined;

  // 3. Offensive trait multipliers (cat -> enemy), boosted by ItF/CotC Fruit Treasures & Cat Combos 14/15!
  if (attackerSide === 'cat' && matchesTrait(attackerTargets, target.traits, attackerCursed)) {
    const f = getFruitFactor(attackerTargets, target.traits, traitFruits);
    if (attackerAbilities.insaneDamage) {
      dmg *= 5.0 + 1.0 * f; // 5.0x -> 6.0x
    } else if (attackerAbilities.massiveDamage) {
      const orbMassive = bestOrbTraitValue(orb?.massiveByTrait, target.traits);
      dmg *= (3.0 + 1.0 * f + orbMassive) * (1 + (bonuses?.massiveUpPct ?? 0) / 100);
    } else if (attackerAbilities.strong) {
      const orbStrongAtk = bestOrbTraitValue(orb?.strongAtkByTrait, target.traits);
      dmg *= (1.5 + 0.3 * f + orbStrongAtk) * (1 + (bonuses?.strongUpPct ?? 0) / 100);
    }
  }

  // 3a. Talent Orb "Attack Up vs Trait" (applies to any enemy carrying the trait, no Strong/Massive needed)
  if (orb) {
    const atkVal = bestOrbTraitValue(orb.atkUpByTrait, target.traits);
    if (atkVal > 0) dmg *= 1 + atkVal / 2500;
  }

  // 3b. Sub-Trait Slayers & Collab Killers (Behemoth 2.5x, Colossus 1.6x, Sage 1.2x, Witch 5x, EVA 5x, Villain combo)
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
    if (attackerAbilities.witchKiller && target.traits.includes('魔女')) {
      dmg *= 5.0 * (1 + (bonuses?.witchKillerUpPct ?? 0) / 100);
    }
    if (attackerAbilities.evaKiller && target.traits.includes('使徒')) {
      dmg *= 5.0 * (1 + (bonuses?.evaKillerUpPct ?? 0) / 100);
    }
    if ((attackerAbilities.villainSlayer || (bonuses?.villainSlayerUpPct ?? 0) > 0) && target.traits.includes('怪人')) {
      const vMult = Math.max(attackerAbilities.villainSlayer ? 2.5 : 1, (bonuses?.villainSlayerUpPct ?? 0) / 1000);
      dmg *= vMult;
    }
  }

  // 4. Critical hit (+ Cat Combo 24 crit chance) & Savage blow
  let isCrit = false;
  let isSavage = false;
  if (useAbility) {
    if (attackerAbilities.crit) {
      const orbCritBoost = orb?.critUpPct ?? 0;
      const baseCrit = attackerAbilities.crit.prob + (attackerSide === 'cat' ? (bonuses?.critUpPct ?? 0) : 0);
      const critProb = Math.min(
        100,
        orbCritBoost > 0 ? Math.max(baseCrit + 1, Math.round(baseCrit * (1 + orbCritBoost / 100))) : baseCrit,
      );
      if (rng.chance(critProb)) {
        isCrit = true;
        dmg *= 2.0;
      }
    }
    if (attackerAbilities.savageBlow) {
      const orbSavageBoost = orb?.savageUpPct ?? 0;
      const baseSav = attackerAbilities.savageBlow.prob;
      const savProb = Math.min(
        100,
        orbSavageBoost > 0 ? Math.max(baseSav + 1, Math.round(baseSav * (1 + orbSavageBoost / 100))) : baseSav,
      );
      if (rng.chance(savProb)) {
        isSavage = true;
        dmg *= (100 + attackerAbilities.savageBlow.multiplier) / 100;
      }
    }
  }

  // 5. Metal trait (1 damage unless Crit; 15.7.0 Metal Killer deals % of target's current HP!)
  const isMetal = Boolean(target.abilities.metal || target.traits.includes('钢'));
  let isMetalReduced = false;
  let isMetalKiller = false;
  if (isMetal && !isCrit) {
    if (attackerSide === 'cat' && useAbility && attackerAbilities.metalKiller && attackerAbilities.metalKiller > 0) {
      dmg = Math.max(1, Math.round(target.hp * (attackerAbilities.metalKiller / 100)));
      isMetalKiller = true;
    } else {
      dmg = 1;
      isMetalReduced = true;
    }
  }

  return {
    damage: Math.max(1, Math.round(dmg)),
    isCrit,
    isSavage,
    isMetalReduced,
    isMetalKiller,
  };
}

/** Apply defender's trait-based damage reduction (strong/resistant/insanelyTough + Fruit Treasures + Combos 14/16/22/23/25) for cat defenders. */
export function applyDefenderResistance(
  dmg: number,
  attackerTraits: string[],
  defender: BattleEntity,
  traitFruits?: TraitFruitBonuses | null,
  bonuses?: BattleBonuses | null,
): number {
  if (defender.side !== 'cat') return dmg;
  let out = dmg;
  if (matchesTrait(defender.targets, attackerTraits, defender.curseTimer > 0)) {
    const f = getFruitFactor(defender.targets, attackerTraits, traitFruits);
    if (defender.abilities.insanelyTough) {
      out /= 6.0 + 1.0 * f; // 1/6 -> 1/7
    } else if (defender.abilities.resistant) {
      out /= (4.0 + 1.0 * f) * (1 + (bonuses?.resistantUpPct ?? 0) / 100);
    } else if (defender.abilities.strong) {
      out *= (0.5 - 0.1 * f) / (1 + (bonuses?.strongUpPct ?? 0) / 100);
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
  if (defender.abilities.witchKiller && attackerTraits.includes('魔女')) {
    out *= 0.1 / (1 + (bonuses?.witchKillerUpPct ?? 0) / 100);
  }
  if (defender.abilities.evaKiller && attackerTraits.includes('使徒')) {
    out *= 0.2 / (1 + (bonuses?.evaKillerUpPct ?? 0) / 100);
  }
  if ((defender.abilities.villainSlayer || (bonuses?.villainSlayerUpPct ?? 0) > 0) && attackerTraits.includes('怪人')) {
    const vMult = Math.max(defender.abilities.villainSlayer ? 2.5 : 1, (bonuses?.villainSlayerUpPct ?? 0) / 1000);
    out /= vMult;
  }

  // Talent Orb defensive effects (only while the cat is not cursed)
  if (defender.side === 'cat' && defender.curseTimer <= 0 && defender.abilities.orbEffects) {
    const orb = defender.abilities.orbEffects;
    const defUp = bestOrbTraitValue(orb.defUpByTrait, attackerTraits);
    if (defUp > 0) out *= Math.max(0.1, 1 - defUp / 100);
    if (defender.abilities.strong && matchesTrait(defender.targets, attackerTraits, false)) {
      const strongDef = bestOrbTraitValue(orb.strongDefByTrait, attackerTraits);
      if (strongDef > 0) out *= Math.max(0.1, 1 - strongDef / 100);
    }
    if (defender.abilities.resistant && matchesTrait(defender.targets, attackerTraits, false)) {
      const resDef = bestOrbTraitValue(orb.resistantByTrait, attackerTraits);
      if (resDef > 0) out *= Math.max(0.1, 1 - resDef / 100);
    }
  }

  return Math.max(1, Math.round(out));
}

export interface ProcResult {
  triggeredKb: boolean;
  kbDistMult: number;
}

/**
 * Apply status procs (knockback, freeze, slow, weaken, curse) respecting target trait match,
 * immunities, Sage 70% CC resistance (against non-Sage-Slayer cats), Talent CC resistances,
 * Fruit Treasures (+20% CC duration), and Cat Combos 17..20.
 */
export function applyOnHitProcs(
  attackerSide: 'cat' | 'enemy',
  attackerAbilities: CombatAbilities,
  attackerTargets: string[],
  attackerCursed: boolean,
  target: BattleEntity,
  rng: SeededRng,
  traitFruits?: TraitFruitBonuses | null,
  bonuses?: BattleBonuses | null,
  styleEffect?: OtotoStyleEffect | null,
  styleLevel?: number,
): ProcResult {
  const res: ProcResult = { triggeredKb: false, kbDistMult: 1 };

  // Ototo Style CC-duration resistance (enemy CC hitting our cat base side)
  let styleFactor = 1;
  if (attackerSide === 'enemy' && target.side === 'cat' && (styleLevel ?? 0) > 0) {
    const stylePct = Math.min(20, Math.max(0, styleLevel ?? 0));
    styleFactor = 1 - stylePct / 100;
  }
  const styleMult = (kind: OtotoStyleEffect): number => (styleEffect === kind ? styleFactor : 1);

  // Cursed enemies cannot apply CC procs (KB / Freeze / Slow / Weaken / Curse) — authentic Curseblast & anti-enemy Curse!
  if (attackerSide === 'enemy' && attackerCursed) {
    return res;
  }

  // Cats only proc trait-based CC against matching traits (unless enemy attacking cat, which always applies)
  if (attackerSide === 'cat' && !matchesTrait(attackerTargets, target.traits, attackerCursed)) {
    return res;
  }

  const fruitDurMult =
    attackerSide === 'cat' ? 1 + 0.2 * getFruitFactor(attackerTargets, target.traits, traitFruits) : 1;
  // Authentic PONOS 15.7.0 Sage enemy trait: 70% CC duration & KB resistance vs cats without Sage Slayer!
  const sageResistMult =
    attackerSide === 'cat' && target.traits.includes('超贤者') && !attackerAbilities.sageSlayer ? 0.3 : 1;

  const targetOrb = target.side === 'cat' && target.curseTimer <= 0 ? target.abilities.orbEffects : undefined;

  if (
    attackerAbilities.knockback &&
    !target.abilities.knockbackImmunity &&
    rng.chance(attackerAbilities.knockback.prob)
  ) {
    res.triggeredKb = true;
    const comboKb = attackerSide === 'cat' ? 1 + (bonuses?.kbUpPct ?? 0) / 100 : 1;
    const totalKbRes = Math.min(90, (target.abilities.kbResist ?? 0) + (targetOrb?.kbResistPct ?? 0));
    const talentKbRes = Math.max(0.1, 1 - totalKbRes / 100);
    res.kbDistMult = comboKb * sageResistMult * talentKbRes;
  }

  if (
    attackerAbilities.freeze &&
    !target.abilities.freezeImmunity &&
    rng.chance(attackerAbilities.freeze.prob)
  ) {
    const comboFrz = attackerSide === 'cat' ? 1 + (bonuses?.freezeUpPct ?? 0) / 100 : 1;
    const totalFrzRes = Math.min(90, (target.abilities.freezeResist ?? 0) + (targetOrb?.freezeResistPct ?? 0));
    const talentFrzRes = Math.max(0.1, 1 - totalFrzRes / 100);
    const dur = Math.max(1, Math.round(attackerAbilities.freeze.duration * fruitDurMult * comboFrz * sageResistMult * talentFrzRes * styleMult('freeze')));
    target.freezeTimer = Math.max(target.freezeTimer, dur);
  }

  if (
    attackerAbilities.slow &&
    !target.abilities.slowImmunity &&
    rng.chance(attackerAbilities.slow.prob)
  ) {
    const comboSlw = attackerSide === 'cat' ? 1 + (bonuses?.slowUpPct ?? 0) / 100 : 1;
    const totalSlwRes = Math.min(90, (target.abilities.slowResist ?? 0) + (targetOrb?.slowResistPct ?? 0));
    const talentSlwRes = Math.max(0.1, 1 - totalSlwRes / 100);
    const dur = Math.max(1, Math.round(attackerAbilities.slow.duration * fruitDurMult * comboSlw * sageResistMult * talentSlwRes * styleMult('slow')));
    target.slowTimer = Math.max(target.slowTimer, dur);
  }

  if (
    attackerAbilities.weaken &&
    !target.abilities.weakenImmunity &&
    rng.chance(attackerAbilities.weaken.prob)
  ) {
    const comboWkn = attackerSide === 'cat' ? 1 + (bonuses?.weakenUpPct ?? 0) / 100 : 1;
    const totalWknRes = Math.min(90, (target.abilities.weakenResist ?? 0) + (targetOrb?.weakenResistPct ?? 0));
    const talentWknRes = Math.max(0.1, 1 - totalWknRes / 100);
    const dur = Math.max(1, Math.round(attackerAbilities.weaken.duration * fruitDurMult * comboWkn * sageResistMult * talentWknRes * styleMult('weaken')));
    target.weakenTimer = Math.max(target.weakenTimer, dur);
    target.weakenMultiplier = attackerAbilities.weaken.multiplier;
  }

  if (
    attackerAbilities.curse &&
    !target.abilities.curseImmunity &&
    rng.chance(attackerAbilities.curse.prob)
  ) {
    const totalCurseRes = Math.min(90, (target.abilities.curseResist ?? 0) + (targetOrb?.curseResistPct ?? 0));
    const talentCurseRes = Math.max(0.1, 1 - totalCurseRes / 100);
    const dur = Math.max(1, Math.round(attackerAbilities.curse.duration * fruitDurMult * sageResistMult * talentCurseRes * styleMult('curse')));
    target.curseTimer = Math.max(target.curseTimer, dur);
  }

  return res;
}

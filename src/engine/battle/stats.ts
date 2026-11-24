import type { AttackSpec, Enemy, Unit, UnitForm } from '../../game/types';

/**
 * Compute BCU/official level multiplier from unitlevel.csv curve.
 * Lv 1 = 1.0; each level L >= 2 adds curve[floor((L - 2) / 10)] / 100.
 */
export function getLevelMultiplier(level: number, curve: number[]): number {
  const lv = Math.max(1, Math.floor(level));
  if (lv <= 1) return 1;
  let sum = 100;
  for (let l = 2; l <= lv; l++) {
    const bucket = Math.floor((l - 2) / 10);
    const step = curve[bucket] ?? curve[curve.length - 1] ?? 10;
    sum += step;
  }
  return sum / 100;
}

/**
 * Compute EoC-ready cat stats at given level (matching BCU/official base formula).
 * Note: treasureMult = 1.0 for fresh Ch1, up to 2.5 with all EoC Ch1-3 treasures.
 */
export function computeCatStats(
  unit: Unit,
  form: UnitForm,
  level: number,
  chapterCostMult = 1.0,
  treasureMult = 1.0,
): {
  hp: number;
  attacks: AttackSpec[];
  cost: number;
  cooldownFrames: number;
} {
  const lvMult = getLevelMultiplier(level, unit.levelCurve);
  const scale = lvMult * treasureMult;
  const hp = Math.max(1, Math.round((form.hp ?? 100) * scale));
  const rawAttacks = form.attacks.length
    ? form.attacks
    : [
        {
          damage: form.damage ?? 10,
          foreswing: form.foreswing ?? 8,
          useAbility: true,
          longDistance: false,
          lds: 0,
          ldr: 0,
        },
      ];
  const attacks = rawAttacks.map((a) => ({
    ...a,
    damage: Math.max(0, Math.round(a.damage * scale)),
  }));
  const cost = Math.max(0, Math.round((form.cost ?? 50) * chapterCostMult));
  // Minimum recharge time in Battle Cats is 60 frames (2.0s)
  const cooldownFrames = Math.max(60, form.cooldownFrames ?? 120);
  return { hp, attacks, cost, cooldownFrames };
}

export function computeEnemyStats(
  enemy: Enemy,
  waveMagnification: number,
  chapterEnemyMult = 1.0,
): {
  hp: number;
  attacks: AttackSpec[];
  moneyDrop: number;
} {
  const mult = (Math.max(1, waveMagnification) / 100) * chapterEnemyMult;
  const hp = Math.max(1, Math.round((enemy.hp ?? 90) * mult));
  const rawAttacks = enemy.attacks.length
    ? enemy.attacks
    : [
        {
          damage: enemy.damage ?? 8,
          foreswing: enemy.foreswing ?? 8,
          useAbility: true,
          longDistance: false,
          lds: 0,
          ldr: 0,
        },
      ];
  const attacks = rawAttacks.map((a) => ({
    ...a,
    damage: Math.max(0, Math.round(a.damage * mult)),
  }));
  const moneyDrop = Math.max(0, Math.round(enemy.money ?? 0));
  return { hp, attacks, moneyDrop };
}

/** Worker Cat Wallet table (EoC Chapter 1 baseline, Lv1..8). */
export const WALLET_UPGRADE_COSTS = [40, 80, 120, 160, 200, 240, 280] as const;

export function getWalletMax(level: number): number {
  const lv = Math.max(1, Math.min(8, level));
  return 1500 + (lv - 1) * 750;
}

export function getWalletIncomePerFrame(level: number): number {
  const lv = Math.max(1, Math.min(8, level));
  // ~28.5/s at Lv1, scaling up to ~123/s at Lv8 (30Hz frames)
  return 0.95 + (lv - 1) * 0.45;
}

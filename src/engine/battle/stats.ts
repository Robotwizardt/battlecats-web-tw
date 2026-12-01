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
    // Official PONOS / BCU unitlevel.csv bucket rule: Lv.2..10 use curve[0], Lv.11..20 use curve[1], Lv.21..30 use curve[2], etc.
    const bucket = Math.floor((l - 1) / 10);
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
  waveAtkMagnification?: number,
): {
  hp: number;
  attacks: AttackSpec[];
  moneyDrop: number;
} {
  const hpMult = (Math.max(1, waveMagnification) / 100) * chapterEnemyMult;
  const atkMag = waveAtkMagnification && waveAtkMagnification > 0 ? waveAtkMagnification : waveMagnification;
  const atkMult = (Math.max(1, atkMag) / 100) * chapterEnemyMult;
  const hp = Math.max(1, Math.round((enemy.hp ?? 90) * hpMult));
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
    damage: Math.max(0, Math.round(a.damage * atkMult)),
  }));
  const moneyDrop = Math.max(0, Math.round(enemy.money ?? 0));
  return { hp, attacks, moneyDrop };
}

/** Worker Cat Wallet upgrade table (EoC Chapter 1 Lv.1 Wallet baseline, Battle Lv 1..7 -> 2..8). */
export const WALLET_UPGRADE_COSTS = [40, 80, 120, 160, 200, 240, 280] as const;

/**
 * Authentic PONOS Wallet Max formula:
 * - Tech Lv.1, Battle Lv.1, 0 Giant Safe = 100元 (matches real Android 13 Stage 1 Taiwan)
 * - Tech Lv.1..10: +50元 per Battle Lv (+400 at Battle Lv.8)
 * - Tech Lv.11..30 (20+10): scales smoothly up to 13,500元 at Battle Lv.8
 * - EoC Ch1-3 Giant Safe treasures add up to +3,000元 at Battle Lv.8 -> exact 16,500元 cap!
 */
export function getWalletMax(battleLevel: number, walletTechLevel = 1, giantSafeFlat = 0): number {
  const bLv = Math.max(1, Math.min(8, battleLevel));
  const tLv = Math.max(1, Math.min(30, walletTechLevel));
  const perBattleLv = tLv <= 10 ? 50 + tLv * 50 : 550 + (tLv - 10) * 56.875;
  const treasurePortion = (Math.max(0, giantSafeFlat) * bLv) / 8;
  return Math.round(perBattleLv * bLv + treasurePortion);
}

/**
 * Authentic PONOS in-battle Worker Cat upgrade cost (scales from 40*bLv at Wallet Tech Lv.1 up to 560*bLv at Lv.30).
 */
export function getWalletUpgradeCost(battleLevel: number, walletTechLevel = 1): number | null {
  if (battleLevel >= 8) return null;
  const bLv = Math.max(1, Math.min(7, battleLevel));
  const tLv = Math.max(1, Math.min(30, walletTechLevel));
  const step = 40 + ((tLv - 1) * 520) / 29;
  return Math.round(step * bLv);
}

/**
 * Authentic PONOS Worker Cat income per 30Hz frame:
 * - Tech Lv.1, Battle Lv.1, 0% Energy Drink = 15元/s (0.5/frame)
 * - Tech Lv.20+10, Battle Lv.1, 300% Energy Drink ≈ 190元/s; Battle Lv.8 ≈ 575元/s (with treasure multiplier)
 */
export function getWalletIncomePerFrame(battleLevel: number, efficiencyTechLevel = 1): number {
  const bLv = Math.max(1, Math.min(8, battleLevel));
  const tLv = Math.max(1, Math.min(30, efficiencyTechLevel));
  const basePerSec = 15 + (tLv <= 10 ? (tLv - 1) * 5 : 45 + (tLv - 10) * 2.5);
  const battleMult = 1 + (bLv - 1) * 0.29;
  return (basePerSec * battleMult) / 30;
}

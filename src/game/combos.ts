import type { BattleBonuses } from '../engine/battle/types';
import type { TreasureBonuses } from './progression';
import type { CatCombo } from './types';

export interface LineupRef {
  assetId: number;
  formIndex: number;
}

export interface TechLevels {
  efficiency: number; // 1..20 (Worker Cat income)
  wallet: number; // 1..20 (Wallet capacity)
  baseHp: number; // 1..20 (Cat Base HP)
  cannonPower: number; // 1..20 (Cannon damage)
  cannonCharge: number; // 1..20 (Cannon recharge)
  study: number; // 1..20 (XP bonus)
  accounting: number; // 1..20 (Enemy money drop bonus)
}

/**
 * In Battle Cats, Cat Combos activate only from the TOP ROW (first 5 lineup slots).
 * Each required cat must appear in slots 0..4 with formIndex >= minForm.
 */
export function matchActiveCombos(lineup: (LineupRef | null)[], allCombos: CatCombo[]): CatCombo[] {
  const topRow = lineup.slice(0, 5).filter((x): x is LineupRef => x !== null);
  const byAsset = new Map<number, number>();
  for (const slot of topRow) {
    const prev = byAsset.get(slot.assetId);
    if (prev === undefined || slot.formIndex > prev) {
      byAsset.set(slot.assetId, slot.formIndex);
    }
  }

  const active: CatCombo[] = [];
  for (const combo of allCombos) {
    let ok = true;
    for (const req of combo.requirements) {
      const haveForm = byAsset.get(req.assetId);
      if (haveForm === undefined || haveForm < req.minForm) {
        ok = false;
        break;
      }
    }
    if (ok) active.push(combo);
  }
  return active;
}

export interface AggregatedBonuses {
  battle: BattleBonuses;
  xpMult: number;
}

/**
 * Combine active Cat Combos, player Tech levels, and EoC treasure power into BattleEngine bonuses.
 */
export function aggregateBonuses(
  activeCombos: CatCombo[],
  tech: TechLevels,
  treasurePct = 0, // 0..100 fallback overall EoC treasure completion
  treasureSets?: TreasureBonuses | null,
  techPlus?: Partial<TechLevels> | null,
): AggregatedBonuses {
  // Effective tech level = XP level (1..20) + Normal Gacha Blue Orb +level (0..+10)
  const effLv = (k: keyof TechLevels) => Math.max(1, (tech[k] ?? 1) + (techPlus?.[k] ?? 0));
  const tEff = 1 + (effLv('efficiency') - 1) * 0.08;
  const tWallet = 1 + (effLv('wallet') - 1) * 0.1;
  const tBaseHp = 1 + (effLv('baseHp') - 1) * 0.2;
  const tCannonDmg = 1 + (effLv('cannonPower') - 1) * 0.15;
  const tCannonCharge = 1 + (effLv('cannonCharge') - 1) * 0.06;
  const tStudy = 1 + (effLv('study') - 1) * 0.05;
  const tAccounting = 1 + (effLv('accounting') - 1) * 0.05;

  // Prefer authentic 99 Treasure Set bonuses when loaded; fallback to smooth global treasurePct
  const treasAtkMult = treasureSets ? treasureSets.attackMult : 1 + (Math.max(0, Math.min(100, treasurePct)) / 100) * 0.5;
  const treasHpMult = treasureSets ? treasureSets.hpMult : 1 + (Math.max(0, Math.min(100, treasurePct)) / 100) * 0.5;
  const treasIncomeMult = treasureSets ? treasureSets.walletIncomeMult : 1;
  const treasWalletMult = treasureSets ? treasureSets.walletMaxMult : 1;
  const treasRechargeMult = treasureSets ? treasureSets.rechargeMult : 1;
  const treasXpMult = treasureSets ? treasureSets.xpMult : 1;
  const treasKillMoneyMult = treasureSets ? treasureSets.killMoneyMult : 1;
  const treasCannonDmgMult = treasureSets ? treasureSets.cannonDamageMult : 1;
  const treasCannonChargeMult = treasureSets ? treasureSets.cannonChargeMult : 1;

  let attackPct = 0;
  let hpPct = 0;
  let speedPct = 0;
  let cannonStartPct = 0;
  let startWalletLevel = 0;
  let startMoney = 0;
  let cannonDmgPct = 0;
  let cannonChargePct = 0;
  let walletIncomePct = 0;
  let walletMaxPct = 0;
  let baseHpPct = 0;
  let rechargePct = 0;
  let killMoneyPct = 0;
  let xpPct = 0;
  let costDiscountPct = 0;

  for (const c of activeCombos) {
    switch (c.effectId) {
      case 0:
        attackPct += c.value;
        break;
      case 1:
        hpPct += c.value;
        break;
      case 2:
        speedPct += c.value;
        break;
      case 3:
        cannonStartPct += c.value;
        break;
      case 4:
        startWalletLevel += c.value;
        break;
      case 5:
        startMoney += c.value;
        break;
      case 6:
        cannonDmgPct += c.value;
        break;
      case 7:
        cannonChargePct += c.value;
        break;
      case 8:
        walletIncomePct += c.value;
        break;
      case 9:
        walletMaxPct += c.value;
        break;
      case 10:
        baseHpPct += c.value;
        break;
      case 11:
        rechargePct += c.value;
        break;
      case 12:
        killMoneyPct += c.value;
        break;
      case 13:
        xpPct += c.value;
        break;
      case 27:
        costDiscountPct += c.value;
        break;
      default:
        break;
    }
  }

  return {
    battle: {
      attackMult: treasAtkMult * (1 + attackPct / 100),
      hpMult: treasHpMult * (1 + hpPct / 100),
      speedMult: 1 + speedPct / 100,
      startMoney,
      startWalletLevel,
      walletMaxMult: tWallet * treasWalletMult * (1 + walletMaxPct / 100),
      walletIncomeMult: tEff * treasIncomeMult * (1 + walletIncomePct / 100),
      baseHpMult: tBaseHp * (1 + baseHpPct / 100),
      cannonDamageMult: tCannonDmg * treasCannonDmgMult * (1 + cannonDmgPct / 100),
      cannonStartPct: Math.min(100, cannonStartPct),
      cannonChargeMult: tCannonCharge * treasCannonChargeMult * (1 + cannonChargePct / 100),
      rechargeMult: Math.max(0.35, treasRechargeMult * (1 - rechargePct / 150)),
      killMoneyMult: tAccounting * treasKillMoneyMult * (1 + killMoneyPct / 100),
      costMult: Math.max(0.5, 1 - costDiscountPct / 100),
    },
    xpMult: tStudy * treasXpMult * (1 + xpPct / 100),
  };
}

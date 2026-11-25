import type { BattleBonuses } from '../engine/battle/types';
import type { TreasureBonuses } from './progression';
import type { CatCombo } from './types';

export interface LineupRef {
  assetId: number;
  formIndex: number;
}

export interface TechLevels {
  cannonPower: number;  // 1..20 (+10) 貓咪砲攻擊力
  cannonRange: number;  // 1..10 (+0)  貓咪砲射程
  cannonCharge: number; // 1..20 (+10) 貓咪砲充電
  efficiency: number;   // 1..20 (+10) 工作狂貓工作效率
  wallet: number;       // 1..20 (+10) 工作狂貓錢包
  baseHp: number;       // 1..20 (+10) 貓咪城體力
  research: number;     // 1..20 (+10) 研究力
  accounting: number;   // 1..20 (+10) 會計能力
  study: number;        // 1..20 (+10) 學習力
  energy: number;       // 1..20 (+10) 統率力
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
 * Combine active Cat Combos, all 10 official PONOS Base Techs, and 99 Treasure Sets into BattleEngine bonuses.
 */
export function aggregateBonuses(
  activeCombos: CatCombo[],
  tech: TechLevels,
  treasurePct = 0, // 0..100 fallback overall treasure completion
  treasureSets?: TreasureBonuses | null,
  techPlus?: Partial<TechLevels> | null,
): AggregatedBonuses {
  // Effective tech level = XP level (1..20, or 1..10 for cannonRange) + Normal Gacha Blue Orb +level (0..+10)
  const effLv = (k: keyof TechLevels) => {
    const base = Math.max(1, tech[k] ?? 1);
    if (k === 'cannonRange') return Math.min(10, base);
    return Math.min(30, base + Math.max(0, techPlus?.[k] ?? 0));
  };

  const cpLv = effLv('cannonPower');
  const crLv = effLv('cannonRange');
  const ccLv = effLv('cannonCharge');
  const efLv = effLv('efficiency');
  const wlLv = effLv('wallet');
  const bhLv = effLv('baseHp');
  const rsLv = effLv('research');
  const acLv = effLv('accounting');
  const stLv = effLv('study');

  // Authentic PONOS Base Tech curves (verified against AbilityData.csv & real Android 13 capture)
  const techBaseHp = bhLv <= 10 ? 1000 * bhLv : 10000 + (bhLv - 10) * 2000;
  const techCannonDmg = 100 + (cpLv - 1) * 50;
  const techCannonRange = 700 + (crLv - 1) * 120;
  const techCannonChargeRed = ccLv <= 10 ? (ccLv - 1) * 50 : 450 + (ccLv - 10) * 25;
  const techResearchFrames = (rsLv - 1) * 6;
  const tStudy = 1 + (stLv - 1) * 0.05;
  const tAccounting = 1 + (acLv - 1) * 0.05;

  // Prefer authentic 99 Treasure Set bonuses when loaded; fallback to smooth global treasurePct
  const treasAtkMult = treasureSets ? treasureSets.attackMult : 1 + (Math.max(0, Math.min(100, treasurePct)) / 100) * 0.5;
  const treasHpMult = treasureSets ? treasureSets.hpMult : 1 + (Math.max(0, Math.min(100, treasurePct)) / 100) * 0.5;
  const treasIncomeMult = treasureSets ? treasureSets.walletIncomeMult : 1;
  const treasWalletFlat = treasureSets ? treasureSets.walletMaxFlat : 0;
  const treasRechargeSub = treasureSets ? treasureSets.rechargeSubtractFrames : 0;
  const treasXpMult = treasureSets ? treasureSets.xpMult : 1;
  const treasKillMoneyMult = treasureSets ? treasureSets.killMoneyMult : 1;
  const treasBaseHp = treasureSets ? treasureSets.baseHpBonus : 0;
  const treasCannonDmgFlat = treasureSets ? treasureSets.cannonDamageFlat : 0;
  const treasCannonChargeRed = treasureSets ? treasureSets.cannonChargeFramesReduce : 0;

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
  let strongUpPct = 0;
  let massiveUpPct = 0;
  let resistantUpPct = 0;
  let kbUpPct = 0;
  let slowUpPct = 0;
  let freezeUpPct = 0;
  let weakenUpPct = 0;
  let strengthenUpPct = 0;
  let witchKillerUpPct = 0;
  let evaKillerUpPct = 0;
  let critUpPct = 0;
  let villainSlayerUpPct = 0;
  let grantWaveImmunity = false;
  let grantSurgeImmunity = false;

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
      case 14:
        strongUpPct += c.value;
        break;
      case 15:
        massiveUpPct += c.value;
        break;
      case 16:
        resistantUpPct += c.value;
        break;
      case 17:
        kbUpPct += c.value;
        break;
      case 18:
        slowUpPct += c.value;
        break;
      case 19:
        freezeUpPct += c.value;
        break;
      case 20:
        weakenUpPct += c.value;
        break;
      case 21:
        strengthenUpPct += c.value;
        break;
      case 22:
        witchKillerUpPct += c.value;
        break;
      case 23:
        evaKillerUpPct += c.value;
        break;
      case 24:
        critUpPct += c.value;
        break;
      case 25:
        villainSlayerUpPct += c.value;
        break;
      case 26:
        if (c.value > 0) grantWaveImmunity = true;
        break;
      case 27:
        costDiscountPct += c.value;
        break;
      case 28:
        if (c.value > 0) grantSurgeImmunity = true;
        break;
      default:
        break;
    }
  }

  const cannonChargeFrames = Math.max(950, Math.round(1500 - techCannonChargeRed - treasCannonChargeRed));
  const rechargeSubtractFrames = techResearchFrames + treasRechargeSub + Math.round(rechargePct * 2.6);

  return {
    battle: {
      attackMult: treasAtkMult * (1 + attackPct / 100),
      hpMult: treasHpMult * (1 + hpPct / 100),
      speedMult: 1 + speedPct / 100,
      startMoney,
      startWalletLevel,
      walletMaxMult: 1 + walletMaxPct / 100,
      walletMaxFlat: treasWalletFlat,
      walletTechLevel: wlLv,
      efficiencyTechLevel: efLv,
      walletIncomeMult: treasIncomeMult * (1 + walletIncomePct / 100),
      baseHpMult: 1 + baseHpPct / 100,
      baseHpFlat: techBaseHp + treasBaseHp,
      cannonDamageMult: 1 + cannonDmgPct / 100,
      cannonDamageFlat: techCannonDmg + treasCannonDmgFlat,
      cannonRange: techCannonRange,
      cannonStartPct: Math.min(100, cannonStartPct),
      cannonChargeMult: 1 + cannonChargePct / 100,
      cannonChargeFrames,
      rechargeMult: 1,
      rechargeSubtractFrames,
      killMoneyMult: tAccounting * treasKillMoneyMult * (1 + killMoneyPct / 100),
      costMult: Math.max(0.5, 1 - costDiscountPct / 100),
      itfAlienMult: treasureSets?.itfAlienMult ?? 7,
      cotcStarAlienMult: treasureSets?.cotcStarAlienMult ?? 16,
      mysteryMaskMults: treasureSets?.mysteryMaskMults ?? [11, 11, 11],
      traitFruits: treasureSets?.traitFruits,
      strongUpPct,
      massiveUpPct,
      resistantUpPct,
      kbUpPct,
      slowUpPct,
      freezeUpPct,
      weakenUpPct,
      strengthenUpPct,
      witchKillerUpPct,
      evaKillerUpPct,
      critUpPct,
      villainSlayerUpPct,
      grantWaveImmunity,
      grantSurgeImmunity,
    },
    xpMult: tStudy * treasXpMult * (1 + xpPct / 100),
  };
}

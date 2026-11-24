import type { SaveData } from './saveStore';
import type { TreasureChapterDef, TreasureSetDef, Unit } from './types';

export interface FeatureUnlocks {
  gacha: boolean;
  sol: boolean;
  events: boolean;
  dojo: boolean;
  allstages: boolean;
  userrank: boolean;
  gamatoto: boolean;
  ototo: boolean;
  catfruit: boolean;
  tower: boolean;
  aku: boolean;
  missions: boolean;
  talents: boolean;
}

export interface ProgressionGoal {
  stepNumber: number;
  title: string;
  detail: string;
  rewardHint: string;
  actionLabel: string;
  targetScreen: 'map' | 'upgrade' | 'gacha' | 'treasures' | 'sol' | 'catfruit' | 'tower';
}

export interface TreasureBonuses {
  attackMult: number;
  hpMult: number;
  walletIncomeMult: number;
  walletMaxMult: number;
  rechargeMult: number;
  xpMult: number;
  baseHpBonus: number;
  killMoneyMult: number;
  cannonDamageMult: number;
  cannonChargeMult: number;
  maxEnergyBonus: number;
  activatedSets: number;
  totalSets: number;
}

export function getEoc1ClearedCount(save: SaveData): number {
  let c = 0;
  for (let i = 0; i < 48; i++) {
    if ((save.clearedStages[`eoc1-${String(i).padStart(2, '0')}`] ?? 0) > 0) c++;
  }
  return c;
}

/** Authentic Battle Cats feature unlock progression based on story milestones (all unlocked in Sandbox Mode). */
export function getFeatureUnlocks(save: SaveData): FeatureUnlocks {
  if (save.sandboxMode) {
    return {
      gacha: true,
      sol: true,
      events: true,
      dojo: true,
      allstages: true,
      userrank: true,
      gamatoto: true,
      ototo: true,
      catfruit: true,
      tower: true,
      aku: true,
      missions: true,
      talents: true,
    };
  }
  const eoc1 = getEoc1ClearedCount(save);
  const eoc1Done = (save.clearedStages['eoc1-47'] ?? 0) > 0;
  const eoc3Done = (save.clearedStages['stage50'] ?? 0) > 0;
  const itf3Done = (save.clearedStages['itf3-47'] ?? 0) > 0;

  return {
    gacha: eoc1 >= 5,
    sol: eoc1 >= 7,
    events: eoc1 >= 7,
    dojo: eoc1 >= 7,
    allstages: eoc1 >= 7,
    userrank: eoc1 >= 7,
    missions: eoc1 >= 1,
    gamatoto: eoc1 >= 10 || eoc1Done,
    ototo: eoc1 >= 10 || eoc1Done,
    catfruit: eoc3Done,
    tower: eoc3Done,
    aku: eoc3Done,
    talents: itf3Done,
  };
}

/** Returns the player's current step-by-step milestone guide for the Base top bar. */
export function getNextProgressionGoal(save: SaveData): ProgressionGoal {
  const eoc1 = getEoc1ClearedCount(save);
  const eoc1Done = (save.clearedStages['eoc1-47'] ?? 0) > 0;
  const eoc2Done = (save.clearedStages['stage49'] ?? 0) > 0;
  const eoc3Done = (save.clearedStages['stage50'] ?? 0) > 0;
  const itf3Done = (save.clearedStages['itf3-47'] ?? 0) > 0;
  const cotc3Done = (save.clearedStages['cotc3-47'] ?? 0) > 0;

  if (eoc1 < 1) {
    return {
      stepNumber: 1,
      title: '攻略世界篇 第1章・台灣（第1關）',
      detail: '出擊擊破首座敵城，踏出侵略世界第一步！',
      rewardHint: '通關自動解鎖「坦克貓 (牆貓)」+ 30 貓罐頭',
      actionLabel: '前往世界地圖',
      targetScreen: 'map',
    };
  }
  if (eoc1 < 3) {
    return {
      stepNumber: 2,
      title: '推進世界篇 第1章至第3關（泰國）',
      detail: '強化貓咪與工作狂貓效率，連破香港與泰國！',
      rewardHint: '通關自動解鎖「戰鬥貓」',
      actionLabel: '繼續侵略',
      targetScreen: 'map',
    };
  }
  if (eoc1 < 5) {
    return {
      stepNumber: 3,
      title: '推進世界篇 第1章至第5關（蒙古）',
      detail: '用坦克貓扛線、戰鬥貓輸出，推進至蒙古！',
      rewardHint: '解鎖「噁心貓」＋ 開放「貓咪轉蛋機」＋ EX 商店忍者貓',
      actionLabel: '前往世界地圖',
      targetScreen: 'map',
    };
  }
  if (eoc1 < 7) {
    return {
      stepNumber: 4,
      title: '攻克世界篇 第1章・日本（第7關）',
      detail: '集滿前 7 關可啟動「提神飲料」寶物組，產錢速度大漲！',
      rewardHint: '開放「傳奇關卡 / 活動 / 道場 / 使用者等級 / 全關卡」',
      actionLabel: '挑戰日本',
      targetScreen: 'map',
    };
  }
  if (eoc1 < 10) {
    return {
      stepNumber: 5,
      title: '推進至世界篇 第1章第10關',
      detail: '在商店用 XP 購買「牛貓」提升推線速度，並升級科技！',
      rewardHint: '開放「加碼多多探險隊」與「貓咪開發隊」',
      actionLabel: '購買/強化貓咪',
      targetScreen: 'upgrade',
    };
  }
  if (!eoc1Done) {
    return {
      stepNumber: 6,
      title: `制霸世界篇 第1章月球（目前 ${eoc1}/48 關）`,
      detail: '依序解鎖鳥貓/魚貓/蜥蜴貓/巨神貓並刷金寶，迎戰月球大臉君！',
      rewardHint: '開放基本貓 Lv.20、二階形態、世界2 與未來1！',
      actionLabel: '前往世界地圖',
      targetScreen: 'map',
    };
  }
  if (!eoc2Done) {
    return {
      stepNumber: 7,
      title: '制霸世界篇 第2章月球（黑暗帝王）',
      detail: '強化貓咪至 Lv.20 進化二階，集齊「傳說的貓咪神劍/貓之盾」金寶！',
      rewardHint: '通關自動解鎖強力後排「女武神貓」＋ 開放世界3',
      actionLabel: '查看寶物圖鑑',
      targetScreen: 'treasures',
    };
  }
  if (!eoc3Done) {
    return {
      stepNumber: 8,
      title: '決戰世界篇 第3章月球（噴噴老師）',
      detail: '刷滿世界 1-3 章關鍵金寶，用女武神與多隻肉盾迎戰噴噴老師！',
      rewardHint: '解鎖傳奇核彈「狂亂姆特貓」＋ 開放貓薄荷、12座高塔與魔界篇',
      actionLabel: '前往世界地圖',
      targetScreen: 'map',
    };
  }
  if (!itf3Done) {
    return {
      stepNumber: 9,
      title: '制霸未來篇 第1～3章（集滿抗異星水晶）',
      detail: '刷滿未來篇藍/紅水晶寶物削弱異星戰士，挑戰月球覺醒姆特！',
      rewardHint: '解鎖「本能 (NP)」系統，開始深度三階/本能養成',
      actionLabel: '查看寶物圖鑑',
      targetScreen: 'treasures',
    };
  }
  if (!cotc3Done) {
    return {
      stepNumber: 10,
      title: '進軍宇宙篇、傳奇關卡與 12 座官方高塔',
      detail: '用貓薄荷進化三階、農貓眼石突破 Lv.40～50，挑戰宇宙篇與風雲塔！',
      rewardHint: '解鎖塔神、傳奇 Boss 貓與 6,429 關全圖鑑制霸',
      actionLabel: '挑戰貓咪高塔',
      targetScreen: 'tower',
    };
  }
  return {
    stepNumber: 11,
    title: '終局制霸：真傳奇 / 零傳奇 / 四階終極進化',
    detail: '收集暗黑貓眼石衝刺 Lv.60 四階超本能，全破 TW 15.7.0 6,429 關！',
    rewardHint: '全遊戲系統已解鎖，自由挑戰任意關卡',
    actionLabel: '前往傳奇關卡',
    targetScreen: 'sol',
  };
}

/** Authentic Battle Cats User Rank + EoC1 Moon level cap progression. */
export function getAuthenticCatLevelCap(save: SaveData, unit: Unit, userRank: number): number {
  if (save.sandboxMode) return unit.rarity === 'uber_rare' ? 60 : 50;
  const eoc1Done = (save.clearedStages['eoc1-47'] ?? 0) > 0;
  if (!eoc1Done) {
    return 10;
  }
  if (unit.rarity === 'normal') {
    return 20;
  }
  let baseCap = 20;
  if (unit.rarity === 'special') {
    if (userRank >= 1600) baseCap = 30;
    else if (userRank >= 900) baseCap = 25;
  } else if (unit.rarity === 'rare') {
    if (userRank >= 1200) baseCap = 30;
    else if (userRank >= 900) baseCap = 25;
  } else if (unit.rarity === 'super_rare') {
    if (userRank >= 1300) baseCap = 30;
    else if (userRank >= 1000) baseCap = 25;
  } else {
    // uber_rare / legend_rare
    if (userRank >= 1400) baseCap = 30;
    else if (userRank >= 1100) baseCap = 25;
  }
  const eyeCap = save.catLevelCaps[unit.assetId] ?? baseCap;
  return Math.max(baseCap, eyeCap);
}

/** Returns a short hint explaining how to raise a unit's current level cap. */
export function getNextLevelCapHint(save: SaveData, unit: Unit, userRank: number): string | null {
  if (save.sandboxMode) return null;
  const eoc1Done = (save.clearedStages['eoc1-47'] ?? 0) > 0;
  if (!eoc1Done) return '通關世界篇第1章月球開放 Lv.20';
  if (unit.rarity === 'normal') return '基本貓上限 Lv.20（普通轉蛋抽 +值 最高 20+90）';
  const curCap = getAuthenticCatLevelCap(save, unit, userRank);
  if (curCap < 25) {
    const need = unit.rarity === 'uber_rare' || unit.rarity === 'legend_rare' ? 1100 : unit.rarity === 'super_rare' ? 1000 : 900;
    return `使用者等級達 ${need} 開放 Lv.25`;
  }
  if (curCap < 30) {
    const need =
      unit.rarity === 'special'
        ? 1600
        : unit.rarity === 'rare'
          ? 1200
          : unit.rarity === 'super_rare'
            ? 1300
            : 1400;
    return `使用者等級達 ${need} 開放 Lv.30`;
  }
  if (curCap < 50) return '使用貓眼石可突破至 Lv.50';
  if (unit.rarity === 'uber_rare' && curCap < 60) return '使用暗黑貓眼石可突破至 Lv.60（四階）';
  return null;
}

/** Compute activation percentage (0..100) of one official Treasure Set (1:1 PONOS rule: all stages >= Bronze). */
export function getTreasureSetStatus(
  save: SaveData,
  set: TreasureSetDef,
): { collected: number; total: number; points: number; maxPoints: number; activePct: number; isActivated: boolean } {
  const total = set.stages.length;
  let collected = 0;
  let points = 0;
  for (const st of set.stages) {
    const g = save.treasures[st.stageCode] ?? 0;
    if (g > 0) collected++;
    points += g;
  }
  const maxPoints = Math.max(1, total * 3);
  const isActivated = total > 0 && collected >= total;
  const activePct = isActivated ? Math.round((points / maxPoints) * 100) : 0;
  return { collected, total, points, maxPoints, activePct, isActivated };
}

/** Aggregate authentic stat, economy, XP, and Max Energy bonuses from all 99 official Treasure Sets. */
export function computeTreasureSetBonuses(
  save: SaveData,
  chapters: TreasureChapterDef[] | null | undefined,
): TreasureBonuses {
  let attackBonus = 0;
  let hpBonus = 0;
  let incomeBonus = 0;
  let walletBonus = 0;
  let rechargeRed = 0;
  let xpBonus = 0;
  let baseHpBonus = 0;
  let killMoneyBonus = 0;
  let cannonPowerBonus = 0;
  let cannonChargeBonus = 0;
  let maxEnergyBonus = 0;
  let activatedSets = 0;
  let totalSets = 0;

  if (chapters && chapters.length > 0) {
    for (const ch of chapters) {
      for (const set of ch.sets) {
        totalSets++;
        const st = getTreasureSetStatus(save, set);
        if (!st.isActivated) continue;
        activatedSets++;
        const f = st.activePct / 100;
        switch (set.effectType) {
          case 0:
            baseHpBonus += Math.round((set.effectValue || 7000) * f);
            break;
          case 1:
          case 17:
            cannonChargeBonus += 0.25 * f;
            break;
          case 2:
            cannonPowerBonus += 0.35 * f;
            break;
          case 3:
            incomeBonus += 0.35 * f;
            break;
          case 4:
            walletBonus += 0.35 * f;
            break;
          case 5:
            killMoneyBonus += 0.35 * f;
            break;
          case 6:
            xpBonus += ((set.effectValue || 50) / 100) * f;
            break;
          case 8:
            maxEnergyBonus += Math.round((set.effectValue || 30) * f);
            break;
          case 9:
            hpBonus += ((set.effectValue || 50) / 100) * f;
            break;
          case 10:
            attackBonus += ((set.effectValue || 50) / 100) * f;
            break;
          case 11:
            rechargeRed += 0.12 * f;
            break;
          default:
            break;
        }
      }
    }
  }

  return {
    attackMult: 1 + attackBonus,
    hpMult: 1 + hpBonus,
    walletIncomeMult: 1 + incomeBonus,
    walletMaxMult: 1 + walletBonus,
    rechargeMult: Math.max(0.55, 1 - rechargeRed),
    xpMult: 1 + xpBonus,
    baseHpBonus,
    killMoneyMult: 1 + killMoneyBonus,
    cannonDamageMult: 1 + cannonPowerBonus,
    cannonChargeMult: 1 + cannonChargeBonus,
    maxEnergyBonus,
    activatedSets,
    totalSets,
  };
}

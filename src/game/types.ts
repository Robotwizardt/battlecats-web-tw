export interface AttackSpec {
  damage: number;
  foreswing: number;
  useAbility: boolean;
  longDistance: boolean;
  lds: number;
  ldr: number;
}

export interface OrbCombatEffects {
  atkUpByTrait?: Record<string, number>;
  defUpByTrait?: Record<string, number>;
  strongAtkByTrait?: Record<string, number>;
  strongDefByTrait?: Record<string, number>;
  massiveByTrait?: Record<string, number>;
  resistantByTrait?: Record<string, number>;
  costDownPct?: number;
  cashBackPct?: number;
  cooldownDownPct?: number;
  speedUp?: number; // % movement speed increase (content=11)
  waveResistPct?: number;
  surgeResistPct?: number;
  deathSurgeProb?: number;
  // Remaining 14 official PONOS 15.7.0 orb contents (6..10, 15..17, 20..25)
  kbResistPct?: number;          // content=6
  freezeResistPct?: number;      // content=7
  slowResistPct?: number;        // content=8
  weakenResistPct?: number;      // content=9
  lowHpAtkBonusPct?: number;     // content=10 (e.g. +5%..+60% when HP <= threshold)
  lowHpThresholdPct?: number;    // content=10 (e.g. 95%..70%)
  curseResistPct?: number;       // content=15
  toxicResistPct?: number;       // content=16
  shieldBreakUpPct?: number;     // content=17 (+% dmg vs barrier/shield & breaker bonus)
  warpResistPct?: number;        // content=20
  explosionResistPct?: number;   // content=21
  killMoneyUpPct?: number;       // content=22 (+% enemy kill bounty)
  surviveProb?: number;          // content=23 (lethal strike survive chance %)
  critUpPct?: number;            // content=24 (relative +% crit chance boost)
  savageUpPct?: number;          // content=25 (relative +% savage blow chance boost)
}

export interface CombatAbilities {
  strong?: boolean;
  resistant?: boolean;
  massiveDamage?: boolean;
  insaneDamage?: boolean;
  insanelyTough?: boolean;
  attacksOnly?: boolean;
  extraMoney?: boolean;
  baseDestroyer?: boolean;
  metal?: boolean;
  zombieKiller?: boolean;
  waveBlocker?: boolean;
  waveImmunity?: boolean;
  knockbackImmunity?: boolean;
  freezeImmunity?: boolean;
  slowImmunity?: boolean;
  weakenImmunity?: boolean;
  curseImmunity?: boolean;
  surgeImmunity?: boolean;
  warpBlocker?: boolean;
  counterSurge?: boolean;
  toxicImmunity?: boolean;
  colossusSlayer?: boolean;
  behemothSlayer?: boolean;
  sageSlayer?: boolean;
  villainSlayer?: boolean;
  witchKiller?: boolean;
  evaKiller?: boolean;
  soulstrike?: boolean;
  conjure?: number;
  metalKiller?: number;
  explosion?: { prob: number; offset: number; range: number };
  explosionImmunity?: boolean;
  deathSurge?: { prob: number; start: number; range: number; level: number };
  behemothDodge?: { prob: number; duration: number };
  toxic?: { prob: number; hpPercent: number };
  knockback?: { prob: number };
  freeze?: { prob: number; duration: number };
  slow?: { prob: number; duration: number };
  weaken?: { prob: number; duration: number; multiplier: number };
  crit?: { prob: number };
  wave?: { prob: number; level: number; isMini: boolean };
  surge?: { prob: number; level: number; start: number; range: number; isMini?: boolean };
  strengthen?: { hpPercent: number; multiplier: number };
  survive?: { prob: number };
  barrierBreaker?: { prob: number };
  shieldPierce?: { prob: number };
  savageBlow?: { prob: number; multiplier: number };
  dodge?: { prob: number; duration: number };
  warp?: { prob: number; duration: number; minDist?: number; maxDist?: number };
  curse?: { prob: number; duration: number };
  burrow?: { count: number; distance: number };
  revive?: { count: number; time: number; hpPercent: number };
  barrier?: { hp: number };
  shield?: { hp: number; regenPercent: number };
  weakenResist?: number;
  freezeResist?: number;
  slowResist?: number;
  kbResist?: number;
  waveResist?: number;
  curseResist?: number;
  toxicResist?: number;
  surgeResist?: number;
  explosionResist?: number;
  orbEffects?: OrbCombatEffects;
}

export interface UnitForm {
  name: string;
  description: string;
  icon: string | null;
  /** True when this form has a PONOS udi* ( Ultra / 4th form ) sprite set. */
  hasUdi?: boolean;
  hp: number | null;
  damage: number | null;
  range: number | null;
  cost: number | null;
  speed: number | null;
  kbs: number | null;
  width: number | null;
  collisionStart: number | null;
  areaAttack: boolean;
  cooldownFrames: number | null;
  cooldownSeconds: number | null;
  attackInterval: number | null;
  foreswing: number | null;
  attacks: AttackSpec[];
  targets: string[];
  abilities: string[];
  combatAbilities: CombatAbilities;
}

export interface Unit {
  id: number;
  assetId: number;
  name: string;
  rarity: string;
  rarityLabel: string;
  icon: string | null;
  jpOnly?: boolean;
  unlockStage?: number;
  buyPrice?: number;
  unlockType?: number;
  upgradeCosts: number[];
  levelCurve: number[];
  trueFormEvolve?: TrueFormEvolveReq | null;
  ultraFormEvolve?: TrueFormEvolveReq | null;
  forms: UnitForm[];
}

export interface Enemy {
  id: number;
  tUnitRow: number;
  name: string;
  hp: number | null;
  damage: number | null;
  range: number | null;
  speed: number | null;
  kbs: number | null;
  width: number | null;
  collisionStart: number | null;
  money: number | null;
  areaAttack: boolean;
  foreswing: number | null;
  attackInterval: number | null;
  attacks: AttackSpec[];
  description?: string;
  traits: string[];
  combatAbilities: CombatAbilities;
}

export interface StageWave {
  enemyId: number;
  tUnitRow: number;
  count: number;
  startFrame: number;
  minRespawn: number;
  maxRespawn: number;
  baseHpPercent: number;
  zMin: number;
  zMax: number;
  bossType: number;
  magnification: number;
  atkMagnification?: number;
  killCount?: number;
}

export interface CharaGroupDef {
  id: number;
  textId: string;
  name: string;
  groupType: number;
  assetIds: number[];
}

export interface StageRestriction {
  rarityMask: number;
  maxDeploy: number;
  onlyRow1: boolean;
  minCost: number;
  maxCost: number;
  groupId?: number;
}

export interface StageDef {
  id: number;
  code: string;
  name: string;
  twIndex?: number;
  mapPos?: { x: number; y: number; w: number; h: number };
  energy: number;
  width: number;
  baseHp: number;
  minSpawnInterval: number;
  maxSpawnInterval: number;
  bgId: number;
  maxEnemies: number;
  castleId: number;
  bgmId: number;
  bossBgmHpPercent: number;
  bossBgmId: number;
  noContinues?: boolean;
  waves: StageWave[];
  restriction?: StageRestriction;
  dropUnitAssetId?: number;
  dropChance?: number;
  dropItemId?: number;
  dropItemCount?: number;
  bonusXp?: number;
  timedRewards?: TimedScoreRewardDef[];
}

export interface TimedScoreRewardDef {
  score: number;
  itemId: number;
  count: number;
  label: string;
}

export interface AtlasCut {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  label: string;
}

export interface Atlas {
  name: string;
  image: string;
  width: number;
  height: number;
  cuts: AtlasCut[];
}

export interface AssetCoverage {
  unitsWithIcon: number;
  totalUnits: number;
  basicCatsReady: number;
  basicCatsTotal: number;
  ch1EnemiesReady: number;
  ch1EnemiesTotal: number;
  coreBgsReady: number;
  coreBgsTotal: number;
  animBundlesExported?: number;
}

export interface Summary {
  version: string;
  region: string;
  generatedAt: string;
  counts: {
    units: number;
    forms: number;
    enemies: number;
    combos: number;
    dataFiles: number;
    atlases: number;
    stagesEoc1?: number;
    animBundles?: number;
  };
  coverage?: AssetCoverage;
  rarities: Record<string, { label: string; count: number }>;
}

export interface ComboRequirement {
  assetId: number;
  minForm: number;
}

export interface CatCombo {
  id: number;
  name: string;
  requirements: ComboRequirement[];
  effectId: number;
  effectName: string;
  levelId: number;
  levelLabel: string;
  value: number;
}

export interface GachaPoolDef {
  id: string;
  name: string;
  subtitle: string;
  currency: 'normalTicket' | 'catfood' | 'platinumTicket';
  ticketType?: 'normalTicket' | 'rareTicket' | 'platinumTicket' | null;
  singleCost: number;
  multiCost: number;
  multiCount: number;
  guaranteedUber?: boolean;
  rates: Record<string, number>;
  pools: Record<string, number[]>;
  banner?: string | null;
  series?: string;
  featuredAssetIds?: number[];
  isFestival?: boolean;
}

export interface TrueFormMaterial {
  itemId: number;
  count: number;
}

export interface TrueFormEvolveReq {
  reqLevel: number;
  xp: number;
  materials: TrueFormMaterial[];
}

export interface GameItemDef {
  id: number;
  name: string;
  description: string;
  category: 'battle' | 'seed' | 'catfruit' | 'catseye' | 'material' | 'leadership' | 'catamin';
  icon: string | null;
}

export interface TalentDef {
  slotIndex: number;
  abilityId: number;
  maxLv: number;
  min1: number;
  max1: number;
  min2: number;
  max2: number;
  min3: number;
  max3: number;
  min4: number;
  max4: number;
  textId: number;
  description: string;
  npCosts: number[];
  isUltra: boolean;
}

export interface CatfruitStageDef extends StageDef {
  difficulty: string;
  color: string;
  seedItemId: number;
  fruitItemId: number;
  epicItemId: number;
  fruitChance: number;
  epicChance: number;
}

export interface UserRankRewardDef {
  rank: number;
  rewardId: number;
  amount: number;
  message: string;
}

export interface CannonLevelRecipe {
  level: number;
  materials: TrueFormMaterial[];
}

export interface CannonDef {
  id: number;
  name: string;
  shortDesc: string;
  description: string;
  color: string;
  icon: string | null;
  maxLevel: number;
  levels: CannonLevelRecipe[];
  foundationName?: string;
  foundationShortDesc?: string;
  foundationDesc?: string;
  foundationTrait?: string | null;
  foundationMaxLevel?: number;
  foundationLevels?: CannonLevelRecipe[];
  styleName?: string;
  styleShortDesc?: string;
  styleDesc?: string;
  styleEffect?: 'slow' | 'wave' | 'freeze' | 'surge' | 'weaken' | 'toxic' | 'curse' | null;
  styleMaxLevel?: number;
  styleLevels?: CannonLevelRecipe[];
}

export interface BattleItemsLoadout {
  speedUp: boolean;
  treasureRadar: boolean;
  richCat: boolean;
  catCpu: boolean;
  catJobs: boolean;
  sniperCat: boolean;
}

export interface SolSubChapterDef {
  id: number;
  code: string;
  name: string;
  maxCrowns: number;
  crownMults: number[];
  fourStarRestriction: StageRestriction;
  stages: StageDef[];
}

export interface GamatotoAreaDef {
  id: number;
  name: string;
  unlockLevel: number;
  gamatotoXp: number;
  xpMin: number;
  xpMax: number;
  dropItemIds: number[];
  banner?: string | null;
}

export interface GamatotoData {
  areas: GamatotoAreaDef[];
  levelXp: number[];
  logPrefixes: string[];
  logActions: string[];
}

export interface GamatotoState {
  level: number;
  xp: number;
  helpers: number;
  activeAreaId: number | null;
  durationHours: 1 | 3 | 6;
  startedAt: number | null;
  endsAt: number | null;
}

export type CatGodMiracleId = 'money' | 'heal' | 'wrath' | 'babyBoom';

export interface EventStageDef extends StageDef {
  category: 'crazed' | 'manic' | 'xp' | 'behemoth';
  stageSubtitle: string;
  difficulty: string;
  color: string;
  bonusXp: number;
  unlockUnitAssetId?: number;
  unlockTrueFormAssetId?: number;
  dropItemPool?: number[];
  rareDropItemPool?: number[];
}

export interface TowerRewardSpec {
  label: string;
  xp?: number;
  catfood?: number;
  rareTickets?: number;
  leadership?: number;
  itemId?: number;
  itemCount?: number;
  unlockUnitAssetId?: number;
  unlockTrueFormAssetId?: number;
}

export interface TowerFloorDef extends StageDef {
  floor: number;
  tower: string;
  reward: TowerRewardSpec;
}

export interface TowerDef {
  id: number;
  key: string;
  mapId: number;
  name: string;
  color: string;
  unlockHint: string;
  floors: TowerFloorDef[];
}

export interface TowerStagesData {
  heavenly: TowerFloorDef[];
  infernal: TowerFloorDef[];
  towers?: TowerDef[];
}

export interface DojoStageDef extends StageDef {
  description: string;
  timeLimitSeconds: number;
  color: string;
}

export interface ArchiveStageDef extends StageDef {
  mapName: string;
  category: string;
  outbreakChapter?: number;
  cityStageId?: number;
}

/** A BCU-style custom stage stored by the admin console and published to the game. */
export interface CustomStageRecord {
  id: number;
  code: string;
  name: string;
  mapName: string;
  description: string;
  difficulty: string;
  published: boolean;
  sortOrder: number;
  stage: StageDef;
  createdAt: number;
  updatedAt: number;
}

export interface StagePackMap {
  mapId: number;
  mapCode: string;
  mapName: string;
  category: string;
  stages: ArchiveStageDef[];
}

export interface StageCatalogStageEntry {
  id: number;
  code: string;
  name: string;
  energy: number;
  baseHp: number;
  dropUnitAssetId?: number;
  dropChance?: number;
  dropItemId?: number;
  hasRestriction?: boolean;
  outbreakChapter?: number;
  cityStageId?: number;
}

export interface StageCatalogMap {
  pack: string;
  category: string;
  mapId: number;
  mapCode: string;
  mapName: string;
  stageCount: number;
  dropUnitCount: number;
  stages: StageCatalogStageEntry[];
}

export interface StageCatalogData {
  summary: {
    totalAllStages: number;
    packStages: number;
    packMaps: number;
    dropUnitStages: number;
    mainlineStages: number;
    solStages: number;
    ulStages: number;
    zlStages: number;
    akuStages: number;
    towerStages: number;
    dojoStages: number;
  };
  categories: { id: string; label: string; countMaps: number; countStages: number }[];
  maps: StageCatalogMap[];
}

export interface TreasureSetStageRef {
  stageId: number;
  stageCode: string;
  stageName: string;
}

export interface TreasureSetDef {
  id: number;
  chapterIdx: number;
  name: string;
  description: string;
  effectType: number;
  effectValue: number;
  stages: TreasureSetStageRef[];
}

export interface TreasureChapterDef {
  chapterIdx: number;
  chapter: number;
  saga: 'eoc' | 'itf' | 'cotc';
  name: string;
  sets: TreasureSetDef[];
}

// ---------------------------------------------------------------------------
// Milestone C additions
// ---------------------------------------------------------------------------

export interface ShopItemDef {
  shopId: number;
  itemId: number;
  name: string;
  description: string;
  category: 'battle' | 'xp' | 'catamin';
  bundleCount: number;
  priceCatfood: number;
  xpAmount?: number;
  icon: string | null;
}

export interface CastleMixRecipeDef {
  resultItemId: number;
  resultName: string;
  resultCount: number;
  sourceItemId: number;
  sourceName: string;
  sourceCount: number;
}

export interface MedalDef {
  id: number;
  name: string;
  description: string;
  grade: number;
  line: number;
  icon: string;
  unknownIcon: string;
  mapIds?: number[];
  treasureGrade?: number;
  category:
    | 'eoc'
    | 'itf'
    | 'cotc'
    | 'outbreak'
    | 'sol'
    | 'ul'
    | 'zl'
    | 'tower'
    | 'event'
    | 'special';
}

export interface OfficialMissionDef {
  id: number;
  title: string;
  description: string;
  category: 'main' | 'monthly' | 'special' | 'weekly';
  conditionsType: number;
  progressTarget: number;
  conditionValues: number[];
  rewardItemId: number;
  rewardCount: number;
  priority: number;
  rewardCategory?: number;
  rewardLabel?: string;
}

export interface TalentOrbGradeDef {
  gradeId: number;
  label: 'D' | 'C' | 'B' | 'A' | 'S';
  mergeCount: number;
  sellNp: number;
  removeNp: number;
}

export interface TalentOrbDef {
  id: number;
  gradeId: number;
  gradeLabel: 'D' | 'C' | 'B' | 'A' | 'S';
  content: number;
  contentName: string;
  attribute?: string | number | null;
  traitName?: string | null;
  values: number[];
  name: string;
  description: string;
}

export interface TalentOrbsData {
  grades: TalentOrbGradeDef[];
  orbs: TalentOrbDef[];
  slotsByAsset: Record<string, number>;
}

// ---------------------------------------------------------------------------
// Milestone D additions
// ---------------------------------------------------------------------------

/** One sprite part of an authentic CotC (宇宙篇) chapter map, cut out of a shared atlas. */
export interface CotcMapPartDef {
  atlas: string;
  atlasW: number;
  atlasH: number;
  cutX: number;
  cutY: number;
  cutW: number;
  cutH: number;
  x: number;
  y: number;
  pivotX: number;
  pivotY: number;
  scaleX: number;
  scaleY: number;
  rotationDeg: number;
  z: number;
}

/** Authentic CotC chapter map built from atlas cuts + stage pin positions. */
export interface CotcMapData {
  canvas: { width: number; height: number };
  width?: number;
  height?: number;
  rootPivot: { x: number; y: number };
  parts: CotcMapPartDef[];
  stagePins: { x: number; y: number }[];
}

// ---------------------------------------------------------------------------
// Milestone E additions
// ---------------------------------------------------------------------------

/** One atlas-cut map tile of the authentic EoC / ItF world map. */
export interface WorldMapTileDef {
  atlas: string;
  atlasW: number;
  atlasH: number;
  cutX: number;
  cutY: number;
  cutW: number;
  cutH: number;
  x: number;
  y: number;
}

/** A complete world-map variant built from tiled atlas cuts. */
export interface WorldMapVariantDef {
  canvas: { width: number; height: number };
  oceanColor: string;
  tiles: WorldMapTileDef[];
}

/** Authentic EoC / ItF world-map backgrounds. */
export interface WorldMapData {
  eoc: WorldMapVariantDef;
  itf: WorldMapVariantDef;
}

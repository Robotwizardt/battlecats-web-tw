import type { AttackSpec, BattleItemsLoadout, CombatAbilities, Enemy, StageDef, Unit } from '../../game/types';

export type Side = 'cat' | 'enemy';
export type OtotoStyleEffect = 'slow' | 'wave' | 'freeze' | 'surge' | 'weaken' | 'toxic' | 'curse';
export type EntityState = 'walk' | 'idle' | 'attack' | 'kb' | 'burrow' | 'reviving' | 'warped' | 'dead';
export type BattleOutcome = 'playing' | 'victory' | 'defeat';

export type BattleAudioEvent =
  | 'spawn'
  | 'hit'
  | 'crit'
  | 'wave'
  | 'cannon'
  | 'baseHit'
  | 'wallet'
  | 'boss'
  | 'victory'
  | 'defeat';

export interface BgGradient {
  id: number;
  imageId?: number;
  skyTop: [number, number, number];
  skyBottom: [number, number, number];
  groundTop: [number, number, number];
  groundBottom: [number, number, number];
}

export interface EoCChapterData {
  chapter: number; // 1..3 EoC, 4..6 ItF
  saga?: 'eoc' | 'itf';
  sagaChapter?: number;
  name: string;
  mapImage?: string;
  costMult: number;
  enemyMult: number;
  stages: StageDef[];
}

export interface LineupSlotConfig {
  unit: Unit;
  formIndex: number;
  level: number;
}

export interface LineupSlotState {
  slotIndex: number;
  unitId: number;
  assetId: number;
  formIndex: number;
  formLetter: string;
  name: string;
  icon: string | null;
  animKey: string;
  level: number;
  cost: number;
  cooldownMax: number;
  cooldownLeft: number;
  conjureSpiritId?: number;
  conjureReady?: boolean;
}

export interface BattleEntity {
  uid: number;
  side: Side;
  entityId: number;
  assetId: number;
  formIndex: number;
  animKey: string;
  name: string;
  x: number;
  dir: -1 | 1;
  zLayer: number;
  hp: number;
  maxHp: number;
  kbs: number;
  kbRemaining: number;
  speed: number;
  range: number;
  width: number;
  areaAttack: boolean;
  attacks: AttackSpec[];
  attackInterval: number;
  attackAnimDuration: number;
  moneyDrop: number;
  traits: string[];
  targets: string[];
  abilities: CombatAbilities;

  state: EntityState;
  animId: '00' | '01' | '02' | '03' | '04' | '05';
  animFrame: number;
  attackElapsed: number;
  attackHitsDone: boolean[];
  attackCooldown: number;

  kbTimer: number;
  kbDuration: number;
  kbSpeed: number;
  kbJumpY: number;

  deadTimer: number;
  hitFlashTimer: number;

  // Status effect timers (in 30Hz frames)
  freezeTimer: number;
  slowTimer: number;
  weakenTimer: number;
  weakenMultiplier: number;
  curseTimer: number;
  strengthenActive: boolean;
  survivedUsed: boolean;

  // Advanced BCU mechanics: Zombie, Barrier, Aku Shield, Warp, Dodge, Boss Base Guard, Conjure
  burrowsLeft: number;
  burrowTimer: number;
  burrowTargetX: number;
  revivesLeft: number;
  reviveTimer: number;
  barrierHp: number;
  shieldHp: number;
  shieldMaxHp: number;
  shieldRegenPct: number;
  warpTimer: number;
  warpTargetX: number;
  dodgeTimer: number;
  bossBaseGuard?: boolean;
  slotIndex?: number;
  conjureUsed?: boolean;
  isSpirit?: boolean;
  deployCost?: number;
}

export interface WaveProjectile {
  id: number;
  side: Side;
  dir: -1 | 1;
  originX: number;
  currentLevel: number;
  maxLevel: number;
  stepTimer: number;
  damage: number;
  isMini: boolean;
  attackerAbilities: CombatAbilities;
  attackerTargets: string[];
  attackerTraits?: string[];
  attackerCursed: boolean;
  attackerStrengthened?: boolean;
  attackerWeakenMult?: number | null;
  hitUids: Set<number>;
  blocked: boolean;
}

export interface SurgeField {
  id: number;
  side: Side;
  x: number;
  remainingFrames: number;
  tickTimer: number;
  damage: number;
  isMini?: boolean;
  attackerAbilities: CombatAbilities;
  attackerTargets: string[];
  attackerTraits?: string[];
  attackerCursed: boolean;
  attackerStrengthened?: boolean;
  attackerWeakenMult?: number | null;
  counteredUids: Set<number>;
}

export interface ExplosionField {
  id: number;
  side: Side;
  centerX: number;
  stage: number; // 0 = center (100%), 1 = inner ring (70%), 2 = outer ring (40%)
  stageTimer: number;
  damage: number;
  attackerAbilities: CombatAbilities;
  attackerTargets: string[];
  attackerTraits?: string[];
  attackerCursed: boolean;
  attackerStrengthened?: boolean;
  attackerWeakenMult?: number | null;
  hitUids: Set<number>;
}

export interface HitEffect {
  id: number;
  x: number;
  yOffset: number;
  life: number;
  maxLife: number;
  kind:
    | 'hit'
    | 'crit'
    | 'savage'
    | 'base'
    | 'boss'
    | 'waveBlock'
    | 'survive'
    | 'zombieKill'
    | 'barrierBlock'
    | 'barrierBreak'
    | 'shieldHit'
    | 'shieldBreak'
    | 'warp'
    | 'dodge'
    | 'sniper'
    | 'ironWall'
    | 'god'
    | 'toxic'
    | 'explosion'
    | 'conjure'
    | 'metalKiller';
  damage?: number;
}

export interface CannonBeamState {
  active: boolean;
  x: number;
  elapsed: number;
  duration: number;
  cannonType: number;
  targetX?: number;
  hitUids: Set<number>;
}

export interface WaveTracker {
  waveIndex: number;
  spawnedCount: number;
  nextSpawnFrame: number;
  triggered: boolean;
}

export interface TraitFruitBonuses {
  red: number;
  black: number;
  floating: number;
  angel: number;
  metal: number;
  zombie: number;
  alien: number;
}

export interface BattleBonuses {
  attackMult?: number;
  hpMult?: number;
  speedMult?: number;
  startMoney?: number;
  startWalletLevel?: number;
  walletMaxMult?: number;
  walletMaxFlat?: number;
  walletTechLevel?: number;
  efficiencyTechLevel?: number;
  walletIncomeMult?: number;
  baseHpMult?: number;
  baseHpFlat?: number;
  cannonDamageMult?: number;
  cannonDamageFlat?: number;
  cannonRange?: number;
  cannonStartPct?: number;
  cannonChargeMult?: number;
  cannonChargeFrames?: number;
  rechargeMult?: number;
  rechargeSubtractFrames?: number;
  killMoneyMult?: number;
  costMult?: number;
  itfAlienMult?: number;
  cotcStarAlienMult?: number;
  mysteryMaskMults?: [number, number, number];
  traitFruits?: TraitFruitBonuses;
  // Cat Combo effects 14..26, 28
  strongUpPct?: number;
  massiveUpPct?: number;
  resistantUpPct?: number;
  kbUpPct?: number;
  slowUpPct?: number;
  freezeUpPct?: number;
  weakenUpPct?: number;
  strengthenUpPct?: number;
  witchKillerUpPct?: number;
  evaKillerUpPct?: number;
  critUpPct?: number;
  villainSlayerUpPct?: number;
  grantWaveImmunity?: boolean;
  grantSurgeImmunity?: boolean;
}

export interface BattleConfig {
  stage: StageDef;
  lineup: LineupSlotConfig[];
  enemies: Map<number, Enemy>;
  units?: Map<number, Unit>;
  animDurations?: Map<string, number>;
  seed?: number;
  chapterCostMult?: number;
  chapterEnemyMult?: number;
  catBaseHp?: number;
  walletStartLevel?: number;
  bonuses?: BattleBonuses;
  battleItems?: BattleItemsLoadout;
  cannonType?: number;
  cannonLevel?: number;
  foundationType?: number;
  foundationLevel?: number;
  foundationTrait?: string | null;
  styleType?: number;
  styleLevel?: number;
  styleEffect?: OtotoStyleEffect | null;
  workerUnlocked?: boolean;
  cannonUnlocked?: boolean;
  timeLimitFrames?: number;
  onEvent?: (ev: BattleAudioEvent) => void;
}

export interface BattleSnapshot {
  frame: number;
  outcome: BattleOutcome;
  stageWidth: number;
  enemyBaseX: number;
  catBaseX: number;
  enemyBaseHp: number;
  enemyBaseMaxHp: number;
  catBaseHp: number;
  catBaseMaxHp: number;
  money: number;
  walletMax: number;
  walletLevel: number;
  walletUpgradeCost: number | null;
  cannonCharge: number;
  cannonMaxCharge: number;
  cannonBeam: CannonBeamState;
  catCount: number;
  maxCats: number;
  enemyCount: number;
  maxEnemies: number;
  bossShockwaveTimer: number;
  bossBgmActive: boolean;
  kills: number;
  totalSpent: number;
  cannonType: number;
  cannonLevel: number;
  foundationType?: number;
  styleType?: number;
  catCpuEnabled: boolean;
  sniperEnabled: boolean;
  sniperCooldown: number;
  babyBoomTimer: number;
  timeLimitFrames: number;
  timeLeftFrames: number;
  dojoScore: number;
  totalDamageDealt: number;
  catsDeployed: number;
  canRefundRetreat: boolean;
  noContinues: boolean;
  continuesUsed: number;
}

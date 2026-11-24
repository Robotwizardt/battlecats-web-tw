import type { AttackSpec, CombatAbilities, Enemy, StageDef, Unit } from '../../game/types';

export type Side = 'cat' | 'enemy';
export type EntityState = 'walk' | 'idle' | 'attack' | 'kb' | 'dead';
export type BattleOutcome = 'playing' | 'victory' | 'defeat';

export interface BgGradient {
  id: number;
  skyTop: [number, number, number];
  skyBottom: [number, number, number];
  groundTop: [number, number, number];
  groundBottom: [number, number, number];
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
}

export interface BattleEntity {
  uid: number;
  side: Side;
  entityId: number; // catId (1-based) or enemyId (0-based)
  assetId: number;
  formIndex: number;
  animKey: string;
  name: string;
  x: number;
  dir: -1 | 1; // -1 = cat walking left, +1 = enemy walking right
  zLayer: number; // 0..9 depth lane
  hp: number;
  maxHp: number;
  kbs: number;
  kbRemaining: number;
  speed: number; // CSV speed (0.5 game units per 30Hz frame)
  range: number;
  width: number;
  areaAttack: boolean;
  attacks: AttackSpec[];
  attackInterval: number; // TBA frames
  attackAnimDuration: number; // frames for attack animation cycle
  moneyDrop: number;
  traits: string[];
  targets: string[];
  abilities: CombatAbilities;

  state: EntityState;
  animId: '00' | '01' | '02' | '03';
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
}

export interface HitEffect {
  id: number;
  x: number;
  yOffset: number;
  life: number;
  maxLife: number;
  kind: 'hit' | 'crit' | 'base' | 'boss';
  damage?: number;
}

export interface CannonBeamState {
  active: boolean;
  x: number;
  elapsed: number;
  duration: number;
  hitUids: Set<number>;
}

export interface WaveTracker {
  waveIndex: number;
  spawnedCount: number;
  nextSpawnFrame: number;
  triggered: boolean;
}

export interface BattleConfig {
  stage: StageDef;
  lineup: LineupSlotConfig[];
  enemies: Map<number, Enemy>;
  animDurations?: Map<string, number>; // animKey -> attack ('02') duration in frames
  seed?: number;
  chapterCostMult?: number; // 1.0 EoC1, 1.5 EoC2, 2.0 EoC3
  chapterEnemyMult?: number; // 1.0 EoC1, 1.5 EoC2, 4.0 EoC3
  catBaseHp?: number;
  walletStartLevel?: number;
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
  kills: number;
  totalSpent: number;
}

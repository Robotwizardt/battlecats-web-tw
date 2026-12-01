import type { CombatAbilities, Enemy, StageDef, Unit } from '../../game/types';
import {
  applyDefenderResistance,
  applyOnHitProcs,
  calculateHitDamage,
  canEntityTargetOpponent,
  matchesTrait,
} from './abilities.ts';
import { SeededRng } from './rng.ts';
import {
  computeCatStats,
  computeEnemyStats,
  getWalletIncomePerFrame,
  getWalletMax,
  getWalletUpgradeCost,
} from './stats.ts';
import type {
  BattleAudioEvent,
  BattleBonuses,
  BattleConfig,
  BattleEntity,
  BattleOutcome,
  BattleSnapshot,
  CannonBeamState,
  ExplosionField,
  HitEffect,
  LineupSlotState,
  OtotoStyleEffect,
  SurgeField,
  WaveProjectile,
  WaveTracker,
} from './types';

const FORM_LETTERS = ['f', 'c', 's', 'u'] as const;
const BASE_MARGIN = 800;
const BACK_HIT_MARGIN = 320;
const MAX_CATS = 50;
const CANNON_CHARGE_MAX = 1500;
const CANNON_DAMAGE = 100;
const CANNON_RANGE = 1700;
const CANNON_DURATION = 24;
const WAVE_STEP_WIDTH = 200;
const WAVE_STEP_FRAMES = 10;
const SURGE_TICK_FRAMES = 20;
const SURGE_HALF_WIDTH = 150;
const EXPLOSION_STAGE_FRAMES = 10;
const BURROW_DURATION = 24;
const RETREAT_REFUND_MAX_FRAME = 300; // 10 seconds @ 30Hz
const COTC_GOD_IDS: readonly [number, number, number] = [367, 419, 446];

function isTargetable(ent: BattleEntity): boolean {
  if (ent.isSpirit) return false;
  return (
    ent.state !== 'dead' &&
    ent.state !== 'kb' &&
    ent.state !== 'burrow' &&
    ent.state !== 'reviving' &&
    ent.state !== 'warped'
  );
}

function isTargetableFor(attacker: BattleEntity | null, ent: BattleEntity): boolean {
  if (ent.isSpirit) return false;
  if (ent.state === 'reviving') {
    return Boolean(attacker && attacker.abilities.soulstrike && attacker.curseTimer <= 0);
  }
  return isTargetable(ent);
}

export class BattleEngine {
  readonly stage: StageDef;
  readonly enemiesDb: Map<number, Enemy>;
  readonly unitsDb: Map<number, Unit>;
  readonly animDurations: Map<string, number>;
  readonly chapterCostMult: number;
  readonly chapterEnemyMult: number;
  readonly bonuses: Required<BattleBonuses>;
  readonly rng: SeededRng;
  private readonly onEvent?: (ev: BattleAudioEvent) => void;

  readonly stageWidth: number;
  readonly enemyBaseX: number;
  readonly catBaseX: number;

  frame = 0;
  outcome: BattleOutcome = 'playing';
  continuesUsed = 0;

  enemyBaseHp: number;
  readonly enemyBaseMaxHp: number;
  catBaseHp: number;
  readonly catBaseMaxHp: number;

  money = 0;
  walletLevel = 1;
  cannonCharge = 0;
  readonly cannonMaxCharge: number;
  readonly cannonRange: number;
  readonly workerUnlocked: boolean;
  readonly cannonUnlocked: boolean;

  // Ototo Foundation / Ototo Style (Talent Orb style) config
  readonly foundationType: number;
  readonly foundationLevel: number;
  readonly foundationTrait: string | null;
  readonly styleType: number;
  readonly styleLevel: number;
  readonly styleEffect: OtotoStyleEffect | null;
  cannonType = 0;
  cannonLevel = 1;
  catCpuEnabled = false;
  sniperEnabled = false;
  sniperCooldown = 180;
  babyBoomTimer = 0;
  godFlashTimer = 0;
  timeLimitFrames = 0;
  dojoScore = 0;
  totalDamageDealt = 0;
  catsDeployed = 0;
  private cpuCooldown = 12;
  private ironWallTimers = new Map<number, number>();

  cannonBeam: CannonBeamState = {
    active: false,
    x: 0,
    elapsed: 0,
    duration: CANNON_DURATION,
    cannonType: 0,
    hitUids: new Set(),
  };

  bossShockwaveTimer = 0;
  bossBgmActive = false;
  kills = 0;
  totalSpent = 0;

  readonly slots: LineupSlotState[] = [];
  private readonly slotConfigs: BattleConfig['lineup'];
  readonly entities: BattleEntity[] = [];
  readonly waves: WaveProjectile[] = [];
  readonly surges: SurgeField[] = [];
  readonly explosions: ExplosionField[] = [];
  readonly effects: HitEffect[] = [];
  private readonly waveTrackers: WaveTracker[] = [];
  private nextUid = 1;
  private nextEffectId = 1;

  constructor(config: BattleConfig) {
    this.stage = config.stage;
    this.enemiesDb = config.enemies;
    this.unitsDb = config.units ?? new Map();
    this.animDurations = config.animDurations ?? new Map();
    this.chapterCostMult = config.chapterCostMult ?? 1.0;
    this.chapterEnemyMult = config.chapterEnemyMult ?? 1.0;
    this.rng = new SeededRng(config.seed ?? 157001);
    this.onEvent = config.onEvent;
    this.slotConfigs = config.lineup;

    this.stageWidth = Math.max(2200, config.stage.width || 3000);
    this.enemyBaseX = BASE_MARGIN;
    this.catBaseX = this.stageWidth - BASE_MARGIN;

    const b = config.bonuses ?? {};
    this.bonuses = {
      attackMult: b.attackMult ?? 1,
      hpMult: b.hpMult ?? 1,
      speedMult: b.speedMult ?? 1,
      startMoney: b.startMoney ?? 0,
      startWalletLevel: b.startWalletLevel ?? 0,
      walletMaxMult: b.walletMaxMult ?? 1,
      walletMaxFlat: b.walletMaxFlat ?? 0,
      walletTechLevel: b.walletTechLevel ?? 1,
      efficiencyTechLevel: b.efficiencyTechLevel ?? 1,
      walletIncomeMult: b.walletIncomeMult ?? 1,
      baseHpMult: b.baseHpMult ?? 1,
      baseHpFlat: b.baseHpFlat ?? (config.catBaseHp ?? 1000),
      cannonDamageMult: b.cannonDamageMult ?? 1,
      cannonDamageFlat: b.cannonDamageFlat ?? CANNON_DAMAGE,
      cannonRange: b.cannonRange ?? CANNON_RANGE,
      cannonStartPct: b.cannonStartPct ?? 0,
      cannonChargeMult: b.cannonChargeMult ?? 1,
      cannonChargeFrames: b.cannonChargeFrames ?? CANNON_CHARGE_MAX,
      rechargeMult: b.rechargeMult ?? 1,
      rechargeSubtractFrames: b.rechargeSubtractFrames ?? 0,
      killMoneyMult: b.killMoneyMult ?? 1,
      costMult: b.costMult ?? 1,
      itfAlienMult: b.itfAlienMult ?? 1,
      cotcStarAlienMult: b.cotcStarAlienMult ?? 1,
      mysteryMaskMults: b.mysteryMaskMults ?? [1, 1, 1],
      traitFruits: b.traitFruits ?? {
        red: 0,
        black: 0,
        floating: 0,
        angel: 0,
        metal: 0,
        zombie: 0,
        alien: 0,
      },
      strongUpPct: b.strongUpPct ?? 0,
      massiveUpPct: b.massiveUpPct ?? 0,
      resistantUpPct: b.resistantUpPct ?? 0,
      kbUpPct: b.kbUpPct ?? 0,
      slowUpPct: b.slowUpPct ?? 0,
      freezeUpPct: b.freezeUpPct ?? 0,
      weakenUpPct: b.weakenUpPct ?? 0,
      strengthenUpPct: b.strengthenUpPct ?? 0,
      witchKillerUpPct: b.witchKillerUpPct ?? 0,
      evaKillerUpPct: b.evaKillerUpPct ?? 0,
      critUpPct: b.critUpPct ?? 0,
      villainSlayerUpPct: b.villainSlayerUpPct ?? 0,
      grantWaveImmunity: b.grantWaveImmunity ?? false,
      grantSurgeImmunity: b.grantSurgeImmunity ?? false,
    };

    this.workerUnlocked = config.workerUnlocked ?? true;
    this.cannonUnlocked = config.cannonUnlocked ?? true;
    this.cannonRange = Math.max(400, this.bonuses.cannonRange);
    this.cannonMaxCharge = Math.max(450, Math.round(this.bonuses.cannonChargeFrames));

    this.enemyBaseMaxHp = Math.max(1, config.stage.baseHp || 500);
    this.enemyBaseHp = this.enemyBaseMaxHp;
    this.foundationType = Math.max(0, Math.min(7, config.foundationType ?? 0));
    this.foundationLevel = Math.max(0, Math.min(20, config.foundationLevel ?? 0));
    this.foundationTrait = config.foundationTrait ?? null;
    this.styleType = Math.max(0, Math.min(7, config.styleType ?? 0));
    this.styleLevel = Math.max(0, Math.min(20, config.styleLevel ?? 0));
    this.styleEffect = config.styleEffect ?? null;
    const rawCatBaseHp = b.baseHpFlat !== undefined ? b.baseHpFlat + (config.catBaseHp ?? 0) : (config.catBaseHp ?? 1000);
    const baseCatBaseHp = Math.max(1, Math.round(rawCatBaseHp * this.bonuses.baseHpMult));
    const hasFoundationBonus = this.foundationLevel > 0 && (this.foundationType > 0 || this.foundationLevel > 1);
    const hasStyleBonus = this.styleLevel > 0 && (this.styleType > 0 || this.styleLevel > 1);
    const ototoHpBonus =
      (hasFoundationBonus ? this.foundationLevel * 2000 : 0) +
      (hasStyleBonus ? this.styleLevel * 1000 : 0);
    this.catBaseMaxHp = Math.max(1, baseCatBaseHp + ototoHpBonus);
    this.catBaseHp = this.catBaseMaxHp;

    this.cannonType = Math.max(0, Math.min(7, config.cannonType ?? 0));
    this.cannonLevel = Math.max(1, Math.min(30, config.cannonLevel ?? 1));
    this.catCpuEnabled = Boolean(config.battleItems?.catCpu);
    this.sniperEnabled = Boolean(config.battleItems?.sniperCat);
    this.timeLimitFrames = Math.max(0, Math.floor(config.timeLimitFrames ?? 0));

    if (config.battleItems?.richCat) {
      this.walletLevel = 8;
      this.money = this.walletMax;
    } else {
      this.walletLevel = Math.max(1, Math.min(8, (config.walletStartLevel ?? 1) + this.bonuses.startWalletLevel));
      this.money = Math.min(this.walletMax, Math.max(0, this.bonuses.startMoney));
    }
    this.cannonCharge = this.cannonUnlocked
      ? Math.min(
          this.cannonMaxCharge,
          Math.round((this.cannonMaxCharge * Math.max(0, this.bonuses.cannonStartPct)) / 100),
        )
      : 0;

    config.lineup.slice(0, 10).forEach((cfg, idx) => {
      const fi = Math.max(0, Math.min(cfg.unit.forms.length - 1, cfg.formIndex));
      const form = cfg.unit.forms[fi];
      const letter = FORM_LETTERS[fi] ?? 'f';
      const computed = computeCatStats(cfg.unit, form, cfg.level, this.chapterCostMult * this.bonuses.costMult, 1.0);
      const orb = form.combatAbilities?.orbEffects;
      let slotCost = computed.cost;
      if (orb?.costDownPct) {
        slotCost = Math.max(15, Math.round(slotCost * (1 - Math.min(50, orb.costDownPct) / 100)));
      }
      let cd = Math.max(60, Math.round(computed.cooldownFrames * this.bonuses.rechargeMult) - this.bonuses.rechargeSubtractFrames);
      if (orb?.cooldownDownPct) {
        cd = Math.max(60, Math.round(cd * (1 - Math.min(50, orb.cooldownDownPct) / 100)));
      }
      this.slots.push({
        slotIndex: idx,
        unitId: cfg.unit.id,
        assetId: cfg.unit.assetId,
        formIndex: fi,
        formLetter: letter,
        name: form.name,
        icon: form.icon ?? cfg.unit.icon,
        animKey: `cat_${String(cfg.unit.assetId).padStart(3, '0')}_${letter}`,
        level: cfg.level,
        cost: slotCost,
        cooldownMax: cd,
        cooldownLeft: 0,
        conjureSpiritId: form.combatAbilities?.conjure,
        conjureReady: false,
      });
    });

    config.stage.waves.forEach((w, idx) => {
      this.waveTrackers.push({
        waveIndex: idx,
        spawnedCount: 0,
        nextSpawnFrame: w.startFrame,
        triggered: w.baseHpPercent >= 100 && !(w.killCount && w.killCount > 0),
      });
    });
  }

  private emit(ev: BattleAudioEvent): void {
    this.onEvent?.(ev);
  }

  get walletMax(): number {
    return Math.round(
      getWalletMax(this.walletLevel, this.bonuses.walletTechLevel, this.bonuses.walletMaxFlat) *
        this.bonuses.walletMaxMult,
    );
  }

  get walletUpgradeCost(): number | null {
    return getWalletUpgradeCost(this.walletLevel, this.bonuses.walletTechLevel);
  }

  get catCount(): number {
    let c = 0;
    for (const e of this.entities) {
      if (e.side === 'cat' && !e.isSpirit && e.state !== 'dead') c++;
    }
    return c;
  }

  get enemyCount(): number {
    let c = 0;
    for (const e of this.entities) {
      if (e.side === 'enemy' && e.state !== 'dead') c++;
    }
    return c;
  }

  getSnapshot(): BattleSnapshot {
    return {
      frame: this.frame,
      outcome: this.outcome,
      stageWidth: this.stageWidth,
      enemyBaseX: this.enemyBaseX,
      catBaseX: this.catBaseX,
      enemyBaseHp: Math.max(0, Math.ceil(this.enemyBaseHp)),
      enemyBaseMaxHp: this.enemyBaseMaxHp,
      catBaseHp: Math.max(0, Math.ceil(this.catBaseHp)),
      catBaseMaxHp: this.catBaseMaxHp,
      money: Math.floor(this.money),
      walletMax: this.walletMax,
      walletLevel: this.walletLevel,
      walletUpgradeCost: this.walletUpgradeCost,
      cannonCharge: this.cannonCharge,
      cannonMaxCharge: this.cannonMaxCharge,
      cannonBeam: this.cannonBeam,
      catCount: this.catCount,
      maxCats: this.stage.restriction?.maxDeploy ? Math.min(MAX_CATS, this.stage.restriction.maxDeploy) : MAX_CATS,
      enemyCount: this.enemyCount,
      maxEnemies: Math.max(1, this.stage.maxEnemies || 10),
      bossShockwaveTimer: this.bossShockwaveTimer,
      bossBgmActive: this.bossBgmActive,
      kills: this.kills,
      totalSpent: this.totalSpent,
      cannonType: this.cannonType,
      cannonLevel: this.cannonLevel,
      catCpuEnabled: this.catCpuEnabled,
      sniperEnabled: this.sniperEnabled,
      sniperCooldown: this.sniperCooldown,
      babyBoomTimer: this.babyBoomTimer,
      timeLimitFrames: this.timeLimitFrames,
      timeLeftFrames: this.timeLimitFrames > 0 ? Math.max(0, this.timeLimitFrames - this.frame) : 0,
      dojoScore: this.dojoScore,
      totalDamageDealt: this.totalDamageDealt,
      catsDeployed: this.catsDeployed,
      foundationType: this.foundationType,
      styleType: this.styleType,
      canRefundRetreat: this.outcome === 'playing' && this.frame <= RETREAT_REFUND_MAX_FRAME,
      noContinues: Boolean(this.stage.noContinues || this.timeLimitFrames > 0),
      continuesUsed: this.continuesUsed,
    };
  }

  /** Authentic 30-Catfood Continue on Defeat: refills Cat Base & Wallet, clears cooldowns, and knocks enemies back to enemy base! */
  continueBattle(): boolean {
    if (this.outcome !== 'defeat') return false;
    if (this.stage.noContinues || this.timeLimitFrames > 0) return false;
    this.continuesUsed += 1;
    this.catBaseHp = this.catBaseMaxHp;
    this.money = this.walletMax;
    if (this.cannonUnlocked) {
      this.cannonCharge = this.cannonMaxCharge;
    }
    for (const s of this.slots) {
      s.cooldownLeft = 0;
    }
    this.waves.length = 0;
    this.surges.length = 0;
    this.explosions.length = 0;
    for (const e of this.entities) {
      if (e.side === 'enemy' && e.state !== 'dead') {
        e.x = this.enemyBaseX + this.rng.nextInt(0, 60);
        e.state = 'walk';
        e.animId = '00';
        e.animFrame = 0;
        e.attackElapsed = 0;
        e.attackCooldown = 0;
        e.burrowTimer = 0;
      }
    }
    this.outcome = 'playing';
    this.bossShockwaveTimer = 20;
    this.godFlashTimer = 20;
    this.emit('cannon');
    return true;
  }

  private getActiveConjurer(slotIndex: number): BattleEntity | null {
    for (const e of this.entities) {
      if (e.side === 'cat' && e.slotIndex === slotIndex && !e.isSpirit && e.state !== 'dead') {
        return e;
      }
    }
    return null;
  }

  private syncConjureSlots(): void {
    for (const slot of this.slots) {
      if (!slot.conjureSpiritId) {
        slot.conjureReady = false;
        continue;
      }
      const active = this.getActiveConjurer(slot.slotIndex);
      slot.conjureReady = Boolean(active && !active.conjureUsed);
    }
  }

  canSpawnSlot(slotIndex: number): boolean {
    if (this.outcome !== 'playing') return false;
    const slot = this.slots[slotIndex];
    if (!slot) return false;
    if (slot.conjureSpiritId) {
      const active = this.getActiveConjurer(slotIndex);
      if (active) {
        // Conjurer already on field: tapping summons Spirit if unused, else blocked until conjurer dies!
        return !active.conjureUsed;
      }
    }
    if (this.babyBoomTimer <= 0) {
      if (slot.cooldownLeft > 0) return false;
      if (this.money < slot.cost) return false;
    }
    const maxCatsAllowed = this.stage.restriction?.maxDeploy ? Math.min(MAX_CATS, this.stage.restriction.maxDeploy) : MAX_CATS;
    if (this.catCount >= maxCatsAllowed) return false;
    return true;
  }

  spawnSlot(slotIndex: number): boolean {
    if (!this.canSpawnSlot(slotIndex)) return false;
    const slot = this.slots[slotIndex];
    const cfg = this.slotConfigs[slotIndex];

    // If this slot's Conjurer is already alive with its Spirit ready, trigger Conjure Spirit summon!
    if (slot.conjureSpiritId) {
      const active = this.getActiveConjurer(slotIndex);
      if (active && !active.conjureUsed) {
        active.conjureUsed = true;
        slot.conjureReady = false;
        this.spawnConjureSpirit(active, slot.conjureSpiritId, slot.level);
        return true;
      }
    }

    const form = cfg.unit.forms[slot.formIndex];
    const computed = computeCatStats(cfg.unit, form, slot.level, this.chapterCostMult * this.bonuses.costMult, 1.0);
    const scaledHp = Math.max(1, Math.round(computed.hp * this.bonuses.hpMult));
    const scaledAttacks = computed.attacks.map((a) => ({
      ...a,
      damage: Math.max(0, Math.round(a.damage * this.bonuses.attackMult)),
    }));

    if (this.babyBoomTimer <= 0) {
      this.money -= slot.cost;
      this.totalSpent += slot.cost;
      slot.cooldownLeft = slot.cooldownMax;
    } else {
      slot.cooldownLeft = 0;
    }

    const mergedAbilities: CombatAbilities = { ...(form.combatAbilities ?? {}) };
    if (this.bonuses.grantWaveImmunity) mergedAbilities.waveImmunity = true;
    if (this.bonuses.grantSurgeImmunity) mergedAbilities.surgeImmunity = true;

    const animDur = this.animDurations.get(slot.animKey) ?? Math.max(16, (computed.attacks[0]?.foreswing ?? 8) + 8);
    const zLayer = this.rng.nextInt(1, 8);
    const entity: BattleEntity = {
      uid: this.nextUid++,
      side: 'cat',
      entityId: cfg.unit.id,
      assetId: cfg.unit.assetId,
      formIndex: slot.formIndex,
      animKey: slot.animKey,
      name: form.name,
      x: this.catBaseX - this.rng.nextInt(0, 18),
      dir: -1,
      zLayer,
      hp: scaledHp,
      maxHp: scaledHp,
      kbs: Math.max(1, form.kbs ?? 1),
      kbRemaining: Math.max(1, form.kbs ?? 1),
      speed: Math.max(1, Math.round((form.speed ?? 10) * this.bonuses.speedMult * (1 + (mergedAbilities.orbEffects?.speedUp ?? 0) / 100))),
      range: Math.max(20, form.range ?? 140),
      width: Math.max(40, form.width ?? 320),
      areaAttack: form.areaAttack,
      attacks: scaledAttacks,
      attackInterval: Math.max(0, form.attackInterval ?? 30),
      attackAnimDuration: animDur,
      moneyDrop: 0,
      traits: [],
      targets: form.targets,
      abilities: mergedAbilities,
      state: 'walk',
      animId: '00',
      animFrame: 0,
      attackElapsed: 0,
      attackHitsDone: scaledAttacks.map(() => false),
      attackCooldown: 0,
      kbTimer: 0,
      kbDuration: 0,
      kbSpeed: 0,
      kbJumpY: 0,
      deadTimer: 0,
      hitFlashTimer: 0,
      freezeTimer: 0,
      slowTimer: 0,
      weakenTimer: 0,
      weakenMultiplier: 100,
      curseTimer: 0,
      strengthenActive: false,
      survivedUsed: false,
      burrowsLeft: 0,
      burrowTimer: 0,
      burrowTargetX: 0,
      revivesLeft: 0,
      reviveTimer: 0,
      barrierHp: 0,
      shieldHp: 0,
      shieldMaxHp: 0,
      shieldRegenPct: 0,
      warpTimer: 0,
      warpTargetX: 0,
      dodgeTimer: 0,
      slotIndex,
      conjureUsed: false,
      deployCost: slot.cost,
    };
    this.entities.push(entity);
    this.catsDeployed += 1;
    this.syncConjureSlots();
    this.emit('spawn');
    return true;
  }

  private spawnConjureSpirit(conjurer: BattleEntity, spiritAssetId: number, level: number): void {
    const spUnit = this.unitsDb.get(spiritAssetId);
    const spForm = spUnit?.forms[0];
    const spKey = `cat_${String(spiritAssetId).padStart(3, '0')}_f`;
    const spComputed = spUnit && spForm ? computeCatStats(spUnit, spForm, level, 1.0, 1.0) : null;
    const spAttacks = spComputed
      ? spComputed.attacks.map((a) => ({
          ...a,
          damage: Math.max(0, Math.round(a.damage * this.bonuses.attackMult)),
        }))
      : [
          {
            damage: Math.max(100, (conjurer.attacks[0]?.damage ?? 500) * 2),
            foreswing: 18,
            useAbility: true,
            longDistance: false,
            lds: 0,
            ldr: 0,
          },
        ];
    const lastFs = spAttacks.reduce((m, a) => Math.max(m, a.foreswing), 10);
    const animDur = this.animDurations.get(spKey) ?? lastFs + 12;

    const spirit: BattleEntity = {
      uid: this.nextUid++,
      side: 'cat',
      entityId: spUnit?.id ?? spiritAssetId + 1,
      assetId: spiritAssetId,
      formIndex: 0,
      animKey: spKey,
      name: spForm?.name ?? `${conjurer.name}·精靈`,
      x: Math.max(this.enemyBaseX + 40, conjurer.x - 100),
      dir: -1,
      zLayer: conjurer.zLayer,
      hp: 999999,
      maxHp: 999999,
      kbs: 1,
      kbRemaining: 1,
      speed: 0,
      range: Math.max(200, spForm?.range ?? 600),
      width: spForm?.width ?? 320,
      areaAttack: spForm?.areaAttack ?? true,
      attacks: spAttacks,
      attackInterval: 9999,
      attackAnimDuration: animDur,
      moneyDrop: 0,
      traits: [],
      targets: spForm?.targets ?? conjurer.targets,
      abilities: { ...(spForm?.combatAbilities ?? {}) },
      state: 'attack',
      animId: '02',
      animFrame: 0,
      attackElapsed: 0,
      attackHitsDone: spAttacks.map(() => false),
      attackCooldown: 0,
      kbTimer: 0,
      kbDuration: 0,
      kbSpeed: 0,
      kbJumpY: 0,
      deadTimer: 0,
      hitFlashTimer: 0,
      freezeTimer: 0,
      slowTimer: 0,
      weakenTimer: 0,
      weakenMultiplier: 100,
      curseTimer: 0,
      strengthenActive: false,
      survivedUsed: true,
      burrowsLeft: 0,
      burrowTimer: 0,
      burrowTargetX: 0,
      revivesLeft: 0,
      reviveTimer: 0,
      barrierHp: 0,
      shieldHp: 0,
      shieldMaxHp: 0,
      shieldRegenPct: 0,
      warpTimer: 0,
      warpTargetX: 0,
      dodgeTimer: 0,
      isSpirit: true,
    };
    this.entities.push(spirit);
    this.effects.push({
      id: this.nextEffectId++,
      x: spirit.x,
      yOffset: -60,
      life: 20,
      maxLife: 20,
      kind: 'conjure',
    });
    this.emit('wave');
  }

  canUpgradeWallet(): boolean {
    if (this.outcome !== 'playing' || !this.workerUnlocked) return false;
    const cost = this.walletUpgradeCost;
    return cost !== null && this.money >= cost;
  }

  upgradeWallet(): boolean {
    if (!this.canUpgradeWallet()) return false;
    const cost = this.walletUpgradeCost!;
    this.money -= cost;
    this.totalSpent += cost;
    this.walletLevel += 1;
    this.emit('wallet');
    return true;
  }

  canFireCannon(): boolean {
    return (
      this.outcome === 'playing' &&
      this.cannonUnlocked &&
      !this.cannonBeam.active &&
      this.cannonCharge >= this.cannonMaxCharge
    );
  }

  setCatCpuEnabled(enabled: boolean): void {
    this.catCpuEnabled = enabled;
  }

  setSniperEnabled(enabled: boolean): void {
    this.sniperEnabled = enabled;
  }

  castCatGodMiracle(miracle: 'money' | 'heal' | 'wrath' | 'babyBoom'): boolean {
    if (this.outcome !== 'playing') return false;
    this.godFlashTimer = 26;
    if (miracle === 'money') {
      this.money = this.walletMax;
      this.effects.push({
        id: this.nextEffectId++,
        x: this.catBaseX - 120,
        yOffset: -90,
        life: 28,
        maxLife: 28,
        kind: 'god',
      });
      this.emit('wallet');
      return true;
    }
    if (miracle === 'heal') {
      for (const e of this.entities) {
        if (e.side === 'cat' && e.state !== 'dead') {
          e.hp = e.maxHp;
          e.freezeTimer = 0;
          e.slowTimer = 0;
          e.weakenTimer = 0;
          e.curseTimer = 0;
          this.effects.push({
            id: this.nextEffectId++,
            x: e.x,
            yOffset: -60,
            life: 24,
            maxLife: 24,
            kind: 'god',
          });
        }
      }
      this.emit('cannon');
      return true;
    }
    if (miracle === 'wrath') {
      for (const e of this.entities) {
        if (e.side === 'enemy' && isTargetable(e)) {
          const dmg = 2000 + Math.round(e.maxHp * 0.15);
          this.applyDirectDamage(e, dmg, true, false, 'god', false, false, false, false);
          this.triggerKnockback(e, 24, 18);
        }
      }
      this.emit('boss');
      return true;
    }
    if (miracle === 'babyBoom') {
      this.babyBoomTimer = 1800; // 60 seconds @ 30Hz
      for (const s of this.slots) s.cooldownLeft = 0;
      this.effects.push({
        id: this.nextEffectId++,
        x: this.catBaseX - 180,
        yOffset: -100,
        life: 32,
        maxLife: 32,
        kind: 'god',
      });
      this.emit('cannon');
      return true;
    }
    return false;
  }

  private getFrontlineX(): number {
    let frontEnemy = this.enemyBaseX + 260;
    let hasEnemy = false;
    for (const e of this.entities) {
      if (e.side === 'enemy' && e.state !== 'dead' && e.state !== 'warped') {
        if (!hasEnemy || e.x > frontEnemy) {
          frontEnemy = e.x;
          hasEnemy = true;
        }
      }
    }
    if (hasEnemy) return Math.min(this.catBaseX - 80, frontEnemy + 40);
    let frontCat = this.catBaseX - 360;
    for (const e of this.entities) {
      if (e.side === 'cat' && e.state !== 'dead' && e.state !== 'warped') {
        if (e.x < frontCat) frontCat = e.x;
      }
    }
    return Math.max(this.enemyBaseX + 120, frontCat - 60);
  }

  fireCannon(): boolean {
    if (!this.canFireCannon()) return false;
    this.cannonCharge = 0;
    const frontX = this.getFrontlineX();
    this.cannonBeam = {
      active: true,
      x: this.cannonType === 2 || this.cannonType === 3 || this.cannonType === 4 ? frontX : this.catBaseX,
      targetX: frontX,
      elapsed: 0,
      duration: CANNON_DURATION,
      cannonType: this.cannonType,
      hitUids: new Set(),
    };

    // Cannon 2 (Iron Wall) spawns a temporary defensive Cat Shield barricade right at the frontline!
    if (this.cannonType === 2) {
      const wallHp = 8000 + this.cannonLevel * 1400;
      const wallUid = this.nextUid++;
      const wallEnt: BattleEntity = {
        uid: wallUid,
        side: 'cat',
        entityId: -99,
        assetId: -99,
        formIndex: 0,
        animKey: 'fx_iron_wall',
        name: '鐵壁貓盾',
        x: Math.max(this.enemyBaseX + 90, Math.min(this.catBaseX - 80, frontX + 35)),
        dir: -1,
        zLayer: 5,
        hp: wallHp,
        maxHp: wallHp,
        kbs: 1,
        kbRemaining: 1,
        speed: 0,
        range: 0,
        width: 110,
        areaAttack: false,
        attacks: [],
        attackInterval: 9999,
        attackAnimDuration: 30,
        moneyDrop: 0,
        traits: [],
        targets: [],
        abilities: {},
        state: 'idle',
        animId: '00',
        animFrame: 0,
        attackElapsed: 0,
        attackHitsDone: [],
        attackCooldown: 9999,
        kbTimer: 0,
        kbDuration: 1,
        kbSpeed: 0,
        kbJumpY: 0,
        deadTimer: 0,
        hitFlashTimer: 0,
        freezeTimer: 0,
        slowTimer: 0,
        weakenTimer: 0,
        weakenMultiplier: 100,
        curseTimer: 0,
        strengthenActive: false,
        survivedUsed: true,
        burrowsLeft: 0,
        burrowTimer: 0,
        burrowTargetX: 0,
        revivesLeft: 0,
        reviveTimer: 0,
        barrierHp: 0,
        shieldHp: 0,
        shieldMaxHp: 0,
        shieldRegenPct: 0,
        warpTimer: 0,
        warpTargetX: 0,
        dodgeTimer: 0,
      };
      this.entities.push(wallEnt);
      this.ironWallTimers.set(wallUid, 180 + this.cannonLevel * 10);
      this.effects.push({
        id: this.nextEffectId++,
        x: wallEnt.x,
        yOffset: -45,
        life: 18,
        maxLife: 18,
        kind: 'ironWall',
      });
    }

    this.emit('cannon');
    return true;
  }

  step(): void {
    if (this.outcome !== 'playing') {
      this.stepEffectsOnly();
      return;
    }

    this.frame += 1;

    this.money = Math.min(
      this.walletMax,
      this.money +
        getWalletIncomePerFrame(this.walletLevel, this.bonuses.efficiencyTechLevel) * this.bonuses.walletIncomeMult,
    );
    if (this.cannonUnlocked && this.cannonCharge < this.cannonMaxCharge && !this.cannonBeam.active) {
      this.cannonCharge = Math.min(this.cannonMaxCharge, this.cannonCharge + this.bonuses.cannonChargeMult);
    }

    for (const slot of this.slots) {
      if (slot.cooldownLeft > 0) slot.cooldownLeft -= 1;
    }

    if (this.bossShockwaveTimer > 0) {
      this.bossShockwaveTimer -= 1;
    }
    if (this.babyBoomTimer > 0) {
      this.babyBoomTimer -= 1;
    }
    if (this.godFlashTimer > 0) {
      this.godFlashTimer -= 1;
    }

    if (
      !this.bossBgmActive &&
      this.stage.bossBgmHpPercent > 0 &&
      (this.enemyBaseHp / this.enemyBaseMaxHp) * 100 <= this.stage.bossBgmHpPercent
    ) {
      this.bossBgmActive = true;
    }

    this.stepSpawner();
    this.stepBattleItems();
    this.stepCannon();
    this.stepWaves();
    this.stepSurges();
    this.stepExplosions();

    for (const ent of this.entities) {
      this.stepEntity(ent);
    }

    for (let i = this.entities.length - 1; i >= 0; i--) {
      if (this.entities[i].state === 'dead' && this.entities[i].deadTimer >= 24) {
        this.entities.splice(i, 1);
      }
    }
    this.syncConjureSlots();

    this.stepEffectsOnly();

    if (this.enemyBaseHp <= 0) {
      this.enemyBaseHp = 0;
      this.outcome = 'victory';
      this.emit('victory');
      for (const e of this.entities) {
        if (e.side === 'enemy' && e.state !== 'dead') {
          e.hp = 0;
          e.revivesLeft = 0;
          this.triggerKnockback(e, 18, 16);
        }
      }
    } else if (this.catBaseHp <= 0) {
      this.catBaseHp = 0;
      this.outcome = 'defeat';
      this.emit('defeat');
    } else if (this.timeLimitFrames > 0 && this.frame >= this.timeLimitFrames) {
      this.outcome = 'victory';
      this.emit('victory');
    }
  }

  private stepEffectsOnly(): void {
    for (let i = this.effects.length - 1; i >= 0; i--) {
      this.effects[i].life -= 1;
      if (this.effects[i].life <= 0) {
        this.effects.splice(i, 1);
      }
    }
  }

  private stepSpawner(): void {
    const maxEnemies = Math.max(1, this.stage.maxEnemies || 10);
    const enemyBaseHpPct = (this.enemyBaseHp / this.enemyBaseMaxHp) * 100;

    for (const tracker of this.waveTrackers) {
      const wave = this.stage.waves[tracker.waveIndex];
      if (!wave) continue;

      if (wave.count > 0 && tracker.spawnedCount >= wave.count) continue;

      if (!tracker.triggered) {
        const hpOk = enemyBaseHpPct <= wave.baseHpPercent;
        const killOk = !wave.killCount || this.kills >= wave.killCount;
        if (hpOk && killOk) {
          tracker.triggered = true;
          tracker.nextSpawnFrame = this.frame + wave.startFrame;
        } else {
          continue;
        }
      }

      if (this.frame < tracker.nextSpawnFrame) continue;
      if (this.enemyCount >= maxEnemies && wave.bossType === 0) continue;

      this.spawnEnemy(
        wave.enemyId,
        wave.magnification,
        wave.zMin,
        wave.zMax,
        wave.bossType,
        wave.atkMagnification,
      );
      tracker.spawnedCount += 1;

      const delay = this.rng.nextInt(
        Math.max(1, wave.minRespawn),
        Math.max(1, Math.max(wave.minRespawn, wave.maxRespawn)),
      );
      tracker.nextSpawnFrame = this.frame + delay;
    }
  }

  private getTreasureEnemyMultiplier(enemyDef: Enemy): number {
    if (enemyDef.id === COTC_GOD_IDS[0]) return this.bonuses.mysteryMaskMults[0];
    if (enemyDef.id === COTC_GOD_IDS[1]) return this.bonuses.mysteryMaskMults[1];
    if (enemyDef.id === COTC_GOD_IDS[2]) return this.bonuses.mysteryMaskMults[2];
    if (enemyDef.traits.includes('异星(星)')) return this.bonuses.cotcStarAlienMult;
    if (enemyDef.traits.includes('异星')) return this.bonuses.itfAlienMult;
    return 1;
  }

  private spawnEnemy(
    enemyId: number,
    magnification: number,
    zMin: number,
    zMax: number,
    bossType: number,
    atkMagnification?: number,
  ): void {
    const enemyDef = this.enemiesDb.get(enemyId);
    if (!enemyDef) return;
    // Skip non-combat 0-speed dummy base placeholders (e.g. Aku Altar e=574 ダミー, e=632 ダミー)
    // so they never walk off the enemy base or act as a 100k HP invisible meatshield blocking single-target cats.
    const rawSpeed = enemyDef.speed ?? 5;
    if (rawSpeed === 0 && (enemyDef.damage ?? 0) === 0 && (enemyDef.range ?? 0) === 0) {
      return;
    }
    const isStationaryTurret = rawSpeed === 0;
    const treasureEnemyMult = this.getTreasureEnemyMultiplier(enemyDef);
    const effectiveChapterMult = this.chapterEnemyMult * treasureEnemyMult;
    const computed = computeEnemyStats(enemyDef, magnification, effectiveChapterMult, atkMagnification);
    const animKey = `enemy_${String(enemyId).padStart(3, '0')}_e`;
    const animDur = this.animDurations.get(animKey) ?? Math.max(16, (computed.attacks[0]?.foreswing ?? 8) + 8);
    const zLayer = this.rng.nextInt(Math.min(zMin, zMax), Math.max(zMin, zMax));
    const ab = enemyDef.combatAbilities ?? {};
    const mult = (Math.max(1, magnification) / 100) * effectiveChapterMult;
    const shieldMax = ab.shield ? Math.round(ab.shield.hp * mult) : 0;

    const entity: BattleEntity = {
      uid: this.nextUid++,
      side: 'enemy',
      entityId: enemyDef.id,
      assetId: enemyDef.id,
      formIndex: 0,
      animKey,
      name: enemyDef.name,
      x: isStationaryTurret ? this.enemyBaseX : this.enemyBaseX + this.rng.nextInt(0, 18),
      dir: 1,
      zLayer,
      hp: computed.hp,
      maxHp: computed.hp,
      kbs: Math.max(1, enemyDef.kbs ?? 1),
      kbRemaining: Math.max(1, enemyDef.kbs ?? 1),
      speed: isStationaryTurret ? 0 : Math.max(1, rawSpeed),
      range: Math.max(20, enemyDef.range ?? 110),
      width: Math.max(40, enemyDef.width ?? 320),
      areaAttack: enemyDef.areaAttack,
      attacks: computed.attacks,
      attackInterval: Math.max(0, enemyDef.attackInterval ?? 20),
      attackAnimDuration: animDur,
      moneyDrop: computed.moneyDrop,
      traits: enemyDef.traits,
      targets: [],
      abilities: isStationaryTurret ? { ...ab, knockbackImmunity: true } : ab,
      state: 'walk',
      animId: '00',
      animFrame: 0,
      attackElapsed: 0,
      attackHitsDone: computed.attacks.map(() => false),
      attackCooldown: 0,
      kbTimer: 0,
      kbDuration: 0,
      kbSpeed: 0,
      kbJumpY: 0,
      deadTimer: 0,
      hitFlashTimer: 0,
      freezeTimer: 0,
      slowTimer: 0,
      weakenTimer: 0,
      weakenMultiplier: 100,
      curseTimer: 0,
      strengthenActive: false,
      survivedUsed: false,
      burrowsLeft: ab.burrow?.count ?? 0,
      burrowTimer: 0,
      burrowTargetX: 0,
      revivesLeft: ab.revive?.count ?? 0,
      reviveTimer: 0,
      barrierHp: ab.barrier?.hp ?? 0,
      shieldHp: shieldMax,
      shieldMaxHp: shieldMax,
      shieldRegenPct: ab.shield?.regenPercent ?? 0,
      warpTimer: 0,
      warpTargetX: 0,
      dodgeTimer: 0,
      bossBaseGuard: bossType === 2,
    };
    this.entities.push(entity);

    if (bossType >= 1) {
      this.bossShockwaveTimer = 24;
      this.bossBgmActive = true;
      this.emit('boss');
      this.effects.push({
        id: this.nextEffectId++,
        x: this.enemyBaseX,
        yOffset: -80,
        life: 24,
        maxLife: 24,
        kind: 'boss',
      });
      for (const e of this.entities) {
        if (e.side === 'cat' && isTargetable(e)) {
          this.triggerKnockback(e, 22, 18);
        }
      }
    }
  }

  private stepBattleItems(): void {
    // Tick Iron Wall lifetimes
    for (const [uid, left] of this.ironWallTimers.entries()) {
      const ent = this.entities.find((e) => e.uid === uid);
      if (!ent || ent.state === 'dead') {
        this.ironWallTimers.delete(uid);
        continue;
      }
      if (left <= 1) {
        ent.hp = 0;
        ent.state = 'dead';
        ent.deadTimer = 24;
        this.ironWallTimers.delete(uid);
      } else {
        this.ironWallTimers.set(uid, left - 1);
      }
    }

    // Sniper the Cat: fires every 300 frames (10s) at frontmost enemy -> 5% current HP + guaranteed KB
    if (this.sniperEnabled) {
      if (this.sniperCooldown > 0) {
        this.sniperCooldown -= 1;
      }
      if (this.sniperCooldown <= 0) {
        let target: BattleEntity | null = null;
        for (const e of this.entities) {
          if (e.side !== 'enemy' || !isTargetable(e)) continue;
          if (!target || e.x > target.x) target = e;
        }
        if (target) {
          this.sniperCooldown = 300;
          const dmg = Math.max(1, Math.round(target.hp * 0.05));
          this.applyDirectDamage(target, dmg, true, false, 'sniper', false, false, false, false);
          this.effects.push({
            id: this.nextEffectId++,
            x: target.x,
            yOffset: -55,
            life: 18,
            maxLife: 18,
            kind: 'sniper',
          });
        }
      }
    }

    // Cat CPU: automated wallet upgrades, meatshield/attacker deployment & cannon firing
    if (this.catCpuEnabled) {
      if (this.cpuCooldown > 0) {
        this.cpuCooldown -= 1;
      } else {
        this.cpuCooldown = 8;
        if (this.canFireCannon()) {
          const hasEnemyInRange = this.entities.some(
            (e) => e.side === 'enemy' && e.state !== 'dead' && e.x >= this.catBaseX - this.cannonRange,
          );
          if (hasEnemyInRange) this.fireCannon();
        }
        if (this.canUpgradeWallet() && this.money >= (this.walletUpgradeCost ?? Infinity) * 1.15) {
          this.upgradeWallet();
        } else {
          // Try spawning ready slots (prefer cheaper meatshields if enemy is past halfway, otherwise mix)
          const enemyNear = this.entities.some(
            (e) => e.side === 'enemy' && e.state !== 'dead' && e.x > this.stageWidth * 0.55,
          );
          const ready = this.slots.filter((s) => this.canSpawnSlot(s.slotIndex));
          if (ready.length > 0) {
            ready.sort((a, b) => (enemyNear ? a.cost - b.cost : b.cost - a.cost));
            this.spawnSlot(ready[0].slotIndex);
          }
        }
      }
    }
  }

  private stepCannon(): void {
    if (!this.cannonBeam.active) return;
    this.cannonBeam.elapsed += 1;
    const progress = this.cannonBeam.elapsed / this.cannonBeam.duration;
    const cType = this.cannonBeam.cannonType;
    const lv = this.cannonLevel;

    // Spot cannons (2 Iron Wall, 3 Thunderbolt, 4 Waterblast) strike around targetX; sweep cannons sweep from catBaseX
    const isSpot = cType === 2 || cType === 3 || cType === 4;
    if (!isSpot) {
      const beamFront = this.catBaseX - progress * this.cannonRange;
      this.cannonBeam.x = Math.max(this.enemyBaseX, beamFront);
    }

    const spotX = this.cannonBeam.targetX ?? this.cannonBeam.x;
    const spotRadius = cType === 3 ? 210 : 165;

    for (const ent of this.entities) {
      if (ent.side !== 'enemy') continue;
      if (this.cannonBeam.hitUids.has(ent.uid)) continue;

      // Holy Blast (5) can hit burrowing underground Zombies!
      const canHitBurrow = cType === 5 && ent.state === 'burrow';
      if (!isTargetable(ent) && !canHitBurrow) continue;

      const inHitZone = isSpot
        ? Math.abs(ent.x - spotX) <= spotRadius && this.cannonBeam.elapsed >= 4
        : ent.x >= this.cannonBeam.x && ent.x <= this.catBaseX;
      if (!inHitZone) continue;

      this.cannonBeam.hitUids.add(ent.uid);
      const baseDmg = Math.round(
        this.bonuses.cannonDamageFlat * this.bonuses.cannonDamageMult * (1 + (lv - 1) * 0.04),
      );

      if (cType === 0) {
        // 0 Normal Cannon: damage + knockback
        this.applyDirectDamage(ent, baseDmg, true, false, 'hit', false, false, false, false);
      } else if (cType === 1) {
        // 1 Slow Beam: Slow enemies (90 + lv*4 frames)
        if (!ent.abilities.slowImmunity) {
          ent.slowTimer = Math.max(ent.slowTimer, 90 + lv * 4);
        }
        this.applyDirectDamage(ent, Math.round(baseDmg * 0.25), false, false, 'hit', false, false, false, false);
      } else if (cType === 2) {
        // 2 Iron Wall: barrier entity already spawned in fireCannon()
      } else if (cType === 3) {
        // 3 Thunderbolt: Freeze enemies (45 + lv*2 frames) + lightning damage
        if (!ent.abilities.freezeImmunity) {
          ent.freezeTimer = Math.max(ent.freezeTimer, 45 + lv * 2);
        }
        this.applyDirectDamage(ent, Math.round(baseDmg * 0.8), false, false, 'hit', false, false, false, false);
      } else if (cType === 4) {
        // 4 Waterblast: % Max HP damage — massive bonus vs Metal (triggers crit fx/sfx, never extraMoney!)
        const isMetal = ent.traits.includes('钢') || ent.traits.includes('Metal');
        const pct = isMetal ? 0.15 + lv * 0.015 : 0.02 + lv * 0.004;
        const dmg = Math.max(1, Math.round(ent.maxHp * pct));
        this.applyDirectDamage(ent, dmg, false, false, isMetal ? 'crit' : 'hit', isMetal, false, false, false);
      } else if (cType === 5) {
        // 5 Holy Blast: Unburrows Zombies + % max HP damage + Freeze vs Zombie!
        const isZombie = ent.traits.includes('僵尸') || ent.traits.includes('Zombie');
        if (ent.state === 'burrow') {
          ent.state = 'walk';
          ent.burrowTimer = 0;
        }
        if (isZombie) {
          if (!ent.abilities.freezeImmunity) {
            ent.freezeTimer = Math.max(ent.freezeTimer, 60 + lv * 3);
          }
          const dmg = Math.max(1, Math.round(ent.maxHp * (0.08 + lv * 0.006)));
          this.applyDirectDamage(ent, dmg, true, false, 'zombieKill', false, true, false, false);
        } else {
          this.applyDirectDamage(ent, Math.round(baseDmg * 0.3), false, false, 'hit', false, false, false, false);
        }
      } else if (cType === 6) {
        // 6 Breakerblast: 100% Barrier Break + strong Knockback!
        this.applyDirectDamage(ent, Math.round(baseDmg * 0.7), true, false, 'hit', false, false, true, false);
      } else if (cType === 7) {
        // 7 Curseblast: Curse enemies (120 + lv*6 frames)
        if (!ent.abilities.curseImmunity) {
          ent.curseTimer = Math.max(ent.curseTimer, 120 + lv * 6);
        }
        this.applyDirectDamage(ent, Math.round(baseDmg * 0.35), false, false, 'hit', false, false, false, false);
      }
    }

    if (this.cannonBeam.elapsed >= this.cannonBeam.duration) {
      this.cannonBeam.active = false;
    }
  }

  private stepWaves(): void {
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const wave = this.waves[i];
      if (wave.blocked) {
        this.waves.splice(i, 1);
        continue;
      }

      if (wave.stepTimer === 0) {
        const segX = wave.originX + wave.dir * (wave.currentLevel * WAVE_STEP_WIDTH);
        const oppSide = wave.side === 'cat' ? 'enemy' : 'cat';

        let blocked = false;
        for (const other of this.entities) {
          if (other.side !== oppSide || other.state === 'dead' || other.state === 'warped') continue;
          if (other.abilities.waveBlocker && Math.abs(other.x - segX) <= 180) {
            blocked = true;
            this.effects.push({
              id: this.nextEffectId++,
              x: other.x,
              yOffset: -60,
              life: 14,
              maxLife: 14,
              kind: 'waveBlock',
            });
            break;
          }
        }

        if (blocked) {
          wave.blocked = true;
          this.waves.splice(i, 1);
          continue;
        }

        for (const other of this.entities) {
          if (other.side !== oppSide || !isTargetable(other)) continue;
          if (other.abilities.waveImmunity) continue;
          if (wave.hitUids.has(other.uid)) continue;
          if (Math.abs(other.x - segX) <= 160) {
            wave.hitUids.add(other.uid);
            const calc = calculateHitDamage(
              wave.damage,
              wave.side,
              wave.attackerAbilities,
              wave.attackerTargets,
              wave.attackerCursed,
              Boolean(wave.attackerStrengthened),
              wave.attackerWeakenMult ?? null,
              other,
              this.rng,
              true,
              this.bonuses.traitFruits,
              this.bonuses,
            );
            let waveDmg = calc.damage;
            if (other.side === 'cat' && !calc.isMetalReduced) {
              waveDmg = applyDefenderResistance(
                waveDmg,
                wave.attackerTraits ?? [],
                other,
                this.bonuses.traitFruits,
                this.bonuses,
              );
            }
            const waveResMult = Math.max(0.1, 1 - (other.abilities.waveResist ?? 0) / 100);
            waveDmg = Math.max(1, Math.round(waveDmg * waveResMult));
            // Ototo Style (wave) + Talent Orb wave resistance for cats
            if (wave.side === 'enemy' && other.side === 'cat') {
              const stylePct = this.styleEffect === 'wave' ? Math.min(20, this.styleLevel) : 0;
              const orbPct = other.abilities.orbEffects?.waveResistPct ?? 0;
              const cut = Math.min(0.9, Math.max(0, (stylePct + orbPct) / 100));
              if (cut > 0) waveDmg = Math.max(1, Math.round(waveDmg * (1 - cut)));
            }
            const breaksBarrier = Boolean(
              wave.attackerAbilities.barrierBreaker && this.rng.chance(wave.attackerAbilities.barrierBreaker.prob),
            );
            const piercesShield = Boolean(
              wave.attackerAbilities.shieldPierce && this.rng.chance(wave.attackerAbilities.shieldPierce.prob),
            );
            const blockedByDefense =
              (other.barrierHp > 0 && !breaksBarrier && waveDmg < other.barrierHp) ||
              (other.shieldHp > 0 && !piercesShield);
            const proc = !blockedByDefense
              ? applyOnHitProcs(
                  wave.side,
                  wave.attackerAbilities,
                  wave.attackerTargets,
                  wave.attackerCursed,
                  other,
                  this.rng,
                  this.bonuses.traitFruits,
                  this.bonuses,
                  this.styleEffect,
                  this.styleLevel,
                )
              : { triggeredKb: false, kbDistMult: 1 };
            this.applyDirectDamage(
              other,
              waveDmg,
              proc.triggeredKb,
              Boolean(wave.attackerAbilities.extraMoney),
              calc.isCrit ? 'crit' : calc.isSavage ? 'savage' : calc.isMetalKiller ? 'metalKiller' : 'hit',
              calc.isCrit,
              Boolean(wave.attackerAbilities.zombieKiller && !wave.attackerCursed),
              breaksBarrier,
              piercesShield,
              proc.kbDistMult,
            );
          }
        }

        const oppBaseX = wave.side === 'cat' ? this.enemyBaseX : this.catBaseX;
        if (Math.abs(oppBaseX - segX) <= 160) {
          let baseDmg = wave.damage;
          if (wave.attackerStrengthened && wave.attackerAbilities.strengthen) {
            baseDmg *= (100 + wave.attackerAbilities.strengthen.multiplier) / 100;
          }
          if (wave.attackerWeakenMult != null) {
            baseDmg *= wave.attackerWeakenMult / 100;
          }
          if (wave.attackerAbilities.baseDestroyer) {
            baseDmg *= 4;
          }
          this.damageBase(oppSide, Math.max(1, Math.round(baseDmg)), wave.attackerTraits);
        }
      }

      wave.stepTimer += 1;
      if (wave.stepTimer >= WAVE_STEP_FRAMES) {
        wave.stepTimer = 0;
        wave.currentLevel += 1;
        if (wave.currentLevel >= wave.maxLevel) {
          this.waves.splice(i, 1);
        }
      }
    }
  }

  private stepSurges(): void {
    for (let i = this.surges.length - 1; i >= 0; i--) {
      const surge = this.surges[i];
      if (surge.tickTimer === 0) {
        const oppSide = surge.side === 'cat' ? 'enemy' : 'cat';
        for (const other of this.entities) {
          if (other.side !== oppSide || !isTargetable(other)) continue;
          if (other.abilities.surgeImmunity) continue;
          if (Math.abs(other.x - surge.x) <= SURGE_HALF_WIDTH) {
            // Counter-surge spawns an opposing surge once per incoming surge
            if (other.abilities.counterSurge && !surge.counteredUids.has(other.uid)) {
              surge.counteredUids.add(other.uid);
              this.surges.push({
                id: this.nextEffectId++,
                side: other.side,
                x: other.x + other.dir * 220,
                remainingFrames: 40,
                tickTimer: 0,
                damage: surge.damage,
                attackerAbilities: other.abilities,
                attackerTargets: other.targets,
                attackerTraits: other.traits,
                attackerCursed: other.curseTimer > 0,
                attackerStrengthened: other.strengthenActive,
                attackerWeakenMult: other.weakenTimer > 0 ? other.weakenMultiplier : null,
                counteredUids: new Set([other.uid]),
              });
            }

            const calc = calculateHitDamage(
              surge.damage,
              surge.side,
              surge.attackerAbilities,
              surge.attackerTargets,
              surge.attackerCursed,
              Boolean(surge.attackerStrengthened),
              surge.attackerWeakenMult ?? null,
              other,
              this.rng,
              true,
              this.bonuses.traitFruits,
              this.bonuses,
            );
            let surgeDmg = calc.damage;
            if (other.side === 'cat' && !calc.isMetalReduced) {
              surgeDmg = applyDefenderResistance(
                surgeDmg,
                surge.attackerTraits ?? [],
                other,
                this.bonuses.traitFruits,
                this.bonuses,
              );
            }
            const surgeResMult = Math.max(0.1, 1 - (other.abilities.surgeResist ?? 0) / 100);
            surgeDmg = Math.max(1, Math.round(surgeDmg * surgeResMult));
            // Ototo Style (surge) + Talent Orb surge resistance for cats
            if (surge.side === 'enemy' && other.side === 'cat') {
              const stylePct = this.styleEffect === 'surge' ? Math.min(20, this.styleLevel) : 0;
              const orbPct = other.abilities.orbEffects?.surgeResistPct ?? 0;
              const cut = Math.min(0.9, Math.max(0, (stylePct + orbPct) / 100));
              if (cut > 0) surgeDmg = Math.max(1, Math.round(surgeDmg * (1 - cut)));
            }
            const breaksBarrier = Boolean(
              surge.attackerAbilities.barrierBreaker && this.rng.chance(surge.attackerAbilities.barrierBreaker.prob),
            );
            const piercesShield = Boolean(
              surge.attackerAbilities.shieldPierce && this.rng.chance(surge.attackerAbilities.shieldPierce.prob),
            );
            const blockedByDefense =
              (other.barrierHp > 0 && !breaksBarrier && surgeDmg < other.barrierHp) ||
              (other.shieldHp > 0 && !piercesShield);
            const proc = !blockedByDefense
              ? applyOnHitProcs(
                  surge.side,
                  surge.attackerAbilities,
                  surge.attackerTargets,
                  surge.attackerCursed,
                  other,
                  this.rng,
                  this.bonuses.traitFruits,
                  this.bonuses,
                  this.styleEffect,
                  this.styleLevel,
                )
              : { triggeredKb: false, kbDistMult: 1 };
            this.applyDirectDamage(
              other,
              surgeDmg,
              proc.triggeredKb,
              Boolean(surge.attackerAbilities.extraMoney),
              calc.isCrit ? 'crit' : calc.isSavage ? 'savage' : calc.isMetalKiller ? 'metalKiller' : 'hit',
              calc.isCrit,
              Boolean(surge.attackerAbilities.zombieKiller && !surge.attackerCursed),
              breaksBarrier,
              piercesShield,
              proc.kbDistMult,
            );
          }
        }
      }

      surge.tickTimer = (surge.tickTimer + 1) % SURGE_TICK_FRAMES;
      surge.remainingFrames -= 1;
      if (surge.remainingFrames <= 0) {
        this.surges.splice(i, 1);
      }
    }
  }

  /** Authentic PONOS 15.7.0 multi-stage expanding Explosion (100% center -> 70% mid -> 40% outer, blocked by explosionImmunity). */
  private stepExplosions(): void {
    const stageDamageMult = [1.0, 0.7, 0.4];
    const stageBands: [number, number][] = [
      [0, 75],
      [75, 175],
      [175, 275],
    ];
    for (let i = this.explosions.length - 1; i >= 0; i--) {
      const exp = this.explosions[i];
      if (exp.stageTimer === 0 && exp.stage < 3) {
        const mult = stageDamageMult[exp.stage] ?? 0.4;
        const [minDist, maxDist] = stageBands[exp.stage] ?? [175, 275];
        const stageRawDmg = Math.max(1, Math.round(exp.damage * mult));
        const oppSide = exp.side === 'cat' ? 'enemy' : 'cat';

        for (const other of this.entities) {
          if (other.side !== oppSide || !isTargetable(other)) continue;
          if (other.abilities.explosionImmunity) continue;
          if (exp.hitUids.has(other.uid)) continue;
          const d = Math.abs(other.x - exp.centerX);
          if (d >= minDist && d <= maxDist) {
            exp.hitUids.add(other.uid);
            const calc = calculateHitDamage(
              stageRawDmg,
              exp.side,
              exp.attackerAbilities,
              exp.attackerTargets,
              exp.attackerCursed,
              Boolean(exp.attackerStrengthened),
              exp.attackerWeakenMult ?? null,
              other,
              this.rng,
              true,
              this.bonuses.traitFruits,
              this.bonuses,
            );
            let finalExpDmg = calc.damage;
            if (other.side === 'cat' && !calc.isMetalReduced) {
              finalExpDmg = applyDefenderResistance(
                finalExpDmg,
                exp.attackerTraits ?? [],
                other,
                this.bonuses.traitFruits,
                this.bonuses,
              );
            }
            const orbExpRes = other.side === 'cat' && other.curseTimer <= 0 ? (other.abilities.orbEffects?.explosionResistPct ?? 0) : 0;
            const expResMult = Math.max(0.1, 1 - Math.min(90, (other.abilities.explosionResist ?? 0) + orbExpRes) / 100);
            finalExpDmg = Math.max(1, Math.round(finalExpDmg * expResMult));
            const breaksBarrier = Boolean(
              exp.attackerAbilities.barrierBreaker && this.rng.chance(exp.attackerAbilities.barrierBreaker.prob),
            );
            const piercesShield = Boolean(
              exp.attackerAbilities.shieldPierce && this.rng.chance(exp.attackerAbilities.shieldPierce.prob),
            );
            const blockedByDefense =
              (other.barrierHp > 0 && !breaksBarrier && finalExpDmg < other.barrierHp) ||
              (other.shieldHp > 0 && !piercesShield);
            const proc = !blockedByDefense
              ? applyOnHitProcs(
                  exp.side,
                  exp.attackerAbilities,
                  exp.attackerTargets,
                  exp.attackerCursed,
                  other,
                  this.rng,
                  this.bonuses.traitFruits,
                  this.bonuses,
                  this.styleEffect,
                  this.styleLevel,
                )
              : { triggeredKb: false, kbDistMult: 1 };
            this.applyDirectDamage(
              other,
              finalExpDmg,
              proc.triggeredKb,
              Boolean(exp.attackerAbilities.extraMoney),
              calc.isCrit ? 'crit' : calc.isSavage ? 'savage' : 'explosion',
              calc.isCrit,
              Boolean(exp.attackerAbilities.zombieKiller && !exp.attackerCursed),
              breaksBarrier,
              piercesShield,
              proc.kbDistMult,
            );
          }
        }

        const oppBaseX = exp.side === 'cat' ? this.enemyBaseX : this.catBaseX;
        const baseDist = Math.abs(oppBaseX - exp.centerX);
        if (baseDist >= minDist && baseDist <= maxDist) {
          let baseDmg = stageRawDmg;
          if (exp.attackerStrengthened && exp.attackerAbilities.strengthen) {
            baseDmg *= (100 + exp.attackerAbilities.strengthen.multiplier) / 100;
          }
          if (exp.attackerWeakenMult != null) {
            baseDmg *= exp.attackerWeakenMult / 100;
          }
          if (exp.attackerAbilities.baseDestroyer) {
            baseDmg *= 4;
          }
          this.damageBase(oppSide, Math.max(1, Math.round(baseDmg)), exp.attackerTraits);
        }
      }

      exp.stageTimer += 1;
      if (exp.stageTimer >= EXPLOSION_STAGE_FRAMES) {
        exp.stageTimer = 0;
        exp.stage += 1;
        if (exp.stage >= 3) {
          this.explosions.splice(i, 1);
        }
      }
    }
  }

  private stepEntity(ent: BattleEntity): void {
    if (ent.hitFlashTimer > 0) ent.hitFlashTimer -= 1;
    if (ent.attackCooldown > 0) ent.attackCooldown -= 1;
    if (ent.slowTimer > 0) ent.slowTimer -= 1;
    if (ent.weakenTimer > 0) ent.weakenTimer -= 1;
    if (ent.curseTimer > 0) ent.curseTimer -= 1;
    if (ent.dodgeTimer > 0) ent.dodgeTimer -= 1;

    if (ent.state === 'dead') {
      ent.deadTimer += 1;
      return;
    }

    // Zombie Reviving corpse countdown (targetable by Soulstrike cats!)
    if (ent.state === 'reviving') {
      ent.animId = '05';
      ent.animFrame += 1;
      ent.reviveTimer -= 1;
      if (ent.reviveTimer <= 0) {
        if (ent.hp <= 0) {
          const pct = Math.max(1, ent.abilities.revive?.hpPercent ?? 50);
          ent.hp = Math.max(1, Math.round((ent.maxHp * pct) / 100));
        }
        ent.kbRemaining = ent.kbs;
        ent.state = 'walk';
        ent.animId = '00';
        ent.animFrame = 0;
      }
      return;
    }

    // Warped off-field countdown
    if (ent.state === 'warped') {
      ent.warpTimer -= 1;
      if (ent.warpTimer <= 0) {
        ent.x = ent.warpTargetX;
        ent.state = 'walk';
        ent.animId = '00';
        ent.animFrame = 0;
      }
      return;
    }

    // Zombie Burrowing underground forward (plays official 04 anim when available)
    if (ent.state === 'burrow') {
      ent.animId = '04';
      ent.animFrame += 1;
      ent.burrowTimer -= 1;
      const stepDist = (ent.burrowTargetX - ent.x) / Math.max(1, ent.burrowTimer + 1);
      ent.x += stepDist;
      if (ent.burrowTimer <= 0) {
        ent.x = ent.burrowTargetX;
        ent.state = 'walk';
        ent.animId = '00';
        ent.animFrame = 0;
      }
      return;
    }

    if (ent.state === 'kb') {
      if (ent.freezeTimer > 0) ent.freezeTimer -= 1;
      ent.kbTimer += 1;
      ent.animId = '03';
      ent.animFrame += 1;
      ent.x -= ent.dir * ent.kbSpeed;
      ent.x = Math.max(this.enemyBaseX - 40, Math.min(this.catBaseX + 40, ent.x));
      const t = ent.kbTimer / Math.max(1, ent.kbDuration);
      ent.kbJumpY = Math.sin(Math.PI * Math.min(1, t)) * 44;

      if (ent.kbTimer >= ent.kbDuration) {
        ent.kbJumpY = 0;
        if (ent.hp <= 0) {
          if ((ent.revivesLeft > 0 || ent.revivesLeft < 0) && ent.abilities.revive) {
            if (ent.revivesLeft > 0) ent.revivesLeft -= 1;
            const pct = Math.max(1, ent.abilities.revive.hpPercent || 50);
            ent.hp = Math.max(1, Math.round((ent.maxHp * pct) / 100));
            ent.state = 'reviving';
            ent.animId = '05';
            ent.animFrame = 0;
            ent.reviveTimer = Math.max(15, ent.abilities.revive.time || 60);
          } else {
            this.killEntity(ent, false);
          }
        } else {
          // Aku Shield regenerates on KB!
          if (ent.shieldMaxHp > 0 && ent.shieldRegenPct > 0) {
            ent.shieldHp = Math.min(
              ent.shieldMaxHp,
              Math.max(ent.shieldHp, Math.round((ent.shieldMaxHp * ent.shieldRegenPct) / 100)),
            );
          }
          ent.state = 'walk';
          ent.animId = '00';
          ent.animFrame = 0;
        }
      }
      return;
    }

    if (ent.freezeTimer > 0) {
      ent.freezeTimer -= 1;
      return;
    }

    if (ent.state === 'attack') {
      ent.attackElapsed += 1;
      ent.animId = '02';
      ent.animFrame += 1;

      for (let i = 0; i < ent.attacks.length; i++) {
        const atk = ent.attacks[i];
        if (!ent.attackHitsDone[i] && ent.attackElapsed >= Math.max(1, atk.foreswing)) {
          ent.attackHitsDone[i] = true;
          this.resolveAttackHit(ent, atk.damage, atk.useAbility, atk.longDistance, atk.lds, atk.ldr);
        }
      }

      const lastForeswing = ent.attacks.reduce((m, a) => Math.max(m, a.foreswing), 1);
      const animEnd = Math.max(ent.attackAnimDuration, lastForeswing + 1);
      if (ent.attackElapsed >= animEnd) {
        if (ent.isSpirit) {
          ent.state = 'dead';
          ent.deadTimer = 24;
          return;
        }
        ent.attackCooldown = Math.max(0, lastForeswing + ent.attackInterval - animEnd);
        ent.state = 'walk';
        ent.animId = '00';
        ent.animFrame = 0;
      }
      return;
    }

    const { unitInRange, baseInRange } = this.scanStandingRange(ent);

    // Zombie Burrow triggers when meeting an enemy unit (supports both finite count > 0 and infinite count === -1 like Miss Haka / Big Sal)
    if (unitInRange && !baseInRange && (ent.burrowsLeft > 0 || ent.burrowsLeft < 0) && ent.abilities.burrow) {
      const dist = Math.max(80, ent.abilities.burrow.distance || 400);
      const rawDest = ent.x + ent.dir * dist;
      const targetX =
        ent.side === 'enemy' ? Math.min(this.catBaseX - 20, rawDest) : Math.max(this.enemyBaseX + 20, rawDest);
      if (Math.abs(targetX - ent.x) >= 20) {
        if (ent.burrowsLeft > 0) ent.burrowsLeft -= 1;
        ent.state = 'burrow';
        ent.animId = '04';
        ent.animFrame = 0;
        ent.burrowTimer = BURROW_DURATION;
        ent.burrowTargetX = targetX;
        return;
      }
    }

    if (unitInRange || baseInRange) {
      if (ent.attackCooldown <= 0) {
        ent.state = 'attack';
        ent.animId = '02';
        ent.animFrame = 0;
        ent.attackElapsed = 0;
        ent.attackHitsDone = ent.attacks.map(() => false);
      } else {
        ent.state = 'idle';
        ent.animId = '01';
        ent.animFrame += 1;
      }
      return;
    }

    if (ent.speed <= 0) {
      ent.state = 'idle';
      ent.animId = '01';
      ent.animFrame += 1;
      return;
    }
    ent.state = 'walk';
    ent.animId = '00';
    ent.animFrame += 1;
    const effectiveSpeed = ent.slowTimer > 0 ? 1 : ent.speed;
    ent.x += ent.dir * effectiveSpeed * 0.5;
    if (ent.side === 'cat') {
      ent.x = Math.max(this.enemyBaseX, ent.x);
    } else {
      ent.x = Math.min(this.catBaseX, ent.x);
    }
  }

  private scanStandingRange(ent: BattleEntity): { unitInRange: boolean; baseInRange: boolean } {
    // Extend back-detection bound for Omnistrike units (negative lds or lds+ldr < 0)
    let backReach = BACK_HIT_MARGIN;
    for (const a of ent.attacks) {
      if (a.longDistance && a.ldr !== 0) {
        const minEdge = Math.min(a.lds, a.lds + a.ldr);
        if (minEdge < 0) backReach = Math.max(backReach, -minEdge);
      }
    }
    if (ent.side === 'cat') {
      const baseInRange = ent.x - ent.range <= this.enemyBaseX;
      let unitInRange = false;
      for (const other of this.entities) {
        if (other.side !== 'enemy' || !isTargetableFor(ent, other)) continue;
        if (!canEntityTargetOpponent(ent, other)) continue;
        if (other.x >= ent.x - ent.range && other.x <= ent.x + backReach) {
          unitInRange = true;
          break;
        }
      }
      return { unitInRange, baseInRange };
    } else {
      const baseInRange = ent.x + ent.range >= this.catBaseX;
      let unitInRange = false;
      for (const other of this.entities) {
        if (other.side !== 'cat' || !isTargetableFor(ent, other)) continue;
        if (other.x <= ent.x + ent.range && other.x >= ent.x - backReach) {
          unitInRange = true;
          break;
        }
      }
      return { unitInRange, baseInRange };
    }
  }

  private resolveAttackHit(
    attacker: BattleEntity,
    rawDamage: number,
    useAbility: boolean,
    longDistance: boolean,
    lds: number,
    ldr: number,
  ): void {
    if (rawDamage <= 0) return;

    let minX: number;
    let maxX: number;
    if (longDistance && ldr !== 0) {
      const a = attacker.x + attacker.dir * lds;
      const b = attacker.x + attacker.dir * (lds + ldr);
      minX = Math.min(a, b);
      maxX = Math.max(a, b);
    } else if (attacker.side === 'cat') {
      minX = attacker.x - attacker.range;
      maxX = attacker.x + BACK_HIT_MARGIN;
    } else {
      minX = attacker.x - BACK_HIT_MARGIN;
      maxX = attacker.x + attacker.range;
    }

    const oppSide = attacker.side === 'cat' ? 'enemy' : 'cat';
    const candidates: BattleEntity[] = [];
    for (const other of this.entities) {
      if (other.side !== oppSide || !isTargetableFor(attacker, other)) continue;
      if (!canEntityTargetOpponent(attacker, other)) continue;
      if (other.x >= minX && other.x <= maxX) {
        candidates.push(other);
      }
    }

    const oppBaseX = attacker.side === 'cat' ? this.enemyBaseX : this.catBaseX;
    const baseInRange = oppBaseX >= minX && oppBaseX <= maxX;

    let hitSomething = false;
    const targetsToHit: BattleEntity[] = [];

    if (attacker.areaAttack) {
      targetsToHit.push(...candidates);
      if (baseInRange) {
        this.applyBaseAttack(attacker, oppSide, rawDamage);
        hitSomething = true;
      }
    } else if (candidates.length > 0) {
      candidates.sort((a, b) => Math.abs(a.x - attacker.x) - Math.abs(b.x - attacker.x));
      targetsToHit.push(candidates[0]);
    } else if (baseInRange) {
      this.applyBaseAttack(attacker, oppSide, rawDamage);
      hitSomething = true;
    }

    for (const target of targetsToHit) {
      hitSomething = true;

      // Defender Dodge check (invincible frames or proc against matching trait)
      if (target.dodgeTimer > 0) {
        this.effects.push({ id: this.nextEffectId++, x: target.x, yOffset: -55, life: 12, maxLife: 12, kind: 'dodge' });
        continue;
      }
      // Behemoth Slayer Dodge (e.g. Courier Cat 5% 1s dodge vs Behemoth enemies)
      if (
        target.abilities.behemothDodge &&
        attacker.traits.includes('超兽') &&
        this.rng.chance(target.abilities.behemothDodge.prob)
      ) {
        target.dodgeTimer = Math.max(target.dodgeTimer, target.abilities.behemothDodge.duration || 30);
        this.effects.push({ id: this.nextEffectId++, x: target.x, yOffset: -55, life: 14, maxLife: 14, kind: 'dodge' });
        continue;
      }
      if (target.abilities.dodge && target.curseTimer <= 0) {
        const traitOk = target.side === 'enemy' || matchesTrait(target.targets, attacker.traits, false);
        if (traitOk && this.rng.chance(target.abilities.dodge.prob)) {
          target.dodgeTimer = Math.max(10, target.abilities.dodge.duration || 30);
          this.effects.push({ id: this.nextEffectId++, x: target.x, yOffset: -55, life: 14, maxLife: 14, kind: 'dodge' });
          continue;
        }
      }

      const weakenMult = attacker.weakenTimer > 0 ? attacker.weakenMultiplier : null;
      const atkOrb = attacker.side === 'cat' && attacker.curseTimer <= 0 ? attacker.abilities.orbEffects : undefined;
      let effectiveRawDmg = rawDamage;
      if (
        atkOrb?.lowHpAtkBonusPct &&
        atkOrb.lowHpThresholdPct &&
        (attacker.hp / Math.max(1, attacker.maxHp)) * 100 <= atkOrb.lowHpThresholdPct
      ) {
        effectiveRawDmg = Math.max(1, Math.round(effectiveRawDmg * (1 + atkOrb.lowHpAtkBonusPct / 100)));
      }
      const calc = calculateHitDamage(
        effectiveRawDmg,
        attacker.side,
        attacker.abilities,
        attacker.targets,
        attacker.curseTimer > 0,
        attacker.strengthenActive,
        weakenMult,
        target,
        this.rng,
        useAbility,
        this.bonuses.traitFruits,
        this.bonuses,
      );
      let finalDmg = calc.damage;
      if (target.side === 'cat' && !calc.isMetalReduced) {
        finalDmg = applyDefenderResistance(finalDmg, attacker.traits, target, this.bonuses.traitFruits, this.bonuses);
      }

      const orbShieldUp = atkOrb?.shieldBreakUpPct ?? 0;
      const breaksBarrier =
        useAbility &&
        Boolean(
          attacker.abilities.barrierBreaker &&
            this.rng.chance(Math.min(100, attacker.abilities.barrierBreaker.prob + Math.round(orbShieldUp * 0.2))),
        );
      const piercesShield =
        useAbility &&
        Boolean(
          attacker.abilities.shieldPierce &&
            this.rng.chance(Math.min(100, attacker.abilities.shieldPierce.prob + Math.round(orbShieldUp * 0.2))),
        );
      // Content=17 Shield Break Up orb also boosts direct damage dealt to Alien Barriers / Aku Shields
      if (orbShieldUp > 0 && (target.barrierHp > 0 || target.shieldHp > 0)) {
        finalDmg = Math.max(1, Math.round(finalDmg * (1 + orbShieldUp / 100)));
      }

      const blockedByDefense =
        (target.barrierHp > 0 && !breaksBarrier && finalDmg < target.barrierHp) ||
        (target.shieldHp > 0 && !piercesShield);

      const proc =
        useAbility && !blockedByDefense
          ? applyOnHitProcs(
              attacker.side,
              attacker.abilities,
              attacker.targets,
              attacker.curseTimer > 0,
              target,
              this.rng,
              this.bonuses.traitFruits,
              this.bonuses,
              this.styleEffect,
              this.styleLevel,
            )
          : { triggeredKb: false, kbDistMult: 1 };

      this.applyDirectDamage(
        target,
        finalDmg,
        proc.triggeredKb,
        Boolean(attacker.abilities.extraMoney),
        calc.isCrit ? 'crit' : calc.isSavage ? 'savage' : calc.isMetalKiller ? 'metalKiller' : 'hit',
        calc.isCrit,
        Boolean(attacker.abilities.zombieKiller && attacker.curseTimer <= 0),
        breaksBarrier,
        piercesShield,
        proc.kbDistMult,
        atkOrb?.killMoneyUpPct ?? 0,
      );

      // Toxic proc (% target maxHp true damage unless target has toxicImmunity, reduced by toxicResist talent)
      if (
        useAbility &&
        !blockedByDefense &&
        target.hp > 0 &&
        attacker.curseTimer <= 0 &&
        attacker.abilities.toxic &&
        !target.abilities.toxicImmunity &&
        this.rng.chance(attacker.abilities.toxic.prob)
      ) {
        const orbToxRes = target.side === 'cat' && target.curseTimer <= 0 ? (target.abilities.orbEffects?.toxicResistPct ?? 0) : 0;
        const toxResMult = Math.max(0.1, 1 - Math.min(90, (target.abilities.toxicResist ?? 0) + orbToxRes) / 100);
        // Ototo Style (toxic) reduces enemy toxic %HP damage on our cats
        const styleToxicMult =
          attacker.side === 'enemy' && target.side === 'cat' && this.styleEffect === 'toxic'
            ? 1 - Math.min(20, this.styleLevel) / 100
            : 1;
        const toxicDmg = Math.max(
          1,
          Math.round(target.maxHp * (attacker.abilities.toxic.hpPercent / 100) * toxResMult * styleToxicMult),
        );
        this.applyDirectDamage(target, toxicDmg, false, false, 'toxic', false, false, false, false);
      }

      // Warp proc (if target still alive and not warp-immune)
      const orbWarpRes = target.side === 'cat' && target.curseTimer <= 0 ? (target.abilities.orbEffects?.warpResistPct ?? 0) : 0;
      const warpResFactor = Math.max(0.1, 1 - Math.min(90, orbWarpRes) / 100);
      if (
        useAbility &&
        !blockedByDefense &&
        target.hp > 0 &&
        attacker.curseTimer <= 0 &&
        attacker.abilities.warp &&
        !target.abilities.warpBlocker &&
        this.rng.chance(Math.round(attacker.abilities.warp.prob * warpResFactor))
      ) {
        const w = attacker.abilities.warp;
        const rawDist = this.rng.nextInt(w.minDist ?? 200, Math.max(w.minDist ?? 200, w.maxDist ?? 400));
        const dist = Math.round(rawDist * warpResFactor);
        target.state = 'warped';
        target.warpTimer = Math.max(10, Math.round((w.duration || 45) * warpResFactor));
        target.warpTargetX = Math.max(this.enemyBaseX, Math.min(this.catBaseX, target.x + attacker.dir * dist));
        this.effects.push({ id: this.nextEffectId++, x: target.x, yOffset: -50, life: 16, maxLife: 16, kind: 'warp' });
      }
    }

    if (hitSomething && useAbility) {
      const attackerWeakenMult = attacker.weakenTimer > 0 ? attacker.weakenMultiplier : null;
      if (attacker.abilities.wave && this.rng.chance(attacker.abilities.wave.prob)) {
        const w = attacker.abilities.wave;
        const baseWaveDmg = w.isMini ? Math.max(1, Math.round(rawDamage * 0.2)) : rawDamage;
        this.waves.push({
          id: this.nextEffectId++,
          side: attacker.side,
          dir: attacker.dir,
          originX: attacker.x + attacker.dir * 180,
          currentLevel: 0,
          maxLevel: Math.max(1, w.level),
          stepTimer: 0,
          damage: baseWaveDmg,
          isMini: w.isMini,
          attackerAbilities: attacker.abilities,
          attackerTargets: attacker.targets,
          attackerTraits: attacker.traits,
          attackerCursed: attacker.curseTimer > 0,
          attackerStrengthened: attacker.strengthenActive,
          attackerWeakenMult,
          hitUids: new Set(),
          blocked: false,
        });
        this.emit('wave');
      }

      if (attacker.abilities.surge && this.rng.chance(attacker.abilities.surge.prob)) {
        const s = attacker.abilities.surge;
        const offset = this.rng.nextInt(s.start, s.start + Math.max(0, s.range));
        const surgeX = Math.max(this.enemyBaseX, Math.min(this.catBaseX, attacker.x + attacker.dir * offset));
        const surgeDmg = s.isMini ? Math.max(1, Math.round(rawDamage * 0.2)) : rawDamage;
        this.surges.push({
          id: this.nextEffectId++,
          side: attacker.side,
          x: surgeX,
          remainingFrames: Math.max(1, s.level) * SURGE_TICK_FRAMES,
          tickTimer: 0,
          damage: surgeDmg,
          isMini: Boolean(s.isMini),
          attackerAbilities: attacker.abilities,
          attackerTargets: attacker.targets,
          attackerTraits: attacker.traits,
          attackerCursed: attacker.curseTimer > 0,
          attackerStrengthened: attacker.strengthenActive,
          attackerWeakenMult,
          counteredUids: new Set(),
        });
        this.emit('wave');
      }

      if (attacker.abilities.explosion && this.rng.chance(attacker.abilities.explosion.prob)) {
        const exp = attacker.abilities.explosion;
        const offset = exp.offset + (exp.range > 0 ? this.rng.nextInt(0, exp.range) : 0);
        const centerX = Math.max(this.enemyBaseX, Math.min(this.catBaseX, attacker.x + attacker.dir * offset));
        this.explosions.push({
          id: this.nextEffectId++,
          side: attacker.side,
          centerX,
          stage: 0,
          stageTimer: 0,
          damage: rawDamage,
          attackerAbilities: attacker.abilities,
          attackerTargets: attacker.targets,
          attackerTraits: attacker.traits,
          attackerCursed: attacker.curseTimer > 0,
          attackerStrengthened: attacker.strengthenActive,
          attackerWeakenMult,
          hitUids: new Set(),
        });
        this.effects.push({
          id: this.nextEffectId++,
          x: centerX,
          yOffset: -50,
          life: 24,
          maxLife: 24,
          kind: 'explosion',
        });
        this.emit('wave');
      }
    }
  }

  private applyBaseAttack(attacker: BattleEntity, oppSide: 'cat' | 'enemy', rawDamage: number): void {
    let dmg = rawDamage;
    if (attacker.strengthenActive && attacker.abilities.strengthen) {
      dmg *= (100 + attacker.abilities.strengthen.multiplier) / 100;
    }
    if (attacker.weakenTimer > 0) {
      dmg *= attacker.weakenMultiplier / 100;
    }
    if (attacker.abilities.baseDestroyer) {
      dmg *= 4.0;
    }
    this.damageBase(oppSide, Math.max(1, Math.round(dmg)), attacker.traits);
  }

  private damageBase(targetSide: 'cat' | 'enemy', dmg: number, attackerTraits?: string[]): void {
    this.emit('baseHit');
    if (targetSide === 'enemy') {
      this.totalDamageDealt += dmg;
      if (this.timeLimitFrames > 0) this.dojoScore += Math.max(10, Math.round(dmg * 0.25));
      // Authentic PONOS bossType === 2 Base Guard: Enemy Base HP cannot drop below 1 while a guarding boss is alive!
      const guardedByBoss = this.entities.some(
        (e) => e.side === 'enemy' && e.bossBaseGuard && e.state !== 'dead',
      );
      const minHp = guardedByBoss ? 1 : 0;
      this.enemyBaseHp = Math.max(minHp, this.enemyBaseHp - dmg);
      this.effects.push({
        id: this.nextEffectId++,
        x: this.enemyBaseX,
        yOffset: -70,
        life: 12,
        maxLife: 12,
        kind: 'base',
        damage: dmg,
      });
    } else {
      let finalDmg = dmg;
      // Ototo Foundation: reduce enemy damage to our Cat Base when the attacker carries the chosen trait
      if (
        this.foundationTrait &&
        this.foundationLevel > 0 &&
        attackerTraits &&
        attackerTraits.includes(this.foundationTrait)
      ) {
        const pct = Math.min(20, this.foundationLevel);
        finalDmg = Math.max(1, Math.round(finalDmg * (1 - pct / 100)));
      }
      this.catBaseHp = Math.max(0, this.catBaseHp - finalDmg);
      this.effects.push({
        id: this.nextEffectId++,
        x: this.catBaseX,
        yOffset: -70,
        life: 12,
        maxLife: 12,
        kind: 'base',
        damage: finalDmg,
      });
    }
  }

  private applyDirectDamage(
    target: BattleEntity,
    dmg: number,
    forceKb: boolean,
    extraMoney: boolean,
    fxKind: HitEffect['kind'],
    isCrit: boolean,
    zombieKiller: boolean,
    breaksBarrier: boolean,
    piercesShield: boolean,
    kbDistMult = 1,
    killMoneyUpPct = 0,
  ): void {
    // Soulstrike attacking a reviving Zombie corpse directly damages its revival pool!
    if (target.state === 'reviving') {
      target.hp -= dmg;
      target.hitFlashTimer = 5;
      this.emit(isCrit ? 'crit' : 'hit');
      this.effects.push({
        id: this.nextEffectId++,
        x: target.x,
        yOffset: -36,
        life: 14,
        maxLife: 14,
        kind: fxKind,
        damage: dmg,
      });
      if (target.hp <= 0) {
        target.hp = 0;
        if (zombieKiller) {
          target.revivesLeft = 0;
          this.effects.push({
            id: this.nextEffectId++,
            x: target.x,
            yOffset: -64,
            life: 20,
            maxLife: 20,
            kind: 'zombieKill',
          });
        }
        if ((target.revivesLeft > 0 || target.revivesLeft < 0) && target.abilities.revive) {
          if (target.revivesLeft > 0) target.revivesLeft -= 1;
          const pct = Math.max(1, target.abilities.revive.hpPercent || 50);
          target.hp = Math.max(1, Math.round((target.maxHp * pct) / 100));
          target.reviveTimer = Math.max(15, target.abilities.revive.time || 60);
        } else {
          if (target.side === 'enemy' && extraMoney) target.moneyDrop *= 2;
          this.killEntity(target, false);
        }
      }
      return;
    }

    // 1. Alien Barrier check (threshold immunity)
    if (target.barrierHp > 0) {
      if (breaksBarrier || dmg >= target.barrierHp) {
        target.barrierHp = 0;
        this.effects.push({
          id: this.nextEffectId++,
          x: target.x,
          yOffset: -52,
          life: 16,
          maxLife: 16,
          kind: 'barrierBreak',
        });
      } else {
        this.effects.push({
          id: this.nextEffectId++,
          x: target.x,
          yOffset: -52,
          life: 12,
          maxLife: 12,
          kind: 'barrierBlock',
        });
        return;
      }
    }

    // 2. Aku Shield check (absorptive HP pool)
    if (target.shieldHp > 0) {
      if (piercesShield) {
        target.shieldHp = 0;
        this.effects.push({
          id: this.nextEffectId++,
          x: target.x,
          yOffset: -52,
          life: 16,
          maxLife: 16,
          kind: 'shieldBreak',
        });
      } else {
        target.shieldHp = Math.max(0, target.shieldHp - dmg);
        this.effects.push({
          id: this.nextEffectId++,
          x: target.x,
          yOffset: -52,
          life: 12,
          maxLife: 12,
          kind: target.shieldHp === 0 ? 'shieldBreak' : 'shieldHit',
        });
        return;
      }
    }

    target.hp -= dmg;
    if (target.side === 'enemy') {
      this.totalDamageDealt += dmg;
      if (this.timeLimitFrames > 0) this.dojoScore += Math.max(1, Math.round(dmg * 0.15));
    }
    target.hitFlashTimer = 5;
    this.emit(isCrit ? 'crit' : 'hit');

    this.effects.push({
      id: this.nextEffectId++,
      x: target.x,
      yOffset: -40 - (target.zLayer % 3) * 8,
      life: isCrit ? 16 : 11,
      maxLife: isCrit ? 16 : 11,
      kind: fxKind,
      damage: dmg,
    });

    const orbSurviveProb = target.side === 'cat' && target.curseTimer <= 0 ? (target.abilities.orbEffects?.surviveProb ?? 0) : 0;
    const totalSurviveProb = Math.min(100, (target.abilities.survive?.prob ?? 0) + orbSurviveProb);
    if (target.hp <= 0 && !target.survivedUsed && totalSurviveProb > 0) {
      if (this.rng.chance(totalSurviveProb)) {
        target.survivedUsed = true;
        target.hp = 1;
        this.effects.push({
          id: this.nextEffectId++,
          x: target.x,
          yOffset: -70,
          life: 18,
          maxLife: 18,
          kind: 'survive',
        });
        this.checkStrengthen(target);
        this.triggerKnockback(target, 12, 10);
        return;
      }
    }

    if (target.hp <= 0) {
      target.hp = 0;
      // Zombie Killer permanently cancels revival!
      if (zombieKiller && target.traits.includes('僵尸')) {
        target.revivesLeft = 0;
        this.effects.push({
          id: this.nextEffectId++,
          x: target.x,
          yOffset: -64,
          life: 20,
          maxLife: 20,
          kind: 'zombieKill',
        });
      }
      if (target.side === 'enemy') {
        if (extraMoney) target.moneyDrop *= 2;
        if (killMoneyUpPct > 0) target.moneyDrop = Math.round(target.moneyDrop * (1 + killMoneyUpPct / 100));
      }
      this.triggerKnockback(target, 12, 10);
      return;
    }

    this.checkStrengthen(target);

    const nextKbBuckets = Math.ceil((target.hp / target.maxHp) * target.kbs);
    if (nextKbBuckets < target.kbRemaining) {
      target.kbRemaining = nextKbBuckets;
      this.triggerKnockback(target, 12, 10);
    } else if (forceKb && !target.abilities.knockbackImmunity) {
      this.triggerKnockback(target, 12, Math.max(2, Math.round(10 * kbDistMult)));
    }
  }

  private checkStrengthen(ent: BattleEntity): void {
    if (!ent.abilities.strengthen || ent.strengthenActive) return;
    if ((ent.hp / ent.maxHp) * 100 <= ent.abilities.strengthen.hpPercent) {
      ent.strengthenActive = true;
    }
  }

  private triggerKnockback(target: BattleEntity, duration: number, speed: number): void {
    target.state = 'kb';
    target.animId = '03';
    target.animFrame = 0;
    target.kbTimer = 0;
    target.kbDuration = duration;
    target.kbSpeed = speed;
    target.attackElapsed = 0;
    target.attackCooldown = 0;
  }

  private killEntity(ent: BattleEntity, extraMoney: boolean): void {
    ent.state = 'dead';
    ent.deadTimer = 0;
    // Authentic PONOS Death Surge (e.g. Aku Gory/Peng/Bear): spawns surge on enemy death!
    const entWeakenMult = ent.weakenTimer > 0 ? ent.weakenMultiplier : null;
    if (ent.abilities.deathSurge && this.rng.chance(ent.abilities.deathSurge.prob)) {
      const ds = ent.abilities.deathSurge;
      const offset = this.rng.nextInt(ds.start, ds.start + Math.max(0, ds.range));
      const surgeX = Math.max(this.enemyBaseX, Math.min(this.catBaseX, ent.x + ent.dir * offset));
      const deathDmg = Math.max(1, ent.attacks[0]?.damage ?? 100);
      this.surges.push({
        id: this.nextEffectId++,
        side: ent.side,
        x: surgeX,
        remainingFrames: Math.max(1, ds.level) * SURGE_TICK_FRAMES,
        tickTimer: 0,
        damage: deathDmg,
        isMini: false,
        attackerAbilities: ent.abilities,
        attackerTargets: ent.targets,
        attackerTraits: ent.traits,
        attackerCursed: false,
        attackerStrengthened: ent.strengthenActive,
        attackerWeakenMult: entWeakenMult,
        counteredUids: new Set(),
      });
      this.emit('wave');
    }
    if (ent.side === 'cat' && !ent.isSpirit) {
      const orb = ent.abilities.orbEffects;
      const cashBackPct = orb?.cashBackPct ?? 0;
      if (cashBackPct > 0 && (ent.deployCost ?? 0) > 0) {
        const refund = Math.round(ent.deployCost! * (cashBackPct / 100));
        if (refund > 0) this.money = Math.min(this.walletMax, this.money + refund);
      }
      const deathSurgeProb = orb?.deathSurgeProb ?? 0;
      if (deathSurgeProb > 0 && this.rng.chance(deathSurgeProb)) {
        // Friendly Lv1 mini-surge (20% attack damage) erupts where the cat fell
        this.surges.push({
          id: this.nextEffectId++,
          side: 'cat',
          x: Math.max(this.enemyBaseX, Math.min(this.catBaseX, ent.x)),
          remainingFrames: SURGE_TICK_FRAMES,
          tickTimer: 0,
          damage: Math.max(1, Math.round((ent.attacks[0]?.damage ?? 100) * 0.2)),
          isMini: true,
          attackerAbilities: ent.abilities,
          attackerTargets: ent.targets,
          attackerTraits: ent.traits,
          attackerCursed: false,
          attackerStrengthened: ent.strengthenActive,
          attackerWeakenMult: entWeakenMult,
          counteredUids: new Set(),
        });
        this.emit('wave');
      }
    }
    if (ent.side === 'enemy') {
      this.kills += 1;
      if (this.timeLimitFrames > 0) this.dojoScore += Math.max(500, Math.round(ent.maxHp * 0.35 + ent.moneyDrop * 2));
      const reward = Math.round((extraMoney ? ent.moneyDrop * 2 : ent.moneyDrop) * this.bonuses.killMoneyMult);
      if (reward > 0) {
        this.money = Math.min(this.walletMax, this.money + reward);
      }
    }
  }
}

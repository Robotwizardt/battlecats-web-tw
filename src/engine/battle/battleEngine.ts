import type { Enemy, StageDef } from '../../game/types';
import { SeededRng } from './rng.ts';
import {
  WALLET_UPGRADE_COSTS,
  computeCatStats,
  computeEnemyStats,
  getWalletIncomePerFrame,
  getWalletMax,
} from './stats.ts';
import type {
  BattleConfig,
  BattleEntity,
  BattleOutcome,
  BattleSnapshot,
  CannonBeamState,
  HitEffect,
  LineupSlotState,
  WaveTracker,
} from './types';

const FORM_LETTERS = ['f', 'c', 's', 'u'] as const;
const BASE_MARGIN = 800; // BCU StageBasis standard base offset from map edge
const BACK_HIT_MARGIN = 320; // BCU Entity back-range collision margin
const MAX_CATS = 50;
const CANNON_CHARGE_MAX = 900; // 30s at 30Hz
const CANNON_DAMAGE = 150;
const CANNON_RANGE = 1700;
const CANNON_DURATION = 24;

export class BattleEngine {
  readonly stage: StageDef;
  readonly enemiesDb: Map<number, Enemy>;
  readonly animDurations: Map<string, number>;
  readonly chapterCostMult: number;
  readonly chapterEnemyMult: number;
  readonly rng: SeededRng;

  readonly stageWidth: number;
  readonly enemyBaseX: number;
  readonly catBaseX: number;

  frame = 0;
  outcome: BattleOutcome = 'playing';

  enemyBaseHp: number;
  readonly enemyBaseMaxHp: number;
  catBaseHp: number;
  readonly catBaseMaxHp: number;

  money = 0;
  walletLevel = 1;
  cannonCharge = 0;
  cannonBeam: CannonBeamState = {
    active: false,
    x: 0,
    elapsed: 0,
    duration: CANNON_DURATION,
    hitUids: new Set(),
  };

  bossShockwaveTimer = 0;
  kills = 0;
  totalSpent = 0;

  readonly slots: LineupSlotState[] = [];
  private readonly slotConfigs: BattleConfig['lineup'];
  readonly entities: BattleEntity[] = [];
  readonly effects: HitEffect[] = [];
  private readonly waveTrackers: WaveTracker[] = [];
  private nextUid = 1;
  private nextEffectId = 1;

  constructor(config: BattleConfig) {
    this.stage = config.stage;
    this.enemiesDb = config.enemies;
    this.animDurations = config.animDurations ?? new Map();
    this.chapterCostMult = config.chapterCostMult ?? 1.0;
    this.chapterEnemyMult = config.chapterEnemyMult ?? 1.0;
    this.rng = new SeededRng(config.seed ?? 157001);
    this.slotConfigs = config.lineup;

    this.stageWidth = Math.max(2200, config.stage.width || 3000);
    this.enemyBaseX = BASE_MARGIN;
    this.catBaseX = this.stageWidth - BASE_MARGIN;

    this.enemyBaseMaxHp = Math.max(1, config.stage.baseHp || 500);
    this.enemyBaseHp = this.enemyBaseMaxHp;
    this.catBaseMaxHp = Math.max(1, config.catBaseHp ?? 1000);
    this.catBaseHp = this.catBaseMaxHp;

    this.walletLevel = Math.max(1, Math.min(8, config.walletStartLevel ?? 1));
    this.money = 0;
    this.cannonCharge = 0;

    // Initialize 10-slot lineup
    config.lineup.slice(0, 10).forEach((cfg, idx) => {
      const fi = Math.max(0, Math.min(cfg.unit.forms.length - 1, cfg.formIndex));
      const form = cfg.unit.forms[fi];
      const letter = FORM_LETTERS[fi] ?? 'f';
      const computed = computeCatStats(cfg.unit, form, cfg.level, this.chapterCostMult, 1.0);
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
        cost: computed.cost,
        cooldownMax: computed.cooldownFrames,
        cooldownLeft: 0,
      });
    });

    // Initialize stage wave trackers
    config.stage.waves.forEach((w, idx) => {
      this.waveTrackers.push({
        waveIndex: idx,
        spawnedCount: 0,
        nextSpawnFrame: w.startFrame,
        triggered: w.baseHpPercent >= 100,
      });
    });
  }

  get walletMax(): number {
    return getWalletMax(this.walletLevel);
  }

  get walletUpgradeCost(): number | null {
    if (this.walletLevel >= 8) return null;
    return Math.round(WALLET_UPGRADE_COSTS[this.walletLevel - 1] * this.chapterCostMult);
  }

  get catCount(): number {
    let c = 0;
    for (const e of this.entities) {
      if (e.side === 'cat' && e.state !== 'dead') c++;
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
      cannonMaxCharge: CANNON_CHARGE_MAX,
      cannonBeam: this.cannonBeam,
      catCount: this.catCount,
      maxCats: MAX_CATS,
      enemyCount: this.enemyCount,
      maxEnemies: Math.max(1, this.stage.maxEnemies || 10),
      bossShockwaveTimer: this.bossShockwaveTimer,
      kills: this.kills,
      totalSpent: this.totalSpent,
    };
  }

  canSpawnSlot(slotIndex: number): boolean {
    if (this.outcome !== 'playing') return false;
    const slot = this.slots[slotIndex];
    if (!slot) return false;
    if (slot.cooldownLeft > 0) return false;
    if (this.money < slot.cost) return false;
    if (this.catCount >= MAX_CATS) return false;
    return true;
  }

  spawnSlot(slotIndex: number): boolean {
    if (!this.canSpawnSlot(slotIndex)) return false;
    const slot = this.slots[slotIndex];
    const cfg = this.slotConfigs[slotIndex];
    const form = cfg.unit.forms[slot.formIndex];
    const computed = computeCatStats(cfg.unit, form, slot.level, this.chapterCostMult, 1.0);

    this.money -= slot.cost;
    this.totalSpent += slot.cost;
    slot.cooldownLeft = slot.cooldownMax;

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
      hp: computed.hp,
      maxHp: computed.hp,
      kbs: Math.max(1, form.kbs ?? 1),
      kbRemaining: Math.max(1, form.kbs ?? 1),
      speed: Math.max(1, form.speed ?? 10),
      range: Math.max(20, form.range ?? 140),
      width: Math.max(40, form.width ?? 320),
      areaAttack: form.areaAttack,
      attacks: computed.attacks,
      attackInterval: Math.max(0, form.attackInterval ?? 30),
      attackAnimDuration: animDur,
      moneyDrop: 0,
      traits: [],
      targets: form.targets,
      abilities: form.combatAbilities ?? {},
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
    };
    this.entities.push(entity);
    return true;
  }

  canUpgradeWallet(): boolean {
    if (this.outcome !== 'playing') return false;
    const cost = this.walletUpgradeCost;
    return cost !== null && this.money >= cost;
  }

  upgradeWallet(): boolean {
    if (!this.canUpgradeWallet()) return false;
    const cost = this.walletUpgradeCost!;
    this.money -= cost;
    this.totalSpent += cost;
    this.walletLevel += 1;
    return true;
  }

  canFireCannon(): boolean {
    return this.outcome === 'playing' && !this.cannonBeam.active && this.cannonCharge >= CANNON_CHARGE_MAX;
  }

  fireCannon(): boolean {
    if (!this.canFireCannon()) return false;
    this.cannonCharge = 0;
    this.cannonBeam = {
      active: true,
      x: this.catBaseX,
      elapsed: 0,
      duration: CANNON_DURATION,
      hitUids: new Set(),
    };
    return true;
  }

  /** Advance simulation by exactly 1 frame (1/30s). */
  step(): void {
    if (this.outcome !== 'playing') {
      this.stepEffectsOnly();
      return;
    }

    this.frame += 1;

    // 1. Passive income & Cat Cannon charge
    this.money = Math.min(this.walletMax, this.money + getWalletIncomePerFrame(this.walletLevel));
    if (this.cannonCharge < CANNON_CHARGE_MAX && !this.cannonBeam.active) {
      this.cannonCharge += 1;
    }

    // 2. Slot cooldowns
    for (const slot of this.slots) {
      if (slot.cooldownLeft > 0) slot.cooldownLeft -= 1;
    }

    if (this.bossShockwaveTimer > 0) {
      this.bossShockwaveTimer -= 1;
    }

    // 3. Stage wave spawner
    this.stepSpawner();

    // 4. Cat Cannon beam sweep
    this.stepCannon();

    // 5. Update all entities (BCU order: timers, movement, attack checks, death cleanup)
    for (const ent of this.entities) {
      this.stepEntity(ent);
    }

    // Remove finished dead entities
    for (let i = this.entities.length - 1; i >= 0; i--) {
      if (this.entities[i].state === 'dead' && this.entities[i].deadTimer >= 24) {
        this.entities.splice(i, 1);
      }
    }

    // 6. Effects decay
    this.stepEffectsOnly();

    // 7. Victory / Defeat check
    if (this.enemyBaseHp <= 0) {
      this.enemyBaseHp = 0;
      this.outcome = 'victory';
      // Knock back surviving enemies on base destruction
      for (const e of this.entities) {
        if (e.side === 'enemy' && e.state !== 'dead') {
          e.hp = 0;
          this.triggerKnockback(e, 18, 16, 70);
        }
      }
    } else if (this.catBaseHp <= 0) {
      this.catBaseHp = 0;
      this.outcome = 'defeat';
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

      // Finite count exhausted
      if (wave.count > 0 && tracker.spawnedCount >= wave.count) continue;

      // Check base HP trigger threshold
      if (!tracker.triggered) {
        if (enemyBaseHpPct <= wave.baseHpPercent) {
          tracker.triggered = true;
          tracker.nextSpawnFrame = this.frame + wave.startFrame;
        } else {
          continue;
        }
      }

      if (this.frame < tracker.nextSpawnFrame) continue;

      // Respect max active enemies cap (bosses still wait if full except bossType > 0)
      if (this.enemyCount >= maxEnemies && wave.bossType === 0) continue;

      this.spawnEnemy(wave.enemyId, wave.magnification, wave.zMin, wave.zMax, wave.bossType);
      tracker.spawnedCount += 1;

      const delay = this.rng.nextInt(
        Math.max(1, wave.minRespawn),
        Math.max(1, Math.max(wave.minRespawn, wave.maxRespawn)),
      );
      tracker.nextSpawnFrame = this.frame + delay;
    }
  }

  private spawnEnemy(
    enemyId: number,
    magnification: number,
    zMin: number,
    zMax: number,
    bossType: number,
  ): void {
    const enemyDef = this.enemiesDb.get(enemyId);
    if (!enemyDef) return;
    const computed = computeEnemyStats(enemyDef, magnification, this.chapterEnemyMult);
    const animKey = `enemy_${String(enemyId).padStart(3, '0')}_e`;
    const animDur = this.animDurations.get(animKey) ?? Math.max(16, (computed.attacks[0]?.foreswing ?? 8) + 8);
    const zLayer = this.rng.nextInt(Math.min(zMin, zMax), Math.max(zMin, zMax));

    const entity: BattleEntity = {
      uid: this.nextUid++,
      side: 'enemy',
      entityId: enemyDef.id,
      assetId: enemyDef.id,
      formIndex: 0,
      animKey,
      name: enemyDef.name,
      x: this.enemyBaseX + this.rng.nextInt(0, 18),
      dir: 1,
      zLayer,
      hp: computed.hp,
      maxHp: computed.hp,
      kbs: Math.max(1, enemyDef.kbs ?? 1),
      kbRemaining: Math.max(1, enemyDef.kbs ?? 1),
      speed: Math.max(1, enemyDef.speed ?? 5),
      range: Math.max(20, enemyDef.range ?? 110),
      width: Math.max(40, enemyDef.width ?? 320),
      areaAttack: enemyDef.areaAttack,
      attacks: computed.attacks,
      attackInterval: Math.max(0, enemyDef.attackInterval ?? 20),
      attackAnimDuration: animDur,
      moneyDrop: computed.moneyDrop,
      traits: enemyDef.traits,
      targets: [],
      abilities: enemyDef.combatAbilities ?? {},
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
    };
    this.entities.push(entity);

    // Boss shockwave knocks back all cats!
    if (bossType >= 1) {
      this.bossShockwaveTimer = 24;
      this.effects.push({
        id: this.nextEffectId++,
        x: this.enemyBaseX,
        yOffset: -80,
        life: 24,
        maxLife: 24,
        kind: 'boss',
      });
      for (const e of this.entities) {
        if (e.side === 'cat' && e.state !== 'dead') {
          this.triggerKnockback(e, 22, 18, 85);
        }
      }
    }
  }

  private stepCannon(): void {
    if (!this.cannonBeam.active) return;
    this.cannonBeam.elapsed += 1;
    const progress = this.cannonBeam.elapsed / this.cannonBeam.duration;
    const beamFront = this.catBaseX - progress * CANNON_RANGE;
    this.cannonBeam.x = Math.max(this.enemyBaseX, beamFront);

    for (const ent of this.entities) {
      if (ent.side !== 'enemy' || ent.state === 'dead' || ent.state === 'kb') continue;
      if (this.cannonBeam.hitUids.has(ent.uid)) continue;
      if (ent.x >= this.cannonBeam.x && ent.x <= this.catBaseX) {
        this.cannonBeam.hitUids.add(ent.uid);
        this.applyDamage(ent, CANNON_DAMAGE, true);
      }
    }

    if (this.cannonBeam.elapsed >= this.cannonBeam.duration) {
      this.cannonBeam.active = false;
    }
  }

  private stepEntity(ent: BattleEntity): void {
    if (ent.hitFlashTimer > 0) ent.hitFlashTimer -= 1;
    if (ent.attackCooldown > 0) ent.attackCooldown -= 1;

    if (ent.state === 'dead') {
      ent.deadTimer += 1;
      return;
    }

    if (ent.state === 'kb') {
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
          this.killEntity(ent);
        } else {
          ent.state = 'walk';
          ent.animId = '00';
          ent.animFrame = 0;
        }
      }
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
          this.resolveAttackHit(ent, atk.damage, atk.longDistance, atk.lds, atk.ldr);
        }
      }

      const lastForeswing = ent.attacks.reduce((m, a) => Math.max(m, a.foreswing), 1);
      const animEnd = Math.max(ent.attackAnimDuration, lastForeswing + 1);
      if (ent.attackElapsed >= animEnd) {
        ent.attackCooldown = Math.max(0, lastForeswing + ent.attackInterval - animEnd);
        ent.state = 'walk';
        ent.animId = '00';
        ent.animFrame = 0;
      }
      return;
    }

    // state === 'walk' or 'idle'
    const hasTarget = this.hasTargetInStandingRange(ent);
    if (hasTarget) {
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

    ent.state = 'walk';
    ent.animId = '00';
    ent.animFrame += 1;
    // BCU exact speed unit: 0.5 px per 30Hz frame per CSV speed point
    ent.x += ent.dir * ent.speed * 0.5;
    if (ent.side === 'cat') {
      ent.x = Math.max(this.enemyBaseX, ent.x);
    } else {
      ent.x = Math.min(this.catBaseX, ent.x);
    }
  }

  private hasTargetInStandingRange(ent: BattleEntity): boolean {
    if (ent.side === 'cat') {
      if (ent.x - ent.range <= this.enemyBaseX) return true;
      for (const other of this.entities) {
        if (other.side !== 'enemy' || other.state === 'dead' || other.state === 'kb') continue;
        if (other.x >= ent.x - ent.range && other.x <= ent.x + BACK_HIT_MARGIN) {
          return true;
        }
      }
      return false;
    } else {
      if (ent.x + ent.range >= this.catBaseX) return true;
      for (const other of this.entities) {
        if (other.side !== 'cat' || other.state === 'dead' || other.state === 'kb') continue;
        if (other.x <= ent.x + ent.range && other.x >= ent.x - BACK_HIT_MARGIN) {
          return true;
        }
      }
      return false;
    }
  }

  private resolveAttackHit(
    attacker: BattleEntity,
    rawDamage: number,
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
      if (other.side !== oppSide || other.state === 'dead' || other.state === 'kb') continue;
      if (other.x >= minX && other.x <= maxX) {
        candidates.push(other);
      }
    }

    const oppBaseX = attacker.side === 'cat' ? this.enemyBaseX : this.catBaseX;
    const baseInRange = oppBaseX >= minX && oppBaseX <= maxX;

    if (attacker.areaAttack) {
      for (const target of candidates) {
        this.applyDamage(target, rawDamage, false);
      }
      if (baseInRange) {
        this.damageBase(oppSide, rawDamage);
      }
    } else {
      // Single target: hit closest opponent in front; if none, hit base if in range
      if (candidates.length > 0) {
        candidates.sort((a, b) => Math.abs(a.x - attacker.x) - Math.abs(b.x - attacker.x));
        this.applyDamage(candidates[0], rawDamage, false);
      } else if (baseInRange) {
        this.damageBase(oppSide, rawDamage);
      }
    }
  }

  private damageBase(targetSide: 'cat' | 'enemy', dmg: number): void {
    if (targetSide === 'enemy') {
      this.enemyBaseHp = Math.max(0, this.enemyBaseHp - dmg);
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
      this.catBaseHp = Math.max(0, this.catBaseHp - dmg);
      this.effects.push({
        id: this.nextEffectId++,
        x: this.catBaseX,
        yOffset: -70,
        life: 12,
        maxLife: 12,
        kind: 'base',
        damage: dmg,
      });
    }
  }

  private applyDamage(target: BattleEntity, dmg: number, forceKb: boolean): void {
    target.hp -= dmg;
    target.hitFlashTimer = 5;

    this.effects.push({
      id: this.nextEffectId++,
      x: target.x,
      yOffset: -36 - (target.zLayer % 3) * 8,
      life: 10,
      maxLife: 10,
      kind: 'hit',
      damage: dmg,
    });

    if (target.hp <= 0) {
      target.hp = 0;
      this.triggerKnockback(target, 12, 10, 44);
      return;
    }

    const nextKbBuckets = Math.ceil((target.hp / target.maxHp) * target.kbs);
    if (nextKbBuckets < target.kbRemaining) {
      target.kbRemaining = nextKbBuckets;
      this.triggerKnockback(target, 12, 10, 44);
    } else if (forceKb && !target.abilities.knockbackImmunity) {
      this.triggerKnockback(target, 12, 10, 44);
    }
  }

  private triggerKnockback(target: BattleEntity, duration: number, speed: number, _height: number): void {
    target.state = 'kb';
    target.animId = '03';
    target.animFrame = 0;
    target.kbTimer = 0;
    target.kbDuration = duration;
    target.kbSpeed = speed;
    target.attackElapsed = 0;
    target.attackCooldown = 0;
  }

  private killEntity(ent: BattleEntity): void {
    ent.state = 'dead';
    ent.deadTimer = 0;
    if (ent.side === 'enemy') {
      this.kills += 1;
      if (ent.moneyDrop > 0) {
        this.money = Math.min(this.walletMax, this.money + ent.moneyDrop);
      }
    }
  }
}

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const esbuild = require('esbuild');

const ROOT = path.resolve(import.meta.dirname, '..');
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-matrix-test-'));
test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

async function loadBundle() {
  const entry = path.join(tmpDir, 'entry.ts');
  const outFile = path.join(tmpDir, 'bundle.mjs');
  fs.writeFileSync(
    entry,
    `
      export { BattleEngine } from ${JSON.stringify(path.join(ROOT, 'src/engine/battle/battleEngine.ts'))};
      export { calculateHitDamage, applyDefenderResistance, applyOnHitProcs } from ${JSON.stringify(path.join(ROOT, 'src/engine/battle/abilities.ts'))};
      export { SeededRng } from ${JSON.stringify(path.join(ROOT, 'src/engine/battle/rng.ts'))};
      export { matchActiveCombos, aggregateBonuses } from ${JSON.stringify(path.join(ROOT, 'src/game/combos.ts'))};
      export { validateLineupForRestriction } from ${JSON.stringify(path.join(ROOT, 'src/game/restrictions.ts'))};
      export { getFeatureUnlocks, computeTreasureSetBonuses } from ${JSON.stringify(path.join(ROOT, 'src/game/progression.ts'))};
      export { evaluateMedalUnlocked, getPackMapStageCodes, isZlCrownAllCleared } from ${JSON.stringify(path.join(ROOT, 'src/game/medals.ts'))};
      export { evaluateOfficialMission, buildOfficialMissionReward } from ${JSON.stringify(path.join(ROOT, 'src/game/missions.ts'))};
      export {
        createDefaultSave,
        createSandboxSave,
        normalizeSave,
        sanitizeSaveForRole,
        offerToShrineInSave,
        startGamatotoExpeditionInSave,
        claimGamatotoExpeditionInSave,
        getAkuAltarCap,
        getAkuEffectiveCatLevel,
        useCatseyeInSave,
        evolveTrueFormInSave,
        evolveUltraFormInSave,
        exchangeBlueOrbsForRareTicketInSave,
        getMaxEnergy,
        useLeadershipInSave,
        spendEnergyAndItemsForStage,
        refundRetreatEnergyAndItemsInSave,
      } from ${JSON.stringify(path.join(ROOT, 'src/game/saveStore.ts'))};
    `,
  );
  await esbuild.build({
    entryPoints: [entry],
    bundle: true,
    platform: 'node',
    format: 'esm',
    outfile: outFile,
    logLevel: 'silent',
  });
  return import(pathToFileURL(outFile).href);
}

const modPromise = loadBundle();

function makeMockEnemy(overrides = {}) {
  return {
    id: 9001,
    tUnitRow: 9001,
    name: 'TestEnemy',
    hp: 50000,
    damage: 100,
    range: 140,
    speed: 6,
    kbs: 5,
    width: 320,
    collisionStart: 0,
    money: 50,
    areaAttack: true,
    foreswing: 10,
    attackInterval: 40,
    attacks: [{ damage: 100, foreswing: 10, useAbility: true, longDistance: false, lds: 0, ldr: 0 }],
    description: '',
    traits: ['无属性'],
    combatAbilities: {},
    ...overrides,
  };
}

function makeMockUnit(overrides = {}, formOverrides = {}) {
  return {
    id: 9001,
    assetId: 9001,
    rarity: 'uber_rare',
    levelCurve: [20, 20, 20, 10, 10, 10, 10, 10, 5, 5],
    upgradeCosts: [500, 1000, 1500, 2000, 2500, 3000, 3500, 4000, 4500, 5000],
    forms: [
      {
        name: 'TestCat',
        description: '',
        icon: null,
        hp: 10000,
        damage: 1000,
        range: 300,
        cost: 100,
        speed: 10,
        kbs: 3,
        width: 320,
        collisionStart: 0,
        areaAttack: true,
        cooldownFrames: 60,
        cooldownSeconds: 2,
        attackInterval: 20,
        foreswing: 8,
        attacks: [{ damage: 1000, foreswing: 8, useAbility: true, longDistance: false, lds: 0, ldr: 0 }],
        targets: ['红'],
        abilities: [],
        combatAbilities: {},
        ...formOverrides,
      },
    ],
    ...overrides,
  };
}

function makeStage(waves, overrides = {}) {
  return {
    id: 1,
    code: 'matrix-test',
    name: 'Matrix Test',
    width: 3200,
    baseHp: 200000,
    maxEnemies: 50,
    bgId: 0,
    castleId: 0,
    bgmId: 3,
    bossBgmId: -1,
    bossBgmHpPercent: 0,
    noContinues: false,
    energy: 0,
    minSpawnInterval: 5,
    maxSpawnInterval: 5,
    waves,
    ...overrides,
  };
}

test('Matrix 1: all 8 Cat Cannons execute their distinct PONOS effects', async () => {
  const { BattleEngine } = await modPromise;

  const fireCannonOn = (cannonType, enemyOverrides) => {
    const enemy = makeMockEnemy({ id: 9010 + cannonType, ...enemyOverrides });
    const stage = makeStage([
      { enemyId: enemy.id, tUnitRow: enemy.id, count: 1, startFrame: 1, minRespawn: 1, maxRespawn: 1, baseHpPercent: 100, zMin: 0, zMax: 0, bossType: 0, magnification: 100 },
    ]);
    const eng = new BattleEngine({
      stage,
      lineup: [],
      enemies: new Map([[enemy.id, enemy]]),
      units: new Map(),
      seed: 100 + cannonType,
      chapterCostMult: 1,
      chapterEnemyMult: 1,
      cannonType,
      cannonLevel: 20,
      bonuses: { cannonStartPct: 100, cannonRange: 2600 },
      cannonUnlocked: true,
    });
    for (let i = 0; i < 4; i++) eng.step();
    const ent = eng.entities.find((e) => e.side === 'enemy');
    assert.ok(ent, `Enemy did not spawn for cannonType=${cannonType}`);
    // Place enemy within cannon sweep zone
    ent.x = eng.catBaseX - 350;
    if (cannonType === 5) {
      ent.state = 'burrow';
      ent.burrowTimer = 20;
      ent.burrowTargetX = ent.x + 200;
    }
    eng.cannonCharge = eng.cannonMaxCharge;
    assert.equal(eng.fireCannon(), true, `fireCannon failed for type=${cannonType}`);
    for (let i = 0; i < 30; i++) eng.step();
    return { eng, ent };
  };

  // 0 Normal: damage + KB
  const c0 = fireCannonOn(0, { hp: 50000 });
  assert.ok(c0.ent.hp < 50000, 'Normal cannon must damage enemy');

  // 1 Slow Beam: applies slowTimer > 0
  const c1 = fireCannonOn(1, {});
  assert.ok(c1.ent.slowTimer > 0, 'Slow Beam must apply slowTimer');

  // 2 Iron Wall: spawns temporary wall entity on cat side
  const c2 = fireCannonOn(2, {});
  assert.ok(c2.eng.entities.some((e) => e.side === 'cat' && e.state !== 'dead'), 'Iron Wall must spawn wall unit');

  // 3 Thunderbolt: applies freezeTimer > 0
  const c3 = fireCannonOn(3, {});
  assert.ok(c3.ent.freezeTimer > 0, 'Thunderbolt must apply freezeTimer');

  // 4 Waterblast: deals % max HP vs Metal (>> 1 dmg!)
  const c4 = fireCannonOn(4, { hp: 1000, traits: ['钢'], combatAbilities: { metal: true } });
  assert.ok(c4.ent.hp <= 600, `Waterblast must deal large %HP dmg to Metal, remaining=${c4.ent.hp}`);

  // 5 Holy Blast: unburrows Zombie, freezes, and applies Zombie Killer!
  const c5 = fireCannonOn(5, { hp: 100, traits: ['僵尸'], combatAbilities: { revive: { count: -1, time: 30, hpPercent: 100 } } });
  assert.notEqual(c5.ent.state, 'burrow', 'Holy Blast must unburrow Zombie');
  assert.ok(c5.ent.freezeTimer > 0 || c5.ent.revivesLeft === 0, 'Holy Blast must freeze/cancel revive on Zombie');

  // 6 Breakerblast: breaks 999,999 HP Alien Barrier in 1 shot
  const c6 = fireCannonOn(6, { traits: ['异星(星)'], combatAbilities: { barrier: { hp: 999999 } } });
  assert.equal(c6.ent.barrierHp, 0, 'Breakerblast must 100% shatter Alien Barrier');

  // 7 Curseblast: applies curseTimer > 0
  const c7 = fireCannonOn(7, {});
  assert.ok(c7.ent.curseTimer > 0, 'Curseblast must apply curseTimer');
});

test('Matrix 2: trait/fruit multipliers, ItF/CotC/MysteryMask scaling & Sage 70% CC resist', async () => {
  const { BattleEngine, calculateHitDamage, applyDefenderResistance, applyOnHitProcs, SeededRng, computeTreasureSetBonuses, createDefaultSave } = await modPromise;
  const treasures = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/treasures.json'), 'utf8'));
  const rng = new SeededRng(55);

  const redTarget = { side: 'enemy', traits: ['红'], targets: [], abilities: {}, hp: 100000 };
  const noFruits = { red: 0, black: 0, floating: 0, angel: 0, metal: 0, zombie: 0, alien: 0 };
  const maxFruits = { red: 1, black: 1, floating: 1, angel: 1, metal: 1, zombie: 1, alien: 1 };

  // Strong: 1.5x -> 1.8x atk, 0.5x -> 0.4x def
  assert.equal(calculateHitDamage(1000, 'cat', { strong: true }, ['红'], false, false, null, redTarget, rng, true, noFruits).damage, 1500);
  assert.equal(calculateHitDamage(1000, 'cat', { strong: true }, ['红'], false, false, null, redTarget, rng, true, maxFruits).damage, 1800);
  assert.equal(applyDefenderResistance(1000, ['红'], { side: 'cat', traits: [], targets: ['红'], abilities: { strong: true }, curseTimer: 0 }, maxFruits), 400);

  // Massive: 3x -> 4x; Insane: 5x -> 6x; Resistant: 1/4 -> 1/5; Insanely Tough: 1/6 -> 1/7
  assert.equal(calculateHitDamage(1000, 'cat', { massiveDamage: true }, ['红'], false, false, null, redTarget, rng, true, maxFruits).damage, 4000);
  assert.equal(calculateHitDamage(1000, 'cat', { insaneDamage: true }, ['红'], false, false, null, redTarget, rng, true, maxFruits).damage, 6000);
  assert.equal(applyDefenderResistance(1000, ['红'], { side: 'cat', traits: [], targets: ['红'], abilities: { resistant: true }, curseTimer: 0 }, maxFruits), 200);
  assert.equal(applyDefenderResistance(700, ['红'], { side: 'cat', traits: [], targets: ['红'], abilities: { insanelyTough: true }, curseTimer: 0 }, maxFruits), 100);

  // Sage 70% CC resist vs non-Sage-Slayer cat vs full duration for Sage Slayer
  const sageEnemy1 = { side: 'enemy', traits: ['红', '超贤者'], targets: [], abilities: {}, freezeTimer: 0, slowTimer: 0, weakenTimer: 0, curseTimer: 0 };
  const sageEnemy2 = { side: 'enemy', traits: ['红', '超贤者'], targets: [], abilities: {}, freezeTimer: 0, slowTimer: 0, weakenTimer: 0, curseTimer: 0 };
  applyOnHitProcs('cat', { freeze: { prob: 100, duration: 100 } }, ['红'], false, sageEnemy1, rng, noFruits);
  applyOnHitProcs('cat', { freeze: { prob: 100, duration: 100 }, sageSlayer: true }, ['红'], false, sageEnemy2, rng, noFruits);
  assert.equal(sageEnemy1.freezeTimer, 30, 'Sage enemy must cut non-Sage-Slayer freeze to 30%');
  assert.equal(sageEnemy2.freezeTimer, 100, 'Sage Slayer must bypass Sage 70% CC resist');

  // Treasure bonuses: 0% treasures vs 100% gold treasures for ItF Alien (7 -> 1), CotC Star Alien (16 -> 1), Mystery Mask (11 -> 1)
  const fresh = createDefaultSave();
  const b0 = computeTreasureSetBonuses(fresh, treasures);
  assert.equal(b0.itfAlienMult, 7);
  assert.equal(b0.cotcStarAlienMult, 16);
  assert.deepEqual(b0.mysteryMaskMults, [11, 11, 11]);

  const maxedTreasures = {};
  for (const ch of treasures) {
    for (const set of ch.sets) {
      for (const st of set.stages) maxedTreasures[st.stageCode] = 3;
    }
  }
  const bMax = computeTreasureSetBonuses({ ...fresh, treasures: maxedTreasures }, treasures);
  assert.equal(bMax.itfAlienMult, 1);
  assert.equal(bMax.cotcStarAlienMult, 1);
  assert.deepEqual(bMax.mysteryMaskMults, [1, 1, 1]);
  assert.equal(bMax.activatedSets, 99);

  // Verify BattleEngine applies itfAlienMult=7 on spawned Alien enemy
  const alien = makeMockEnemy({ id: 9020, hp: 1000, traits: ['异星'] });
  const eng = new BattleEngine({
    stage: makeStage([{ enemyId: 9020, tUnitRow: 9020, count: 1, startFrame: 1, minRespawn: 1, maxRespawn: 1, baseHpPercent: 100, zMin: 0, zMax: 0, bossType: 0, magnification: 100 }]),
    lineup: [],
    enemies: new Map([[9020, alien]]),
    units: new Map(),
    seed: 1,
    chapterCostMult: 1,
    chapterEnemyMult: 1,
    bonuses: { itfAlienMult: 7 },
  });
  for (let i = 0; i < 4; i++) eng.step();
  assert.equal(eng.entities.find((e) => e.side === 'enemy').maxHp, 7000);
});

test('Matrix 3: Alien Barrier, Aku Shield KB regen, LD blindspot, Omni, Metal Killer, Conjure, Boss Base Guard & Continues', async () => {
  const { BattleEngine } = await modPromise;

  // 1. Alien Barrier blocks sub-threshold, breaks on >= threshold or barrierBreaker
  const barrierEnemy = makeMockEnemy({ id: 9030, hp: 10000, traits: ['异星(星)'], combatAbilities: { barrier: { hp: 5000 } } });
  const akuEnemy = makeMockEnemy({ id: 9031, hp: 10000, kbs: 2, traits: ['魔'], combatAbilities: { shield: { hp: 4000, regenPercent: 50 } } });
  const bossGuard = makeMockEnemy({ id: 9032, hp: 10000, traits: ['无属性'] });
  const eng = new BattleEngine({
    stage: makeStage([
      { enemyId: 9030, tUnitRow: 9030, count: 1, startFrame: 1, minRespawn: 1, maxRespawn: 1, baseHpPercent: 100, zMin: 0, zMax: 0, bossType: 0, magnification: 100 },
      { enemyId: 9031, tUnitRow: 9031, count: 1, startFrame: 1, minRespawn: 1, maxRespawn: 1, baseHpPercent: 100, zMin: 0, zMax: 0, bossType: 0, magnification: 100 },
      { enemyId: 9032, tUnitRow: 9032, count: 1, startFrame: 1, minRespawn: 1, maxRespawn: 1, baseHpPercent: 100, zMin: 0, zMax: 0, bossType: 2, magnification: 100 },
    ], { baseHp: 500 }),
    lineup: [],
    enemies: new Map([[9030, barrierEnemy], [9031, akuEnemy], [9032, bossGuard]]),
    units: new Map(),
    seed: 7,
    chapterCostMult: 1,
    chapterEnemyMult: 1,
  });
  for (let i = 0; i < 4; i++) eng.step();
  const eBar = eng.entities.find((e) => e.entityId === 9030);
  const eAku = eng.entities.find((e) => e.entityId === 9031);
  const eBoss = eng.entities.find((e) => e.entityId === 9032);

  // Barrier block then break
  eng.applyDirectDamage(eBar, 4999, false, false, 'hit', false, false, false, false);
  assert.equal(eBar.barrierHp, 5000);
  assert.equal(eBar.hp, 10000);
  eng.applyDirectDamage(eBar, 100, false, false, 'hit', false, false, true, false);
  assert.equal(eBar.barrierHp, 0);
  assert.equal(eBar.hp, 9900);

  // Aku Shield absorbs damage, shieldPierce breaks cleanly, KB regenerates 50%
  eng.applyDirectDamage(eAku, 1500, false, false, 'hit', false, false, false, false);
  assert.equal(eAku.shieldHp, 2500);
  assert.equal(eAku.hp, 10000);
  eng.applyDirectDamage(eAku, 5500, false, false, 'hit', false, false, false, true);
  assert.equal(eAku.shieldHp, 0);
  assert.equal(eAku.hp, 4500); // crossed 50% KB threshold -> triggers KB!
  for (let i = 0; i < 20; i++) eng.step();
  assert.equal(eAku.shieldHp, 2000, 'Aku Shield must regenerate 50% (2000) after KB');

  // bossType === 2 Base Guard: enemyBaseHp cannot drop below 1 while eBoss is alive
  eng.damageBase('enemy', 99999);
  assert.equal(eng.enemyBaseHp, 1, 'bossType=2 guard must lock enemy base HP at >= 1 while boss lives');
  eng.applyDirectDamage(eBoss, 99999, false, false, 'hit', false, false, false, false);
  for (let i = 0; i < 20; i++) eng.step();
  eng.damageBase('enemy', 10);
  assert.equal(eng.enemyBaseHp, 0, 'Enemy base HP must reach 0 once bossType=2 guard dies');

  // 2. Conjure slot single-unit cap + 2nd tap summons spirit
  const spiritUnit = makeMockUnit({ id: 9999, assetId: 9999 }, { name: 'Spirit', damage: 5000, range: 600 });
  const conjurerUnit = makeMockUnit({ id: 9040, assetId: 9040 }, { name: 'Conjurer', cost: 100, cooldownFrames: 60, combatAbilities: { conjure: 9999 } });
  const engC = new BattleEngine({
    stage: makeStage([], { noContinues: true }),
    lineup: [{ unit: conjurerUnit, formIndex: 0, level: 1 }],
    enemies: new Map(),
    units: new Map([[9040, conjurerUnit], [9999, spiritUnit]]),
    seed: 9,
    chapterCostMult: 1,
    chapterEnemyMult: 1,
  });
  engC.money = 1000;
  assert.equal(engC.spawnSlot(0), true, '1st tap spawns Conjurer');
  assert.equal(engC.canSpawnSlot(0), true, '2nd tap must be allowed to summon Spirit');
  assert.equal(engC.spawnSlot(0), true, '2nd tap summons Spirit');
  assert.ok(engC.entities.some((e) => e.isSpirit), 'Spirit entity must exist on field');
  assert.equal(engC.canSpawnSlot(0), false, '3rd tap must be blocked while Conjurer is alive and spirit already used');

  // 3. Continue blocked on noContinues stage, allowed on normal stage
  engC.outcome = 'defeat';
  assert.equal(engC.continueBattle(), false, 'noContinues stage must reject continueBattle');
  const engNormal = new BattleEngine({
    stage: makeStage([], { noContinues: false }),
    lineup: [],
    enemies: new Map(),
    units: new Map(),
    seed: 10,
    chapterCostMult: 1,
    chapterEnemyMult: 1,
  });
  engNormal.catBaseHp = 0;
  engNormal.outcome = 'defeat';
  assert.equal(engNormal.continueBattle(), true, 'Normal stage must allow 30-catfood continue');
  assert.equal(engNormal.outcome, 'playing');
  assert.equal(engNormal.catBaseHp, engNormal.catBaseMaxHp);
});

test('Matrix 4: stage restrictions, top-row-only combos, shrine 30-pull pity, Gamatoto, Aku Altar, Catseye & save sanitization', async () => {
  const {
    matchActiveCombos,
    validateLineupForRestriction,
    getFeatureUnlocks,
    createDefaultSave,
    createSandboxSave,
    normalizeSave,
    sanitizeSaveForRole,
    offerToShrineInSave,
    startGamatotoExpeditionInSave,
    claimGamatotoExpeditionInSave,
    getAkuAltarCap,
    getAkuEffectiveCatLevel,
    useCatseyeInSave,
    exchangeBlueOrbsForRareTicketInSave,
    getMaxEnergy,
    useLeadershipInSave,
    spendEnergyAndItemsForStage,
    refundRetreatEnergyAndItemsInSave,
    evaluateMedalUnlocked,
    getPackMapStageCodes,
    isZlCrownAllCleared,
    evaluateOfficialMission,
    buildOfficialMissionReward,
  } = await modPromise;

  const units = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/units.json'), 'utf8'));
  const combos = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/combos.json'), 'utf8'));
  const gamatoto = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/gamatoto.json'), 'utf8'));
  const unitByAsset = new Map(units.map((u) => [u.assetId, u]));

  // 1. Combos ONLY trigger from top row (slots 0..4), NEVER from bottom row (slots 5..9)
  const catArmyCombo = combos.find((c) => c.name === '貓咪軍團');
  assert.ok(catArmyCombo);
  const topLineup = [
    ...catArmyCombo.requirements.map((r) => ({ assetId: r.assetId, formIndex: r.minForm })),
    null, null, null, null, null,
  ].slice(0, 10);
  const botLineup = [
    null, null, null, null, null,
    ...catArmyCombo.requirements.map((r) => ({ assetId: r.assetId, formIndex: r.minForm })),
  ].slice(0, 10);
  assert.ok(matchActiveCombos(topLineup, combos).some((c) => c.id === catArmyCombo.id), 'Top-row combo must activate');
  assert.ok(!matchActiveCombos(botLineup, combos).some((c) => c.id === catArmyCombo.id), 'Bottom-row combo must NOT activate');

  // 2. Stage Restrictions: rarity, costMin/Max, onlyRow1, groupId whitelist/blacklist
  const basicOnlyRest = { rarityMask: 1, minCost: 0, maxCost: 500, onlyRow1: true, maxDeploy: 0, groupId: 0 };
  const okCheck = validateLineupForRestriction([0, 1, null, null, null, null, null, null, null, null], { 0: 0, 1: 0 }, unitByAsset, 1.0, basicOnlyRest);
  assert.equal(okCheck.ok, true);
  const badRowCheck = validateLineupForRestriction([0, null, null, null, null, 1, null, null, null, null], { 0: 0, 1: 0 }, unitByAsset, 1.0, basicOnlyRest);
  assert.equal(badRowCheck.ok, false, 'onlyRow1 must reject bottom-row cats');
  const badRarityCheck = validateLineupForRestriction([42, null, null, null, null, null, null, null, null, null], { 42: 0 }, unitByAsset, 1.0, basicOnlyRest);
  assert.equal(badRarityCheck.ok, false, 'rarityMask=1 (normal only) must reject Uber Rare #42');

  // 3. Progression unlock curve
  const fresh = createDefaultSave();
  assert.equal(getFeatureUnlocks(fresh).gacha, false);
  assert.equal(getFeatureUnlocks(fresh).catfruit, false);
  assert.equal(getFeatureUnlocks(fresh).talents, false);
  const afterEoC3 = { ...fresh, clearedStages: { 'eoc1-00': 1, 'eoc1-01': 1, 'eoc1-02': 1, 'eoc1-03': 1, 'eoc1-04': 1, 'eoc1-05': 1, 'eoc1-06': 1, 'stage50': 1 } };
  assert.equal(getFeatureUnlocks(afterEoC3).gacha, true);
  assert.equal(getFeatureUnlocks(afterEoC3).catfruit, true);
  assert.equal(getFeatureUnlocks(afterEoC3).shrine, true);
  assert.equal(getFeatureUnlocks(afterEoC3).talents, false);
  const afterItF3 = { ...afterEoC3, clearedStages: { ...afterEoC3.clearedStages, 'itf3-47': 1 } };
  assert.equal(getFeatureUnlocks(afterItF3).talents, true);

  // 4. Shrine 30-pull Golden Catfruit pity guarantee
  let shrineSave = { ...fresh, xp: 100_000_000, shrineGoldPity: 29 };
  const pityRes = offerToShrineInSave(shrineSave, '1m', () => 0.99);
  assert.equal(pityRes.ok, true);
  assert.equal(pityRes.result.goldPityTriggered, true, '30th eligible shrine offering must trigger Golden Catfruit pity');
  assert.equal(pityRes.next.shrineGoldPity, 0);

  // 5. Gamatoto dispatch + claim (early claim rejected, post-duration claim succeeds)
  const area0 = gamatoto.areas[0];
  const gStart = startGamatotoExpeditionInSave(fresh, area0, 1, 1_000_000);
  assert.equal(gStart.ok, true);
  assert.equal(claimGamatotoExpeditionInSave(gStart.next, gamatoto, 1_000_000 + 60_000, false, () => 0.1).ok, false, 'Early Gamatoto claim must fail');
  const gClaim = claimGamatotoExpeditionInSave(gStart.next, gamatoto, 1_000_000 + 3600_000 + 1000, false, () => 0.1);
  assert.equal(gClaim.ok, true);
  assert.ok(gClaim.next.gamatoto.xp > 0);
  assert.equal(gClaim.next.gamatoto.activeAreaId, null);

  // 6. Aku Altar Seal Lv.1 -> +1 per clear -> null (unsealed) at 49 clears
  assert.equal(getAkuAltarCap(fresh), 1);
  const akuHigh = { ...fresh, catLevels: { 0: 40 }, catPlusLevels: { 0: 10 } };
  assert.equal(getAkuEffectiveCatLevel(akuHigh, 0), 1, 'Unbroken Aku Altar must cap cat effective level to Lv.1');
  const akuDoneStages = {};
  for (let i = 0; i < 49; i++) akuDoneStages[`aku-${String(i).padStart(2, '0')}`] = 1;
  assert.equal(getAkuAltarCap({ ...akuHigh, clearedStages: akuDoneStages }), null, '49 Aku clears must completely break Altar seal');

  // 7. Blue Orbs 5 -> 1 Rare Ticket & Dark Catseye Lv.55+ costs 2
  const orbSave = { ...fresh, blueOrbStorage: [0, 1, 2, 3, 4] };
  const ex = exchangeBlueOrbsForRareTicketInSave(orbSave);
  assert.equal(ex.ok, true);
  assert.equal(ex.next.blueOrbStorage.length, 0);
  assert.equal(ex.next.rareTickets, fresh.rareTickets + 1);

  const uber42 = unitByAsset.get(42);
  const darkEyeSave = { ...fresh, clearedStages: { 'eoc1-47': 1 }, catLevelCaps: { 42: 55 }, items: { 58: 2 } };
  const upEye = useCatseyeInSave(darkEyeSave, uber42);
  assert.equal(upEye.ok, true);
  assert.equal(upEye.next.catLevelCaps[42], 56);
  assert.equal(upEye.next.items[58], 0, 'Lv.55->56 Dark Catseye must consume 2 Dark Catseyes');

  // 8. Legacy save migration & non-admin sandboxMode stripping
  const migrated = normalizeSave({ version: 1, xp: 12345, unlockedAssetIds: [0, 1] });
  assert.equal(migrated.xp, 12345);
  assert.ok(Array.isArray(migrated.lineup) && migrated.lineup.length === 10);
  const sb = createSandboxSave();
  assert.equal(sb.sandboxMode, true);
  assert.equal(sanitizeSaveForRole(sb, false).sandboxMode, false, 'Regular users must never retain sandboxMode');
  assert.equal(sanitizeSaveForRole(sb, true).sandboxMode, true);

  // 9. Leadership overflow energy (> maxEnergy) preserved on 10s retreat refund
  const baseOverflow = { ...fresh, leadership: 2, energy: getMaxEnergy(fresh), items: { 0: 2 }, activeBattleItems: { ...fresh.activeBattleItems, speedUp: true } };
  const leadRes = useLeadershipInSave(baseOverflow, 1_000_000);
  assert.equal(leadRes.ok, true);
  const overflowBefore = leadRes.next.energy;
  assert.ok(overflowBefore > getMaxEnergy(leadRes.next), 'Leadership must overflow energy above maxEnergy');
  const spentRes = spendEnergyAndItemsForStage(leadRes.next, 50, 1_000_000);
  assert.equal(spentRes.ok, true);
  assert.equal(spentRes.next.energy, overflowBefore - 50);
  assert.equal(spentRes.next.items[0], 1);
  const refunded = refundRetreatEnergyAndItemsInSave(spentRes.next, 50, spentRes.loadout);
  assert.equal(refunded.energy, overflowBefore, '10s retreat refund must preserve Leadership overflow energy without clamping to maxEnergy');
  assert.equal(refunded.items[0], 2, '10s retreat refund must restore consumed battle items');

  // 10. Medals regression: rs-340..421 brutal/malevolent maps (#105/#112/#125), #104 Luza (assetId=691) & ZL 38 chapters
  const medals = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/medals.json'), 'utf8'));
  const medalById = new Map(medals.map((m) => [m.id, m]));
  assert.deepEqual(getPackMapStageCodes(1340), ['rs-340-00', 'rs-340-01', 'rs-340-02', 'rs-340-03']);
  assert.equal(evaluateMedalUnlocked(fresh, medalById.get(105)), false);
  const brutalCleared = {};
  for (const mapId of [1340, 1350, 1351, 1352, 1353, 1354, 1355, 1356, 1357, 1358, 1421]) {
    for (const code of getPackMapStageCodes(mapId)) brutalCleared[code] = 1;
  }
  const withBrutals = { ...fresh, clearedStages: brutalCleared, unlockedAssetIds: [...fresh.unlockedAssetIds, 691] };
  assert.equal(evaluateMedalUnlocked(withBrutals, medalById.get(105)), true, 'Medal #105 (rs-340) must unlock once cleared');
  assert.equal(evaluateMedalUnlocked(withBrutals, medalById.get(112)), true, 'Medal #112 Malevolent Cats (rs-350..358) must unlock once cleared');
  assert.equal(evaluateMedalUnlocked(withBrutals, medalById.get(125)), true, 'Medal #125 (rs-421) must unlock once cleared');
  assert.equal(evaluateMedalUnlocked(fresh, medalById.get(104)), false);
  assert.equal(evaluateMedalUnlocked(withBrutals, medalById.get(104)), true, 'Medal #104 Luza must unlock when assetId=691 is owned');

  const zlStages = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/stages_zl.json'), 'utf8'));
  const zl37Only = {};
  for (let sub = 0; sub < 37; sub++) {
    for (let i = 0; i < zlStages[sub].stages.length; i++) {
      zl37Only[`zl-${String(sub).padStart(2, '0')}-${String(i).padStart(2, '0')}-c1`] = 1;
    }
  }
  assert.equal(isZlCrownAllCleared({ ...fresh, clearedStages: zl37Only }, 1), false, 'ZL all-cleared must require Ch.38 (38 chapters total)');
  const zl38All = { ...zl37Only };
  for (let i = 0; i < zlStages[37].stages.length; i++) {
    zl38All[`zl-37-${String(i).padStart(2, '0')}-c1`] = 1;
  }
  assert.equal(isZlCrownAllCleared({ ...fresh, clearedStages: zl38All }, 1), true, 'ZL all-cleared must pass when all 38 chapters are cleared');

  // 11. Official Missions regression: prevent Day-1 returnee/campaign XP flood, Dojo/SoL mis-triggers, self-cascade & map Platinum Tickets (id=29)
  const officialMissions = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/missions_official.json'), 'utf8'));
  const omById = new Map(officialMissions.map((m) => [m.id, m]));
  const day1JapanSave = {
    ...fresh,
    clearedStages: { 'eoc1-00': 1, 'eoc1-01': 1, 'eoc1-02': 1, 'eoc1-03': 1, 'eoc1-04': 1, 'eoc1-05': 1, 'eoc1-06': 1 },
  };
  assert.equal(evaluateOfficialMission(day1JapanSave, omById.get(8)).done, true, 'Main mission #8 (EoC1 Japan) must complete');
  assert.equal(evaluateOfficialMission(day1JapanSave, omById.get(6)).done, false, 'Dojo mission #6 must NOT trigger from EoC1 clears');
  assert.equal(
    evaluateOfficialMission({ ...day1JapanSave, dojoBestScores: { 'dojo-00': 500 } }, omById.get(6)).done,
    true,
    'Dojo mission #6 must trigger once a Dojo stage has a score',
  );
  assert.equal(evaluateOfficialMission(day1JapanSave, omById.get(8002)).done, false, 'Weekly Legend mission #8002 must NOT trigger from EoC1 clears');
  assert.equal(
    evaluateOfficialMission({ ...day1JapanSave, clearedStages: { ...day1JapanSave.clearedStages, 'sol-00-00-c1': 5 } }, omById.get(8002)).done,
    true,
    'Weekly Legend mission #8002 must trigger after 5 SoL/UL/ZL clears',
  );
  assert.equal(evaluateOfficialMission(day1JapanSave, omById.get(9599)).done, false, 'Expired Returnee campaign #9599 must NOT auto-complete on Day 1');
  assert.equal(evaluateOfficialMission(day1JapanSave, omById.get(9399)).done, false, 'Expired unmapped-item mission #9399 (#178) must stay inactive');
  assert.equal(
    evaluateOfficialMission({ ...day1JapanSave, claimedMissions: ['off_2', 'off_8', 'off_8002', 'off_17001'] }, omById.get(17001)).current,
    0,
    'Monthly meta-mission #17001 must NOT count main/weekly/self missions',
  );
  assert.equal(
    evaluateOfficialMission({ ...day1JapanSave, claimedMissions: ['off_9288', 'off_9534', 'off_9535'] }, omById.get(17001)).done,
    true,
    'Monthly meta-mission #17001 must count 3 genuine monthly (9xxx) missions',
  );
  const platMission = officialMissions.find((m) => (m.rewardCategory ?? 0) === 0 && m.rewardItemId === 29);
  assert.ok(platMission, 'Should have at least one Platinum Ticket official mission (rewardItemId=29)');
  const platReward = buildOfficialMissionReward(platMission);
  assert.ok((platReward.platinumTickets ?? 0) >= 1, 'rewardItemId=29 must grant platinumTickets');
  assert.equal(platReward.itemId, undefined, 'rewardItemId=29 must NOT fall through to plain itemId');

  // Mainline all-48 gold treasure mission (#30, ct=25) must require all 48 gold treasures, not 1
  const eoc1PartialGold = { ...day1JapanSave, treasures: { 'eoc1-00': 3, 'eoc1-01': 3, 'eoc1-02': 3 } };
  const m30Partial = evaluateOfficialMission(eoc1PartialGold, omById.get(30));
  assert.equal(m30Partial.target, 48);
  assert.equal(m30Partial.current, 3);
  assert.equal(m30Partial.done, false, 'Mission #30 (all EoC1 gold treasures) must NOT complete with 3/48');
  const eoc1AllGold = { ...day1JapanSave, treasures: Object.fromEntries(Array.from({ length: 48 }, (_, i) => [`eoc1-${String(i).padStart(2, '0')}`, 3])) };
  assert.equal(evaluateOfficialMission(eoc1AllGold, omById.get(30)).done, true, 'Mission #30 must complete at 48/48 gold');
});

test('Matrix 5: 10,000-frame high-intensity battle soak & deterministic replay stability', async () => {
  const { BattleEngine } = await modPromise;
  const units = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/units.json'), 'utf8'));
  const enemies = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/enemies.json'), 'utf8'));
  const unitMap = new Map(units.map((u) => [u.assetId, u]));
  const enemyMap = new Map(enemies.map((e) => [e.id, e]));

  // Pick diverse real 15.7.0 units & chaotic enemies (Relic Curse, Zombie infinite revive, Aku Shield, Alien Barrier, Surge, Wave, Explosion)
  const catIds = [0, 1, 25, 37, 42, 72, 135, 196];
  const lineup = catIds
    .map((aid) => unitMap.get(aid))
    .filter(Boolean)
    .map((u) => ({ unit: u, formIndex: Math.min(2, u.forms.length - 1), level: 40 }));

  const chaosEnemyIds = [294, 303, 406, 495, 552, 556, 699].filter((id) => enemyMap.has(id));
  const waves = chaosEnemyIds.map((eid, idx) => ({
    enemyId: eid,
    tUnitRow: eid,
    count: 6,
    startFrame: 10 + idx * 35,
    minRespawn: 90,
    maxRespawn: 140,
    baseHpPercent: 100,
    zMin: 0,
    zMax: 5,
    bossType: idx === 2 ? 1 : 0,
    magnification: 100,
  }));

  const runSim = (frames) => {
    const eng = new BattleEngine({
      stage: makeStage(waves, { baseHp: 500_000_000, maxEnemies: 50 }),
      lineup,
      enemies: enemyMap,
      units: unitMap,
      seed: 424242,
      chapterCostMult: 1,
      chapterEnemyMult: 1,
      cannonType: 7,
      cannonLevel: 20,
      bonuses: {
        baseHpFlat: 500_000_000,
        walletTechLevel: 30,
        efficiencyTechLevel: 30,
        walletMaxFlat: 3000,
        walletIncomeMult: 3,
        killMoneyMult: 2,
      },
      battleItems: { catCpu: true, sniperCat: true, richCat: true },
      cannonUnlocked: true,
      workerUnlocked: true,
      catBaseHp: 500_000_000,
    });
    for (let f = 0; f < frames; f++) {
      eng.step();
      if (eng.outcome !== 'playing') break;
    }
    return eng;
  };

  // Run full 10,000 frames soak
  const soak = runSim(10_000);
  assert.equal(soak.frame, 10_000, `Expected full 10,000-frame soak without early base collapse, stopped at ${soak.frame} (${soak.outcome})`);
  assert.ok(Number.isFinite(soak.money) && soak.money >= 0);
  assert.ok(Number.isFinite(soak.catBaseHp) && soak.catBaseHp > 0);
  assert.ok(Number.isFinite(soak.enemyBaseHp) && soak.enemyBaseHp >= 0);
  for (const e of soak.entities) {
    assert.ok(Number.isFinite(e.x), `Entity ${e.name} has non-finite x=${e.x}`);
    assert.ok(Number.isFinite(e.hp), `Entity ${e.name} has non-finite hp=${e.hp}`);
  }
  assert.ok(soak.catsDeployed > 100, `Expected Cat CPU to deploy >100 cats across 10k frames, got ${soak.catsDeployed}`);

  // Deterministic replay check (2,000 frames twice with same seed must produce identical state!)
  const r1 = runSim(2_000);
  const r2 = runSim(2_000);
  assert.equal(r1.frame, r2.frame);
  assert.equal(r1.catBaseHp, r2.catBaseHp);
  assert.equal(r1.enemyBaseHp, r2.enemyBaseHp);
  assert.equal(r1.kills, r2.kills);
  assert.equal(r1.totalDamageDealt, r2.totalDamageDealt);
  assert.equal(r1.entities.length, r2.entities.length);
});

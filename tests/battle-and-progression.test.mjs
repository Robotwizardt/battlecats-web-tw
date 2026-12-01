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
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-unit-test-'));

async function loadTsBundle() {
  const entry = path.join(tmpDir, 'entry.ts');
  const outFile = path.join(tmpDir, 'bundle.mjs');
  fs.writeFileSync(
    entry,
    `
      export { BattleEngine } from ${JSON.stringify(path.join(ROOT, 'src/engine/battle/battleEngine.ts'))};
      export { applyOnHitProcs, calculateHitDamage, applyDefenderResistance } from ${JSON.stringify(path.join(ROOT, 'src/engine/battle/abilities.ts'))};
      export { SeededRng } from ${JSON.stringify(path.join(ROOT, 'src/engine/battle/rng.ts'))};
      export { getLevelMultiplier } from ${JSON.stringify(path.join(ROOT, 'src/engine/battle/stats.ts'))};
      export { applyTalentsToUnit } from ${JSON.stringify(path.join(ROOT, 'src/game/talents.ts'))};
      export { applyTalentOrbsToUnit } from ${JSON.stringify(path.join(ROOT, 'src/game/talentOrbs.ts'))};
      export { executeGachaRoll } from ${JSON.stringify(path.join(ROOT, 'src/game/gacha.ts'))};
      export { evaluateTrack, evaluatePose } from ${JSON.stringify(path.join(ROOT, 'src/engine/anim/player.ts'))};
      export {
        getAnimCacheStats,
        setAnimCacheLimit,
        clearAnimCache,
        pinAnimKeys,
        unpinAnimKeys,
      } from ${JSON.stringify(path.join(ROOT, 'src/engine/anim/loader.ts'))};
      export {
        EMPTY_ORB_SLOT,
        createDefaultSave,
        normalizeSave,
        equipTalentOrbInSave,
        unequipTalentOrbInSave,
        combineTalentOrbsInSave,
        claimUserRankRewardInSave,
        upgradeCatInSave,
        upgradeCatBulkInSave,
        resolveStorageItemInSave,
        upgradeCannonInSave,
        upgradeOtotoPartInSave,
        applyArchiveVictoryToSave,
      } from ${JSON.stringify(path.join(ROOT, 'src/game/saveStore.ts'))};
    `,
    'utf8',
  );
  await esbuild.build({
    entryPoints: [entry],
    outfile: outFile,
    bundle: true,
    format: 'esm',
    platform: 'node',
    target: 'node24',
    logLevel: 'silent',
  });
  return import(pathToFileURL(outFile).href);
}

const modPromise = loadTsBundle();

test.after(() => {
  fs.rmSync(tmpDir, { recursive: true, force: true });
});

test('Data integrity: strengthen multipliers, surge/warp/burrow ranges, orb text & cross-platform audio', () => {
  const units = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/units.json'), 'utf8'));
  const enemies = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/enemies.json'), 'utf8'));
  const orbsData = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/talent_orbs.json'), 'utf8'));

  let unitStrengthenCount = 0;
  for (const u of units) {
    for (const f of u.forms ?? []) {
      const st = f.combatAbilities?.strengthen;
      if (st) {
        unitStrengthenCount++;
        assert.ok(st.multiplier > 0, `Unit ${u.id} strengthen multiplier must be > 0`);
      }
    }
  }
  assert.ok(unitStrengthenCount >= 80, `Expected >=80 unit strengthens, got ${unitStrengthenCount}`);

  let enemyStrengthenCount = 0;
  for (const e of enemies) {
    const st = e.combatAbilities?.strengthen;
    if (st) {
      enemyStrengthenCount++;
      assert.ok(st.multiplier > 0, `Enemy ${e.id} strengthen multiplier must be > 0`);
    }
  }
  assert.ok(enemyStrengthenCount >= 30, `Expected >=30 enemy strengthens, got ${enemyStrengthenCount}`);

  // Verify 1/4 range unit conversion on known enemies
  const zoge = enemies.find((e) => e.id === 284);
  assert.equal(zoge?.combatAbilities?.burrow?.distance, 500);
  const starPeng = enemies.find((e) => e.id === 361);
  assert.equal(starPeng?.combatAbilities?.warp?.minDist, 500);
  const gardeneel = enemies.find((e) => e.id === 444);
  assert.equal(gardeneel?.combatAbilities?.warp?.minDist, -1375);

  // Verify death mini-surge orb copy
  const deathSurgeOrbs = (orbsData.orbs ?? []).filter((o) => o.content === 13);
  assert.ok(deathSurgeOrbs.length >= 5);
  for (const o of deathSurgeOrbs) {
    assert.match(o.description, /死亡時有 \d+% 機率產生 Lv\.1 小烈波（30 幀）/);
  }

  // Verify universal MP3 audio exports exist (iOS/Safari compatible)
  const audioDir = path.join(ROOT, 'public/assets/audio');
  const mp3Files = fs.readdirSync(audioDir).filter((f) => f.endsWith('.mp3'));
  assert.ok(mp3Files.length >= 190, `Expected >=190 MP3 files, got ${mp3Files.length}`);
  assert.ok(fs.existsSync(path.join(audioDir, '000.mp3')), 'Title BGM 000.mp3 must exist');
  assert.ok(fs.existsSync(path.join(audioDir, '011.mp3')), 'Deploy SFX 011.mp3 must exist');
});

test('NP Talents: strengthen threshold is remaining HP (100 - p1) and CC procs are additive', async () => {
  const { applyTalentsToUnit } = await modPromise;
  const baseForm = {
    name: 'TestCat',
    description: '',
    icon: '',
    hp: 10000,
    damage: 2000,
    range: 200,
    cost: 600,
    speed: 10,
    kbs: 3,
    width: 320,
    collisionStart: 0,
    areaAttack: true,
    cooldownFrames: 120,
    cooldownSeconds: 4,
    attackInterval: 60,
    foreswing: 10,
    attacks: [{ damage: 2000, foreswing: 10, useAbility: true }],
    targets: ['红'],
    abilities: [],
    combatAbilities: {
      freeze: { prob: 30, duration: 60 },
    },
  };
  const unit = {
    id: 999,
    assetId: 999,
    name: 'TestCat',
    rarity: 'uber',
    rarityLabel: '超激稀有',
    icon: '',
    upgradeCosts: [],
    levelCurve: [],
    forms: [baseForm, baseForm, baseForm],
  };
  const talentDefs = [
    {
      slotIndex: 0,
      abilityId: 10, // Strengthen: p1 = HP lost % (67 => triggers at 33% remaining HP)
      maxLv: 10,
      min1: 67,
      max1: 67,
      min2: 50,
      max2: 200,
      min3: 0,
      max3: 0,
      min4: 0,
      max4: 0,
      textId: 0,
      description: '',
      npCosts: [],
      isUltra: false,
    },
    {
      slotIndex: 1,
      abilityId: 2, // Freeze: additive +20% prob, +30f duration
      maxLv: 10,
      min1: 2,
      max1: 20,
      min2: 10,
      max2: 30,
      min3: 0,
      max3: 0,
      min4: 0,
      max4: 0,
      textId: 0,
      description: '',
      npCosts: [],
      isUltra: false,
    },
  ];

  const out = applyTalentsToUnit(unit, 2, talentDefs, { 0: 10, 1: 10 });
  const tf = out.forms[2];
  assert.equal(tf.combatAbilities.strengthen?.hpPercent, 33);
  assert.equal(tf.combatAbilities.strengthen?.multiplier, 200);
  assert.equal(tf.combatAbilities.freeze?.prob, 50);
  assert.equal(tf.combatAbilities.freeze?.duration, 90);
});

test('BattleEngine: wave/surge/explosion respect defender resistance, strengthen/weaken & foundation reduction', async () => {
  const { BattleEngine } = await modPromise;
  const dummyStage = {
    id: 1,
    code: 'test-1',
    name: 'Test Stage',
    width: 3000,
    baseHp: 100000,
    maxEnemies: 10,
    bgId: 0,
    castleId: 0,
    bgmId: 3,
    bossBgmId: -1,
    bossBgmHpPercent: 0,
    noContinues: false,
    energy: 0,
    minSpawnInterval: 30,
    maxSpawnInterval: 30,
    waves: [],
  };
  const catForm = {
    name: 'RedTank',
    description: '',
    icon: '',
    hp: 50000,
    damage: 100,
    range: 140,
    cost: 100,
    speed: 10,
    kbs: 1,
    width: 320,
    collisionStart: 0,
    areaAttack: false,
    cooldownFrames: 60,
    cooldownSeconds: 2,
    attackInterval: 30,
    foreswing: 5,
    attacks: [{ damage: 100, foreswing: 5, useAbility: true }],
    targets: ['红'],
    abilities: [],
    combatAbilities: { resistant: true },
  };
  const catUnit = {
    id: 1,
    assetId: 0,
    name: 'RedTank',
    rarity: 'normal',
    rarityLabel: '基本',
    icon: '',
    upgradeCosts: [],
    levelCurve: [],
    forms: [catForm],
  };
  const engine = new BattleEngine({
    stage: dummyStage,
    lineup: [{ unit: catUnit, formIndex: 0, level: 1 }],
    enemies: new Map(),
    units: new Map([[0, catUnit]]),
    seed: 12345,
    chapterCostMult: 1,
    chapterEnemyMult: 1,
    catBaseHp: 0,
    foundationType: 1,
    foundationLevel: 20, // 20% resistance vs trait
    foundationTrait: '红',
  });
  engine.money = 1000;
  assert.equal(engine.spawnSlot(0), true);
  const cat = engine.entities.find((e) => e.side === 'cat');
  assert.ok(cat);
  const startHp = cat.hp;

  // Inject a Red enemy surge with strengthen (+100%) hitting our Red-resistant cat (1/4 dmg)
  engine.surges.push({
    id: 1,
    side: 'enemy',
    x: cat.x,
    remainingFrames: 10,
    tickTimer: 0,
    damage: 4000, // with +100% strengthen = 8000 -> resistant 1/4 = 2000
    attackerAbilities: { strengthen: { hpPercent: 50, multiplier: 100 } },
    attackerTargets: [],
    attackerTraits: ['红'],
    attackerCursed: false,
    attackerStrengthened: true,
    attackerWeakenMult: null,
    counteredUids: new Set(),
  });
  engine.step();
  assert.equal(startHp - cat.hp, 2000, 'Surge damage should apply strengthen (+100%) and resistant (1/4)');

  // Verify cat base foundation trait reduction on wave base hit
  const baseBefore = engine.catBaseHp;
  engine.waves.push({
    id: 2,
    side: 'enemy',
    dir: 1,
    originX: engine.catBaseX,
    currentLevel: 0,
    maxLevel: 1,
    stepTimer: 0,
    damage: 1000,
    isMini: false,
    hitUids: new Set(),
    blocked: false,
    attackerAbilities: {},
    attackerTargets: [],
    attackerTraits: ['红'],
    attackerCursed: false,
    attackerStrengthened: false,
    attackerWeakenMult: null,
  });
  engine.step();
  assert.equal(baseBefore - engine.catBaseHp, 800, 'Lv.20 Red Foundation should reduce Red wave base dmg by 20%');
});

test('Talent Orbs: EMPTY_ORB_SLOT=-1, v12 migration, Orb #0 equip/merge, TF-only & normal mode drops', async () => {
  const {
    EMPTY_ORB_SLOT,
    createDefaultSave,
    normalizeSave,
    equipTalentOrbInSave,
    unequipTalentOrbInSave,
    combineTalentOrbsInSave,
    applyTalentOrbsToUnit,
    applyArchiveVictoryToSave,
  } = await modPromise;

  const orbsData = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/talent_orbs.json'), 'utf8'));
  const orb0 = orbsData.orbs.find((o) => o.id === 0);
  assert.ok(orb0, 'Orb #0 must exist');
  assert.equal(EMPTY_ORB_SLOT, -1);

  // Pick a real cat assetId that has >= 1 orb slot
  const orbAssetId = Number(Object.keys(orbsData.slotsByAsset)[0]);
  assert.ok(Number.isFinite(orbAssetId));

  // v12 legacy save migration: [0] pruned as all-empty, [0, 5] -> [-1, 5]
  const legacyV12 = { ...createDefaultSave(), version: 12, catEquippedOrbs: { [orbAssetId]: [0], [orbAssetId + 1]: [0, 5] } };
  const migrated = normalizeSave(legacyV12);
  assert.equal(migrated.version, 13);
  assert.equal(migrated.catEquippedOrbs[orbAssetId], undefined);
  assert.deepEqual(migrated.catEquippedOrbs[orbAssetId + 1], [-1, 5]);

  // Equip Orb #0, prevent duplicate equip, merge 2->1, unequip
  let save = createDefaultSave();
  save.sandboxMode = false;
  save.np = 100;
  save.catLevels[orbAssetId] = 20;
  save.catForms[orbAssetId] = 2;
  save.talentOrbsOwned[0] = 3;

  const eq1 = equipTalentOrbInSave(save, orbAssetId, 0, 0, orbsData);
  assert.equal(eq1.ok, true);
  assert.equal(eq1.next.catEquippedOrbs[orbAssetId][0], 0);
  assert.equal(eq1.next.talentOrbsOwned[0], 2);

  // Re-equipping same orb into same slot must be blocked without consuming
  const eqDup = equipTalentOrbInSave(eq1.next, orbAssetId, 0, 0, orbsData);
  assert.equal(eqDup.ok, false);
  assert.equal(eqDup.next.talentOrbsOwned[0], 2);

  // Merge 2 of Orb #0 (D -> C)
  const merged = combineTalentOrbsInSave(eq1.next, orb0, orbsData);
  assert.equal(merged.ok, true);
  assert.equal(merged.next.talentOrbsOwned[0] ?? 0, 0);
  assert.ok(merged.nextOrb && merged.next.talentOrbsOwned[merged.nextOrb.id] === 1);

  // Unequip Orb #0
  const uneq = unequipTalentOrbInSave(merged.next, orbAssetId, 0, orbsData);
  assert.equal(uneq.ok, true);
  assert.equal(uneq.next.catEquippedOrbs[orbAssetId], undefined);
  assert.equal(uneq.next.talentOrbsOwned[0], 1);

  // TF-only check in applyTalentOrbsToUnit
  const form = {
    name: 'Test',
    description: '',
    icon: '',
    hp: 100,
    damage: 10,
    range: 140,
    cost: 50,
    speed: 10,
    kbs: 3,
    width: 320,
    collisionStart: 0,
    areaAttack: false,
    cooldownFrames: 60,
    cooldownSeconds: 2,
    attackInterval: 30,
    foreswing: 5,
    attacks: [{ damage: 10, foreswing: 5, useAbility: true }],
    targets: ['红'],
    abilities: [],
    combatAbilities: {},
  };
  const dummyUnit = {
    id: 1,
    assetId: orbAssetId,
    name: 'Test',
    rarity: 'rare',
    rarityLabel: '稀有',
    icon: '',
    upgradeCosts: [],
    levelCurve: [],
    forms: [form, form, form],
  };
  const form1NoOrb = applyTalentOrbsToUnit(dummyUnit, 1, [0], orbsData);
  assert.equal(form1NoOrb.forms[1].combatAbilities.orbEffects, undefined);
  const form2WithOrb = applyTalentOrbsToUnit(dummyUnit, 2, [0], orbsData);
  assert.ok((form2WithOrb.forms[2].combatAbilities.orbEffects?.atkUpByTrait?.['红'] ?? 0) > 0);

  // Normal mode orb drop after clearing ItF 3 Moon (itf3-47)
  let normalSave = createDefaultSave();
  normalSave.sandboxMode = false;
  normalSave.clearedStages['itf3-47'] = 1;
  const archiveStage = {
    id: 1,
    code: 'arch-test',
    name: 'Archive Test',
    category: 'event',
    mapName: 'Test Map',
    width: 3000,
    baseHp: 1000,
    maxEnemies: 5,
    bgId: 0,
    castleId: 0,
    bgmId: 3,
    bossBgmId: -1,
    bossBgmHpPercent: 0,
    noContinues: false,
    energy: 0,
    minSpawnInterval: 30,
    maxSpawnInterval: 30,
    waves: [],
  };
  const dropRes = applyArchiveVictoryToSave(normalSave, archiveStage, 1, () => 0.01);
  assert.ok(dropRes.reward.droppedOrbId !== undefined, 'Expected normal mode orb drop after itf3-47');
});

test('User Rank high-tier rewards & Ototo normal cannon id=0 upgrade guard', async () => {
  const { createDefaultSave, claimUserRankRewardInSave, upgradeCannonInSave, upgradeOtotoPartInSave } = await modPromise;
  let save = createDefaultSave();
  save.sandboxMode = false;
  // Give enough cat levels so computeUserRank(save) >= 20000
  save.unlockedAssetIds = Array.from({ length: 400 }, (_, i) => i);
  for (let i = 0; i < 400; i++) save.catLevels[i] = 50;

  // rid=29 Platinum Ticket, rid=140 Ammonite, rid=187 Brick Z
  const r29 = claimUserRankRewardInSave(save, { rank: 10000, rewardId: 29, amount: 1, description: '白金券' });
  assert.equal(r29.ok, true);
  assert.equal(r29.next.platinumTickets, 1);

  const r140 = claimUserRankRewardInSave(r29.next, { rank: 10100, rewardId: 140, amount: 10, description: '菊石' });
  assert.equal(r140.ok, true);
  assert.equal(r140.next.items[140], 10);

  const r187 = claimUserRankRewardInSave(r140.next, { rank: 10200, rewardId: 187, amount: 3, description: '紅磚Z' });
  assert.equal(r187.ok, true);
  assert.equal(r187.next.items[187], 3);

  // 10 Platinum Shards (rid=157) auto-convert into 1 Platinum Ticket
  let shardSave = r187.next;
  for (let i = 0; i < 10; i++) {
    const res = claimUserRankRewardInSave(shardSave, {
      rank: 11000 + i * 100,
      rewardId: 157,
      amount: 1,
      description: '白金券碎片',
    });
    assert.equal(res.ok, true);
    shardSave = res.next;
  }
  assert.equal(shardSave.platinumTickets, 2);
  assert.equal(shardSave.items[157] ?? 0, 0);

  // Ototo cannon id=0 (normal cannon) cannot be upgraded via Ototo screen
  const cannons = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/cannons.json'), 'utf8'));
  const normalCannon = cannons.find((c) => c.id === 0);
  const blockGun = upgradeCannonInSave(save, normalCannon);
  assert.equal(blockGun.ok, false);
  const blockGun2 = upgradeOtotoPartInSave(save, normalCannon, 'gun');
  assert.equal(blockGun2.ok, false);

  // Foundation id=0 Lv.1->2 requires materials and succeeds when materials are present
  const foundSave = createDefaultSave();
  foundSave.items[85] = 20;
  foundSave.items[86] = 20;
  foundSave.items[87] = 20;
  foundSave.items[88] = 20;
  const fUp = upgradeOtotoPartInSave(foundSave, normalCannon, 'foundation');
  assert.equal(fUp.ok, true);
  assert.equal(fUp.next.foundationLevels[0], 2);
});


test('Anim engine: evaluateTrack binary search & evaluatePose frame cache reuse', async () => {
  const { evaluateTrack, evaluatePose } = await modPromise;
  const track = {
    partId: 0,
    modId: 4,
    loop: 1,
    minVal: 0,
    maxVal: 0,
    keyframes: [
      [0, 0, 0, 0],
      [10, 100, 0, 0],
      [10, 200, 0, 0], // duplicate timestamp step
      [20, 300, 0, 0],
    ],
  };
  assert.equal(evaluateTrack(track, 0), 0);
  assert.equal(evaluateTrack(track, 5), 50);
  assert.equal(evaluateTrack(track, 10), 200);
  assert.equal(evaluateTrack(track, 15), 250);
  assert.equal(evaluateTrack(track, 25), 300);

  const bundle = {
    key: 'test_cat',
    image: '',
    cuts: [{ x: 0, y: 0, w: 32, h: 32 }],
    model: {
      scaleUnit: 1000,
      angleUnit: 3600,
      opacityUnit: 255,
      baseX: 0,
      baseY: 0,
      parts: [
        {
          parent: -1,
          unitId: 0,
          imgcut: 0,
          zDepth: 0,
          posX: 0,
          posY: 0,
          pivX: 0,
          pivY: 0,
          scaleX: 1000,
          scaleY: 1000,
          angle: 0,
          opacity: 255,
          glow: 0,
          name: 'root',
        },
      ],
    },
    anims: {},
  };
  const anim = { id: '00', label: 'walk', duration: 20, tracks: [track] };
  const pose1 = evaluatePose(bundle, anim, 5);
  const pose2 = evaluatePose(bundle, anim, 5);
  // Exact same array reference returned from WeakMap pose cache
  assert.strictEqual(pose1, pose2);
  assert.equal(pose1[0].matrix[4], 50);
});


test('Bulk upgrade (+10): spends exact XP and respects level cap', async () => {
  const { createDefaultSave, upgradeCatBulkInSave } = await modPromise;
  const units = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/units.json'), 'utf8'));
  const cat0 = units.find((u) => u.assetId === 0);
  assert.ok(cat0);

  let save = createDefaultSave();
  save.sandboxMode = false;
  save.xp = 1_000_000;
  save.catLevels[0] = 1;
  // Default cap without EoC1 Moon clear is Lv.10, so +10 from Lv.1 should gain exactly 9 levels (to Lv.10)
  const bulk1 = upgradeCatBulkInSave(save, cat0, 10);
  assert.equal(bulk1.ok, true);
  assert.equal(bulk1.levelsGained, 9);
  assert.equal(bulk1.next.catLevels[0], 10);
  assert.ok(bulk1.xpSpent > 0 && bulk1.next.xp === save.xp - bulk1.xpSpent);

  // Calling again at cap must return ok=false, 0 levels
  const bulk2 = upgradeCatBulkInSave(bulk1.next, cat0, 10);
  assert.equal(bulk2.ok, false);
  assert.equal(bulk2.levelsGained, 0);
});


test('Batch A: Combos exclude 126 deprecated rows, all 26 orb contents active, speedUp %, 0-speed turrets & 11-pull preserves Legend Rare', async () => {
  const { BattleEngine, applyTalentOrbsToUnit, createDefaultSave, executeGachaRoll } = await modPromise;

  // 1. Combos count: 391 - 126 retired (col[1] < 0) = 265 active official combos; no duplicate 5-cat 貓咪軍團
  const combos = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/combos.json'), 'utf8'));
  assert.ok(combos.length >= 250 && combos.length <= 280, `Expected ~265 active combos, got ${combos.length}`);
  const catArmyCombos = combos.filter((c) => c.name === '貓咪軍團');
  assert.equal(catArmyCombos.length, 1, `Expected 1 active 貓咪軍團 combo, got ${catArmyCombos.length}`);

  // 2. Units & Catfruit Traditional Chinese normalization
  const units = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/units.json'), 'utf8'));
  const simpFallbackUnits = units.filter((u) => (u.forms ?? []).some((f) => /猫 \d+ 第\d+形态/.test(f.name || '')));
  assert.equal(simpFallbackUnits.length, 0, 'No unit form should use simplified fallback name');
  const catfruit = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/stages_catfruit.json'), 'utf8'));
  assert.equal(catfruit.some((s) => (s.name || '').includes('の')), false, 'Catfruit stage titles should not contain の');

  // 3. All 26 orb contents produce concrete OrbCombatEffects
  const orbsData = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/talent_orbs.json'), 'utf8'));
  const dummyForm = {
    name: 'OrbTester',
    description: '',
    icon: '',
    hp: 10000,
    damage: 1000,
    range: 200,
    cost: 100,
    speed: 10,
    kbs: 2,
    width: 320,
    collisionStart: 0,
    areaAttack: true,
    cooldownFrames: 60,
    cooldownSeconds: 2,
    attackInterval: 30,
    foreswing: 5,
    attacks: [{ damage: 1000, foreswing: 5, useAbility: true }],
    targets: ['红'],
    abilities: [],
    combatAbilities: {},
  };
  const dummyUnit = { id: 1, assetId: 0, name: 'OrbTester', rarity: 'rare', rarityLabel: '稀有', icon: '', upgradeCosts: [], levelCurve: [], forms: [dummyForm, dummyForm, dummyForm] };

  for (let c = 0; c <= 25; c++) {
    const sampleOrb = orbsData.orbs.find((o) => o.content === c && o.gradeId === 4);
    assert.ok(sampleOrb, `Missing S-grade orb for content=${c}`);
    const resUnit = applyTalentOrbsToUnit(dummyUnit, 2, [sampleOrb.id], orbsData);
    const eff = resUnit.forms[2].combatAbilities.orbEffects;
    assert.ok(eff && Object.keys(eff).length > 0, `Orb content=${c} (${sampleOrb.contentName}) must apply effects`);
  }

  // 4. Speed orb (content=11, S=15%) multiplies speed instead of flat +15
  const speedOrbS = orbsData.orbs.find((o) => o.content === 11 && o.gradeId === 4);
  const fastUnit = applyTalentOrbsToUnit(dummyUnit, 2, [speedOrbS.id], orbsData);
  // 5. 0-speed dummy placeholder (damage=0, range=0) is skipped; 0-speed combat turret stays anchored at enemyBaseX
  const dummyBaseEnemy = {
    id: 574, tUnitRow: 574, name: 'ダミー', hp: 100000, damage: 0, range: 0, speed: 0, kbs: 1,
    width: 320, collisionStart: 0, money: 0, areaAttack: false, foreswing: 0, attackInterval: 30,
    attacks: [{ damage: 0, foreswing: 1, useAbility: false }], description: '', traits: [], combatAbilities: {},
  };
  const surgeTurretEnemy = {
    id: 524, tUnitRow: 524, name: 'ダミー', hp: 1500, damage: 120, range: 2000, speed: 0, kbs: 1,
    width: 320, collisionStart: 0, money: 0, areaAttack: true, foreswing: 10, attackInterval: 90,
    attacks: [{ damage: 120, foreswing: 10, useAbility: true }], description: '', traits: [], combatAbilities: {},
  };
  const stage = {
    id: 1, code: 'aku-test', name: 'Aku Test', width: 3000, baseHp: 100000, maxEnemies: 10,
    bgId: 0, castleId: 0, bgmId: 3, bossBgmId: -1, bossBgmHpPercent: 0, noContinues: false,
    energy: 0, minSpawnInterval: 10, maxSpawnInterval: 10,
    waves: [
      { enemyId: 574, tUnitRow: 574, count: 1, startFrame: 1, minRespawn: 1, maxRespawn: 1, baseHpPercent: 100, zMin: 0, zMax: 0, bossType: 0, magnification: 100 },
      { enemyId: 524, tUnitRow: 524, count: 1, startFrame: 1, minRespawn: 1, maxRespawn: 1, baseHpPercent: 100, zMin: 0, zMax: 0, bossType: 0, magnification: 100 },
    ],
  };
  const eng = new BattleEngine({
    stage,
    lineup: [{ unit: fastUnit, formIndex: 2, level: 1 }],
    enemies: new Map([[574, dummyBaseEnemy], [524, surgeTurretEnemy]]),
    units: new Map([[0, fastUnit]]),
    seed: 99,
    chapterCostMult: 1,
    chapterEnemyMult: 1,
    catBaseHp: 0,
  });
  eng.money = 1000;
  assert.equal(eng.spawnSlot(0), true);
  const spawnedCat = eng.entities.find((e) => e.side === 'cat');
  // Base speed 10 * 1.15 = 12 (NOT 10 + 15 = 25!)
  assert.equal(spawnedCat.speed, 12, `Expected 10 * 1.15 = 12 speed, got ${spawnedCat.speed}`);

  for (let i = 0; i < 20; i++) eng.step();
  assert.equal(eng.entities.some((e) => e.entityId === 574), false, '0-dmg/0-range dummy base placeholder must not spawn as a blocker');
  const turret = eng.entities.find((e) => e.entityId === 524);
  assert.ok(turret, '0-speed combat turret must spawn');
  assert.equal(turret.speed, 0);
  assert.equal(turret.x, eng.enemyBaseX, '0-speed combat turret must stay anchored at enemyBaseX');

  // 6. 11-pull guaranteed Uber must NOT downgrade a natural Legend Rare on slot 11
  const mockPool = {
    id: 'test',
    name: 'Test Legend Banner',
    subtitle: '',
    currency: 'catfood',
    ticketType: 'rareTicket',
    singleCost: 150,
    multiCost: 1500,
    multiCount: 11,
    guaranteedUber: true,
    rates: { rare: 0, super_rare: 0, uber_rare: 0, legend_rare: 100 },
    pools: { rare: [37], super_rare: [38], uber_rare: [72], legend_rare: [448] },
  };
  const unitMap = new Map(units.map((u) => [u.assetId, u]));
  const gachaSave = { ...createDefaultSave(), catfood: 1500 };
  const roll = executeGachaRoll(gachaSave, mockPool, unitMap, 'multi', false, () => 0.1);
  assert.equal(roll.ok, true);
  assert.equal(roll.items.length, 11);
  assert.equal(roll.items[10].rarity, 'legend_rare', '11th pull Legend Rare must not be overwritten with uber_rare');
});

test('Round 2 Batch 1: enemy curse/savage/dodge, enemy curse blocks CC/warp, infinite burrow/revive, level curve & Crazed TF guard', async () => {
  const {
    BattleEngine,
    applyOnHitProcs,
    calculateHitDamage,
    applyDefenderResistance,
    SeededRng,
    getLevelMultiplier,
    createDefaultSave,
    upgradeCatInSave,
    resolveStorageItemInSave,
  } = await modPromise;

  const enemies = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/enemies.json'), 'utf8'));
  const units = JSON.parse(fs.readFileSync(path.join(ROOT, 'public/data/units.json'), 'utf8'));

  // 1. Enemy curse (34), savageBlow (7), dodge (2), infinite burrow (2) & revive (7), unit villainSlayer (3)
  assert.equal(enemies.filter((e) => e.combatAbilities?.curse).length, 34);
  assert.equal(enemies.filter((e) => e.combatAbilities?.savageBlow).length, 7);
  assert.equal(enemies.filter((e) => e.combatAbilities?.dodge).length, 2);
  const relicBun = enemies.find((e) => e.id === 406);
  assert.deepEqual(relicBun.combatAbilities.curse, { prob: 100, duration: 300 });
  const zyclone = enemies.find((e) => e.id === 294);
  assert.equal(zyclone.combatAbilities.revive.count, -1);
  const missHaka = enemies.find((e) => e.id === 303);
  assert.equal(missHaka.combatAbilities.burrow.count, -1);
  const villainSlayers = units.flatMap((u) => u.forms.filter((f) => f.combatAbilities?.villainSlayer));
  assert.equal(villainSlayers.length, 3);

  // 2. Cursed enemy cannot apply KB / Freeze / Slow / Weaken / Curse
  const rng = new SeededRng(7);
  const dummyCat = {
    side: 'cat', traits: [], targets: [], abilities: {},
    curseTimer: 0, freezeTimer: 0, slowTimer: 0, weakenTimer: 0, weakenMultiplier: 100,
  };
  const cursedProc = applyOnHitProcs(
    'enemy',
    {
      knockback: { prob: 100 },
      freeze: { prob: 100, duration: 120 },
      slow: { prob: 100, duration: 120 },
      weaken: { prob: 100, duration: 120, multiplier: 50 },
      curse: { prob: 100, duration: 120 },
    },
    [],
    true, // enemy is cursed!
    dummyCat,
    rng,
  );
  assert.equal(cursedProc.triggeredKb, false, 'Cursed enemy must not trigger KB');
  assert.equal(dummyCat.freezeTimer, 0, 'Cursed enemy must not freeze');
  assert.equal(dummyCat.slowTimer, 0, 'Cursed enemy must not slow');
  assert.equal(dummyCat.weakenTimer, 0, 'Cursed enemy must not weaken');
  assert.equal(dummyCat.curseTimer, 0, 'Cursed enemy must not curse');

  // 3. Infinite revive (-1) revives more than once until Zombie Killer cancels it
  const infZombie = {
    id: 294, tUnitRow: 294, name: '不死旋風', hp: 100, damage: 1, range: 100, speed: 5, kbs: 1,
    width: 320, collisionStart: 0, money: 10, areaAttack: false, foreswing: 10, attackInterval: 60,
    attacks: [{ damage: 1, foreswing: 10, useAbility: true }], description: '', traits: ['僵尸'],
    combatAbilities: { revive: { count: -1, time: 15, hpPercent: 100 } },
  };
  const stageZ = {
    id: 1, code: 'z-test', name: 'Z Test', width: 3000, baseHp: 100000, maxEnemies: 10,
    bgId: 0, castleId: 0, bgmId: 3, bossBgmId: -1, bossBgmHpPercent: 0, noContinues: false,
    energy: 0, minSpawnInterval: 10, maxSpawnInterval: 10,
    waves: [{ enemyId: 294, tUnitRow: 294, count: 1, startFrame: 1, minRespawn: 1, maxRespawn: 1, baseHpPercent: 100, zMin: 0, zMax: 0, bossType: 0, magnification: 100 }],
  };
  const engZ = new BattleEngine({
    stage: stageZ,
    lineup: [],
    enemies: new Map([[294, infZombie]]),
    units: new Map(),
    seed: 11,
    chapterCostMult: 1,
    chapterEnemyMult: 1,
    catBaseHp: 0,
  });
  for (let i = 0; i < 5; i++) engZ.step();
  const zEnt = engZ.entities.find((e) => e.side === 'enemy');
  assert.ok(zEnt && zEnt.revivesLeft === -1);
  // Kill twice without Zombie Killer -> must revive both times
  for (let killRound = 0; killRound < 2; killRound++) {
    engZ.applyDirectDamage(zEnt, 999, false, false, 'hit', false, false, false, false);
    for (let i = 0; i < 40; i++) engZ.step();
    assert.equal(zEnt.state, 'walk', `Infinite revive zombie must revive on round ${killRound + 1}`);
    assert.equal(zEnt.revivesLeft, -1);
  }
  // Kill with Zombie Killer -> permanently dead
  engZ.applyDirectDamage(zEnt, 999, false, false, 'zombieKill', false, true, false, false);
  for (let i = 0; i < 40; i++) engZ.step();
  assert.equal(zEnt.state, 'dead', 'Zombie Killer must permanently cancel infinite revive');

  // 4. Official PONOS/BCU level multiplier curve boundary (Lv.30 Crazed Cat = 5.8x, Lv.40 Bahamut = 7.8x)
  const crazedCat = units.find((u) => u.assetId === 91);
  const bahamut = units.find((u) => u.assetId === 25);
  assert.equal(Number(getLevelMultiplier(30, crazedCat.levelCurve).toFixed(4)), 5.8);
  assert.equal(Number(getLevelMultiplier(40, bahamut.levelCurve).toFixed(4)), 7.8);

  // 5. Crazed Cat reaching Lv.30 must NOT bypass Manic stage to unlock TF; Basic Cat reaching 20+10 via Storage DOES auto-evolve
  const crazedSave = {
    ...createDefaultSave(),
    xp: 9999999,
    clearedStages: { 'eoc1-47': 1 },
    unlockedAssetIds: [0, 91],
    catLevels: { 0: 20, 91: 29 },
    catPlusLevels: { 0: 9, 91: 0 },
    catForms: { 0: 1, 91: 1 },
    catLevelCaps: { 91: 30 },
    storage: [0],
  };
  const upCrazed = upgradeCatInSave(crazedSave, crazedCat);
  assert.equal(upCrazed.ok, true);
  assert.equal(upCrazed.next.catLevels[91], 30);
  assert.equal(upCrazed.next.catForms[91], 1, 'Crazed Cat at Lv.30 without Manic clear must remain Form 2');

  const unitMap = new Map(units.map((u) => [u.assetId, u]));
  const useBasic = resolveStorageItemInSave(crazedSave, 0, 'use', unitMap);
  assert.equal(useBasic.ok, true);
  assert.equal(useBasic.next.catPlusLevels[0], 10);
  assert.equal(useBasic.next.catForms[0], 2, 'Basic Cat reaching 20+10 via storage must auto-evolve to Form 3');

  // 6. Intrinsic villainSlayer deals 2.5x and takes 0.4x vs 怪人
  const villainEnemy = { side: 'enemy', traits: ['怪人'], targets: [], abilities: {}, hp: 10000 };
  const vAtk = calculateHitDamage(1000, 'cat', { villainSlayer: true }, [], false, false, null, villainEnemy, rng, true);
  assert.equal(vAtk.damage, 2500);
  const vDef = applyDefenderResistance(1000, ['怪人'], { side: 'cat', traits: [], targets: [], abilities: { villainSlayer: true }, curseTimer: 0 });
  assert.equal(vDef, 400);
});

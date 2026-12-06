import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const DATA_DIR = path.join(ROOT, 'public', 'data');
const PUBLIC_DIR = path.join(ROOT, 'public');
const DIST_DIR = path.join(ROOT, 'dist');

function readJson(rel) {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, rel), 'utf8'));
}

function collectAllStages() {
  const stages = [];

  // 1. Story chapters (EoC 1-3, ItF 1-3, CotC 1-3)
  for (const ch of readJson('stages_eoc.json')) {
    for (const st of ch.stages) stages.push({ source: `eoc:${ch.name}`, stage: st });
  }
  // 2. SoL / UL / ZL
  for (const file of ['stages_sol.json', 'stages_ul.json', 'stages_zl.json']) {
    for (const sub of readJson(file)) {
      for (const st of sub.stages) stages.push({ source: `${file}:${sub.code}`, stage: st });
    }
  }
  // 3. Towers (12 towers)
  const towerData = readJson('stages_tower.json');
  for (const t of towerData.towers ?? []) {
    for (const fl of t.floors ?? []) stages.push({ source: `tower:${t.id}`, stage: fl });
  }
  // 4. Aku / Events / Catfruit / Dojo
  for (const file of ['stages_aku.json', 'stages_events.json', 'stages_catfruit.json', 'stages_dojo.json']) {
    for (const st of readJson(file)) stages.push({ source: file, stage: st });
  }
  // 5. All 7 lazy stage packs (Archive / Outbreaks / Gauntlets / Behemoth / Collab / Special)
  const packDir = path.join(DATA_DIR, 'stages_packs');
  for (const packFile of fs.readdirSync(packDir).filter((f) => f.endsWith('.json')).sort()) {
    const pack = JSON.parse(fs.readFileSync(path.join(packDir, packFile), 'utf8'));
    for (const [mapCode, mapObj] of Object.entries(pack)) {
      for (const st of mapObj.stages ?? []) stages.push({ source: `${packFile}:${mapCode}`, stage: st });
    }
  }
  return stages;
}

test('Data Integrity 1: all 6,429+ stages have valid enemy references, positive base HP/width, and finite magnifications', () => {
  const enemies = readJson('enemies.json');
  const enemyIds = new Set(enemies.map((e) => e.id));
  const allStages = collectAllStages();

  assert.ok(allStages.length >= 6000, `Expected >= 6000 stages across all files/packs, got ${allStages.length}`);

  const badEnemyRefs = [];
  const badStageStats = [];

  for (const { source, stage } of allStages) {
    if (!Number.isFinite(stage.baseHp) || stage.baseHp <= 0) {
      badStageStats.push(`${source}/${stage.code}: invalid baseHp=${stage.baseHp}`);
    }
    if (!Number.isFinite(stage.width) || stage.width < 1000) {
      badStageStats.push(`${source}/${stage.code}: invalid width=${stage.width}`);
    }
    assert.ok(Array.isArray(stage.waves), `${source}/${stage.code}: waves must be an array`);
    for (const w of stage.waves) {
      if (!enemyIds.has(w.enemyId)) {
        badEnemyRefs.push(`${source}/${stage.code}: unknown enemyId=${w.enemyId}`);
      }
      if (!Number.isFinite(w.magnification) || w.magnification <= 0) {
        badStageStats.push(`${source}/${stage.code}: invalid mag=${w.magnification}`);
      }
    }
  }

  assert.deepEqual(badEnemyRefs.slice(0, 10), [], `Dangling enemy references (${badEnemyRefs.length})`);
  assert.deepEqual(badStageStats.slice(0, 10), [], `Invalid stage stats (${badStageStats.length})`);
});

test('Data Integrity 2: cross-file references for units, combos, gacha, talents, orbs, cannons, treasures, missions & medals', () => {
  const units = readJson('units.json');
  const items = readJson('items.json');
  const combos = readJson('combos.json');
  const gacha = readJson('gacha.json');
  const talents = readJson('talents.json');
  const orbs = readJson('talent_orbs.json');
  const cannons = readJson('cannons.json');
  const castleMix = readJson('castle_mix.json');
  const treasures = readJson('treasures.json');
  const missions = readJson('missions_official.json');
  const medals = readJson('medals.json');
  const stagesEoc = readJson('stages_eoc.json');

  const unitIds = new Set(units.map((u) => u.assetId));
  const itemIds = new Set(items.map((i) => i.id));
  const eocStageCodes = new Set(stagesEoc.flatMap((ch) => ch.stages.map((s) => s.code)));

  // 1. Units & forms (TW 15.7.0 882 + JP 16.0.3 6 new = 888)
  assert.equal(units.length, 888);
  for (const u of units) {
    assert.ok(u.forms.length >= 1, `Unit ${u.assetId} has 0 forms`);
    assert.ok(Array.isArray(u.levelCurve) && u.levelCurve.length > 0, `Unit ${u.assetId} missing levelCurve`);
    for (const f of u.forms) {
      assert.ok(f.name && !f.name.includes('形态'), `Simplified 形态 in unit ${u.assetId}: ${f.name}`);
      assert.ok(Number.isFinite(f.hp) && f.hp > 0, `Invalid HP on unit ${u.assetId}`);
    }
    for (const evo of [u.trueFormEvolve, u.ultraFormEvolve]) {
      if (!evo) continue;
      for (const m of evo.materials ?? []) {
        assert.ok(itemIds.has(m.itemId), `Unit ${u.assetId} evolve references unknown itemId=${m.itemId}`);
      }
    }
  }

  // 2. Combos (only active official combos, all unit requirements exist, 0 unnamed fallbacks)
  assert.equal(combos.length, 267);
  for (const c of combos) {
    assert.ok(c.name && !c.name.startsWith('联组') && !c.name.startsWith('聯組'), `Unnamed combo ${c.id}: ${c.name}`);
    assert.ok(c.requirements.length >= 1 && c.requirements.length <= 5, `Combo ${c.id} invalid req count`);
    for (const r of c.requirements) {
      assert.ok(unitIds.has(r.assetId), `Combo ${c.id} references unknown assetId=${r.assetId}`);
    }
  }

  // 3. Gacha banners (15 TW + 1 JP Exclusive = 16 banners, rates sum to 100%, all pool assetIds valid)
  assert.equal(gacha.length, 16);
  for (const b of gacha) {
    const rateSum = Object.values(b.rates).reduce((s, v) => s + Number(v || 0), 0);
    assert.ok(Math.abs(rateSum - 100) < 0.01, `Gacha banner ${b.id} rates sum to ${rateSum}`);
    for (const [rarity, list] of Object.entries(b.pools)) {
      for (const aid of list) {
        if (rarity === 'blue_orb') continue;
        assert.ok(unitIds.has(aid), `Gacha ${b.id}/${rarity} unknown assetId=${aid}`);
      }
    }
  }

  // 4. Talents & Talent Orbs
  for (const [uidStr, list] of Object.entries(talents)) {
    assert.ok(unitIds.has(Number(uidStr)), `Talents unknown assetId=${uidStr}`);
    for (const t of list) {
      assert.ok(t.maxLv >= 1 && t.npCosts.length >= 1, `Invalid talent slot on ${uidStr}`);
    }
  }
  assert.equal(orbs.orbs.length, 310);
  for (const o of orbs.orbs) {
    assert.ok(o.description && !o.description.includes('属性'), `Orb ${o.id} simplified text: ${o.description}`);
    assert.ok(o.name && !o.name.includes('属性'), `Orb ${o.id} simplified name: ${o.name}`);
  }

  // 5. Cannons (8) & Castle Mix (8)
  assert.equal(cannons.length, 8);
  for (const c of cannons) {
    for (const levels of [c.levels, c.foundationLevels, c.styleLevels]) {
      for (const lv of levels ?? []) {
        for (const m of lv.materials ?? []) {
          assert.ok(itemIds.has(m.itemId), `Cannon ${c.id} unknown material itemId=${m.itemId}`);
        }
      }
    }
  }
  assert.equal(castleMix.length, 8);
  for (const r of castleMix) {
    assert.ok(itemIds.has(r.sourceItemId) && itemIds.has(r.resultItemId), `CastleMix unknown itemId`);
  }

  // 6. Treasures (9 chapters, 99 total sets, all stage codes exist)
  assert.equal(treasures.length, 9);
  const totalSets = treasures.reduce((s, ch) => s + ch.sets.length, 0);
  assert.equal(totalSets, 99);
  for (const ch of treasures) {
    for (const set of ch.sets) {
      for (const stRef of set.stages) {
        assert.ok(eocStageCodes.has(stRef.stageCode), `Treasure ${set.name} unknown stageCode=${stRef.stageCode}`);
      }
    }
  }

  // 7. Missions (1,120) & Medals (127)
  assert.equal(missions.length, 1120);
  assert.equal(medals.length, 127);
});

test('Data Integrity 3: all referenced icons, 196 MP3 audio tracks, anim index & dist hardlinks exist with zero symlinks', () => {
  const units = readJson('units.json');
  const items = readJson('items.json');
  const cannons = readJson('cannons.json');
  const medals = readJson('medals.json');
  const anims = readJson('anims.json');

  const missingPublic = [];
  const checkPublicAsset = (webPath, label) => {
    if (!webPath) return;
    const rel = webPath.replace(/^\/+/, '');
    const full = path.join(PUBLIC_DIR, rel);
    if (!fs.existsSync(full) || fs.statSync(full).size === 0) {
      missingPublic.push(`${label}: ${webPath}`);
    }
  };

  for (const u of units) {
    checkPublicAsset(u.icon, `unit#${u.assetId}`);
    for (const f of u.forms) checkPublicAsset(f.icon, `unit#${u.assetId}/${f.name}`);
  }
  for (const it of items) checkPublicAsset(it.icon, `item#${it.id}`);
  for (const c of cannons) checkPublicAsset(c.icon, `cannon#${c.id}`);
  for (const m of medals) {
    checkPublicAsset(m.icon, `medal#${m.id}`);
    checkPublicAsset(m.unknownIcon, `medal-unk#${m.id}`);
  }
  assert.deepEqual(missingPublic.slice(0, 10), [], `Missing public assets (${missingPublic.length})`);

  // 196 MP3 audio files present & non-empty
  const audioDir = path.join(PUBLIC_DIR, 'assets', 'audio');
  const mp3Files = fs.readdirSync(audioDir).filter((f) => f.endsWith('.mp3'));
  assert.equal(mp3Files.length, 196, `Expected 196 MP3 tracks, got ${mp3Files.length}`);
  for (const f of mp3Files) {
    assert.ok(fs.statSync(path.join(audioDir, f)).size > 1000, `Audio file too small: ${f}`);
  }

  // Anim bundle index check (all 2,730 bundles exist on disk!)
  const animEntries = Array.isArray(anims) ? anims : Object.values(anims);
  assert.ok(animEntries.length >= 2700, `Expected >=2700 anim bundles, got ${animEntries.length}`);
  for (const entry of animEntries) {
    const jsonPath = entry.bundle || entry.json || entry.path;
    if (jsonPath) checkPublicAsset(jsonPath, `anim:${entry.key ?? ''}`);
  }
  assert.deepEqual(missingPublic.slice(0, 10), [], `Missing anim assets (${missingPublic.length})`);

  // Verify dist/ has zero symlinks (required for Docker Caddy ro bind-mount!) and matches public/data
  if (fs.existsSync(DIST_DIR)) {
    const symlinks = [];
    const walk = (dir) => {
      for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
        const p = path.join(dir, ent.name);
        if (ent.isSymbolicLink()) symlinks.push(p);
        else if (ent.isDirectory()) walk(p);
      }
    };
    walk(DIST_DIR);
    assert.deepEqual(symlinks, [], `dist/ must not contain symlinks (breaks Caddy Docker bind-mount)`);
    assert.ok(fs.existsSync(path.join(DIST_DIR, 'manifest.webmanifest')), 'dist/manifest.webmanifest missing');
    assert.ok(fs.existsSync(path.join(DIST_DIR, 'data', 'units.json')), 'dist/data/units.json missing');
  }
});

test('Data Integrity 4: JP 16.0.3 overlay units, Kalisa UF, enemies, ZL Ch.38, Prison Break, talents, combos & JP Gacha', () => {
  const units = readJson('units.json');
  const unitByAsset = new Map(units.map((u) => [u.assetId, u]));
  const enemies = readJson('enemies.json');
  const enemyById = new Map(enemies.map((e) => [e.id, e]));
  const zl = readJson('stages_zl.json');
  const catalog = readJson('stages_catalog.json');
  const prison = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'stages_packs', 'prison_pr.json'), 'utf8'));
  const eventsS = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'stages_packs', 'events_s.json'), 'utf8'));
  const specialMisc = JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'stages_packs', 'special_misc.json'), 'utf8'));
  const bgs = new Map(readJson('bgs.json').map((b) => [b.id, b]));
  const talents = readJson('talents.json');
  const orbs = readJson('talent_orbs.json');
  const combos = readJson('combos.json');
  const gacha = readJson('gacha.json');
  const anims = new Map(readJson('anims.json').map((a) => [a.key, a]));

  // 1. 6 brand-new JP 16.0.3 units (882..887) + Kalisa 4th Ultra Form (159) + restored JP collab units
  assert.equal(unitByAsset.get(882)?.name, '監獄ネコ');
  assert.equal(unitByAsset.get(883)?.name, '監獄ネコガール');
  assert.equal(unitByAsset.get(884)?.name, '監獄タンクネコ');
  assert.equal(unitByAsset.get(885)?.name, '監獄ちびネコ');
  assert.equal(unitByAsset.get(886)?.name, '悠久の冒険者エターニス');
  assert.equal(unitByAsset.get(886)?.forms[0]?.combatAbilities?.conjure, 887);
  assert.ok(unitByAsset.get(887), 'Spirit u=887 must exist');

  const kalisa = unitByAsset.get(159);
  assert.equal(kalisa?.forms.length, 4, 'Kalisa u=159 must have 4th Ultra Form from JP 16.0.3');
  assert.equal(kalisa?.forms[3]?.name, 'アルティメットＸＸカリファ');
  assert.ok(kalisa?.ultraFormEvolve?.reqLevel === 60, 'Kalisa UF recipe must require Lv.60');
  assert.ok(unitByAsset.get(746)?.trueFormEvolve?.reqLevel === 30, 'Kenshin u=746 JP TF recipe must exist');
  assert.equal(unitByAsset.get(472)?.forms[2]?.name, 'デカネロン', 'u=472 must use JP True Form name デカネロン');
  assert.equal(unitByAsset.get(183)?.forms[2]?.name, 'にゃんこカートP', 'u=183 must use JP True Form name にゃんこカートP');

  // No ghost unreleased 3rd/4th forms (every form at index >= 2 must have an icon and animation bundle)
  for (const u of units) {
    for (let fi = 2; fi < u.forms.length; fi++) {
      assert.ok(u.forms[fi].icon, `Unit ${u.assetId} form ${fi} missing icon (ghost form leak)`);
      const fl = ['f', 'c', 's', 'u'][fi];
      assert.ok(anims.has(`cat_${String(u.assetId).padStart(3, '0')}_${fl}`), `Unit ${u.assetId} form ${fi} missing anim`);
    }
    if (u.jpOnly) {
      assert.ok(u.icon, `jpOnly unit ${u.assetId} must have a real icon`);
      assert.ok(!/^\d+[-_]\d+$/.test(u.name), `jpOnly unit ${u.assetId} must not be numeric dummy (${u.name})`);
    }
  }
  assert.equal(unitByAsset.get(886)?.forms.length, 2, 'u=886 Eternis has 2 released forms (no ghost 3rd form)');
  assert.equal(unitByAsset.get(882)?.forms.length, 2, 'u=882 Prison Cat has 2 released forms (no ghost 3rd form)');

  // Restored JP collab units & non-redirected anims (Hikakin, Type 10 Tank, Rurouni Kenshin)
  assert.equal(unitByAsset.get(54)?.name, '10式戦車');
  assert.equal(unitByAsset.get(133)?.name, 'ヒカキン');
  assert.equal(unitByAsset.get(881)?.name, '比古清十郎');
  assert.equal(unitByAsset.get(881)?.rarity, 'legend_rare');
  for (const key of ['cat_054_f', 'cat_129_c', 'cat_133_f', 'cat_159_u', 'cat_356_f', 'cat_356_c', 'cat_878_f', 'cat_881_f', 'cat_882_f', 'cat_886_f', 'cat_887_f']) {
    assert.ok(anims.has(key), `Missing JP anim bundle ${key}`);
    const bundle = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, anims.get(key).bundleUrl.replace(/^\/+/, '')), 'utf8'));
    assert.notEqual(path.basename(bundle.image), '000_f.png', `${key} must not redirect to Basic Cat 000_f.png`);
    assert.notEqual(path.basename(bundle.image), '000_c.png', `${key} must not redirect to Basic Cat 000_c.png`);
  }

  // Regression guards: #129_c Golden Macho sprite, #356 Nora full JP spritesheet, #281 Futenyan real JP icons
  const b129c = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'assets', 'anims', 'cat_129_c.json'), 'utf8'));
  assert.equal(path.basename(b129c.image), '129_c.png', 'cat_129_c must bind golden 129_c.png instead of 000_c.png');
  assert.ok(fs.statSync(path.join(PUBLIC_DIR, 'assets', 'anims', '129_c.png')).size > 30000, '129_c.png must be full spritesheet');

  for (const stem of ['356_f', '356_c']) {
    const b356 = JSON.parse(fs.readFileSync(path.join(PUBLIC_DIR, 'assets', 'anims', `cat_${stem}.json`), 'utf8'));
    assert.equal(path.basename(b356.image), `${stem}.png`, `cat_${stem} must bind ${stem}.png`);
    assert.ok(fs.statSync(path.join(PUBLIC_DIR, 'assets', 'anims', `${stem}.png`)).size > 50000, `${stem}.png must be JP spritesheet, not TW 1805B blank`);
  }

  const sha12 = (p) => crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').slice(0, 12);
  for (const fl of ['f', 'c']) {
    const uni281 = path.join(PUBLIC_DIR, 'assets', 'units', `uni281_${fl}00.png`);
    assert.notEqual(sha12(uni281), '7cdc5b06ae40', `uni281_${fl}00.png must be JP art, not TW gray placeholder`);
    const udi281 = path.join(PUBLIC_DIR, 'assets', 'units', `udi281_${fl}.png`);
    const udi000 = path.join(PUBLIC_DIR, 'assets', 'units', `udi000_${fl}.png`);
    assert.notEqual(sha12(udi281), sha12(udi000), `udi281_${fl}.png must be JP art, not Basic Cat dummy`);
  }

  // 2. 8 brand-new JP 16.0.3 enemies (792..799) + anims
  assert.equal(enemies.length, 800);
  for (let eid = 792; eid <= 799; eid++) {
    assert.ok(enemyById.has(eid), `Missing JP enemy ${eid}`);
    assert.ok(anims.has(`enemy_${eid}_e`), `Missing JP enemy anim enemy_${eid}_e`);
  }
  assert.equal(enemyById.get(798)?.name, '鉄拳看守ぶんぶん');

  // 3. 87 new JP 16.0.3 stages: ZL Ch.38 (6), Prison Break (75), 14th Anniv (1), Colosseum (5)
  assert.equal(zl.length, 38, 'Zero Legends must have 38 chapters');
  assert.equal(zl[37].name, 'ダンシング解放区');
  assert.equal(zl[37].stages.length, 6);

  assert.equal(Object.keys(prison).length, 4, 'Prison Break pack must have 4 maps');
  const prisonStageCount = Object.values(prison).reduce((s, m) => s + m.stages.length, 0);
  assert.equal(prisonStageCount, 75, 'Prison Break must have 75 stages');
  assert.equal(prison['rpr-001'].stages[14].dropUnitAssetId, 882);
  assert.equal(prison['rpr-002'].stages[14].dropUnitAssetId, 883);
  assert.equal(prison['rpr-003'].stages[14].dropUnitAssetId, 884);
  assert.equal(prison['rpr-004'].stages[29].dropUnitAssetId, 885);

  assert.ok(eventsS['rs-436'], '14th Anniv map rs-436 must exist in events_s.json');
  assert.equal(eventsS['rs-436'].stages[0].name, '祝！14周年！！');
  assert.ok(specialMisc['rsr-029'], 'Otherworld Colosseum rsr-029 must exist in special_misc.json');
  assert.equal(specialMisc['rsr-029'].stages.length, 5);
  assert.ok(catalog.summary.totalAllStages >= 6516, `Expected >= 6516 total stages, got ${catalog.summary.totalAllStages}`);

  // 4. New JP BGs + imageId mapping (bg273..278.png exist on disk!)
  for (const bgId of [273, 274, 275, 1104, 1105, 1106]) {
    const bg = bgs.get(bgId);
    assert.ok(bg, `Missing bg.csv entry ${bgId}`);
    const imgId = bg.imageId ?? bg.id;
    const pngPath = path.join(PUBLIC_DIR, 'assets', 'ui', `bg${String(imgId).padStart(3, '0')}.png`);
    assert.ok(fs.existsSync(pngPath), `Missing BG artwork ${pngPath}`);
  }

  // 5. JP 16.0.3 Talents (+5 units & u=358 Ultra Talents), Orb Slots, Combos (+2)
  for (const uid of ['241', '467', '468', '469', '660']) {
    assert.ok((talents[uid]?.length ?? 0) >= 5, `Missing JP talent set for unit ${uid}`);
    assert.ok((orbs.slotsByAsset[uid] ?? 0) >= 1, `Missing JP orb slot for unit ${uid}`);
  }
  assert.equal(talents['358'].filter((t) => t.isUltra).length, 3, 'u=358 must have 3 JP Ultra Talents');
  const comboUt = talents['358'].find((t) => t.abilityId === 73);
  assert.ok(comboUt && comboUt.description.includes('骨まで愛して') && !comboUt.description.includes('%s'), `u=358 ab=73 must resolve combo name cleanly: ${comboUt?.description}`);
  assert.ok(fs.existsSync(path.join(PUBLIC_DIR, 'assets', 'ui', 'rc095.png')), '14th Anniv castle rc095.png must exist');
  assert.equal(orbs.slotsByAsset['358'], 2, 'u=358 must have 2 orb slots');
  assert.ok(combos.some((c) => c.id === 391 && c.name === 'ビュンビュン'));
  assert.ok(combos.some((c) => c.id === 392 && c.name === '骨まで愛して'));

  // 6. JP Exclusive Gacha Banner (16th banner) + u=886 in festivals/Platinum
  const jpBanner = gacha.find((b) => b.id === 'jp_exclusive');
  assert.ok(jpBanner, 'jp_exclusive banner must exist');
  assert.ok(jpBanner.pools.uber_rare.includes(886), 'jp_exclusive must include u=886');
  assert.ok(jpBanner.pools.legend_rare.includes(881), 'jp_exclusive must include Legend Rare u=881');
  assert.ok(jpBanner.banner && fs.existsSync(path.join(PUBLIC_DIR, jpBanner.banner.replace(/^\/+/, ''))), 'jp_exclusive banner image missing');
  assert.ok(gacha.find((b) => b.id === 'uberfest')?.pools.uber_rare.includes(886), 'u=886 must be in uberfest');
  assert.ok(gacha.find((b) => b.id === 'platinum')?.pools.uber_rare.includes(886), 'u=886 must be in platinum');
});

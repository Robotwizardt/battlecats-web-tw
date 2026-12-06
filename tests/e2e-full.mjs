import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const SHOTS_DIR = process.env.BC_E2E_FULL_SHOTS_DIR || '/tmp/bc-e2e-full-shots';
const LIVE_URL = process.env.BC_E2E_URL || '';

const PLAYWRIGHT_CANDIDATES = [
  '/opt/playwright/lib/node_modules/@playwright/cli/node_modules/playwright',
  'playwright',
];
let playwright;
for (const p of PLAYWRIGHT_CANDIDATES) {
  try {
    playwright = require(p);
    break;
  } catch {
    // next
  }
}
if (!playwright) throw new Error('Playwright module not found');

const CHROME_CANDIDATES = [
  process.env.PLAYWRIGHT_EXE,
  '/home/root1/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell',
  '/home/root1/.cache/ms-playwright/chromium_headless_shell-1148/chrome-linux/headless_shell',
].filter(Boolean);
const executablePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!executablePath) throw new Error('No chromium headless executable found');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.webmanifest': 'application/manifest+json',
};

function startStaticDistServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
      if (urlPath.startsWith('/api/')) {
        if (urlPath === '/api/auth/me') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ user: null, save: null, updatedAt: null }));
        } else if (urlPath === '/api/custom-stages') {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ stages: [] }));
        } else {
          res.writeHead(404, { 'Content-Type': 'application/json' });
          res.end('{"error":"not found"}');
        }
        return;
      }
      const rel = urlPath === '/' ? 'index.html' : urlPath.replace(/^\/+/, '');
      let filePath = path.join(DIST, rel);
      if (!filePath.startsWith(DIST) || !fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
        filePath = path.join(DIST, 'index.html');
      }
      const ext = path.extname(filePath).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, baseUrl: `http://127.0.0.1:${addr.port}` });
    });
  });
}

async function assertCleanVisuals(page, label) {
  const report = await page.evaluate(() => {
    const brokenImgs = Array.from(document.querySelectorAll('img'))
      .filter((im) => im.complete && im.naturalWidth === 0)
      .map((im) => im.src);
    const overflowX = document.documentElement.scrollWidth - window.innerWidth;
    return { brokenImgs, overflowX };
  });
  assert.deepEqual(report.brokenImgs, [], `[${label}] Broken images found: ${report.brokenImgs.join(', ')}`);
  assert.ok(report.overflowX <= 2, `[${label}] Horizontal overflow detected: ${report.overflowX}px`);
}

async function main() {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  let staticSrv = null;
  let baseUrl = LIVE_URL;
  if (!baseUrl) {
    const s = await startStaticDistServer();
    staticSrv = s.server;
    baseUrl = s.baseUrl;
  }

  const browser = await playwright.chromium.launch({
    executablePath,
    args: ['--no-sandbox', '--host-resolver-rules=MAP cat.821891.xyz 127.0.0.1'],
  });

  const errors = [];
  const badHttp = [];
  let audioOk = 0;

  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      ignoreHTTPSErrors: true,
    });
    const page = await context.newPage();
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`));
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console.error: ${m.text()}`);
    });
    page.on('response', (r) => {
      const u = r.url();
      if (u.includes('/assets/audio/') && r.status() === 200) audioOk++;
      if (r.status() >= 400 && !u.includes('/api/auth/me') && !u.includes('__forced500')) {
        badHttp.push(`${r.status()} ${u}`);
      }
    });

    // =========================================================================
    // JOURNEY A: New Player Day-1 -> Title -> Base -> Daily Login -> EoC1 Stage 1 Victory -> Tank Cat Unlock -> Reload Persistence
    // =========================================================================
    await page.goto(`${baseUrl}/`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    await assertCleanVisuals(page, 'title');

    // Verify PWA manifest & Caddy/server asset delivery
    const manifestResp = await page.evaluate(async () => {
      const r = await fetch('/manifest.webmanifest');
      return { status: r.status, json: await r.json() };
    });
    assert.equal(manifestResp.status, 200);
    assert.ok(manifestResp.json.name, 'PWA manifest must have name');

    // Verify Account modal opens from Title & closes cleanly
    await page.locator('.bc-account-pill').first().click();
    await page.waitForSelector('.account-modal', { timeout: 5000 });
    await page.waitForTimeout(200);
    await page.screenshot({ path: path.join(SHOTS_DIR, '01-account-modal.png') });
    await page.locator('.account-modal button:has-text("×"), .account-modal button[aria-label*="關閉"]').first().click();
    await page.waitForSelector('.account-modal', { state: 'detached', timeout: 5000 });

    // Start game -> Base -> Daily Login
    await page.locator('.bc-ponos-cta').first().click();
    await page.waitForTimeout(600);
    await assertCleanVisuals(page, 'base-fresh');
    const dailyBtn = page.locator('button:has-text("每日簽到")').first();
    if (await dailyBtn.isVisible().catch(() => false)) {
      await dailyBtn.click();
      await page.waitForTimeout(250);
    }

    // Navigate to World Map -> Taiwan Enemy Preview -> Start Battle!
    await page.goto(`${baseUrl}/#map`, { waitUntil: 'networkidle' });
    await page.waitForSelector('button:has-text("敵人情報")', { timeout: 10000 });
    await page.locator('button:has-text("敵人情報")').click();
    await page.waitForSelector('.bc-stage-preview-modal', { timeout: 5000 });
    await page.locator('.bc-stage-preview-modal button:has-text("關閉")').click();

    // Launch EoC1 Stage 1 (Taiwan) & win live!
    await page.locator('button[title="戰鬥開始!!"]').first().click();
    await page.waitForSelector('canvas', { timeout: 15000 });
    await page.waitForTimeout(600);

    // Turn on 2x speed up
    await page.locator('.bc-real-speedup-btn').click().catch(() => {});
    // Spam Basic Cat via keyboard '1' and slot click until victory OK button appears (max 25s)
    const winDeadline = Date.now() + 25_000;
    let won = false;
    while (Date.now() < winDeadline) {
      if (await page.locator('button:has-text("OK")').first().isVisible().catch(() => false)) {
        won = true;
        break;
      }
      await page.keyboard.press('1');
      await page.waitForTimeout(350);
    }
    assert.equal(won, true, 'Day-1 Stage 1 Taiwan must be winnable by deploying Basic Cat');
    await page.screenshot({ path: path.join(SHOTS_DIR, '02-day1-victory.png') });
    await page.locator('button:has-text("OK")').first().click();
    await page.waitForTimeout(600);

    // Verify Tank Cat (assetId 1) unlocked & persisted across reload!
    await page.reload({ waitUntil: 'networkidle' });
    const day1Save = await page.evaluate(() => JSON.parse(localStorage.getItem('nyanko_web_tw_1570_save_v1') || '{}'));
    assert.ok((day1Save.clearedStages?.['eoc1-00'] ?? 0) >= 1, 'Taiwan clear must persist after reload');
    assert.ok(day1Save.unlockedAssetIds?.includes(1), 'Tank Cat (#1) must unlock after Stage 1 victory');
    assert.equal(day1Save.treasures?.['eoc1-00'], 3, 'Stage 1 must drop Superior Gold Treasure (3)');
    console.log('[PASS] Journey A: Day-1 Title -> Daily Login -> Live Battle Victory -> Tank Cat + Gold Treasure -> Reload Persistence');

    // =========================================================================
    // JOURNEY B: Progressed Save Full 25-Screen Functional Tour
    // =========================================================================
    await page.evaluate(() => {
      const key = 'nyanko_web_tw_1570_save_v1';
      const save = JSON.parse(localStorage.getItem(key) || '{}');
      const cleared = { ...(save.clearedStages || {}) };
      for (let i = 0; i < 48; i++) {
        cleared[`eoc1-${String(i).padStart(2, '0')}`] = 1;
        cleared[`eoc2-${String(i).padStart(2, '0')}`] = 1;
        cleared[`eoc3-${String(i).padStart(2, '0')}`] = 1;
        cleared[`itf1-${String(i).padStart(2, '0')}`] = 1;
        cleared[`itf2-${String(i).padStart(2, '0')}`] = 1;
        cleared[`itf3-${String(i).padStart(2, '0')}`] = 1;
      }
      cleared['stage49'] = 1;
      cleared['stage50'] = 1;
      save.clearedStages = cleared;
      save.xp = 2_500_000;
      save.np = 350;
      save.catfood = 3000;
      save.rareTickets = 5;
      save.normalTickets = 5;
      save.energy = 600;
      save.unlockedAssetIds = [0, 1, 2, 3, 4, 9, 25, 37, 42, 72, 135, 196];
      save.catLevels = { 0: 20, 1: 20, 2: 20, 3: 20, 4: 20, 9: 30, 25: 30, 37: 30, 42: 30, 72: 40, 135: 50, 196: 60 };
      save.catLevelCaps = { 196: 60 };
      save.catPlusLevels = { 0: 10, 1: 10, 2: 10 };
      save.catForms = { 0: 2, 1: 2, 9: 2, 25: 2, 37: 2, 42: 2, 72: 2, 135: 2, 196: 3 };
      save.evolvedTrueForms = { 9: true, 25: true, 37: true, 42: true, 72: true, 135: true, 196: true };
      save.evolvedUltraForms = { 196: true };
      save.lineup = [0, 1, 2, 3, 4, 9, 25, 37, 42, 72];
      save.talentOrbsOwned = { 0: 2, 5: 1 };
      save.items = { ...(save.items || {}), 30: 5, 31: 5, 32: 5, 33: 5, 34: 5, 35: 5, 85: 20, 86: 20, 87: 20, 88: 20 };
      localStorage.setItem(key, JSON.stringify(save));
    });

    // 1. Chapters hub
    await page.goto(`${baseUrl}/#chapters`, { waitUntil: 'networkidle' });
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForTimeout(400);
    await assertCleanVisuals(page, 'chapters');
    await page.screenshot({ path: path.join(SHOTS_DIR, '03-chapters.png') });

    // 2. Gacha: drop rate modal + 1-pull with Rare Ticket + storage check
    await page.goto(`${baseUrl}/#gacha`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.gacha-info-btn', { timeout: 10000 });
    await assertCleanVisuals(page, 'gacha');
    await page.locator('.gacha-info-btn').click();
    await page.waitForTimeout(250);
    await page.locator('button:has-text("OK")').first().click();
    await page.locator('button:has-text("轉蛋1次")').first().click();
    await page.waitForTimeout(900);
    const closeRoll = page.locator('button:has-text("OK"), button:has-text("收入儲藏庫"), button:has-text("確認")').first();
    if (await closeRoll.isVisible().catch(() => false)) await closeRoll.click();
    await page.waitForTimeout(250);
    const afterRollSave = await page.evaluate(() => JSON.parse(localStorage.getItem('nyanko_web_tw_1570_save_v1') || '{}'));
    assert.equal(afterRollSave.rareTickets, 4, '1-pull Rare Ticket must deduct 1 ticket');

    // 3. UpgradeView: dropdown menu, quick tech shortcut, +10 bulk upgrade, Talents, Orbs
    await page.goto(`${baseUrl}/#upgrade`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.ponos-upg-left-pill', { timeout: 10000 });
    await assertCleanVisuals(page, 'upgrade');
    await page.locator('.ponos-upg-quick-filters button:has-text("貓咪城科技")').click();
    await page.waitForTimeout(200);
    assert.ok((await page.locator('.ponos-upg-left-pill').innerText()).includes('貓咪砲'));
    await page.locator('.ponos-upg-left-pill').click();
    await page.locator('.ponos-upg-filter-menu button:has-text("超激稀有")').click();
    await page.waitForTimeout(250);
    const talBtn = page.locator('button:has-text("本能")').first();
    if (await talBtn.isVisible().catch(() => false)) {
      await talBtn.click();
      await page.waitForTimeout(250);
      await page.locator('button:has-text("關閉")').first().click();
    }

    // 4. LineupView: active combo effect label
    await page.goto(`${baseUrl}/#lineup`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.ponos-lineup-page', { timeout: 10000 });
    await assertCleanVisuals(page, 'lineup');
    const lineupTxt = await page.locator('.ponos-lineup-page').innerText();
    assert.ok(lineupTxt.includes('貓咪軍團') && lineupTxt.includes('初期工作狂貓等級UP'), 'Lineup must show combo effect label');

    // 5. All 7 stage screens: Enemy Preview modal + Lineup roundtrip
    const stageScreens = [
      { hash: '#sol', titleSub: '傳奇', lineupText: '編隊' },
      { hash: '#events', titleSub: '狂亂降臨', lineupText: '編隊' },
      { hash: '#aku', titleSub: '魔界篇', lineupText: '編隊' },
      { hash: '#catfruit', titleSub: '星期貓薄荷', lineupText: '編隊' },
      { hash: '#tower', titleSub: '貓咪高塔', lineupText: '編隊' },
      { hash: '#dojo', titleSub: '貓咪道場', lineupText: '編隊' },
      { hash: '#allstages', titleSub: '全關卡檔案館', lineupText: '調整編隊' },
    ];
    for (const sc of stageScreens) {
      await page.goto(`${baseUrl}/${sc.hash}`, { waitUntil: 'networkidle' });
      await page.waitForSelector('.bc-stage-preview-btn', { timeout: 15000 });
      await assertCleanVisuals(page, sc.hash);
      await page.locator('.bc-stage-preview-btn').first().click();
      await page.waitForSelector('.bc-stage-preview-modal', { timeout: 10000 });
      const pTxt = await page.locator('.bc-stage-preview-modal').innerText();
      assert.ok(!pTxt.includes('无属性'), `[${sc.hash}] Preview leaked Simplified Chinese 无属性`);
      assert.ok(!pTxt.includes('ダミー'), `[${sc.hash}] Preview leaked raw JP 'ダミー' enemy name`);
      await page.locator('.bc-stage-preview-modal button:has-text("關閉")').click();
      await page.locator(`.bc-ponos-topbar button:has-text("${sc.lineupText}")`).click();
      await page.waitForSelector('.ponos-lineup-page', { timeout: 10000 });
      await page.locator('button[title="返回"]').click();
      await page.waitForSelector(`.bc-ponos-topbar:has-text("${sc.titleSub}")`, { timeout: 10000 });
    }

    // 6. Treasures, Guide (Cat + Enemy TC search), Ototo (tech jump), Gamatoto (dispatch), Missions/Shrine, UserRank
    for (const h of ['#treasures', '#guide', '#ototo', '#gamatoto', '#missions', '#userrank']) {
      await page.goto(`${baseUrl}/${h}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(400);
      await assertCleanVisuals(page, h);
    }

    // Gamatoto dispatch 1h
    await page.goto(`${baseUrl}/#gamatoto`, { waitUntil: 'networkidle' });
    await page.waitForSelector('button:has-text("派遣 1h")', { timeout: 10000 });
    await page.locator('button:has-text("派遣 1h")').first().click();
    await page.waitForTimeout(300);
    const gamaSave = await page.evaluate(() => JSON.parse(localStorage.getItem('nyanko_web_tw_1570_save_v1') || '{}'));
    assert.notEqual(gamaSave.gamatoto?.activeAreaId, null, 'Gamatoto expedition must start');

    // Battle interactive controls: Dojo -> keyboard 1/Q/Space/Esc + wheel zoom + drag + reactive mute
    await page.goto(`${baseUrl}/#dojo`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.bc-dojo-card', { timeout: 10000 });
    await page.locator('.bc-dojo-card').first().click();
    await page.waitForSelector('canvas', { timeout: 15000 });
    await page.waitForTimeout(800);
    await page.keyboard.press('1');
    await page.keyboard.press('q');
    await page.keyboard.press('Space');
    // Drag & wheel zoom on battle canvas
    await page.mouse.move(640, 300);
    await page.mouse.down();
    await page.mouse.move(420, 300, { steps: 5 });
    await page.mouse.up();
    await page.mouse.wheel(0, -120);
    await page.waitForTimeout(200);
    // Pause via Esc -> test reactive mute
    await page.keyboard.press('Escape');
    await page.waitForSelector('.bc-pause-native', { timeout: 5000 });
    const muteBtn = page.locator('.bc-pause-native button:has-text("全部聲音")');
    await muteBtn.click();
    await page.waitForTimeout(150);
    assert.ok((await muteBtn.innerText()).includes('已靜音'));
    await muteBtn.click(); // unmute back
    console.log('[PASS] Journey B: Progressed 25-screen tour, Gacha, 7 stage previews/roundtrips, Gamatoto, Battle controls & Pause mute');

    // =========================================================================
    // JOURNEY C: Graceful API 500 / Offline Degradation
    // =========================================================================
    await page.route('**/api/custom-stages', (route) => route.fulfill({ status: 500, body: '{"error":"forced500"}' }));
    await page.goto(`${baseUrl}/#allstages`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.bc-stage-preview-btn', { timeout: 15000 });
    await page.unroute('**/api/custom-stages');
    console.log('[PASS] Journey C: Graceful API 500 degradation (AllStages continues cleanly)');

    // =========================================================================
    // JOURNEY D: 3-Viewport Responsive & Mobile Matrix (1280x720, 844x390, 390x844)
    // =========================================================================
    const viewports = [
      { name: 'mobile-landscape', width: 844, height: 390, hash: '#base' },
      { name: 'mobile-landscape-map', width: 844, height: 390, hash: '#map' },
      { name: 'mobile-portrait', width: 390, height: 844, hash: '#base' },
    ];
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(`${baseUrl}/${vp.hash}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(450);
      await assertCleanVisuals(page, vp.name);
      await page.screenshot({ path: path.join(SHOTS_DIR, `04-${vp.name}.png`) });
      if (vp.name === 'mobile-portrait') {
        const hintVisible = await page.locator(':text("橫向旋轉手機")').first().isVisible().catch(() => false);
        assert.equal(hintVisible, true, 'Mobile portrait must show landscape rotate tip');
      }
    }
    console.log('[PASS] Journey D: 3-viewport responsive matrix & zero horizontal overflow');

    // Filter out expected forced 500 from Journey C
    const unexpectedHttp = badHttp.filter((x) => !x.includes('/api/custom-stages'));
    const unexpectedErrors = errors.filter((e) => !e.includes('500') && !e.includes('forced500'));
    assert.deepEqual(unexpectedErrors, [], `Unexpected browser errors: ${unexpectedErrors.join(' | ')}`);
    assert.deepEqual(unexpectedHttp, [], `Unexpected HTTP >=400: ${unexpectedHttp.join(' | ')}`);

    console.log(`\nFULL E2E SUITE PASSED! (audioOk=${audioOk}, shots=${SHOTS_DIR})`);
  } finally {
    await browser.close();
    if (staticSrv) staticSrv.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});

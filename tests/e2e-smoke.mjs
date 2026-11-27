import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(import.meta.dirname, '..');
const DIST = path.join(ROOT, 'dist');
const SHOTS_DIR = process.env.BC_E2E_SHOTS_DIR || '/tmp/bc-e2e-shots';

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
    // try next
  }
}
if (!playwright) {
  throw new Error('Playwright module not found');
}

const CHROME_CANDIDATES = [
  process.env.PLAYWRIGHT_EXE,
  '/home/root1/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell',
  '/home/root1/.cache/ms-playwright/chromium_headless_shell-1148/chrome-linux/headless_shell',
].filter(Boolean);
const executablePath = CHROME_CANDIDATES.find((p) => fs.existsSync(p));
if (!executablePath) {
  throw new Error('No chromium headless executable found');
}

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
        res.writeHead(urlPath === '/api/auth/me' ? 200 : 404, { 'Content-Type': 'application/json' });
        res.end(urlPath === '/api/auth/me' ? JSON.stringify({ user: null, save: null, updatedAt: null }) : '{"error":"not found"}');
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
      resolve({ server, baseUrl: `http://127.0.0.1:${server.address().port}` });
    });
  });
}

async function run() {
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  const targetUrl = process.env.BC_E2E_URL;
  const localSrv = targetUrl ? null : await startStaticDistServer();
  const baseUrl = targetUrl || localSrv.baseUrl;

  const browser = await playwright.chromium.launch({
    headless: true,
    executablePath,
    args: targetUrl ? ['--host-resolver-rules=MAP cat.821891.xyz 127.0.0.1'] : [],
  });

  const errors = [];
  const audioStatus = [];

  try {
    const context = await browser.newContext({
      viewport: { width: 1280, height: 720 },
      ignoreHTTPSErrors: true,
    });
    const page = await context.newPage();
    page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`console.error: ${msg.text()}`);
    });
    page.on('response', (res) => {
      if (res.url().includes('/assets/audio/')) {
        audioStatus.push({ url: res.url(), status: res.status() });
      }
    });

    // 1. Title screen
    await page.goto(`${baseUrl}/`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(SHOTS_DIR, '01-title.png') });

    // 2. Map screen with empty lineup -> must guard and show toast without spending energy
    await page.evaluate(() => {
      const save = {
        version: 13,
        xp: 500000,
        catFood: 1500,
        energy: 200,
        unlockedAssetIds: [0, 1, 2],
        catLevels: { 0: 20, 1: 10, 2: 10 },
        catForms: { 0: 2, 1: 0, 2: 0 },
        lineup: [null, null, null, null, null, null, null, null, null, null],
        lineupSlots: Array.from({ length: 10 }, () => Array(10).fill(null)),
        activeLineupSlot: 0,
        clearedStages: { 'eoc1-00': 1, 'eoc1-01': 1 },
        talentOrbsOwned: { 0: 3 },
        catEquippedOrbs: {},
        np: 100,
      };
      localStorage.setItem('nyanko_web_tw_1570_save_v1', JSON.stringify(save));
    });
    await page.goto(`${baseUrl}/#map`, { waitUntil: 'domcontentloaded' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('button.bc-attack-btn').first().waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('button.bc-attack-btn').first().click();
    await page.waitForTimeout(300);
    const toastText = await page.locator('.bc-toast').first().textContent();
    assert.match(toastText || '', /編隊不可為空/);
    await page.screenshot({ path: path.join(SHOTS_DIR, '02-map-empty-guard.png') });

    // 2b. Stage enemy preview modal on WorldMap
    await page.locator('button.bc-stage-preview-btn').first().click();
    await page.locator('.bc-stage-preview-modal').waitFor({ state: 'visible', timeout: 5000 });
    const previewText = await page.locator('.bc-stage-preview-modal').textContent();
    assert.match(previewText || '', /敵人情報/);
    await page.screenshot({ path: path.join(SHOTS_DIR, '02b-map-enemy-preview.png') });
    await page.locator('.bc-stage-preview-close').click();

    // 3. Upgrade screen + bulk +10 button check (seed cat 0 at Lv.1 with ample XP)
    await page.evaluate(() => {
      const save = JSON.parse(localStorage.getItem('nyanko_web_tw_1570_save_v1') || '{}');
      save.catLevels[0] = 1;
      save.xp = 500000;
      localStorage.setItem('nyanko_web_tw_1570_save_v1', JSON.stringify(save));
    });
    await page.goto(`${baseUrl}/#upgrade`, { waitUntil: 'domcontentloaded' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(900);
    const bulkVisible = await page.locator('button.ponos-upg-mini-pill.bulk10').isVisible();
    assert.equal(bulkVisible, true, 'Bulk +N upgrade pill should be visible for Lv.1 cat with ample XP');
    await page.screenshot({ path: path.join(SHOTS_DIR, '03-upgrade.png') });

    // 4. Populate lineup and launch Battle + verify MP3 audio response & canvas rendering
    await page.evaluate(() => {
      const save = JSON.parse(localStorage.getItem('nyanko_web_tw_1570_save_v1') || '{}');
      save.lineup = [0, 1, 2, null, null, null, null, null, null, null];
      if (Array.isArray(save.lineupSlots)) save.lineupSlots[0] = [...save.lineup];
      localStorage.setItem('nyanko_web_tw_1570_save_v1', JSON.stringify(save));
    });
    await page.goto(`${baseUrl}/#map`, { waitUntil: 'domcontentloaded' });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await page.locator('button.bc-attack-btn').first().waitFor({ state: 'visible', timeout: 10000 });
    await page.locator('button.bc-attack-btn').first().click();
    await page.locator('canvas.bc-battle-canvas').waitFor({ state: 'visible', timeout: 12000 });
    await page.waitForTimeout(1500);
    // Deploy a cat (key '1')
    await page.keyboard.press('1');
    await page.waitForTimeout(1000);
    await page.screenshot({ path: path.join(SHOTS_DIR, '04-battle.png') });

    // Verify battle canvas is non-blank
    const nonBlank = await page.evaluate(() => {
      const c = document.querySelector('canvas.bc-battle-canvas');
      if (!c) return false;
      const ctx = c.getContext('2d');
      const data = ctx.getImageData(0, 0, c.width, c.height).data;
      let nonZero = 0;
      for (let i = 0; i < data.length; i += 400) {
        if (data[i] + data[i + 1] + data[i + 2] > 0) nonZero++;
      }
      return nonZero > 50;
    });
    assert.equal(nonBlank, true, 'Battle canvas must render visible pixels');

    // Verify Ototo screen
    await page.goto(`${baseUrl}/#ototo`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(SHOTS_DIR, '05-ototo.png') });

    // Check audio status codes (if any loaded, none should be 404/500)
    const badAudio = audioStatus.filter((a) => a.status >= 400);
    assert.deepEqual(badAudio, [], `Unexpected failed audio requests: ${JSON.stringify(badAudio)}`);
    assert.deepEqual(errors, [], `Unexpected browser errors: ${JSON.stringify(errors)}`);
    console.log(`E2E smoke PASSED (${audioStatus.length} audio requests ok, screenshots in ${SHOTS_DIR})`);
  } finally {
    await browser.close();
    if (localSrv) localSrv.server.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});

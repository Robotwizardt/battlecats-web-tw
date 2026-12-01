#!/usr/bin/env node
import http from 'node:http';
import crypto from 'node:crypto';
import { promisify } from 'node:util';

const scryptAsync = promisify(crypto.scrypt);
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DB_PATH = process.env.BC_DB_PATH
  ? path.resolve(process.env.BC_DB_PATH)
  : path.join(ROOT, 'server', 'data', 'battlecats.db');
const DATA_DIR = path.dirname(DB_PATH);

const SESSION_COOKIE = 'bc_session';
const SESSION_TTL_SECONDS = 2592000; // 30 days
const MAX_BODY_BYTES = 600 * 1024;
const MAX_SAVE_BYTES = 524288;

const USERNAME_RE = /^[a-zA-Z0-9_\u4e00-\u9fff\u3400-\u4dbf-]+$/;

// ---------------------------------------------------------------------------
// Database
// ---------------------------------------------------------------------------

fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });

const dbExisted = fs.existsSync(DB_PATH);
const db = new DatabaseSync(DB_PATH);
if (!dbExisted) {
  try {
    fs.chmodSync(DB_PATH, 0o600);
  } catch (err) {
    console.error(`[db] Could not chmod ${DB_PATH}: ${err.message}`);
  }
}

db.exec('PRAGMA journal_mode = WAL');
db.exec('PRAGMA foreign_keys = ON');
db.exec('PRAGMA busy_timeout = 5000');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user' CHECK(role IN ('user','admin')),
    created_at INTEGER NOT NULL,
    last_login_at INTEGER
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS saves (
    user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    save_json TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 13,
    updated_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS custom_stages (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    code TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    map_name TEXT NOT NULL DEFAULT '自訂關卡',
    description TEXT NOT NULL DEFAULT '',
    difficulty TEXT NOT NULL DEFAULT '中級',
    published INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0,
    stage_json TEXT NOT NULL,
    created_by INTEGER REFERENCES users(id) ON DELETE SET NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_custom_stages_pub ON custom_stages(published, sort_order, id);

  CREATE TABLE IF NOT EXISTS save_backups (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    save_json TEXT NOT NULL,
    version INTEGER NOT NULL DEFAULT 13,
    reason TEXT NOT NULL DEFAULT 'auto',
    created_at INTEGER NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    actor_user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    actor_username TEXT NOT NULL,
    action TEXT NOT NULL,
    target TEXT NOT NULL DEFAULT '',
    detail_json TEXT NOT NULL DEFAULT '{}',
    created_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
  CREATE INDEX IF NOT EXISTS idx_save_backups_user_time ON save_backups(user_id, created_at DESC, id DESC);
  CREATE INDEX IF NOT EXISTS idx_admin_audit_created_at ON admin_audit_logs(created_at DESC, id DESC);
`);

// ---------------------------------------------------------------------------
// Crypto / validation helpers
// ---------------------------------------------------------------------------

const DUMMY_PASSWORD_HASH = (() => {
  const saltHex = '00112233445566778899aabbccddeeff';
  const hashHex = crypto.scryptSync('dummy-constant-time-probe', saltHex, 64).toString('hex');
  return `scrypt:${saltHex}:${hashHex}`;
})();

async function hashPassword(password) {
  const saltHex = crypto.randomBytes(16).toString('hex');
  const derived = await scryptAsync(password, saltHex, 64);
  return `scrypt:${saltHex}:${Buffer.from(derived).toString('hex')}`;
}

async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string') return false;
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, saltHex, hashHex] = parts;
  if (!/^[0-9a-f]+$/i.test(saltHex) || !/^[0-9a-f]{128}$/i.test(hashHex)) return false;
  try {
    const expected = Buffer.from(hashHex, 'hex');
    const actual = Buffer.from(await scryptAsync(password, saltHex, 64));
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
}

function extractSaveVersion(saveObj) {
  const v = saveObj && typeof saveObj.version === 'number' ? Math.trunc(saveObj.version) : 12;
  return Number.isFinite(v) && v >= 1 && v <= 999 ? v : 12;
}

function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

function normalizeUsername(value) {
  return typeof value === 'string' ? value.trim() : '';
}

function validUsername(username) {
  return (
    typeof username === 'string' &&
    username.length >= 3 &&
    username.length <= 24 &&
    USERNAME_RE.test(username)
  );
}

function validPassword(password) {
  return typeof password === 'string' && password.length >= 6 && password.length <= 128;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function sanitizeSaveForRole(saveObj, role) {
  if (!isPlainObject(saveObj)) return null;
  const copy = { ...saveObj };
  if (role !== 'admin') copy.sandboxMode = false;
  return copy;
}

function summarizeSaveJson(saveJson) {
  if (saveJson == null) return null;
  let save;
  try {
    save = JSON.parse(saveJson);
  } catch {
    return null;
  }
  if (!isPlainObject(save)) return null;
  const numberOrZero = (value) =>
    typeof value === 'number' && Number.isFinite(value) ? value : 0;
  let clearedCount = 0;
  if (isPlainObject(save.clearedStages)) {
    for (const value of Object.values(save.clearedStages)) {
      if (typeof value === 'number' && Number.isFinite(value) && value > 0) clearedCount += 1;
    }
  }
  return {
    xp: numberOrZero(save.xp),
    catfood: numberOrZero(save.catfood),
    np: numberOrZero(save.np),
    normalTickets: numberOrZero(save.normalTickets),
    rareTickets: numberOrZero(save.rareTickets),
    platinumTickets: numberOrZero(save.platinumTickets),
    unlockedCount: Array.isArray(save.unlockedAssetIds) ? save.unlockedAssetIds.length : 0,
    clearedCount,
    sandboxMode: save.sandboxMode === true,
  };
}

const MAX_CUSTOM_STAGE_BYTES = 131072;
const CUSTOM_STAGE_CODE_RE = /^custom-[a-z0-9_-]{1,40}$/;
const CUSTOM_STAGE_BARE_CODE_RE = /^[a-z0-9_-]{1,32}$/;

function clampInteger(value, min, max, fallback) {
  if (value === undefined || value === null || value === '') return fallback;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, Math.trunc(num)));
}

function optionalClampedInteger(value, min, max) {
  if (value === undefined || value === null || value === '') return undefined;
  const num = typeof value === 'number' ? value : Number(value);
  if (!Number.isFinite(num)) return undefined;
  return Math.min(max, Math.max(min, Math.trunc(num)));
}

function normalizeBoolean(value, fallback, label) {
  if (value === undefined || value === null) return fallback;
  if (typeof value === 'boolean') return value;
  if (value === 0 || value === 1) return value === 1;
  throw httpError(400, `${label}格式不正確`);
}

function normalizeCustomStageCode(value, existingCode) {
  if (value === undefined || value === null || (typeof value === 'string' && value.trim() === '')) {
    if (existingCode) return existingCode;
    return `custom-${Date.now().toString(36)}-${crypto.randomBytes(3).toString('hex')}`;
  }
  if (typeof value !== 'string') throw httpError(400, '關卡代碼格式不正確');
  let code = value.trim().toLowerCase();
  if (!code.startsWith('custom-') && CUSTOM_STAGE_BARE_CODE_RE.test(code)) {
    code = `custom-${code}`;
  }
  if (!CUSTOM_STAGE_CODE_RE.test(code)) throw httpError(400, '關卡代碼格式不正確');
  return code;
}

function validateAndNormalizeCustomStage(body, existingCode) {
  if (!isPlainObject(body)) throw httpError(400, '關卡資料格式不正確');
  const rawStage = body.stage;
  if (!isPlainObject(rawStage)) throw httpError(400, '關卡資料格式不正確');

  const nameSource = body.name === undefined || body.name === null ? rawStage.name : body.name;
  const name = typeof nameSource === 'string' ? nameSource.trim() : '';
  if (name.length < 1 || name.length > 60) {
    throw httpError(400, '關卡名稱長度必須為 1 至 60 個字元');
  }

  let mapName = '自訂關卡';
  if (body.mapName !== undefined && body.mapName !== null) {
    if (typeof body.mapName !== 'string') throw httpError(400, '地圖名稱格式不正確');
    mapName = body.mapName.trim();
    if (mapName.length < 1 || mapName.length > 40) {
      throw httpError(400, '地圖名稱長度必須為 1 至 40 個字元');
    }
  }

  let description = '';
  if (body.description !== undefined && body.description !== null) {
    if (typeof body.description !== 'string') throw httpError(400, '關卡說明格式不正確');
    if (body.description.length > 300) {
      throw httpError(400, '關卡說明不可超過 300 個字元');
    }
    description = body.description;
  }

  let difficulty = '中級';
  if (body.difficulty !== undefined && body.difficulty !== null) {
    if (typeof body.difficulty !== 'string') throw httpError(400, '難度格式不正確');
    difficulty = body.difficulty.trim();
    if (difficulty.length > 20) throw httpError(400, '難度不可超過 20 個字元');
    if (!difficulty) difficulty = '中級';
  }

  const published = normalizeBoolean(body.published, true, '發佈狀態');
  const sortOrder = clampInteger(body.sortOrder, -9999, 9999, 0);
  const code = normalizeCustomStageCode(body.code, existingCode);

  const minSpawnInterval = clampInteger(rawStage.minSpawnInterval, 1, 9000, 60);
  const stage = {
    width: clampInteger(rawStage.width, 1600, 12000, 3600),
    baseHp: clampInteger(rawStage.baseHp, 1, 99999999, 20000),
    maxEnemies: clampInteger(rawStage.maxEnemies, 1, 100, 10),
    energy: clampInteger(rawStage.energy, 0, 9999, 50),
    bgId: clampInteger(rawStage.bgId, 0, 999, 0),
    castleId: clampInteger(rawStage.castleId, 0, 999, 0),
    bgmId: clampInteger(rawStage.bgmId, 0, 999, 3),
    bossBgmId: clampInteger(rawStage.bossBgmId, 0, 999, 4),
    bossBgmHpPercent: clampInteger(rawStage.bossBgmHpPercent, 0, 100, 100),
    minSpawnInterval,
    maxSpawnInterval: clampInteger(
      rawStage.maxSpawnInterval,
      minSpawnInterval,
      9000,
      Math.max(minSpawnInterval, 120)
    ),
    noContinues: normalizeBoolean(rawStage.noContinues, false, '接關設定'),
  };

  const bonusXp = optionalClampedInteger(rawStage.bonusXp, 0, 99999999);
  if (bonusXp !== undefined) stage.bonusXp = bonusXp;

  const dropUnitAssetId = optionalClampedInteger(rawStage.dropUnitAssetId, 0, 9999);
  if (dropUnitAssetId !== undefined) {
    stage.dropUnitAssetId = dropUnitAssetId;
    stage.dropChance = clampInteger(rawStage.dropChance, 0, 100, 100);
  }

  const dropItemId = optionalClampedInteger(rawStage.dropItemId, 0, 999);
  if (dropItemId !== undefined) {
    stage.dropItemId = dropItemId;
    stage.dropItemCount = clampInteger(rawStage.dropItemCount, 1, 999, 1);
  }

  if (rawStage.restriction !== undefined && rawStage.restriction !== null) {
    if (!isPlainObject(rawStage.restriction)) throw httpError(400, '關卡限制格式不正確');
    const rawRestriction = rawStage.restriction;
    const restriction = {
      rarityMask: clampInteger(rawRestriction.rarityMask, 0, 63, 0),
      maxDeploy: clampInteger(rawRestriction.maxDeploy, 0, 50, 0),
      onlyRow1: normalizeBoolean(rawRestriction.onlyRow1, false, '限制條件'),
      minCost: clampInteger(rawRestriction.minCost, 0, 99999, 0),
      maxCost: clampInteger(rawRestriction.maxCost, 0, 99999, 0),
    };
    const groupId = optionalClampedInteger(rawRestriction.groupId, 0, 999999999);
    if (groupId !== undefined) restriction.groupId = groupId;
    stage.restriction = restriction;
  }

  if (!Array.isArray(rawStage.waves) || rawStage.waves.length < 1 || rawStage.waves.length > 100) {
    throw httpError(400, '關卡波次必須為 1 至 100 波');
  }
  stage.waves = rawStage.waves.map((rawWave, index) => {
    if (!isPlainObject(rawWave)) throw httpError(400, `第 ${index + 1} 波格式不正確`);
    const enemyId = clampInteger(rawWave.enemyId, 0, 9999, 0);
    const minRespawn = clampInteger(rawWave.minRespawn, 1, 108000, 1);
    const zMin = clampInteger(rawWave.zMin, 0, 9, 0);
    const bossTypeRaw = Number(rawWave.bossType);
    const wave = {
      enemyId,
      tUnitRow: clampInteger(rawWave.tUnitRow, 0, 9999, Math.min(9999, enemyId + 2)),
      count: clampInteger(rawWave.count, 0, 9999, 1),
      startFrame: clampInteger(rawWave.startFrame, 0, 108000, 0),
      minRespawn,
      maxRespawn: clampInteger(
        rawWave.maxRespawn,
        minRespawn,
        108000,
        Math.max(minRespawn, 1)
      ),
      baseHpPercent: clampInteger(rawWave.baseHpPercent, 0, 100, 100),
      zMin,
      zMax: clampInteger(rawWave.zMax, zMin, 9, 9),
      bossType: bossTypeRaw === 1 || bossTypeRaw === 2 ? bossTypeRaw : 0,
      magnification: clampInteger(rawWave.magnification, 1, 100000, 100),
    };
    const atkMagnification = optionalClampedInteger(rawWave.atkMagnification, 1, 100000);
    if (atkMagnification !== undefined) wave.atkMagnification = atkMagnification;
    const killCount = optionalClampedInteger(rawWave.killCount, 0, 9999);
    if (killCount !== undefined) wave.killCount = killCount;
    return wave;
  });

  stage.name = name;
  stage.code = code;
  const stageJson = JSON.stringify(stage);
  if (Buffer.byteLength(stageJson, 'utf8') > MAX_CUSTOM_STAGE_BYTES) {
    throw httpError(413, '關卡內容過大');
  }

  return { code, name, mapName, description, difficulty, published, sortOrder, stage, stageJson };
}

function customStageResponse(row, forcePublished = false) {
  let stage;
  try {
    stage = JSON.parse(row.stage_json);
  } catch {
    stage = {};
  }
  if (!isPlainObject(stage)) stage = {};
  stage.id = Number(row.id);
  stage.code = row.code;
  stage.name = row.name;
  return {
    id: Number(row.id),
    code: row.code,
    name: row.name,
    mapName: row.map_name,
    description: row.description,
    difficulty: row.difficulty,
    published: forcePublished ? true : row.published === 1 || row.published === true,
    sortOrder: Number(row.sort_order),
    stage,
    createdAt: Number(row.created_at),
    updatedAt: Number(row.updated_at),
  };
}

// ---------------------------------------------------------------------------
// Sessions / cookies
// ---------------------------------------------------------------------------

function parseCookies(req) {
  const cookies = {};
  const header = req.headers.cookie;
  if (!header) return cookies;
  for (const part of header.split(';')) {
    const eq = part.indexOf('=');
    if (eq < 0) continue;
    const key = part.slice(0, eq).trim();
    if (!key) continue;
    cookies[key] = part.slice(eq + 1).trim();
  }
  return cookies;
}

function isSecureRequest(req) {
  const proto = req.headers['x-forwarded-proto'];
  if (typeof proto === 'string' && proto.split(',')[0].trim().toLowerCase() === 'https') return true;
  return Boolean(req.socket && req.socket.encrypted);
}

function makeSessionCookie(req, token) {
  let cookie = `${SESSION_COOKIE}=${token}; HttpOnly; Path=/; SameSite=Lax; Max-Age=${SESSION_TTL_SECONDS}`;
  if (isSecureRequest(req)) cookie += '; Secure';
  return cookie;
}

function makeClearSessionCookie(req) {
  let cookie = `${SESSION_COOKIE}=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0`;
  if (isSecureRequest(req)) cookie += '; Secure';
  return cookie;
}

function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const now = Date.now();
  db.prepare(
    'INSERT INTO sessions (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)'
  ).run(sha256(token), userId, now + SESSION_TTL_SECONDS * 1000, now);
  return token;
}

function getSessionAuth(req) {
  const token = parseCookies(req)[SESSION_COOKIE];
  if (!token) return null;
  const tokenHash = sha256(token);
  const row = db
    .prepare(
      `SELECT u.id AS id, u.username AS username, u.role AS role, s.expires_at AS expiresAt
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash);
  if (!row) return null;
  if (Number(row.expiresAt) <= Date.now()) {
    db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
    return null;
  }
  return {
    tokenHash,
    user: { id: Number(row.id), username: row.username, role: row.role },
  };
}

function pruneExpiredSessions() {
  try {
    db.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(Date.now());
  } catch (err) {
    console.error(`[sessions] Prune failed: ${err.message}`);
  }
}

// ---------------------------------------------------------------------------
// Save helpers
// ---------------------------------------------------------------------------

function loadSave(userId, role) {
  const row = db
    .prepare('SELECT save_json, version, updated_at FROM saves WHERE user_id = ?')
    .get(userId);
  if (!row) return { save: null, updatedAt: null };
  let parsed = null;
  try {
    parsed = JSON.parse(row.save_json);
  } catch {
    parsed = null;
  }
  return {
    save: sanitizeSaveForRole(parsed, role),
    updatedAt: row.updated_at == null ? null : Number(row.updated_at),
  };
}

function forceSandboxOffForUser(userId) {
  const row = db.prepare('SELECT save_json FROM saves WHERE user_id = ?').get(userId);
  if (!row) return;
  try {
    const parsed = JSON.parse(row.save_json);
    if (!isPlainObject(parsed)) return;
    parsed.sandboxMode = false;
    db.prepare('UPDATE saves SET save_json = ? WHERE user_id = ?').run(
      JSON.stringify(parsed),
      userId
    );
  } catch {
    // Ignore unreadable legacy saves.
  }
}

const MAX_BACKUPS_PER_USER = 5;
const AUTO_BACKUP_MIN_INTERVAL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_AUDIT_LOG_ROWS = 500;

function createSaveBackup(userId, saveJson, version, reason = 'auto', minIntervalMs = 0) {
  if (!saveJson || typeof saveJson !== 'string') return false;
  const now = Date.now();
  try {
    if (minIntervalMs > 0) {
      const latest = db
        .prepare('SELECT created_at FROM save_backups WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT 1')
        .get(userId);
      if (latest && now - Number(latest.created_at) < minIntervalMs) {
        return false;
      }
    }
    db.prepare(
      'INSERT INTO save_backups (user_id, save_json, version, reason, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(userId, saveJson, Number(version) || 13, String(reason).slice(0, 40), now);
    db.prepare(
      `DELETE FROM save_backups
       WHERE user_id = ? AND id NOT IN (
         SELECT id FROM save_backups WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?
       )`
    ).run(userId, userId, MAX_BACKUPS_PER_USER);
    return true;
  } catch (err) {
    console.error(`[backups] Failed to snapshot user=${userId}: ${err.message}`);
    return false;
  }
}

function logAdminAudit(actorUser, action, target = '', detail = {}) {
  try {
    const detailJson = JSON.stringify(detail ?? {}).slice(0, 2048);
    db.prepare(
      'INSERT INTO admin_audit_logs (actor_user_id, actor_username, action, target, detail_json, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      actorUser?.id ?? null,
      String(actorUser?.username ?? 'system'),
      String(action).slice(0, 64),
      String(target).slice(0, 128),
      detailJson,
      Date.now(),
    );
    db.prepare(
      `DELETE FROM admin_audit_logs WHERE id NOT IN (
         SELECT id FROM admin_audit_logs ORDER BY created_at DESC, id DESC LIMIT ?
       )`
    ).run(MAX_AUDIT_LOG_ROWS);
  } catch (err) {
    console.error(`[audit] Failed to log ${action}: ${err.message}`);
  }
}

// ---------------------------------------------------------------------------
// HTTP helpers
// ---------------------------------------------------------------------------

function sendJson(res, status, payload, extraHeaders = {}) {
  if (res.writableEnded) return;
  const body = JSON.stringify(payload);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Content-Length': Buffer.byteLength(body),
    ...extraHeaders,
  });
  res.end(body);
}

function sendError(res, status, message) {
  sendJson(res, status, { error: message });
}

function httpError(status, message) {
  const err = new Error(message);
  err.status = status;
  return err;
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (status, message) => {
      if (settled) return;
      settled = true;
      reject(httpError(status, message));
    };

    const contentLength = Number(req.headers['content-length']);
    if (Number.isFinite(contentLength) && contentLength > MAX_BODY_BYTES) {
      req.resume();
      fail(413, '請求內容過大');
      return;
    }

    let total = 0;
    const chunks = [];
    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > MAX_BODY_BYTES) {
        req.resume();
        fail(413, '請求內容過大');
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (settled) return;
      settled = true;
      const raw = Buffer.concat(chunks).toString('utf8');
      if (!raw.trim()) {
        resolve({});
        return;
      }
      try {
        const parsed = JSON.parse(raw);
        if (!isPlainObject(parsed)) {
          reject(httpError(400, '無效的 JSON'));
          return;
        }
        resolve(parsed);
      } catch {
        reject(httpError(400, '無效的 JSON'));
      }
    });
    req.on('error', () => {
      fail(400, '無法讀取請求內容');
    });
    req.on('aborted', () => {
      fail(400, '請求已中斷');
    });
  });
}

function requireAuth(req) {
  const auth = getSessionAuth(req);
  if (!auth) throw httpError(401, '請先登入');
  return auth;
}

function requireAdmin(req) {
  const auth = requireAuth(req);
  if (auth.user.role !== 'admin') throw httpError(403, '需要管理員權限');
  return auth;
}

// ---------------------------------------------------------------------------
// Client IP / CSRF / rate limiting
// ---------------------------------------------------------------------------

function getClientIp(req) {
  const remote = req.socket?.remoteAddress || '';
  const isTrustedProxy =
    remote === '127.0.0.1' ||
    remote === '::1' ||
    remote === '::ffff:127.0.0.1' ||
    remote.startsWith('172.17.') ||
    remote.startsWith('172.18.') ||
    remote.startsWith('::ffff:172.17.') ||
    remote.startsWith('::ffff:172.18.');

  if (isTrustedProxy) {
    const forwarded = req.headers['x-forwarded-for'];
    const value = Array.isArray(forwarded) ? forwarded[0] : forwarded;
    if (typeof value === 'string') {
      const first = value.split(',')[0].trim();
      if (first) return first;
    }
  }

  return req.socket?.remoteAddress || 'unknown';
}

function getExpectedHost(req) {
  const forwardedHost = req.headers['x-forwarded-host'];
  const hostHeader =
    typeof forwardedHost === 'string' && forwardedHost.trim()
      ? forwardedHost.split(',')[0].trim()
      : req.headers.host;
  return typeof hostHeader === 'string' && hostHeader.trim()
    ? hostHeader.trim().toLowerCase()
    : null;
}

function isSameOrigin(req) {
  const expectedHost = getExpectedHost(req);
  if (!expectedHost) return false;

  const rawSecFetchSite = req.headers['sec-fetch-site'];
  const secFetchSite = Array.isArray(rawSecFetchSite) ? rawSecFetchSite[0] : rawSecFetchSite;
  if (typeof secFetchSite === 'string' && secFetchSite.trim()) {
    const val = secFetchSite.trim().toLowerCase();
    if (val !== 'same-origin' && val !== 'none') return false;
  }

  const rawOrigin = req.headers.origin;
  if (rawOrigin !== undefined) {
    const origin = Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
    if (typeof origin !== 'string' || !origin) return false;
    let originHost;
    try {
      originHost = new URL(origin).host;
    } catch {
      return false;
    }
    return Boolean(originHost) && originHost.toLowerCase() === expectedHost;
  }

  const rawReferer = req.headers.referer;
  if (rawReferer !== undefined) {
    const referer = Array.isArray(rawReferer) ? rawReferer[0] : rawReferer;
    if (typeof referer !== 'string' || !referer) return false;
    let refHost;
    try {
      refHost = new URL(referer).host;
    } catch {
      return false;
    }
    return Boolean(refHost) && refHost.toLowerCase() === expectedHost;
  }

  // No Origin and no Referer: allow if browser explicitly marked same-origin, or non-form JSON API client.
  if (typeof secFetchSite === 'string' && secFetchSite.trim().toLowerCase() === 'same-origin') {
    return true;
  }
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  if (ct.startsWith('application/json')) return true;
  // Reject cookie-bearing non-JSON mutations with no Origin/Referer/Sec-Fetch-Site.
  if (parseCookies(req)[SESSION_COOKIE]) return false;
  return true;
}

const RATE_LIMIT_RULES = {
  'POST /api/auth/login': {
    limit: 15,
    windowMs: 60_000,
    error: '登入嘗試過於頻繁，請稍後再試',
  },
  'POST /api/auth/register': {
    limit: 10,
    windowMs: 3_600_000,
    error: '註冊過於頻繁，請稍後再試',
  },
  'POST /api/auth/change-password': {
    limit: 10,
    windowMs: 300_000,
    error: '變更密碼過於頻繁，請稍後再試',
  },
  'PUT /api/save': {
    limit: 40,
    windowMs: 10_000,
    error: '存檔同步過於頻繁，請稍後再試',
  },
  'LOGIN_USER_IP': {
    limit: 10,
    windowMs: 60_000,
    error: '此帳號登入嘗試過於頻繁，請稍後再試',
  },
  'LOGIN_USER_GLOBAL': {
    limit: 60,
    windowMs: 60_000,
    error: '此帳號登入嘗試過於頻繁，請稍後再試',
  },
  'ADMIN_MUTATION': {
    limit: 60,
    windowMs: 60_000,
    error: '管理操作過於頻繁，請稍後再試',
  },
};

/** bucketKey -> ascending request timestamps (ms). */
const rateLimitBuckets = new Map();

function pruneBucket(bucketKey, now, windowMs) {
  const timestamps = rateLimitBuckets.get(bucketKey);
  if (!timestamps) return null;
  const cutoff = now - windowMs;
  let firstFresh = 0;
  while (firstFresh < timestamps.length && timestamps[firstFresh] <= cutoff) firstFresh += 1;
  if (firstFresh > 0) timestamps.splice(0, firstFresh);
  if (timestamps.length === 0) {
    rateLimitBuckets.delete(bucketKey);
    return null;
  }
  return timestamps;
}

function consumeRateLimit(bucketKey, limit, windowMs, now = Date.now()) {
  const timestamps = pruneBucket(bucketKey, now, windowMs) ?? [];
  if (timestamps.length >= limit) {
    const retryAfterMs = Math.max(1, timestamps[0] + windowMs - now);
    return { allowed: false, retryAfterSeconds: Math.ceil(retryAfterMs / 1000) };
  }
  timestamps.push(now);
  rateLimitBuckets.set(bucketKey, timestamps);
  return { allowed: true, retryAfterSeconds: 0 };
}

function sweepRateLimits() {
  const now = Date.now();
  for (const [bucketKey, timestamps] of rateLimitBuckets) {
    const separator = bucketKey.indexOf('|');
    const ruleKey = separator >= 0 ? bucketKey.slice(0, separator) : '';
    const windowMs = RATE_LIMIT_RULES[ruleKey]?.windowMs ?? 3_600_000;
    const cutoff = now - windowMs;
    let firstFresh = 0;
    while (firstFresh < timestamps.length && timestamps[firstFresh] <= cutoff) firstFresh += 1;
    if (firstFresh > 0) timestamps.splice(0, firstFresh);
    if (timestamps.length === 0) rateLimitBuckets.delete(bucketKey);
  }
}

// ---------------------------------------------------------------------------
// API routes
// ---------------------------------------------------------------------------

const stmts = {
  userByName: db.prepare(
    'SELECT id, username, role, password_hash FROM users WHERE username = ?'
  ),
  userById: db.prepare('SELECT id, username, role FROM users WHERE id = ?'),
  insertUser: db.prepare(
    'INSERT INTO users (username, password_hash, role, created_at) VALUES (?, ?, ?, ?)'
  ),
  insertSave: db.prepare(
    'INSERT INTO saves (user_id, save_json, version, updated_at) VALUES (?, ?, ?, ?)'
  ),
  upsertSave: db.prepare(
    `INSERT INTO saves (user_id, save_json, version, updated_at) VALUES (?, ?, ?, ?)
     ON CONFLICT(user_id) DO UPDATE SET
       save_json = excluded.save_json,
       version = excluded.version,
       updated_at = excluded.updated_at`
  ),
  updateLastLogin: db.prepare('UPDATE users SET last_login_at = ? WHERE id = ?'),
  updatePassword: db.prepare('UPDATE users SET password_hash = ? WHERE id = ?'),
  updateRole: db.prepare('UPDATE users SET role = ? WHERE id = ?'),
  deleteSession: db.prepare('DELETE FROM sessions WHERE token_hash = ?'),
  adminCount: db.prepare("SELECT COUNT(*) AS count FROM users WHERE role = 'admin'"),
  listUsers: db.prepare(
    `SELECT u.id AS id, u.username AS username, u.role AS role,
            u.created_at AS createdAt, u.last_login_at AS lastLoginAt,
            s.updated_at AS saveUpdatedAt, s.save_json AS saveJson
     FROM users u
     LEFT JOIN saves s ON s.user_id = u.id
     ORDER BY u.id ASC`
  ),
  adminUserDetail: db.prepare(
    'SELECT id, username, role, created_at, last_login_at FROM users WHERE id = ?'
  ),
  deleteUser: db.prepare('DELETE FROM users WHERE id = ?'),
  deleteSessionsForUser: db.prepare('DELETE FROM sessions WHERE user_id = ?'),
  deleteOtherSessionsForUser: db.prepare(
    'DELETE FROM sessions WHERE user_id = ? AND token_hash != ?'
  ),
  listPublishedCustomStages: db.prepare(
    'SELECT * FROM custom_stages WHERE published = 1 ORDER BY sort_order ASC, id DESC'
  ),
  listAllCustomStages: db.prepare(
    'SELECT * FROM custom_stages ORDER BY sort_order ASC, id DESC'
  ),
  customStageById: db.prepare('SELECT * FROM custom_stages WHERE id = ?'),
  insertCustomStage: db.prepare(
    `INSERT INTO custom_stages
       (code, name, map_name, description, difficulty, published, sort_order, stage_json, created_by, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ),
  updateCustomStage: db.prepare(
    `UPDATE custom_stages
     SET code = ?, name = ?, map_name = ?, description = ?, difficulty = ?,
         published = ?, sort_order = ?, stage_json = ?, updated_at = ?
     WHERE id = ?`
  ),
  deleteCustomStage: db.prepare('DELETE FROM custom_stages WHERE id = ?'),
};

async function handleRequest(req, res) {
  let pathname;
  try {
    pathname = new URL(req.url || '/', 'http://localhost').pathname;
  } catch {
    sendError(res, 400, '無效的請求');
    return;
  }
  const method = req.method || 'GET';

  if (!pathname.startsWith('/api/')) {
    res.writeHead(404, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end('Not Found');
    return;
  }

  const isMutation = method === 'POST' || method === 'PUT' || method === 'DELETE';
  if (isMutation && !isSameOrigin(req)) {
    sendError(res, 403, '跨來源請求已被拒絕');
    return;
  }

  const rateRule = RATE_LIMIT_RULES[`${method} ${pathname}`];
  if (rateRule) {
    const bucketKey = `${method} ${pathname}|${getClientIp(req)}`;
    const limitResult = consumeRateLimit(bucketKey, rateRule.limit, rateRule.windowMs);
    if (!limitResult.allowed) {
      sendJson(
        res,
        429,
        { error: rateRule.error },
        { 'Retry-After': String(limitResult.retryAfterSeconds) }
      );
      return;
    }
  }
  if (isMutation && pathname.startsWith('/api/admin/')) {
    const adminRule = RATE_LIMIT_RULES.ADMIN_MUTATION;
    const bucketKey = `ADMIN_MUTATION|${getClientIp(req)}`;
    const limitResult = consumeRateLimit(bucketKey, adminRule.limit, adminRule.windowMs);
    if (!limitResult.allowed) {
      sendJson(
        res,
        429,
        { error: adminRule.error },
        { 'Retry-After': String(limitResult.retryAfterSeconds) }
      );
      return;
    }
  }

  // GET/HEAD /api/health
  if (pathname === '/api/health' && (method === 'GET' || method === 'HEAD')) {
    try {
      const row = db.prepare('SELECT 1 AS ok').get();
      if (!row || Number(row.ok) !== 1) throw new Error('unexpected db probe');
      if (method === 'HEAD') {
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end();
      } else {
        sendJson(res, 200, { ok: true, db: 'ok' });
      }
    } catch {
      if (method === 'HEAD') {
        res.writeHead(503, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
        res.end();
      } else {
        sendJson(res, 503, { ok: false, db: 'error' });
      }
    }
    return;
  }

  // GET /api/custom-stages
  if (pathname === '/api/custom-stages' && method === 'GET') {
    const stages = stmts.listPublishedCustomStages.all().map((row) => customStageResponse(row, true));
    sendJson(res, 200, { stages });
    return;
  }

  // GET /api/auth/me
  if (pathname === '/api/auth/me' && method === 'GET') {
    const auth = getSessionAuth(req);
    if (!auth) {
      sendJson(res, 200, { user: null });
      return;
    }
    const { save, updatedAt } = loadSave(auth.user.id, auth.user.role);
    sendJson(res, 200, { user: auth.user, save, updatedAt });
    return;
  }

  // POST /api/auth/register
  if (pathname === '/api/auth/register' && method === 'POST') {
    const body = await readJsonBody(req);
    const username = normalizeUsername(body.username);
    const password = body.password;
    if (!validUsername(username)) {
      sendError(res, 400, '使用者名稱格式不正確');
      return;
    }
    if (!validPassword(password)) {
      sendError(res, 400, '密碼長度必須為 6 至 128 個字元');
      return;
    }
    if (stmts.userByName.get(username)) {
      sendError(res, 409, '此帳號名稱已被使用');
      return;
    }

    const initialSave = isPlainObject(body.initialSave)
      ? sanitizeSaveForRole(body.initialSave, 'user')
      : null;
    const initialSaveJson = initialSave ? JSON.stringify(initialSave) : null;
    if (initialSaveJson && Buffer.byteLength(initialSaveJson, 'utf8') > MAX_SAVE_BYTES) {
      sendError(res, 413, '存檔內容過大');
      return;
    }
    const passwordHash = await hashPassword(password);
    const now = Date.now();
    let userId;
    let token;
    try {
      db.exec('BEGIN IMMEDIATE');
      const info = stmts.insertUser.run(username, passwordHash, 'user', now);
      userId = Number(info.lastInsertRowid);
      if (initialSave && initialSaveJson) {
        stmts.insertSave.run(userId, initialSaveJson, extractSaveVersion(initialSave), now);
      }
      token = createSession(userId);
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failures.
      }
      if (String(err && err.message).includes('UNIQUE constraint failed')) {
        sendError(res, 409, '此帳號名稱已被使用');
        return;
      }
      throw err;
    }

    sendJson(
      res,
      201,
      {
        user: { id: userId, username, role: 'user' },
        save: initialSave,
        updatedAt: initialSave ? now : null,
      },
      { 'Set-Cookie': makeSessionCookie(req, token) }
    );
    return;
  }

  // POST /api/auth/login
  if (pathname === '/api/auth/login' && method === 'POST') {
    const body = await readJsonBody(req);
    const username = normalizeUsername(body.username);
    const password = body.password;
    if (username) {
      const normalizedUser = username.toLowerCase();
      const ipUserRule = RATE_LIMIT_RULES.LOGIN_USER_IP;
      const ipUserLimit = consumeRateLimit(
        `LOGIN_USER_IP|${getClientIp(req)}|${normalizedUser}`,
        ipUserRule.limit,
        ipUserRule.windowMs
      );
      if (!ipUserLimit.allowed) {
        sendJson(
          res,
          429,
          { error: ipUserRule.error },
          { 'Retry-After': String(ipUserLimit.retryAfterSeconds) }
        );
        return;
      }
      const globalUserRule = RATE_LIMIT_RULES.LOGIN_USER_GLOBAL;
      const globalUserLimit = consumeRateLimit(
        `LOGIN_USER_GLOBAL|${normalizedUser}`,
        globalUserRule.limit,
        globalUserRule.windowMs
      );
      if (!globalUserLimit.allowed) {
        sendJson(
          res,
          429,
          { error: globalUserRule.error },
          { 'Retry-After': String(globalUserLimit.retryAfterSeconds) }
        );
        return;
      }
    }
    const row = username ? stmts.userByName.get(username) : null;
    const candidatePassword = typeof password === 'string' ? password : '';
    const passwordOk = row
      ? await verifyPassword(candidatePassword, row.password_hash)
      : (await verifyPassword(candidatePassword, DUMMY_PASSWORD_HASH), false);
    if (!row || !passwordOk) {
      sendError(res, 401, '帳號或密碼錯誤');
      return;
    }
    const now = Date.now();
    stmts.updateLastLogin.run(now, row.id);
    const token = createSession(row.id);
    const { save, updatedAt } = loadSave(Number(row.id), row.role);
    sendJson(
      res,
      200,
      {
        user: { id: Number(row.id), username: row.username, role: row.role },
        save,
        updatedAt,
      },
      { 'Set-Cookie': makeSessionCookie(req, token) }
    );
    return;
  }

  // POST /api/auth/logout
  if (pathname === '/api/auth/logout' && method === 'POST') {
    const token = parseCookies(req)[SESSION_COOKIE];
    if (token) stmts.deleteSession.run(sha256(token));
    sendJson(res, 200, { ok: true }, { 'Set-Cookie': makeClearSessionCookie(req) });
    return;
  }

  // POST /api/auth/change-password
  if (pathname === '/api/auth/change-password' && method === 'POST') {
    const auth = requireAuth(req);
    const body = await readJsonBody(req);
    const row = stmts.userByName.get(auth.user.username);
    if (!row || !(await verifyPassword(body.currentPassword, row.password_hash))) {
      sendError(res, 401, '目前密碼不正確');
      return;
    }
    if (!validPassword(body.newPassword)) {
      sendError(res, 400, '新密碼長度必須為 6 至 128 個字元');
      return;
    }
    const nextHash = await hashPassword(body.newPassword);
    stmts.updatePassword.run(nextHash, auth.user.id);
    stmts.deleteOtherSessionsForUser.run(auth.user.id, auth.tokenHash);
    if (auth.user.role === 'admin') {
      try {
        fs.rmSync(path.join(DATA_DIR, 'initial-admin.txt'), { force: true });
      } catch {
        // Ignore cleanup errors.
      }
    }
    sendJson(res, 200, { ok: true });
    return;
  }

  // GET /api/save
  if (pathname === '/api/save' && method === 'GET') {
    const auth = requireAuth(req);
    const { save, updatedAt } = loadSave(auth.user.id, auth.user.role);
    sendJson(res, 200, { save, updatedAt });
    return;
  }

  // PUT /api/save
  if (pathname === '/api/save' && method === 'PUT') {
    const auth = requireAuth(req);
    const body = await readJsonBody(req);
    if (!isPlainObject(body.save)) {
      sendError(res, 400, '存檔格式不正確');
      return;
    }
    const sandboxForcedOff = auth.user.role !== 'admin' && body.save.sandboxMode === true;
    const save = sanitizeSaveForRole(body.save, auth.user.role);
    const json = JSON.stringify(save);
    if (Buffer.byteLength(json, 'utf8') > MAX_SAVE_BYTES) {
      sendError(res, 413, '存檔內容過大');
      return;
    }

    const existing = db
      .prepare('SELECT save_json, updated_at FROM saves WHERE user_id = ?')
      .get(auth.user.id);
    const hasValidBase = typeof body.baseUpdatedAt === 'number' && Number.isFinite(body.baseUpdatedAt);
    if (
      !body.force &&
      existing &&
      (!hasValidBase || Number(existing.updated_at) > body.baseUpdatedAt)
    ) {
      let existingSave = null;
      try {
        existingSave = JSON.parse(existing.save_json);
      } catch {
        existingSave = null;
      }
      sendJson(res, 409, {
        error: '偵測到其他裝置更新了較新的雲端存檔',
        conflict: true,
        serverUpdatedAt: Number(existing.updated_at),
        serverSave: sanitizeSaveForRole(existingSave, auth.user.role),
      });
      return;
    }

    const prevRow = db.prepare('SELECT save_json, version FROM saves WHERE user_id = ?').get(auth.user.id);
    if (prevRow && prevRow.save_json && prevRow.save_json !== json) {
      createSaveBackup(auth.user.id, prevRow.save_json, prevRow.version, 'auto', AUTO_BACKUP_MIN_INTERVAL_MS);
    }
    const now = Date.now();
    stmts.upsertSave.run(auth.user.id, json, extractSaveVersion(save), now);
    sendJson(res, 200, { ok: true, updatedAt: now, sandboxForcedOff });
    return;
  }

  // GET /api/save/backups
  if (pathname === '/api/save/backups' && method === 'GET') {
    const auth = requireAuth(req);
    const rows = db
      .prepare('SELECT id, save_json, version, reason, created_at FROM save_backups WHERE user_id = ? ORDER BY created_at DESC, id DESC LIMIT ?')
      .all(auth.user.id, MAX_BACKUPS_PER_USER);
    const backups = rows.map((row) => ({
      id: Number(row.id),
      version: Number(row.version),
      reason: row.reason,
      createdAt: Number(row.created_at),
      summary: summarizeSaveJson(row.save_json),
    }));
    sendJson(res, 200, { backups });
    return;
  }

  // POST /api/save/backups/:id/restore
  const restoreBackupMatch = pathname.match(/^\/api\/save\/backups\/(\d+)\/restore$/);
  if (restoreBackupMatch && method === 'POST') {
    const auth = requireAuth(req);
    const backupId = Number(restoreBackupMatch[1]);
    const backup = db
      .prepare('SELECT id, save_json, version FROM save_backups WHERE id = ? AND user_id = ?')
      .get(backupId, auth.user.id);
    if (!backup) {
      sendError(res, 404, '找不到該存檔快照');
      return;
    }
    let parsed;
    try {
      parsed = JSON.parse(backup.save_json);
    } catch {
      sendError(res, 500, '快照內容損壞，無法還原');
      return;
    }
    const sanitized = sanitizeSaveForRole(parsed, auth.user.role);
    const currentRow = db.prepare('SELECT save_json, version FROM saves WHERE user_id = ?').get(auth.user.id);
    if (currentRow && currentRow.save_json) {
      createSaveBackup(auth.user.id, currentRow.save_json, currentRow.version, 'before-restore', 0);
    }
    const restoredJson = JSON.stringify(sanitized);
    const now = Date.now();
    stmts.upsertSave.run(auth.user.id, restoredJson, extractSaveVersion(sanitized), now);
    sendJson(res, 200, { ok: true, save: sanitized, updatedAt: now });
    return;
  }

  // GET /api/admin/audit-logs
  if (pathname === '/api/admin/audit-logs' && method === 'GET') {
    requireAdmin(req);
    const rows = db
      .prepare('SELECT id, actor_user_id, actor_username, action, target, detail_json, created_at FROM admin_audit_logs ORDER BY created_at DESC, id DESC LIMIT 100')
      .all();
    const logs = rows.map((row) => {
      let detail = {};
      try {
        detail = JSON.parse(row.detail_json || '{}');
      } catch {
        detail = {};
      }
      return {
        id: Number(row.id),
        actorUserId: row.actor_user_id == null ? null : Number(row.actor_user_id),
        actorUsername: row.actor_username,
        action: row.action,
        target: row.target,
        detail,
        createdAt: Number(row.created_at),
      };
    });
    sendJson(res, 200, { logs });
    return;
  }

  // GET /api/admin/db-backup
  if (pathname === '/api/admin/db-backup' && method === 'GET') {
    const auth = requireAdmin(req);
    const tmpFile = path.join(os.tmpdir(), `battlecats-backup-${process.pid}-${Date.now()}.db`);
    try {
      const escaped = tmpFile.replace(/'/g, "''");
      db.exec(`VACUUM INTO '${escaped}'`);
      const buf = fs.readFileSync(tmpFile);
      logAdminAudit(auth.user, 'db.backup', 'battlecats.db', { bytes: buf.length });
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Disposition': `attachment; filename="battlecats-db-${stamp}.sqlite"`,
        'Content-Length': String(buf.length),
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
      });
      res.end(buf);
    } finally {
      fs.rmSync(tmpFile, { force: true });
    }
    return;
  }

  // GET /api/admin/users
  if (pathname === '/api/admin/users' && method === 'GET') {
    requireAdmin(req);
    const users = stmts.listUsers.all().map((row) => ({
      id: Number(row.id),
      username: row.username,
      role: row.role,
      createdAt: row.createdAt == null ? null : Number(row.createdAt),
      lastLoginAt: row.lastLoginAt == null ? null : Number(row.lastLoginAt),
      saveUpdatedAt: row.saveUpdatedAt == null ? null : Number(row.saveUpdatedAt),
      summary: summarizeSaveJson(row.saveJson),
    }));
    sendJson(res, 200, { users });
    return;
  }

  // POST /api/admin/users
  if (pathname === '/api/admin/users' && method === 'POST') {
    const auth = requireAdmin(req);
    const body = await readJsonBody(req);
    const username = normalizeUsername(body.username);
    const password = body.password;
    const role = body.role === undefined ? 'user' : body.role;
    if (!validUsername(username)) {
      sendError(res, 400, '使用者名稱格式不正確');
      return;
    }
    if (!validPassword(password)) {
      sendError(res, 400, '密碼長度必須為 6 至 128 個字元');
      return;
    }
    if (role !== 'user' && role !== 'admin') {
      sendError(res, 400, '無效的角色');
      return;
    }
    if (stmts.userByName.get(username)) {
      sendError(res, 409, '此帳號名稱已被使用');
      return;
    }

    const passwordHash = await hashPassword(password);
    const now = Date.now();
    let userId;
    try {
      const info = stmts.insertUser.run(username, passwordHash, role, now);
      userId = Number(info.lastInsertRowid);
    } catch (err) {
      if (String(err && err.message).includes('UNIQUE constraint failed')) {
        sendError(res, 409, '此帳號名稱已被使用');
        return;
      }
      throw err;
    }

    logAdminAudit(auth.user, 'user.create', username, { userId, role });
    sendJson(res, 201, {
      ok: true,
      user: {
        id: userId,
        username,
        role,
        createdAt: now,
        lastLoginAt: null,
        saveUpdatedAt: null,
        summary: null,
      },
    });
    return;
  }

  // GET /api/admin/stages
  if (pathname === '/api/admin/stages' && method === 'GET') {
    requireAdmin(req);
    const stages = stmts.listAllCustomStages.all().map((row) => customStageResponse(row));
    sendJson(res, 200, { stages });
    return;
  }

  // POST /api/admin/stages
  if (pathname === '/api/admin/stages' && method === 'POST') {
    const auth = requireAdmin(req);
    const body = await readJsonBody(req);
    const normalized = validateAndNormalizeCustomStage(body, null);
    const now = Date.now();
    let stageId;
    try {
      const info = stmts.insertCustomStage.run(
        normalized.code,
        normalized.name,
        normalized.mapName,
        normalized.description,
        normalized.difficulty,
        normalized.published ? 1 : 0,
        normalized.sortOrder,
        normalized.stageJson,
        auth.user.id,
        now,
        now
      );
      stageId = Number(info.lastInsertRowid);
    } catch (err) {
      if (String(err && err.message).includes('UNIQUE constraint failed')) {
        sendError(res, 409, '關卡代碼已存在');
        return;
      }
      throw err;
    }

    const row = stmts.customStageById.get(stageId);
    logAdminAudit(auth.user, 'stage.create', row.code, { id: stageId, name: row.name });
    sendJson(res, 201, { ok: true, stage: customStageResponse(row) });
    return;
  }

  // PUT/DELETE /api/admin/stages/:id
  const stageIdMatch = pathname.match(/^\/api\/admin\/stages\/(\d+)$/);
  if (stageIdMatch && (method === 'PUT' || method === 'DELETE')) {
    const auth = requireAdmin(req);
    const stageId = Number(stageIdMatch[1]);
    const existingRow = stmts.customStageById.get(stageId);
    if (!existingRow) {
      sendError(res, 404, '找不到關卡');
      return;
    }

    if (method === 'DELETE') {
      stmts.deleteCustomStage.run(stageId);
      logAdminAudit(auth.user, 'stage.delete', existingRow.code, { id: stageId, name: existingRow.name });
      sendJson(res, 200, { ok: true });
      return;
    }

    const body = await readJsonBody(req);
    const normalized = validateAndNormalizeCustomStage(body, existingRow.code);
    const now = Date.now();
    try {
      stmts.updateCustomStage.run(
        normalized.code,
        normalized.name,
        normalized.mapName,
        normalized.description,
        normalized.difficulty,
        normalized.published ? 1 : 0,
        normalized.sortOrder,
        normalized.stageJson,
        now,
        stageId
      );
    } catch (err) {
      if (String(err && err.message).includes('UNIQUE constraint failed')) {
        sendError(res, 409, '關卡代碼已存在');
        return;
      }
      throw err;
    }

    const row = stmts.customStageById.get(stageId);
    logAdminAudit(auth.user, 'stage.update', row.code, { id: stageId, name: row.name });
    sendJson(res, 200, { ok: true, stage: customStageResponse(row) });
    return;
  }

  // POST /api/admin/users/:id/role
  const roleMatch = pathname.match(/^\/api\/admin\/users\/(\d+)\/role$/);
  if (roleMatch && method === 'POST') {
    const auth = requireAdmin(req);
    const body = await readJsonBody(req);
    if (body.role !== 'user' && body.role !== 'admin') {
      sendError(res, 400, '無效的角色');
      return;
    }
    const targetId = Number(roleMatch[1]);
    const target = stmts.userById.get(targetId);
    if (!target) {
      sendError(res, 404, '找不到使用者');
      return;
    }

    try {
      db.exec('BEGIN IMMEDIATE');
      if (target.role === 'admin' && body.role === 'user') {
        const count = Number(stmts.adminCount.get().count);
        if (count <= 1) {
          db.exec('ROLLBACK');
          sendError(res, 400, '至少須保留一位管理員');
          return;
        }
      }
      stmts.updateRole.run(body.role, targetId);
      if (body.role === 'user') forceSandboxOffForUser(targetId);
      db.exec('COMMIT');
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failures.
      }
      throw err;
    }

    logAdminAudit(auth.user, 'user.role.update', target.username, { targetUserId: Number(target.id), role: body.role });
    sendJson(res, 200, {
      ok: true,
      user: { id: Number(target.id), username: target.username, role: body.role },
    });
    return;
  }

  // GET/PUT /api/admin/users/:id/save
  const userSaveMatch = pathname.match(/^\/api\/admin\/users\/(\d+)\/save$/);
  if (userSaveMatch && (method === 'GET' || method === 'PUT')) {
    const auth = requireAdmin(req);
    const targetId = Number(userSaveMatch[1]);
    const target = stmts.adminUserDetail.get(targetId);
    if (!target) {
      sendError(res, 404, '找不到使用者');
      return;
    }

    if (method === 'GET') {
      const { save, updatedAt } = loadSave(targetId, target.role);
      sendJson(res, 200, {
        user: {
          id: Number(target.id),
          username: target.username,
          role: target.role,
          createdAt: target.created_at == null ? null : Number(target.created_at),
          lastLoginAt: target.last_login_at == null ? null : Number(target.last_login_at),
        },
        save,
        updatedAt,
      });
      return;
    }

    const body = await readJsonBody(req);
    if (!isPlainObject(body.save)) {
      sendError(res, 400, '存檔格式不正確');
      return;
    }
    const sanitized = sanitizeSaveForRole(body.save, target.role);
    const json = JSON.stringify(sanitized);
    if (Buffer.byteLength(json, 'utf8') > MAX_SAVE_BYTES) {
      sendError(res, 413, '存檔內容過大');
      return;
    }
    const prevRow = db.prepare('SELECT save_json, version FROM saves WHERE user_id = ?').get(targetId);
    if (prevRow && prevRow.save_json) {
      createSaveBackup(targetId, prevRow.save_json, prevRow.version, 'before-admin-edit', 0);
    }
    const now = Date.now();
    stmts.upsertSave.run(targetId, json, extractSaveVersion(sanitized), now);
    logAdminAudit(auth.user, 'user.save.update', target.username, { targetUserId: targetId, bytes: Buffer.byteLength(json, 'utf8') });
    sendJson(res, 200, { ok: true, save: sanitized, updatedAt: now });
    return;
  }

  // POST /api/admin/users/:id/reset-password
  const resetPasswordMatch = pathname.match(/^\/api\/admin\/users\/(\d+)\/reset-password$/);
  if (resetPasswordMatch && method === 'POST') {
    const auth = requireAdmin(req);
    const body = await readJsonBody(req);
    if (!validPassword(body.newPassword)) {
      sendError(res, 400, '密碼長度必須為 6 至 128 個字元');
      return;
    }
    const targetId = Number(resetPasswordMatch[1]);
    const target = stmts.userById.get(targetId);
    if (!target) {
      sendError(res, 404, '找不到使用者');
      return;
    }

    stmts.updatePassword.run(await hashPassword(body.newPassword), targetId);
    logAdminAudit(auth.user, 'user.password.reset', target.username, { targetUserId: targetId });
    if (targetId === auth.user.id) {
      stmts.deleteOtherSessionsForUser.run(targetId, auth.tokenHash);
    } else {
      stmts.deleteSessionsForUser.run(targetId);
    }
    sendJson(res, 200, { ok: true });
    return;
  }

  // POST /api/admin/users/:id/logout-all
  const logoutAllMatch = pathname.match(/^\/api\/admin\/users\/(\d+)\/logout-all$/);
  if (logoutAllMatch && method === 'POST') {
    const auth = requireAdmin(req);
    const targetId = Number(logoutAllMatch[1]);
    const target = stmts.userById.get(targetId);
    if (!target) {
      sendError(res, 404, '找不到使用者');
      return;
    }
    stmts.deleteSessionsForUser.run(targetId);
    logAdminAudit(auth.user, 'user.logout_all', target.username, { targetUserId: targetId });
    sendJson(res, 200, { ok: true });
    return;
  }

  // DELETE /api/admin/users/:id
  const deleteUserMatch = pathname.match(/^\/api\/admin\/users\/(\d+)$/);
  if (deleteUserMatch && method === 'DELETE') {
    const auth = requireAdmin(req);
    const targetId = Number(deleteUserMatch[1]);
    if (targetId === auth.user.id) {
      sendError(res, 400, '無法刪除目前登入的帳號');
      return;
    }
    const target = stmts.userById.get(targetId);
    if (!target) {
      sendError(res, 404, '找不到使用者');
      return;
    }

    try {
      db.exec('BEGIN IMMEDIATE');
      if (target.role === 'admin') {
        const count = Number(stmts.adminCount.get().count);
        if (count <= 1) {
          db.exec('ROLLBACK');
          sendError(res, 400, '至少須保留一位管理員');
          return;
        }
      }
      stmts.deleteUser.run(targetId);
      db.exec('COMMIT');
      logAdminAudit(auth.user, 'user.delete', target.username, { targetUserId: targetId, role: target.role });
    } catch (err) {
      try {
        db.exec('ROLLBACK');
      } catch {
        // Ignore rollback failures.
      }
      throw err;
    }

    sendJson(res, 200, { ok: true });
    return;
  }

  sendError(res, 404, '找不到 API 端點');
}

// ---------------------------------------------------------------------------
// Admin bootstrap
// ---------------------------------------------------------------------------

async function bootstrapAdmin() {
  const count = Number(stmts.adminCount.get().count);
  if (count > 0) return;

  const username = normalizeUsername(process.env.BC_ADMIN_USER || 'admin') || 'admin';
  const envPassword = process.env.BC_ADMIN_PASSWORD;
  const autoGenerated = typeof envPassword !== 'string' || envPassword.length === 0;
  const password = autoGenerated ? crypto.randomBytes(12).toString('base64url') : envPassword;

  try {
    const passwordHash = await hashPassword(password);
    stmts.insertUser.run(username, passwordHash, 'admin', Date.now());
  } catch (err) {
    console.error(`[bootstrap] Could not create initial admin "${username}": ${err.message}`);
    return;
  }

  if (autoGenerated) {
    const credsPath = path.join(DATA_DIR, 'initial-admin.txt');
    try {
      fs.writeFileSync(
        credsPath,
        `username: ${username}\npassword: ${password}\n`,
        { encoding: 'utf8', mode: 0o600 }
      );
      fs.chmodSync(credsPath, 0o600);
      console.log(
        `[bootstrap] Created initial admin "${username}". Generated password written to ${credsPath}`
      );
    } catch (err) {
      console.error(`[bootstrap] Created initial admin "${username}" but failed to write ${credsPath}: ${err.message}`);
    }
  } else {
    console.log(`[bootstrap] Created initial admin "${username}" using BC_ADMIN_PASSWORD.`);
  }
}

// bootstrapAdmin() is awaited inside start() before listening.

// ---------------------------------------------------------------------------
// HTTP server lifecycle
// ---------------------------------------------------------------------------

const PORT = Number(process.env.BC_PORT || 30142);
const BIND_HOSTS = [
  ...new Set(
    (process.env.BC_BIND_HOSTS ?? '127.0.0.1,172.17.0.1')
      .split(',')
      .map((host) => host.trim())
      .filter(Boolean)
  ),
];

const servers = [];
let shuttingDown = false;
let pruneTimer = null;
let rateLimitSweepTimer = null;

function bindHost(host) {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      handleRequest(req, res).catch((err) => {
        const status = err && Number.isInteger(err.status) ? err.status : 500;
        if (status >= 500) console.error('[request]', err);
        if (!res.headersSent) {
          sendError(res, status, status >= 500 ? '伺服器內部錯誤' : err.message);
        } else {
          try {
            res.end();
          } catch {
            // Ignore.
          }
        }
      });
    });

    const onError = (err) => {
      server.removeListener('listening', onListening);
      const idx = servers.indexOf(server);
      if (idx >= 0) servers.splice(idx, 1);
      try {
        server.close();
      } catch {
        // Ignore.
      }
      if (err && err.code === 'EADDRNOTAVAIL' && host === '172.17.0.1') {
        console.warn(`[server] Skipping ${host}:${PORT} (interface not available)`);
        resolve(false);
        return;
      }
      reject(err);
    };
    const onListening = () => {
      server.removeListener('error', onError);
      server.on('error', (err) => {
        console.error(`[server] ${host}:${PORT} error: ${err.message}`);
      });
      console.log(`[server] Listening on http://${host}:${PORT}`);
      resolve(true);
    };

    server.once('error', onError);
    server.once('listening', onListening);
    servers.push(server);
    server.listen(PORT, host);
  });
}

function closeServer(server) {
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    try {
      server.close(finish);
      if (typeof server.closeIdleConnections === 'function') server.closeIdleConnections();
    } catch {
      finish();
      return;
    }
    const timer = setTimeout(() => {
      if (typeof server.closeAllConnections === 'function') server.closeAllConnections();
      finish();
    }, 3000);
    timer.unref?.();
  });
}

async function shutdown(code, signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`[server] Shutting down${signal ? ` (${signal})` : ''}...`);
  if (pruneTimer) clearInterval(pruneTimer);
  if (rateLimitSweepTimer) clearInterval(rateLimitSweepTimer);
  await Promise.all(servers.map((server) => closeServer(server)));
  try {
    db.close();
  } catch (err) {
    console.error(`[db] Close failed: ${err.message}`);
  }
  process.exit(code);
}

process.on('SIGINT', () => {
  shutdown(0, 'SIGINT');
});
process.on('SIGTERM', () => {
  shutdown(0, 'SIGTERM');
});

pruneExpiredSessions();
pruneTimer = setInterval(pruneExpiredSessions, 15 * 60 * 1000);
pruneTimer.unref?.();
rateLimitSweepTimer = setInterval(sweepRateLimits, 5 * 60 * 1000);
rateLimitSweepTimer.unref();

async function start() {
  await bootstrapAdmin();
  if (BIND_HOSTS.length === 0) {
    console.error('[server] BC_BIND_HOSTS is empty; nothing to bind.');
    await shutdown(1);
    return;
  }
  for (const host of BIND_HOSTS) {
    try {
      await bindHost(host);
    } catch (err) {
      console.error(`[server] Failed to bind ${host}:${PORT}: ${err.message}`);
      await shutdown(1);
      return;
    }
  }
  if (servers.length === 0) {
    console.error('[server] No listening sockets were created.');
    await shutdown(1);
  }
}

start().catch((err) => {
  console.error('[server] Fatal startup error:', err);
  shutdown(1);
});

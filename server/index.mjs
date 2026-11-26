#!/usr/bin/env node
import http from 'node:http';
import crypto from 'node:crypto';
import fs from 'node:fs';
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
    version INTEGER NOT NULL DEFAULT 11,
    updated_at INTEGER NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
`);

// ---------------------------------------------------------------------------
// Crypto / validation helpers
// ---------------------------------------------------------------------------

function hashPassword(password) {
  const saltHex = crypto.randomBytes(16).toString('hex');
  const hashHex = crypto.scryptSync(password, saltHex, 64).toString('hex');
  return `scrypt:${saltHex}:${hashHex}`;
}

function verifyPassword(password, stored) {
  if (typeof password !== 'string' || typeof stored !== 'string') return false;
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const [, saltHex, hashHex] = parts;
  if (!/^[0-9a-f]+$/i.test(saltHex) || !/^[0-9a-f]{128}$/i.test(hashHex)) return false;
  try {
    const expected = Buffer.from(hashHex, 'hex');
    const actual = crypto.scryptSync(password, saltHex, 64);
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch {
    return false;
  }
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

function isSameOrigin(req) {
  const rawOrigin = req.headers.origin;
  if (rawOrigin === undefined) return true;
  const origin = Array.isArray(rawOrigin) ? rawOrigin[0] : rawOrigin;
  if (typeof origin !== 'string' || !origin) return false;

  let originHost;
  try {
    originHost = new URL(origin).host;
  } catch {
    return false;
  }
  if (!originHost) return false;

  const forwardedHost = req.headers['x-forwarded-host'];
  const hostHeader =
    typeof forwardedHost === 'string' && forwardedHost.trim()
      ? forwardedHost.split(',')[0].trim()
      : req.headers.host;
  if (!hostHeader) return false;

  return originHost.toLowerCase() === String(hostHeader).trim().toLowerCase();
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
    'INSERT INTO saves (user_id, save_json, version, updated_at) VALUES (?, ?, 11, ?)'
  ),
  upsertSave: db.prepare(
    `INSERT INTO saves (user_id, save_json, version, updated_at) VALUES (?, ?, 11, ?)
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
            s.updated_at AS saveUpdatedAt
     FROM users u
     LEFT JOIN saves s ON s.user_id = u.id
     ORDER BY u.id ASC`
  ),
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

  // GET /api/health
  if (pathname === '/api/health' && method === 'GET') {
    sendJson(res, 200, { ok: true });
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
    const now = Date.now();
    let userId;
    let token;
    try {
      db.exec('BEGIN IMMEDIATE');
      const info = stmts.insertUser.run(username, hashPassword(password), 'user', now);
      userId = Number(info.lastInsertRowid);
      if (initialSave) {
        stmts.insertSave.run(userId, JSON.stringify(initialSave), now);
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
    const row = username ? stmts.userByName.get(username) : null;
    if (!row || !verifyPassword(password, row.password_hash)) {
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
    if (!row || !verifyPassword(body.currentPassword, row.password_hash)) {
      sendError(res, 401, '目前密碼不正確');
      return;
    }
    if (!validPassword(body.newPassword)) {
      sendError(res, 400, '新密碼長度必須為 6 至 128 個字元');
      return;
    }
    stmts.updatePassword.run(hashPassword(body.newPassword), auth.user.id);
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
    if (
      !body.force &&
      typeof body.baseUpdatedAt === 'number' &&
      Number.isFinite(body.baseUpdatedAt) &&
      existing &&
      Number(existing.updated_at) > body.baseUpdatedAt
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

    const now = Date.now();
    stmts.upsertSave.run(auth.user.id, json, now);
    sendJson(res, 200, { ok: true, updatedAt: now, sandboxForcedOff });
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
    }));
    sendJson(res, 200, { users });
    return;
  }

  // POST /api/admin/users/:id/role
  const roleMatch = pathname.match(/^\/api\/admin\/users\/(\d+)\/role$/);
  if (roleMatch && method === 'POST') {
    requireAdmin(req);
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

    sendJson(res, 200, {
      ok: true,
      user: { id: Number(target.id), username: target.username, role: body.role },
    });
    return;
  }

  sendError(res, 404, '找不到 API 端點');
}

// ---------------------------------------------------------------------------
// Admin bootstrap
// ---------------------------------------------------------------------------

function bootstrapAdmin() {
  const count = Number(stmts.adminCount.get().count);
  if (count > 0) return;

  const username = normalizeUsername(process.env.BC_ADMIN_USER || 'admin') || 'admin';
  const envPassword = process.env.BC_ADMIN_PASSWORD;
  const autoGenerated = typeof envPassword !== 'string' || envPassword.length === 0;
  const password = autoGenerated ? crypto.randomBytes(12).toString('base64url') : envPassword;

  try {
    stmts.insertUser.run(username, hashPassword(password), 'admin', Date.now());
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

bootstrapAdmin();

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

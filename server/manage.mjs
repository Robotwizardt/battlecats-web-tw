#!/usr/bin/env node
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DB_PATH = process.env.BC_DB_PATH
  ? path.resolve(process.env.BC_DB_PATH)
  : path.join(ROOT, 'server', 'data', 'battlecats.db');
const USERNAME_RE = /^[a-zA-Z0-9_\u4e00-\u9fff\u3400-\u4dbf-]+$/;

function hashPassword(password) {
  const saltHex = crypto.randomBytes(16).toString('hex');
  const hashHex = crypto.scryptSync(password, saltHex, 64).toString('hex');
  return `scrypt:${saltHex}:${hashHex}`;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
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

function openDb() {
  const dataDir = path.dirname(DB_PATH);
  fs.mkdirSync(dataDir, { recursive: true, mode: 0o700 });
  const existed = fs.existsSync(DB_PATH);
  const db = new DatabaseSync(DB_PATH);
  if (!existed) {
    try {
      fs.chmodSync(DB_PATH, 0o600);
    } catch {
      // Ignore chmod failures on unusual filesystems.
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
  `);
  return db;
}

function printUsage() {
  console.error(`Usage:
  node server/manage.mjs list
  node server/manage.mjs set-role <username> <admin|user>
  node server/manage.mjs reset-password <username> <newPassword>
  node server/manage.mjs create-admin <username> <password>`);
}

function formatTime(value) {
  if (value == null) return '-';
  const ms = Number(value);
  if (!Number.isFinite(ms)) return '-';
  return new Date(ms).toISOString();
}

function findUser(db, username) {
  return db
    .prepare('SELECT id, username, role FROM users WHERE username = ?')
    .get(username.trim());
}

function forceSandboxOffForUser(db, userId) {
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

function cmdList(db) {
  const rows = db
    .prepare(
      `SELECT u.id AS id, u.username AS username, u.role AS role,
              u.created_at AS createdAt, u.last_login_at AS lastLoginAt,
              s.updated_at AS saveUpdatedAt
       FROM users u
       LEFT JOIN saves s ON s.user_id = u.id
       ORDER BY u.id ASC`
    )
    .all();

  if (rows.length === 0) {
    console.log('(no users)');
    return;
  }

  console.log('ID\tUSERNAME\tROLE\tCREATED_AT\tLAST_LOGIN_AT\tSAVE_UPDATED_AT');
  for (const row of rows) {
    console.log(
      [
        row.id,
        row.username,
        row.role,
        formatTime(row.createdAt),
        formatTime(row.lastLoginAt),
        formatTime(row.saveUpdatedAt),
      ].join('\t')
    );
  }
}

function cmdSetRole(db, username, role) {
  if (role !== 'admin' && role !== 'user') {
    throw new Error('角色必須是 admin 或 user');
  }
  const user = findUser(db, username);
  if (!user) throw new Error(`找不到使用者: ${username}`);

  db.exec('BEGIN IMMEDIATE');
  try {
    db.prepare('UPDATE users SET role = ? WHERE id = ?').run(role, user.id);
    if (role === 'user') forceSandboxOffForUser(db, user.id);
    db.exec('COMMIT');
  } catch (err) {
    try {
      db.exec('ROLLBACK');
    } catch {
      // Ignore.
    }
    throw err;
  }

  console.log(`已將使用者 ${user.username} 的角色設為 ${role}`);
}

function cmdResetPassword(db, username, newPassword) {
  const user = findUser(db, username);
  if (!user) throw new Error(`找不到使用者: ${username}`);
  if (!validPassword(newPassword)) {
    throw new Error('密碼長度必須為 6 至 128 個字元');
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
    hashPassword(newPassword),
    user.id
  );
  console.log(`已重設使用者 ${user.username} 的密碼`);
}

function cmdCreateAdmin(db, username, password) {
  if (!validUsername(username)) {
    throw new Error('使用者名稱格式不正確（3 至 24 個字元，僅限英數字、底線、中文或連字號）');
  }
  if (!validPassword(password)) {
    throw new Error('密碼長度必須為 6 至 128 個字元');
  }
  if (findUser(db, username)) {
    throw new Error(`使用者已存在: ${username}`);
  }

  try {
    db.prepare(
      'INSERT INTO users (username, password_hash, role, created_at) VALUES (?, ?, ?, ?)'
    ).run(username, hashPassword(password), 'admin', Date.now());
  } catch (err) {
    if (String(err && err.message).includes('UNIQUE constraint failed')) {
      throw new Error(`使用者已存在: ${username}`);
    }
    throw err;
  }
  console.log(`已建立管理員帳號 ${username}`);
}

function main() {
  const [command, ...args] = process.argv.slice(2);
  if (!command) {
    printUsage();
    process.exitCode = 1;
    return;
  }

  const db = openDb();
  try {
    switch (command) {
      case 'list':
        if (args.length !== 0) throw new Error('list 不接受額外參數');
        cmdList(db);
        break;
      case 'set-role':
        if (args.length !== 2) throw new Error('用法: set-role <username> <admin|user>');
        cmdSetRole(db, args[0], args[1]);
        break;
      case 'reset-password':
        if (args.length !== 2) throw new Error('用法: reset-password <username> <newPassword>');
        cmdResetPassword(db, args[0], args[1]);
        break;
      case 'create-admin':
        if (args.length !== 2) throw new Error('用法: create-admin <username> <password>');
        cmdCreateAdmin(db, args[0], args[1]);
        break;
      default:
        printUsage();
        throw new Error(`未知的指令: ${command}`);
    }
  } catch (err) {
    console.error(`錯誤: ${err.message}`);
    process.exitCode = 1;
  } finally {
    try {
      db.close();
    } catch {
      // Ignore.
    }
  }
}

main();

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';

const ROOT = path.resolve(import.meta.dirname, '..');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
    srv.on('error', reject);
  });
}

async function waitForHealth(baseUrl, timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      if (res.ok) return res.json();
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 80));
  }
  throw new Error(`Server did not become healthy at ${baseUrl}`);
}

function extractSessionCookie(res) {
  const raw = res.headers.getSetCookie?.() ?? [];
  for (const c of raw) {
    const part = c.split(';')[0];
    if (part.startsWith('bc_session=')) return part;
  }
  return '';
}

test('Server API integration: health, auth, save conflict (409), RBAC, admin & custom stages', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-srv-test-'));
  const dbPath = path.join(tmpDir, 'test.db');
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const originHeaders = { Origin: baseUrl, 'Content-Type': 'application/json' };

  const child = spawn(process.execPath, [path.join(ROOT, 'server/index.mjs')], {
    env: {
      ...process.env,
      BC_PORT: String(port),
      BC_BIND_HOSTS: '127.0.0.1',
      BC_DB_PATH: dbPath,
      BC_ADMIN_USER: 'rootadmin',
      BC_ADMIN_PASSWORD: 'admin-password-123',
      NODE_ENV: 'test',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    // 1. Health endpoint checks SQLite (both GET & HEAD)
    const health = await waitForHealth(baseUrl);
    assert.equal(health.ok, true);
    assert.equal(health.db, 'ok');
    const headHealth = await fetch(`${baseUrl}/api/health`, { method: 'HEAD' });
    assert.equal(headHealth.status, 200);

    // 2. Register regular user with sandboxMode=true attempt -> server must strip sandboxMode!
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: originHeaders,
      body: JSON.stringify({
        username: 'player01',
        password: 'password123',
        initialSave: { version: 13, sandboxMode: true, xp: 500 },
      }),
    });
    assert.equal(regRes.status, 201);
    const userCookie = extractSessionCookie(regRes);
    assert.ok(userCookie.startsWith('bc_session='));
    const regData = await regRes.json();
    assert.equal(regData.user.role, 'user');
    assert.equal(regData.save.sandboxMode, false);

    // 3. Regular user must receive 403 on admin endpoints
    const forbiddenRes = await fetch(`${baseUrl}/api/admin/users`, {
      headers: { Cookie: userCookie },
    });
    assert.equal(forbiddenRes.status, 403);

    // 4. Optimistic locking (409 Conflict) on PUT /api/save
    const save1Res = await fetch(`${baseUrl}/api/save`, {
      method: 'PUT',
      headers: { ...originHeaders, Cookie: userCookie },
      body: JSON.stringify({
        save: { version: 13, sandboxMode: true, xp: 1000 },
        baseUpdatedAt: regData.updatedAt,
      }),
    });
    assert.equal(save1Res.status, 200);
    const save1Data = await save1Res.json();
    assert.equal(save1Data.sandboxForcedOff, true);

    // Stale baseUpdatedAt triggers 409 Conflict
    const staleRes = await fetch(`${baseUrl}/api/save`, {
      method: 'PUT',
      headers: { ...originHeaders, Cookie: userCookie },
      body: JSON.stringify({
        save: { version: 13, xp: 9999 },
        baseUpdatedAt: regData.updatedAt,
      }),
    });
    assert.equal(staleRes.status, 409);
    const conflictData = await staleRes.json();
    assert.equal(conflictData.conflict, true);
    assert.equal(conflictData.serverSave.xp, 1000);

    // 5. Admin login & custom stage CRUD with forced custom- prefix
    const adminLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: originHeaders,
      body: JSON.stringify({ username: 'rootadmin', password: 'admin-password-123' }),
    });
    assert.equal(adminLoginRes.status, 200);
    const adminCookie = extractSessionCookie(adminLoginRes);
    assert.ok(adminCookie);

    const createStageRes = await fetch(`${baseUrl}/api/admin/stages`, {
      method: 'POST',
      headers: { ...originHeaders, Cookie: adminCookie },
      body: JSON.stringify({
        code: 'eoc1-47', // must be prefixed to custom-eoc1-47
        name: 'Test Custom Stage',
        mapName: 'Test Map',
        published: true,
        stage: {
          width: 3200,
          baseHp: 50000,
          maxEnemies: 10,
          bgId: 0,
          castleId: 0,
          bgmId: 3,
          bossBgmId: -1,
          bossBgmHpPercent: 0,
          energy: 50,
          waves: [{ enemyId: 0, count: 3, startFrame: 30, intervalMin: 60, intervalMax: 60, baseHpPercent: 100, isBoss: false, hpMult: 100, atkMult: 100 }],
        },
      }),
    });
    assert.equal(createStageRes.status, 201);
    const stageData = await createStageRes.json();
    assert.ok(stageData.stage.code.startsWith('custom-'), `Expected custom- prefix, got ${stageData.stage.code}`);

    // Public list includes published custom stage
    const pubStagesRes = await fetch(`${baseUrl}/api/custom-stages`);
    assert.equal(pubStagesRes.status, 200);
    const pubStages = await pubStagesRes.json();
    assert.equal(pubStages.stages.length, 1);

    // 6. Change password invalidates other sessions
    const secondLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: originHeaders,
      body: JSON.stringify({ username: 'player01', password: 'password123' }),
    });
    const userCookie2 = extractSessionCookie(secondLogin);
    const chgRes = await fetch(`${baseUrl}/api/auth/change-password`, {
      method: 'POST',
      headers: { ...originHeaders, Cookie: userCookie2 },
      body: JSON.stringify({ currentPassword: 'password123', newPassword: 'new-password-456' }),
    });
    assert.equal(chgRes.status, 200);

    // Old session cookie should now be revoked
    const meOld = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: userCookie } });
    const meOldData = await meOld.json();
    assert.equal(meOldData.user, null);

    // Current session stays active
    const meNew = await fetch(`${baseUrl}/api/auth/me`, { headers: { Cookie: userCookie2 } });
    const meNewData = await meNew.json();
    assert.equal(meNewData.user?.username, 'player01');

    // 7. Admin save edit creates mandatory pre-edit backup snapshot & player can list + restore it
    const adminEditSaveRes = await fetch(`${baseUrl}/api/admin/users/${regData.user.id}/save`, {
      method: 'PUT',
      headers: { ...originHeaders, Cookie: adminCookie },
      body: JSON.stringify({ save: { version: 13, xp: 77777 } }),
    });
    assert.equal(adminEditSaveRes.status, 200);

    const backupsRes = await fetch(`${baseUrl}/api/save/backups`, { headers: { Cookie: userCookie2 } });
    assert.equal(backupsRes.status, 200);
    const backupsData = await backupsRes.json();
    assert.ok(backupsData.backups.length >= 1, 'Expected at least 1 pre-admin-edit backup');
    assert.equal(backupsData.backups[0].reason, 'before-admin-edit');

    const restoreRes = await fetch(`${baseUrl}/api/save/backups/${backupsData.backups[0].id}/restore`, {
      method: 'POST',
      headers: { ...originHeaders, Cookie: userCookie2 },
    });
    assert.equal(restoreRes.status, 200);
    const restoreData = await restoreRes.json();
    assert.equal(restoreData.save.xp, 1000, 'Restored backup should revert xp back to 1000');

    // 8. Admin audit logs record stage creation + save edit; regular user gets 403
    const userAudit403 = await fetch(`${baseUrl}/api/admin/audit-logs`, { headers: { Cookie: userCookie2 } });
    assert.equal(userAudit403.status, 403);
    const adminAuditRes = await fetch(`${baseUrl}/api/admin/audit-logs`, { headers: { Cookie: adminCookie } });
    assert.equal(adminAuditRes.status, 200);
    const auditData = await adminAuditRes.json();
    const actions = auditData.logs.map((l) => l.action);
    assert.ok(actions.includes('stage.create'), `Expected stage.create in audit logs: ${actions}`);
    assert.ok(actions.includes('user.save.update'), `Expected user.save.update in audit logs: ${actions}`);

    // 9. Admin SQLite hot backup via VACUUM INTO returns valid SQLite header; regular user gets 403
    const userBackup403 = await fetch(`${baseUrl}/api/admin/db-backup`, { headers: { Cookie: userCookie2 } });
    assert.equal(userBackup403.status, 403);
    const dbBackupRes = await fetch(`${baseUrl}/api/admin/db-backup`, { headers: { Cookie: adminCookie } });
    assert.equal(dbBackupRes.status, 200);
    const dbBuf = Buffer.from(await dbBackupRes.arrayBuffer());
    assert.equal(dbBuf.subarray(0, 16).toString('utf8'), 'SQLite format 3\0');
  } finally {
    child.kill('SIGTERM');
    await new Promise((r) => child.once('exit', r));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Server API concurrency, remaining routes, CSRF/auth guards, rate-limiting (429) & read latency', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'bc-srv-sec-'));
  const dbPath = path.join(tmpDir, 'test-sec.db');
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const originHeaders = { Origin: baseUrl, 'Content-Type': 'application/json' };

  const child = spawn(process.execPath, [path.join(ROOT, 'server/index.mjs')], {
    env: {
      ...process.env,
      BC_PORT: String(port),
      BC_BIND_HOSTS: '127.0.0.1',
      BC_DB_PATH: dbPath,
      BC_ADMIN_USER: 'secadmin',
      BC_ADMIN_PASSWORD: 'sec-admin-password-123',
      NODE_ENV: 'test',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    await waitForHealth(baseUrl);

    // 1. Unauthenticated guards -> 401
    for (const p of ['/api/save', '/api/save/backups', '/api/admin/users', '/api/admin/audit-logs', '/api/admin/db-backup']) {
      const r = await fetch(`${baseUrl}${p}`);
      assert.equal(r.status, 401, `Expected 401 for unauthenticated GET ${p}, got ${r.status}`);
    }

    // Admin login
    const adminLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: originHeaders,
      body: JSON.stringify({ username: 'secadmin', password: 'sec-admin-password-123' }),
    });
    assert.equal(adminLogin.status, 200);
    const adminCookie = extractSessionCookie(adminLogin);

    // 2. CSRF cross-origin rejection on admin mutation -> 403
    const csrfRes = await fetch(`${baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ username: 'eviluser', password: 'password123', role: 'user' }),
    });
    assert.equal(csrfRes.status, 403, `Cross-origin admin mutation must be blocked with 403, got ${csrfRes.status}`);

    // 3. Malformed JSON -> 400
    const badJson = await fetch(`${baseUrl}/api/auth/register`, {
      method: 'POST',
      headers: originHeaders,
      body: '{invalid-json',
    });
    assert.equal(badJson.status, 400);

    // 4. Admin creates user -> login -> role promote/demote -> reset-password -> logout-all -> delete
    const createUser = await fetch(`${baseUrl}/api/admin/users`, {
      method: 'POST',
      headers: { ...originHeaders, Cookie: adminCookie },
      body: JSON.stringify({ username: 'bobtest', password: 'bob-password-1', role: 'user' }),
    });
    assert.equal(createUser.status, 201);
    const createdUser = (await createUser.json()).user;

    const bobLogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: originHeaders,
      body: JSON.stringify({ username: 'bobtest', password: 'bob-password-1' }),
    });
    assert.equal(bobLogin.status, 200);
    const bobCookie = extractSessionCookie(bobLogin);

    // 5. Concurrent PUT /api/save race (10 concurrent writes with same baseUpdatedAt -> exactly 1x 200, 9x 409!)
    const bobSaveInit = await (await fetch(`${baseUrl}/api/save`, { headers: { Cookie: bobCookie } })).json();
    const raceResults = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        fetch(`${baseUrl}/api/save`, {
          method: 'PUT',
          headers: { ...originHeaders, Cookie: bobCookie },
          body: JSON.stringify({
            save: { version: 13, xp: 100 + idx },
            baseUpdatedAt: bobSaveInit.updatedAt,
          }),
        }).then((r) => r.status),
      ),
    );
    const okCount = raceResults.filter((s) => s === 200).length;
    const conflictCount = raceResults.filter((s) => s === 409).length;
    assert.equal(okCount, 1, `Expected exactly 1 winner in 10-way concurrent save race, got ${raceResults}`);
    assert.equal(conflictCount, 9, `Expected 9x 409 conflicts in 10-way race, got ${raceResults}`);

    // 6. 20 concurrent GET /api/save read latency benchmark (all 200, P95 < 150ms)
    const latencies = await Promise.all(
      Array.from({ length: 20 }, async () => {
        const t0 = performance.now();
        const r = await fetch(`${baseUrl}/api/save`, { headers: { Cookie: bobCookie } });
        assert.equal(r.status, 200);
        await r.json();
        return performance.now() - t0;
      }),
    );
    latencies.sort((a, b) => a - b);
    const p95 = latencies[Math.floor(latencies.length * 0.95)];
    assert.ok(p95 < 150, `Expected 20-way concurrent GET /api/save P95 < 150ms, got ${p95.toFixed(1)}ms`);

    // 7. Admin role change, reset-password, logout-all, and user delete
    const roleUp = await fetch(`${baseUrl}/api/admin/users/${createdUser.id}/role`, {
      method: 'POST',
      headers: { ...originHeaders, Cookie: adminCookie },
      body: JSON.stringify({ role: 'admin' }),
    });
    assert.equal(roleUp.status, 200);
    const roleDown = await fetch(`${baseUrl}/api/admin/users/${createdUser.id}/role`, {
      method: 'POST',
      headers: { ...originHeaders, Cookie: adminCookie },
      body: JSON.stringify({ role: 'user' }),
    });
    assert.equal(roleDown.status, 200);

    const logoutAll = await fetch(`${baseUrl}/api/admin/users/${createdUser.id}/logout-all`, {
      method: 'POST',
      headers: { ...originHeaders, Cookie: adminCookie },
    });
    assert.equal(logoutAll.status, 200);
    const bobAfterKick = await fetch(`${baseUrl}/api/save`, { headers: { Cookie: bobCookie } });
    assert.equal(bobAfterKick.status, 401, 'Session must be invalidated immediately after logout-all');

    const resetPw = await fetch(`${baseUrl}/api/admin/users/${createdUser.id}/reset-password`, {
      method: 'POST',
      headers: { ...originHeaders, Cookie: adminCookie },
      body: JSON.stringify({ newPassword: 'bob-reset-password-2' }),
    });
    assert.equal(resetPw.status, 200);
    const bobRelogin = await fetch(`${baseUrl}/api/auth/login`, {
      method: 'POST',
      headers: originHeaders,
      body: JSON.stringify({ username: 'bobtest', password: 'bob-reset-password-2' }),
    });
    assert.equal(bobRelogin.status, 200);
    const bobCookie2 = extractSessionCookie(bobRelogin);

    // Self logout invalidates session
    const bobLogout = await fetch(`${baseUrl}/api/auth/logout`, {
      method: 'POST',
      headers: { ...originHeaders, Cookie: bobCookie2 },
    });
    assert.equal(bobLogout.status, 200);
    assert.equal((await fetch(`${baseUrl}/api/save`, { headers: { Cookie: bobCookie2 } })).status, 401);

    // Delete user
    const delUser = await fetch(`${baseUrl}/api/admin/users/${createdUser.id}`, {
      method: 'DELETE',
      headers: { ...originHeaders, Cookie: adminCookie },
    });
    assert.equal(delUser.status, 200);

    // 8. Admin stage update & delete lifecycle
    const stPayload = {
      code: 'stage-lifecycle',
      name: 'V1 Stage',
      mapName: 'Lifecycle Map',
      published: true,
      stage: { width: 3200, baseHp: 10000, maxEnemies: 5, bgId: 0, castleId: 0, bgmId: 3, bossBgmId: -1, bossBgmHpPercent: 0, energy: 10, waves: [{ enemyId: 0, count: 1, startFrame: 30, intervalMin: 30, intervalMax: 30, baseHpPercent: 100, isBoss: false, hpMult: 100, atkMult: 100 }] },
    };
    const stCreate = await fetch(`${baseUrl}/api/admin/stages`, {
      method: 'POST',
      headers: { ...originHeaders, Cookie: adminCookie },
      body: JSON.stringify(stPayload),
    });
    assert.equal(stCreate.status, 201);
    const stId = (await stCreate.json()).stage.id;
    const stUpd = await fetch(`${baseUrl}/api/admin/stages/${stId}`, {
      method: 'PUT',
      headers: { ...originHeaders, Cookie: adminCookie },
      body: JSON.stringify({ ...stPayload, name: 'V2 Stage', published: false }),
    });
    assert.equal(stUpd.status, 200);
    assert.equal((await (await fetch(`${baseUrl}/api/custom-stages`)).json()).stages.length, 0, 'Unpublished stage must be hidden from public list');
    const stDel = await fetch(`${baseUrl}/api/admin/stages/${stId}`, {
      method: 'DELETE',
      headers: { ...originHeaders, Cookie: adminCookie },
    });
    assert.equal(stDel.status, 200);

    // 9. Login rate limiting triggers 429 after rapid failures
    let saw429 = false;
    for (let i = 0; i < 25; i++) {
      const r = await fetch(`${baseUrl}/api/auth/login`, {
        method: 'POST',
        headers: originHeaders,
        body: JSON.stringify({ username: 'secadmin', password: 'wrong-password' }),
      });
      if (r.status === 429) {
        saw429 = true;
        break;
      }
    }
    assert.equal(saw429, true, 'Rapid failed login burst must trigger 429 rate limit');
  } finally {
    child.kill('SIGTERM');
    await new Promise((r) => child.once('exit', r));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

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
    // 1. Health endpoint checks SQLite
    const health = await waitForHealth(baseUrl);
    assert.equal(health.ok, true);
    assert.equal(health.db, 'ok');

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

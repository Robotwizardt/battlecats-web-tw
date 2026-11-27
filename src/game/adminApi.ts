import type { AdminUserRow, UserRole } from './authStore';
import type { SaveData } from './saveStore';
import type { ArchiveStageDef, CustomStageRecord, StageDef } from './types';

const JSON_HEADERS = { 'Content-Type': 'application/json' };

/** Payload accepted by the admin custom-stage create / update endpoints. */
export interface CustomStageUpsertPayload {
  name: string;
  mapName: string;
  description: string;
  difficulty: string;
  published: boolean;
  sortOrder: number;
  code?: string;
  stage: StageDef;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function readServerError(payload: unknown): string | null {
  if (!isRecord(payload)) return null;
  const direct = payload.error ?? payload.message;
  if (typeof direct === 'string' && direct.trim()) return direct;
  if (isRecord(direct)) {
    const nested = direct.message;
    if (typeof nested === 'string' && nested.trim()) return nested;
  }
  return null;
}

async function apiRequest<T>(path: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    ...init,
    credentials: 'same-origin',
    headers: {
      ...JSON_HEADERS,
      ...(init.headers ?? {}),
    },
  });

  const text = await response.text();
  let payload: unknown = null;
  if (text) {
    try {
      payload = JSON.parse(text);
    } catch {
      payload = text;
    }
  }

  if (!response.ok) {
    throw new Error(readServerError(payload) ?? `HTTP ${response.status}`);
  }

  return payload as T;
}

function pickArray<T>(payload: unknown, key: string): T[] {
  if (Array.isArray(payload)) return payload as T[];
  if (isRecord(payload)) {
    const list = payload[key];
    if (Array.isArray(list)) return list as T[];
  }
  return [];
}

function extractUser(payload: unknown): AdminUserRow {
  if (isRecord(payload) && typeof payload.id === 'number' && typeof payload.username === 'string') {
    return payload as unknown as AdminUserRow;
  }
  if (isRecord(payload) && isRecord(payload.user)) {
    return payload.user as unknown as AdminUserRow;
  }
  throw new Error('伺服器未回傳使用者資料');
}

function extractStage(payload: unknown): CustomStageRecord {
  if (isRecord(payload) && typeof payload.id === 'number' && typeof payload.code === 'string') {
    return payload as unknown as CustomStageRecord;
  }
  if (isRecord(payload) && isRecord(payload.stage) && typeof payload.stage.id === 'number') {
    return payload.stage as unknown as CustomStageRecord;
  }
  throw new Error('伺服器未回傳關卡資料');
}

/** Published custom stages for the regular stage browser. Throws on HTTP / network errors. */
export async function fetchPublishedCustomStages(): Promise<CustomStageRecord[]> {
  const payload = await apiRequest<unknown>('/api/custom-stages', { method: 'GET' });
  return pickArray<CustomStageRecord>(payload, 'stages');
}

/** Same as fetchPublishedCustomStages, but degrades to an empty list when the API is unavailable. */
export async function fetchPublishedCustomStagesSafe(): Promise<CustomStageRecord[]> {
  try {
    return await fetchPublishedCustomStages();
  } catch {
    return [];
  }
}

/** Convert a stored custom stage into the playable archive-stage shape used by the stage browser. */
export function toArchiveStageDef(rec: CustomStageRecord): ArchiveStageDef {
  return {
    ...rec.stage,
    id: rec.id,
    code: rec.code,
    name: rec.name,
    mapName: rec.mapName || '自訂關卡',
    category: 'custom',
  };
}

export async function apiAdminListStages(): Promise<CustomStageRecord[]> {
  const payload = await apiRequest<unknown>('/api/admin/stages', { method: 'GET' });
  return pickArray<CustomStageRecord>(payload, 'stages');
}

export async function apiAdminCreateStage(
  payload: CustomStageUpsertPayload,
): Promise<CustomStageRecord> {
  const data = await apiRequest<unknown>('/api/admin/stages', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return extractStage(data);
}

export async function apiAdminUpdateStage(
  id: number,
  payload: CustomStageUpsertPayload,
): Promise<CustomStageRecord> {
  const data = await apiRequest<unknown>(`/api/admin/stages/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return extractStage(data);
}

export async function apiAdminDeleteStage(id: number): Promise<void> {
  await apiRequest<unknown>(`/api/admin/stages/${id}`, { method: 'DELETE' });
}

export async function apiAdminListUsersDetailed(): Promise<AdminUserRow[]> {
  const payload = await apiRequest<unknown>('/api/admin/users', { method: 'GET' });
  return pickArray<AdminUserRow>(payload, 'users');
}

export async function apiAdminCreateUser(
  username: string,
  password: string,
  role: UserRole,
): Promise<AdminUserRow> {
  const data = await apiRequest<unknown>('/api/admin/users', {
    method: 'POST',
    body: JSON.stringify({ username, password, role }),
  });
  return extractUser(data);
}

export async function apiAdminGetUserSave(
  userId: number,
): Promise<{ user: AdminUserRow; save: SaveData | null; updatedAt: number | null }> {
  const data = await apiRequest<unknown>(`/api/admin/users/${userId}/save`, { method: 'GET' });
  if (!isRecord(data)) throw new Error('伺服器未回傳使用者資料');
  return {
    user: extractUser(data),
    save: isRecord(data.save) ? (data.save as unknown as SaveData) : null,
    updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : null,
  };
}

export async function apiAdminUpdateUserSave(
  userId: number,
  save: SaveData,
): Promise<{ save: SaveData; updatedAt: number }> {
  const data = await apiRequest<unknown>(`/api/admin/users/${userId}/save`, {
    method: 'PUT',
    body: JSON.stringify({ save }),
  });
  const updatedAt =
    isRecord(data) && typeof data.updatedAt === 'number' ? data.updatedAt : Date.now();
  if (isRecord(data) && isRecord(data.save)) {
    return { save: data.save as unknown as SaveData, updatedAt };
  }
  return { save, updatedAt };
}

export async function apiAdminSetUserRole(userId: number, role: UserRole): Promise<AdminUserRow> {
  const data = await apiRequest<unknown>(`/api/admin/users/${userId}/role`, {
    method: 'POST',
    body: JSON.stringify({ role }),
  });
  return extractUser(data);
}

export async function apiAdminResetUserPassword(
  userId: number,
  newPassword: string,
): Promise<void> {
  await apiRequest<unknown>(`/api/admin/users/${userId}/reset-password`, {
    method: 'POST',
    body: JSON.stringify({ newPassword }),
  });
}

export async function apiAdminLogoutAllUser(userId: number): Promise<void> {
  await apiRequest<unknown>(`/api/admin/users/${userId}/logout-all`, { method: 'POST' });
}

export async function apiAdminDeleteUser(userId: number): Promise<void> {
  await apiRequest<unknown>(`/api/admin/users/${userId}`, { method: 'DELETE' });
}

/** A neutral BCU-style stage draft used when creating a new custom stage. */
export function createBlankCustomStageDraft(): CustomStageUpsertPayload {
  const name = '新自訂關卡';
  return {
    name,
    mapName: '自訂關卡',
    description: '',
    difficulty: '中級',
    published: false,
    sortOrder: 0,
    stage: {
      id: 0,
      code: '',
      name,
      energy: 50,
      width: 3800,
      baseHp: 50000,
      minSpawnInterval: 60,
      maxSpawnInterval: 120,
      bgId: 0,
      maxEnemies: 10,
      castleId: 0,
      bgmId: 3,
      bossBgmHpPercent: 80,
      bossBgmId: 4,
      noContinues: false,
      waves: [
        {
          enemyId: 0,
          tUnitRow: 2,
          count: 0,
          startFrame: 60,
          minRespawn: 120,
          maxRespawn: 180,
          baseHpPercent: 100,
          zMin: 0,
          zMax: 9,
          bossType: 0,
          magnification: 100,
        },
      ],
    },
  };
}

export interface AdminAuditLogRow {
  id: number;
  actorUserId: number | null;
  actorUsername: string;
  action: string;
  target: string;
  detail: Record<string, unknown>;
  createdAt: number;
}

export const ADMIN_DB_BACKUP_URL = '/api/admin/db-backup';

export async function apiAdminAuditLogs(): Promise<AdminAuditLogRow[]> {
  const payload = await apiRequest<{ logs?: AdminAuditLogRow[] }>('/api/admin/audit-logs');
  return Array.isArray(payload.logs) ? payload.logs : [];
}

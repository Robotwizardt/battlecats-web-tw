import { useCallback, useEffect, useRef, useState } from 'react';
import {
  SAVE_STORAGE_KEY,
  createDefaultSave,
  loadSave,
  loadUserCache,
  normalizeSave,
  persistSave,
  persistUserCache,
  sanitizeSaveForRole,
  userCacheStorageKey,
  type SaveData,
} from './saveStore';

export type UserRole = 'user' | 'admin';

export interface AuthUser {
  id: number;
  username: string;
  role: UserRole;
}

export type SyncStatus = 'local' | 'loading' | 'synced' | 'syncing' | 'error';

export interface SaveConflictState {
  serverSave: SaveData;
  serverUpdatedAt: number;
}

export interface AdminUserSaveSummary {
  xp: number;
  catfood: number;
  np: number;
  normalTickets: number;
  rareTickets: number;
  platinumTickets: number;
  unlockedCount: number;
  clearedCount: number;
  sandboxMode: boolean;
}

export interface AdminUserRow {
  id: number;
  username: string;
  role: UserRole;
  createdAt: number;
  lastLoginAt: number | null;
  saveUpdatedAt: number | null;
  summary?: AdminUserSaveSummary | null;
}

export interface FetchMeResult {
  user: AuthUser | null;
  save: SaveData | null;
  updatedAt: number | null;
}

export interface AuthSaveResult {
  user: AuthUser;
  save: SaveData | null;
  updatedAt?: number | null;
}

export interface SaveBackupSummary {
  id: number;
  version: number;
  reason: string;
  createdAt: number;
  summary: AdminUserSaveSummary | null;
}

export interface AccountActions {
  register: (username: string, password: string, bindLocalGuestSave: boolean) => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  manualSyncNow: () => Promise<void>;
  applyServerSave?: (nextSave: SaveData, updatedAt: number) => void;
}

const JSON_HEADERS = { 'Content-Type': 'application/json' };

function userSyncedAtStorageKey(userId: number): string {
  return `${userCacheStorageKey(userId)}_synced_at`;
}

function persistUserSyncedAt(userId: number, updatedAt: number | null): void {
  if (typeof window === 'undefined' || updatedAt === null || !Number.isFinite(updatedAt)) return;
  try {
    window.localStorage.setItem(userSyncedAtStorageKey(userId), String(updatedAt));
  } catch {
    // ignore storage failures
  }
}

function readServerError(payload: unknown): string | null {
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  const direct = record.error ?? record.message;
  if (typeof direct === 'string' && direct.trim()) return direct;
  if (direct && typeof direct === 'object') {
    const nested = (direct as Record<string, unknown>).message;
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
    throw new Error(readServerError(payload) ?? `伺服器錯誤（HTTP ${response.status}）`);
  }

  return payload as T;
}

/** Fetch the current session. Any network/offline failure intentionally degrades to guest mode. */
export async function fetchMe(): Promise<FetchMeResult> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 8000);
  try {
    const data = await apiRequest<Partial<FetchMeResult>>('/api/auth/me', {
      method: 'GET',
      signal: controller.signal,
    });
    if (!data || typeof data !== 'object' || !data.user) {
      return { user: null, save: null, updatedAt: null };
    }
    const user = data.user as AuthUser;
    if (typeof user.id !== 'number' || typeof user.username !== 'string') {
      return { user: null, save: null, updatedAt: null };
    }
    return {
      user,
      save: data.save ?? null,
      updatedAt: typeof data.updatedAt === 'number' ? data.updatedAt : null,
    };
  } catch {
    return { user: null, save: null, updatedAt: null };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function apiRegister(
  username: string,
  password: string,
  initialSave?: SaveData,
): Promise<AuthSaveResult> {
  return apiRequest<AuthSaveResult>('/api/auth/register', {
    method: 'POST',
    body: JSON.stringify({ username, password, initialSave }),
  });
}

export async function apiLogin(username: string, password: string): Promise<AuthSaveResult> {
  return apiRequest<AuthSaveResult>('/api/auth/login', {
    method: 'POST',
    body: JSON.stringify({ username, password }),
  });
}

export async function apiLogout(): Promise<void> {
  await apiRequest<unknown>('/api/auth/logout', { method: 'POST' });
}

export async function apiChangePassword(currentPassword: string, newPassword: string): Promise<void> {
  await apiRequest<unknown>('/api/auth/change-password', {
    method: 'POST',
    body: JSON.stringify({ currentPassword, newPassword }),
  });
}

export interface PushSaveOptions {
  keepalive?: boolean;
  baseUpdatedAt?: number | null;
  force?: boolean;
}

export type PushSaveResult =
  | { ok: true; updatedAt: number; conflict?: false }
  | { ok: false; conflict: true; serverSave: SaveData; serverUpdatedAt: number };

export async function apiPushSave(
  save: SaveData,
  keepaliveOrOpts: boolean | PushSaveOptions = false,
): Promise<PushSaveResult> {
  const options: PushSaveOptions =
    typeof keepaliveOrOpts === 'boolean' ? { keepalive: keepaliveOrOpts } : keepaliveOrOpts ?? {};
  const body: Record<string, unknown> = { save };
  if (typeof options.baseUpdatedAt === 'number' && Number.isFinite(options.baseUpdatedAt)) {
    body.baseUpdatedAt = options.baseUpdatedAt;
  }
  if (options.force) body.force = true;

  const response = await fetch('/api/save', {
    method: 'PUT',
    credentials: 'same-origin',
    headers: { ...JSON_HEADERS },
    body: JSON.stringify(body),
    keepalive: Boolean(options.keepalive),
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

  if (response.status === 409 && payload && typeof payload === 'object') {
    const conflictPayload = payload as Record<string, unknown>;
    if (conflictPayload.conflict === true) {
      return {
        ok: false,
        conflict: true,
        serverSave: normalizeSave(conflictPayload.serverSave),
        serverUpdatedAt:
          typeof conflictPayload.serverUpdatedAt === 'number'
            ? conflictPayload.serverUpdatedAt
            : Date.now(),
      };
    }
  }

  if (!response.ok) {
    throw new Error(readServerError(payload) ?? `伺服器錯誤（HTTP ${response.status}）`);
  }

  const record = (payload && typeof payload === 'object' ? payload : {}) as Record<string, unknown>;
  const updatedAt =
    typeof record.updatedAt === 'number'
      ? record.updatedAt
      : typeof record.saveUpdatedAt === 'number'
        ? record.saveUpdatedAt
        : Date.now();
  return { ok: true, updatedAt };
}

export async function apiListSaveBackups(): Promise<SaveBackupSummary[]> {
  const payload = await apiRequest<{ backups?: SaveBackupSummary[] }>('/api/save/backups');
  return Array.isArray(payload.backups) ? payload.backups : [];
}

export async function apiRestoreSaveBackup(
  backupId: number,
): Promise<{ save: SaveData; updatedAt: number }> {
  const payload = await apiRequest<{ save: unknown; updatedAt: number }>(
    `/api/save/backups/${backupId}/restore`,
    { method: 'POST' },
  );
  return {
    save: normalizeSave(payload.save),
    updatedAt: typeof payload.updatedAt === 'number' ? payload.updatedAt : Date.now(),
  };
}

export async function apiAdminListUsers(): Promise<AdminUserRow[]> {
  const data = await apiRequest<AdminUserRow[] | { users?: AdminUserRow[] }>('/api/admin/users', {
    method: 'GET',
  });
  if (Array.isArray(data)) return data;
  return Array.isArray(data?.users) ? data.users : [];
}

export async function apiAdminSetRole(userId: number, role: UserRole): Promise<AdminUserRow | null> {
  const data = await apiRequest<AdminUserRow | { user?: AdminUserRow } | null>(
    `/api/admin/users/${userId}/role`,
    {
      method: 'POST',
      body: JSON.stringify({ role }),
    },
  );
  if (!data) return null;
  if (typeof data === 'object' && 'user' in data && data.user) return data.user;
  return data as AdminUserRow;
}

export interface AccountSaveStore extends AccountActions {
  save: SaveData;
  updateSave: (updater: (prev: SaveData) => SaveData) => void;
  applyServerSave: (nextSave: SaveData, updatedAt: number) => void;
  user: AuthUser | null;
  authReady: boolean;
  syncStatus: SyncStatus;
  lastSyncedAt: number | null;
  saveConflict: SaveConflictState | null;
  resolveConflictUseServer: () => void;
  resolveConflictForceLocal: () => Promise<void>;
}

/**
 * Account-aware save store:
 * - Guests always read/write the local guest save and can never enter sandbox mode.
 * - Logged-in users get an immediate local cache plus a debounced cloud push.
 * - Pending cloud saves are flushed on tab hide / page unload with keepalive.
 */
export function useAccountSaveStore(): AccountSaveStore {
  const [save, setSaveState] = useState<SaveData>(() => sanitizeSaveForRole(loadSave(), false));
  const [user, setUserState] = useState<AuthUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [syncStatus, setSyncStatusState] = useState<SyncStatus>('local');
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [saveConflict, setSaveConflictState] = useState<SaveConflictState | null>(null);

  const saveRef = useRef(save);
  const userRef = useRef<AuthUser | null>(null);
  const dirtyRef = useRef(false);
  const pushTimerRef = useRef<number | null>(null);
  const syncRequestRef = useRef(0);
  const inFlightPushRef = useRef(false);
  const inFlightPushPromiseRef = useRef<Promise<void> | null>(null);
  const pendingPushRef = useRef(false);
  const loggingOutRef = useRef(false);
  const lastSyncedAtRef = useRef<number | null>(null);
  const saveConflictRef = useRef<SaveConflictState | null>(null);

  const setSave = useCallback((next: SaveData) => {
    saveRef.current = next;
    setSaveState(next);
  }, []);

  const setUser = useCallback((next: AuthUser | null) => {
    userRef.current = next;
    setUserState(next);
  }, []);

  const setSyncStatus = useCallback((next: SyncStatus) => {
    setSyncStatusState(next);
  }, []);

  const setLastSyncedAtValue = useCallback((value: number | null) => {
    lastSyncedAtRef.current = value;
    setLastSyncedAt(value);
    if (userRef.current && value !== null) {
      persistUserSyncedAt(userRef.current.id, value);
    }
  }, []);

  const setSaveConflict = useCallback((value: SaveConflictState | null) => {
    saveConflictRef.current = value;
    setSaveConflictState(value);
  }, []);

  useEffect(() => {
    lastSyncedAtRef.current = lastSyncedAt;
  }, [lastSyncedAt]);

  const clearPushTimer = useCallback(() => {
    if (pushTimerRef.current !== null) {
      window.clearTimeout(pushTimerRef.current);
      pushTimerRef.current = null;
    }
  }, []);

  const flushSave = useCallback(
    async (userId: number, options: PushSaveOptions = {}) => {
      const currentUser = userRef.current;
      if (!currentUser || currentUser.id !== userId) return;
      if (saveConflictRef.current && !options.force) return;

      // Serialize normal pushes so a slow in-flight PUT never causes a self-409 with a stale baseUpdatedAt.
      if (inFlightPushRef.current && !options.keepalive && !options.force) {
        pendingPushRef.current = true;
        return;
      }

      const snapshot = saveRef.current;
      const requestId = ++syncRequestRef.current;
      const effectiveOptions: PushSaveOptions = {
        ...options,
        baseUpdatedAt:
          options.baseUpdatedAt !== undefined ? options.baseUpdatedAt : lastSyncedAtRef.current,
      };
      if (!options.keepalive) {
        inFlightPushRef.current = true;
      }
      pendingPushRef.current = false;
      dirtyRef.current = false;
      let shouldFollowUp = false;
      let pushTask: Promise<void> | null = null;
      pushTask = (async () => {
        try {
          const result = await apiPushSave(snapshot, effectiveOptions);
          if (userRef.current?.id !== userId || requestId !== syncRequestRef.current) return;
          if (result.conflict) {
            clearPushTimer();
            dirtyRef.current = true;
            setSaveConflict({
              serverSave: result.serverSave,
              serverUpdatedAt: result.serverUpdatedAt,
            });
            setSyncStatus('error');
            return;
          }
          setLastSyncedAtValue(result.updatedAt);
          shouldFollowUp = dirtyRef.current || pendingPushRef.current;
          setSyncStatus(shouldFollowUp ? 'syncing' : 'synced');
        } catch {
          if (requestId !== syncRequestRef.current) return;
          dirtyRef.current = true;
          if (userRef.current?.id === userId) setSyncStatus('error');
        } finally {
          if (!options.keepalive) {
            if (requestId === syncRequestRef.current) {
              inFlightPushRef.current = false;
            }
            if (inFlightPushPromiseRef.current === pushTask) {
              inFlightPushPromiseRef.current = null;
            }
          }
        }
      })();
      if (!options.keepalive) {
        inFlightPushPromiseRef.current = pushTask;
      }
      await pushTask;

      if (
        shouldFollowUp &&
        !options.keepalive &&
        !loggingOutRef.current &&
        userRef.current?.id === userId &&
        !saveConflictRef.current
      ) {
        pendingPushRef.current = false;
        void flushSave(userId, { baseUpdatedAt: lastSyncedAtRef.current });
      }
    },
    [clearPushTimer, setLastSyncedAtValue, setSaveConflict, setSyncStatus],
  );

  const schedulePush = useCallback(
    (userId: number) => {
      if (saveConflictRef.current) return;
      clearPushTimer();
      pushTimerRef.current = window.setTimeout(() => {
        pushTimerRef.current = null;
        void flushSave(userId, { baseUpdatedAt: lastSyncedAtRef.current });
      }, 1200);
    },
    [clearPushTimer, flushSave],
  );

  const updateSave = useCallback(
    (updater: (prev: SaveData) => SaveData) => {
      const currentUser = userRef.current;
      const isAdmin = currentUser?.role === 'admin';
      const prev = saveRef.current;
      const next = sanitizeSaveForRole(updater(prev), isAdmin);
      if (next === prev) return;
      setSave(next);

      if (!currentUser) {
        persistSave(next);
        setSyncStatus('local');
        return;
      }

      persistUserCache(currentUser.id, next);
      dirtyRef.current = true;
      if (saveConflictRef.current) {
        setSyncStatus('error');
        return;
      }
      if (loggingOutRef.current) return;
      setSyncStatus('syncing');
      schedulePush(currentUser.id);
    },
    [schedulePush, setSave, setSyncStatus],
  );

  const applyServerSave = useCallback(
    (nextSave: SaveData, updatedAt: number) => {
      clearPushTimer();
      syncRequestRef.current += 1;
      dirtyRef.current = false;
      setSaveConflict(null);
      const clean = sanitizeSaveForRole(
        normalizeSave(nextSave),
        userRef.current?.role === 'admin',
      );
      setSave(clean);
      if (userRef.current) persistUserCache(userRef.current.id, clean);
      setLastSyncedAtValue(updatedAt);
      setSyncStatus('synced');
    },
    [clearPushTimer, setSave, setSaveConflict, setLastSyncedAtValue, setSyncStatus],
  );

  // Initial boot: guest immediately, then reconcile the server session.
  useEffect(() => {
    let cancelled = false;

    const boot = async () => {
      const me = await fetchMe();
      if (cancelled) return;

      if (!me.user) {
        const guest = sanitizeSaveForRole(loadSave(), false);
        setUser(null);
        setSave(guest);
        persistSave(guest);
        setLastSyncedAtValue(null);
        setSaveConflict(null);
        setSyncStatus('local');
        setAuthReady(true);
        return;
      }

      const nextUser = me.user;
      const isAdmin = nextUser.role === 'admin';
      let active: SaveData;
      let needPush = false;

      if (me.save) {
        active = sanitizeSaveForRole(normalizeSave(me.save), isAdmin);
      } else {
        const cached = loadUserCache(nextUser.id);
        if (cached) {
          active = sanitizeSaveForRole(cached, isAdmin);
        } else {
          active = createDefaultSave();
        }
        needPush = true;
      }

      setUser(nextUser);
      setSave(active);
      persistUserCache(nextUser.id, active);
      dirtyRef.current = false;
      setLastSyncedAtValue(me.updatedAt ?? null);
      setSaveConflict(null);
      setSyncStatus(needPush ? 'syncing' : 'synced');
      setAuthReady(true);

      if (needPush) {
        await flushSave(nextUser.id, { baseUpdatedAt: 0 });
      }
    };

    void boot();
    return () => {
      cancelled = true;
    };
  }, [flushSave, setSave, setSaveConflict, setLastSyncedAtValue, setSyncStatus, setUser]);

  // Keep guest local saves and the active user's local cache hydrated + role-sanitized.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (!event.newValue) return;
      const activeUser = userRef.current;
      if (activeUser && event.key === userSyncedAtStorageKey(activeUser.id)) {
        const ts = Number(event.newValue);
        if (Number.isFinite(ts) && (lastSyncedAtRef.current === null || ts > lastSyncedAtRef.current)) {
          lastSyncedAtRef.current = ts;
          setLastSyncedAt(ts);
        }
        return;
      }
      const expectedKey = activeUser ? userCacheStorageKey(activeUser.id) : SAVE_STORAGE_KEY;
      if (event.key !== expectedKey) return;
      try {
        const next = sanitizeSaveForRole(
          normalizeSave(JSON.parse(event.newValue)),
          activeUser?.role === 'admin',
        );
        setSave(next);
      } catch {
        // Ignore malformed cross-tab payloads.
      }
    };

    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [setSave]);

  // Flush an unsynced cloud save when the tab is hidden or the page unloads.
  useEffect(() => {
    const flush = () => {
      const activeUser = userRef.current;
      if (!activeUser || !dirtyRef.current || saveConflictRef.current) return;
      clearPushTimer();
      void flushSave(activeUser.id, {
        keepalive: true,
        baseUpdatedAt: lastSyncedAtRef.current,
      });
    };

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flush();
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', flush);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', flush);
      clearPushTimer();
    };
  }, [clearPushTimer, flushSave]);

  const register = useCallback(
    async (username: string, password: string, bindLocalGuestSave: boolean) => {
      const guestSave = sanitizeSaveForRole(saveRef.current, false);
      const result = await apiRegister(
        username.trim(),
        password,
        bindLocalGuestSave ? guestSave : undefined,
      );
      const nextUser = result.user;
      const candidate = result.save ?? (bindLocalGuestSave ? guestSave : createDefaultSave());
      const active = sanitizeSaveForRole(normalizeSave(candidate), nextUser.role === 'admin');

      clearPushTimer();
      setUser(nextUser);
      setSave(active);
      persistUserCache(nextUser.id, active);
      dirtyRef.current = false;
      setSaveConflict(null);

      if (result.save) {
        setLastSyncedAtValue(result.updatedAt ?? Date.now());
        setSyncStatus('synced');
        return;
      }

      setLastSyncedAtValue(null);
      setSyncStatus('syncing');
      await flushSave(nextUser.id, { baseUpdatedAt: 0 });
    },
    [clearPushTimer, flushSave, setSave, setSaveConflict, setLastSyncedAtValue, setSyncStatus, setUser],
  );

  const login = useCallback(
    async (username: string, password: string) => {
      const result = await apiLogin(username.trim(), password);
      const nextUser = result.user;
      const active = sanitizeSaveForRole(
        normalizeSave(result.save ?? createDefaultSave()),
        nextUser.role === 'admin',
      );

      clearPushTimer();
      setUser(nextUser);
      setSave(active);
      persistUserCache(nextUser.id, active);
      dirtyRef.current = false;
      setSaveConflict(null);

      if (result.save) {
        setLastSyncedAtValue(result.updatedAt ?? Date.now());
        setSyncStatus('synced');
        return;
      }

      // Brand-new account (e.g. an admin created from the CLI) starts with a default save and syncs it.
      setLastSyncedAtValue(null);
      setSyncStatus('syncing');
      await flushSave(nextUser.id, { baseUpdatedAt: 0 });
    },
    [clearPushTimer, flushSave, setSave, setSaveConflict, setLastSyncedAtValue, setSyncStatus, setUser],
  );

  const logout = useCallback(async () => {
    const currentUser = userRef.current;
    clearPushTimer();
    pendingPushRef.current = false;
    loggingOutRef.current = true;
    try {
      if (currentUser) {
        const activePush = inFlightPushPromiseRef.current;
        if (activePush) {
          try {
            await activePush;
          } catch {
            // Best-effort wait so the in-flight save settles before the session cookie is revoked.
          }
        }
        const shouldPushBeforeLogout =
          dirtyRef.current && !saveConflictRef.current && userRef.current?.id === currentUser.id;
        if (shouldPushBeforeLogout) {
          try {
            await apiPushSave(saveRef.current, {
              baseUpdatedAt: lastSyncedAtRef.current ?? 0,
            });
          } catch {
            // The user cache still holds the latest local save; never block logout or clobber newer cloud saves.
          }
        }
        syncRequestRef.current += 1;
        inFlightPushRef.current = false;
        inFlightPushPromiseRef.current = null;
        setSaveConflict(null);
        try {
          await apiLogout();
        } catch {
          // Offline logout is intentionally graceful; the local session view still returns to guest mode.
        }
      } else {
        syncRequestRef.current += 1;
        inFlightPushRef.current = false;
        inFlightPushPromiseRef.current = null;
        setSaveConflict(null);
      }

      dirtyRef.current = false;
      setUser(null);
      const guest = sanitizeSaveForRole(loadSave(), false);
      setSave(guest);
      persistSave(guest);
      setLastSyncedAtValue(null);
      setSyncStatus('local');
    } finally {
      loggingOutRef.current = false;
    }
  }, [clearPushTimer, setSave, setSaveConflict, setLastSyncedAtValue, setSyncStatus, setUser]);

  const manualSyncNow = useCallback(async () => {
    const currentUser = userRef.current;
    if (!currentUser) {
      setSyncStatus('local');
      return;
    }
    if (saveConflictRef.current) {
      setSyncStatus('error');
      return;
    }
    clearPushTimer();
    setSyncStatus('syncing');
    await flushSave(currentUser.id, { baseUpdatedAt: lastSyncedAtRef.current });
  }, [clearPushTimer, flushSave, setSyncStatus]);

  const resolveConflictUseServer = useCallback(() => {
    const conflict = saveConflictRef.current;
    if (!conflict) return;
    const currentUser = userRef.current;
    const next = sanitizeSaveForRole(conflict.serverSave, currentUser?.role === 'admin');
    clearPushTimer();
    setSave(next);
    if (currentUser) persistUserCache(currentUser.id, next);
    setLastSyncedAtValue(conflict.serverUpdatedAt);
    setSyncStatus('synced');
    setSaveConflict(null);
    dirtyRef.current = false;
  }, [clearPushTimer, setSave, setSaveConflict, setLastSyncedAtValue, setSyncStatus]);

  const resolveConflictForceLocal = useCallback(async () => {
    const conflict = saveConflictRef.current;
    const currentUser = userRef.current;
    if (!conflict || !currentUser) return;
    clearPushTimer();
    setSyncStatus('syncing');
    try {
      const result = await apiPushSave(saveRef.current, { force: true });
      if (userRef.current?.id !== currentUser.id) return;
      if (result.conflict) {
        setSaveConflict({
          serverSave: result.serverSave,
          serverUpdatedAt: result.serverUpdatedAt,
        });
        setSyncStatus('error');
        return;
      }
      dirtyRef.current = false;
      setLastSyncedAtValue(result.updatedAt);
      setSyncStatus('synced');
      setSaveConflict(null);
    } catch {
      if (userRef.current?.id !== currentUser.id) return;
      dirtyRef.current = true;
      setSyncStatus('error');
    }
  }, [clearPushTimer, setLastSyncedAtValue, setSaveConflict, setSyncStatus]);

  return {
    save,
    updateSave,
    applyServerSave,
    user,
    authReady,
    syncStatus,
    lastSyncedAt,
    saveConflict,
    register,
    login,
    logout,
    manualSyncNow,
    resolveConflictUseServer,
    resolveConflictForceLocal,
  };
}

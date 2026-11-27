import { useEffect, useState, type FormEvent } from 'react';
import {
  apiAdminListUsers,
  apiAdminSetRole,
  apiChangePassword,
  apiListSaveBackups,
  apiRestoreSaveBackup,
  type AccountActions,
  type AdminUserRow,
  type AuthUser,
  type SaveBackupSummary,
  type SyncStatus,
  type UserRole,
} from '../game/authStore';
import './account.css';

interface Props extends AccountActions {
  user: AuthUser | null;
  syncStatus: SyncStatus;
  lastSyncedAt: number | null;
  onClose: () => void;
  onOpenAdmin?: () => void;
}

const SYNC_LABELS: Record<SyncStatus, string> = {
  local: '本機存檔',
  loading: '讀取中…',
  synced: '已同步',
  syncing: '同步中…',
  error: '同步失敗',
};

function formatTimestamp(value: number | null): string {
  if (!value) return '尚無紀錄';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '尚無紀錄';
  return date.toLocaleString('zh-TW', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

function errorText(error: unknown): string {
  return error instanceof Error && error.message ? error.message : '發生未知錯誤，請稍後再試。';
}

function RoleBadge({ role }: { role: UserRole }) {
  const isAdmin = role === 'admin';
  return (
    <span className={`account-role-badge ${isAdmin ? 'admin' : 'user'}`}>
      {isAdmin ? '管理員' : '一般玩家'}
    </span>
  );
}

export function AccountModal({
  user,
  syncStatus,
  lastSyncedAt,
  onClose,
  onOpenAdmin,
  register,
  login,
  logout,
  manualSyncNow,
  applyServerSave,
}: Props) {
  const [guestTab, setGuestTab] = useState<'login' | 'register'>('login');
  const [memberTab, setMemberTab] = useState<'profile' | 'admin'>('profile');
  const [backupsOpen, setBackupsOpen] = useState(false);
  const [backups, setBackups] = useState<SaveBackupSummary[]>([]);
  const [backupsLoading, setBackupsLoading] = useState(false);
  const [backupNotice, setBackupNotice] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(() => Boolean(typeof document !== 'undefined' && document.fullscreenElement));

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
        setIsFullscreen(false);
      } else {
        await document.documentElement.requestFullscreen();
        setIsFullscreen(true);
      }
    } catch {
      // Fullscreen unsupported or blocked by gesture policy
    }
  };

  const loadBackups = async () => {
    setBackupsLoading(true);
    try {
      setBackups(await apiListSaveBackups());
    } catch (error) {
      setFormError(errorText(error));
    } finally {
      setBackupsLoading(false);
    }
  };

  const handleRestoreBackup = async (backupId: number) => {
    if (!window.confirm('確定要還原至此雲端歷史快照？目前存檔會先自動備份。')) return;
    setBusyAction('restore');
    setFormError(null);
    setBackupNotice(null);
    try {
      const res = await apiRestoreSaveBackup(backupId);
      applyServerSave?.(res.save, res.updatedAt);
      setBackupNotice('已成功還原雲端歷史快照！');
      await loadBackups();
    } catch (error) {
      setFormError(errorText(error));
    } finally {
      setBusyAction(null);
    }
  };

  const [loginUsername, setLoginUsername] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [registerUsername, setRegisterUsername] = useState('');
  const [registerPassword, setRegisterPassword] = useState('');
  const [registerConfirm, setRegisterConfirm] = useState('');
  const [bindGuestSave, setBindGuestSave] = useState(true);
  const [formError, setFormError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordOk, setPasswordOk] = useState<string | null>(null);

  const [busyAction, setBusyAction] = useState<'login' | 'register' | 'logout' | 'password' | 'restore' | null>(null);

  const [adminUsers, setAdminUsers] = useState<AdminUserRow[]>([]);
  const [adminLoading, setAdminLoading] = useState(false);
  const [adminError, setAdminError] = useState<string | null>(null);
  const [adminRefresh, setAdminRefresh] = useState(0);
  const [roleBusyId, setRoleBusyId] = useState<number | null>(null);

  const isAdmin = user?.role === 'admin';

  useEffect(() => {
    setFormError(null);
    setPasswordError(null);
    setPasswordOk(null);
    setBusyAction(null);
  }, [user?.id]);

  useEffect(() => {
    if (!isAdmin && memberTab === 'admin') setMemberTab('profile');
  }, [isAdmin, memberTab]);

  useEffect(() => {
    if (!user || !isAdmin || memberTab !== 'admin') return;
    let cancelled = false;
    setAdminLoading(true);
    setAdminError(null);
    apiAdminListUsers()
      .then((list) => {
        if (!cancelled) setAdminUsers(list);
      })
      .catch((error) => {
        if (!cancelled) setAdminError(errorText(error));
      })
      .finally(() => {
        if (!cancelled) setAdminLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, isAdmin, memberTab, adminRefresh]);

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    if (!loginUsername.trim()) {
      setFormError('請輸入帳號名稱。');
      return;
    }
    if (!loginPassword) {
      setFormError('請輸入密碼。');
      return;
    }
    setBusyAction('login');
    try {
      await login(loginUsername, loginPassword);
      setLoginPassword('');
      setRegisterPassword('');
      setRegisterConfirm('');
      setMemberTab('profile');
    } catch (error) {
      setFormError(errorText(error));
    } finally {
      setBusyAction(null);
    }
  };

  const handleRegister = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setFormError(null);
    const name = registerUsername.trim();
    if (name.length < 3) {
      setFormError('帳號名稱至少需要 3 個字元。');
      return;
    }
    if (registerPassword.length < 6) {
      setFormError('密碼至少需要 6 個字元。');
      return;
    }
    if (registerPassword !== registerConfirm) {
      setFormError('兩次輸入的密碼不一致。');
      return;
    }
    setBusyAction('register');
    try {
      await register(name, registerPassword, bindGuestSave);
      setRegisterPassword('');
      setRegisterConfirm('');
      setMemberTab('profile');
    } catch (error) {
      setFormError(errorText(error));
    } finally {
      setBusyAction(null);
    }
  };

  const handleChangePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setPasswordError(null);
    setPasswordOk(null);
    if (!currentPassword) {
      setPasswordError('請輸入目前密碼。');
      return;
    }
    if (newPassword.length < 6) {
      setPasswordError('新密碼至少需要 6 個字元。');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('兩次輸入的新密碼不一致。');
      return;
    }
    setBusyAction('password');
    try {
      await apiChangePassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordOk('密碼已成功變更。');
    } catch (error) {
      setPasswordError(errorText(error));
    } finally {
      setBusyAction(null);
    }
  };

  const handleLogout = async () => {
    setFormError(null);
    setPasswordError(null);
    setPasswordOk(null);
    setBusyAction('logout');
    try {
      await logout();
      setMemberTab('profile');
      setGuestTab('login');
    } catch (error) {
      setFormError(errorText(error));
    } finally {
      setBusyAction(null);
    }
  };

  const handleManualSync = async () => {
    setBusyAction('password');
    try {
      await manualSyncNow();
    } finally {
      setBusyAction(null);
    }
  };

  const handleRoleChange = async (row: AdminUserRow) => {
    setRoleBusyId(row.id);
    setAdminError(null);
    try {
      await apiAdminSetRole(row.id, row.role === 'admin' ? 'user' : 'admin');
      setAdminRefresh((count) => count + 1);
    } catch (error) {
      setAdminError(errorText(error));
    } finally {
      setRoleBusyId(null);
    }
  };

  return (
    <div className="account-modal-backdrop" onClick={onClose}>
      <div
        className="account-modal"
        role="dialog"
        aria-modal="true"
        aria-label="帳號與雲端存檔"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="account-modal-head">
          <div className="account-modal-head-text">
            <h2>帳號與雲端存檔</h2>
            <span>{user ? `已登入：${user.username}` : '遊客模式 · 本機存檔'}</span>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {typeof document !== 'undefined' && document.fullscreenEnabled ? (
              <button
                type="button"
                className="bc-gold-btn"
                style={{ padding: '4px 10px', fontSize: 12 }}
                onClick={() => void toggleFullscreen()}
                title="切換全螢幕顯示"
              >
                {isFullscreen ? '退出全螢幕' : '全螢幕'}
              </button>
            ) : null}
            <button type="button" className="account-modal-close" onClick={onClose} title="關閉">
              ×
            </button>
          </div>
        </div>

        <div className="account-modal-body">
          {!user ? (
            <>
              <div className="account-guest-banner">
                目前為遊客模式，存檔僅儲存在本機瀏覽器。建立帳號後可自動綁定目前存檔並跨裝置雲端同步。
              </div>

              <div className="account-tabs" role="tablist" aria-label="帳號操作">
                <button
                  type="button"
                  role="tab"
                  aria-selected={guestTab === 'login'}
                  className={`account-tab ${guestTab === 'login' ? 'active' : ''}`}
                  onClick={() => {
                    setGuestTab('login');
                    setFormError(null);
                  }}
                >
                  登入帳號
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={guestTab === 'register'}
                  className={`account-tab ${guestTab === 'register' ? 'active' : ''}`}
                  onClick={() => {
                    setGuestTab('register');
                    setFormError(null);
                  }}
                >
                  建立帳號
                </button>
              </div>

              {formError ? (
                <div className="account-alert error" role="alert">
                  {formError}
                </div>
              ) : null}

              {guestTab === 'login' ? (
                <form className="account-form" onSubmit={handleLogin}>
                  <label className="account-field">
                    <span>帳號名稱</span>
                    <input
                      type="text"
                      value={loginUsername}
                      onChange={(event) => setLoginUsername(event.target.value)}
                      autoComplete="username"
                      placeholder="請輸入帳號名稱"
                      disabled={busyAction !== null}
                    />
                  </label>
                  <label className="account-field">
                    <span>密碼</span>
                    <input
                      type="password"
                      value={loginPassword}
                      onChange={(event) => setLoginPassword(event.target.value)}
                      autoComplete="current-password"
                      placeholder="請輸入密碼"
                      disabled={busyAction !== null}
                    />
                  </label>
                  <button type="submit" className="bc-gold-btn primary account-submit" disabled={busyAction !== null}>
                    {busyAction === 'login' ? '登入中…' : '登入'}
                  </button>
                  <p className="account-form-note">登入後會自動載入雲端存檔，並以本機快取保持離線可用。</p>
                </form>
              ) : (
                <form className="account-form" onSubmit={handleRegister}>
                  <label className="account-field">
                    <span>帳號名稱</span>
                    <input
                      type="text"
                      value={registerUsername}
                      onChange={(event) => setRegisterUsername(event.target.value)}
                      autoComplete="username"
                      placeholder="3 個字元以上"
                      disabled={busyAction !== null}
                    />
                  </label>
                  <label className="account-field">
                    <span>密碼</span>
                    <input
                      type="password"
                      value={registerPassword}
                      onChange={(event) => setRegisterPassword(event.target.value)}
                      autoComplete="new-password"
                      placeholder="至少 6 個字元"
                      disabled={busyAction !== null}
                    />
                  </label>
                  <label className="account-field">
                    <span>確認密碼</span>
                    <input
                      type="password"
                      value={registerConfirm}
                      onChange={(event) => setRegisterConfirm(event.target.value)}
                      autoComplete="new-password"
                      placeholder="請再次輸入密碼"
                      disabled={busyAction !== null}
                    />
                  </label>
                  <label className="account-checkbox">
                    <input
                      type="checkbox"
                      checked={bindGuestSave}
                      onChange={(event) => setBindGuestSave(event.target.checked)}
                      disabled={busyAction !== null}
                    />
                    <span>將目前本機遊客存檔綁定至此新帳號</span>
                  </label>
                  <button type="submit" className="bc-gold-btn primary account-submit" disabled={busyAction !== null}>
                    {busyAction === 'register' ? '建立中…' : '建立帳號'}
                  </button>
                  <p className="account-form-note">未勾選綁定時，新帳號會從 Lv.1 貓咪的零起步存檔開始。</p>
                </form>
              )}
            </>
          ) : (
            <>
              <div className="account-tabs" role="tablist" aria-label="帳號資訊">
                <button
                  type="button"
                  role="tab"
                  aria-selected={memberTab === 'profile'}
                  className={`account-tab ${memberTab === 'profile' ? 'active' : ''}`}
                  onClick={() => setMemberTab('profile')}
                >
                  帳號資訊
                </button>
                {isAdmin ? (
                  <button
                    type="button"
                    role="tab"
                    aria-selected={memberTab === 'admin'}
                    className={`account-tab ${memberTab === 'admin' ? 'active' : ''}`}
                    onClick={() => setMemberTab('admin')}
                  >
                    管理員帳號管理
                  </button>
                ) : null}
              </div>

              {formError ? (
                <div className="account-alert error" role="alert">
                  {formError}
                </div>
              ) : null}

              {memberTab === 'admin' && isAdmin ? (
                <div className="account-admin-panel">
                  <div className="account-admin-head">
                    <div>
                      <h3>管理員帳號管理</h3>
                      <p>共 {adminUsers.length} 個註冊帳號</p>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                      {onOpenAdmin ? (
                        <button
                          type="button"
                          className="bc-gold-btn primary"
                          onClick={() => {
                            onClose();
                            onOpenAdmin();
                          }}
                        >
                          開啟完整管理後台（關卡 / 道具 / 存檔）
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="bc-gold-btn"
                        onClick={() => setAdminRefresh((count) => count + 1)}
                        disabled={adminLoading}
                      >
                        {adminLoading ? '讀取中…' : '重新整理'}
                      </button>
                    </div>
                  </div>

                  {adminError ? (
                    <div className="account-alert error" role="alert">
                      {adminError}
                    </div>
                  ) : null}

                  <div className="account-admin-table-wrap">
                    <table className="account-admin-table">
                      <thead>
                        <tr>
                          <th>帳號</th>
                          <th>權限</th>
                          <th>最後存檔時間</th>
                          <th>操作</th>
                        </tr>
                      </thead>
                      <tbody>
                        {adminLoading && adminUsers.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="account-admin-empty">
                              正在讀取帳號資料…
                            </td>
                          </tr>
                        ) : adminUsers.length === 0 ? (
                          <tr>
                            <td colSpan={4} className="account-admin-empty">
                              尚無帳號資料。
                            </td>
                          </tr>
                        ) : (
                          adminUsers.map((row) => (
                            <tr key={row.id}>
                              <td>
                                <span className="account-admin-name">{row.username}</span>
                                {row.id === user.id ? <span className="account-admin-self">目前帳號</span> : null}
                              </td>
                              <td>
                                <RoleBadge role={row.role} />
                              </td>
                              <td>{formatTimestamp(row.saveUpdatedAt)}</td>
                              <td>
                                <button
                                  type="button"
                                  className="bc-gold-btn account-role-btn"
                                  onClick={() => void handleRoleChange(row)}
                                  disabled={roleBusyId === row.id}
                                >
                                  {roleBusyId === row.id
                                    ? '處理中…'
                                    : row.role === 'admin'
                                      ? '取消管理員'
                                      : '設為管理員'}
                                </button>
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="account-profile">
                  <div className="account-profile-card">
                    <div className="account-profile-main">
                      <div className="account-avatar" aria-hidden="true">
                        {user.username.slice(0, 1).toUpperCase()}
                      </div>
                      <div className="account-profile-name">
                        <h3>{user.username}</h3>
                        <RoleBadge role={user.role} />
                      </div>
                    </div>

                    <div className="account-sync-card">
                      <span className={`account-sync-dot ${syncStatus}`} aria-hidden="true" />
                      <div className="account-sync-text">
                        <strong>{SYNC_LABELS[syncStatus]}</strong>
                        <span>最後同步：{formatTimestamp(lastSyncedAt)}</span>
                      </div>
                      <button
                        type="button"
                        className="bc-gold-btn account-sync-btn"
                        onClick={() => void handleManualSync()}
                        disabled={busyAction !== null || syncStatus === 'syncing'}
                      >
                        {syncStatus === 'syncing' ? '同步中…' : '立即同步雲端'}
                      </button>
                    </div>
                  </div>

                  <div className="account-password-card" style={{ gap: 10 }}>
                    <div className="account-section-head" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <div>
                        <h3>雲端歷史快照（防誤刪回檔）</h3>
                        <p>系統自動保留最近 5 份雲端存檔快照，可隨時還原。</p>
                      </div>
                      <button
                        type="button"
                        className="bc-gold-btn"
                        disabled={backupsLoading}
                        onClick={() => {
                          const next = !backupsOpen;
                          setBackupsOpen(next);
                          if (next) void loadBackups();
                        }}
                      >
                        {backupsOpen ? '收合' : '查看快照'}
                      </button>
                    </div>
                    {backupNotice ? (
                      <div className="account-alert ok" role="status">
                        {backupNotice}
                      </div>
                    ) : null}
                    {backupsOpen ? (
                      backupsLoading ? (
                        <div style={{ fontSize: 13, opacity: 0.75 }}>讀取快照列表中…</div>
                      ) : backups.length === 0 ? (
                        <div style={{ fontSize: 13, opacity: 0.75 }}>尚無歷史快照紀錄（後續同步或編輯存檔後自動產生）。</div>
                      ) : (
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                          {backups.map((b) => (
                            <div
                              key={b.id}
                              style={{
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'space-between',
                                gap: 10,
                                padding: '6px 10px',
                                borderRadius: 8,
                                background: 'rgba(255,255,255,0.06)',
                                border: '1px solid rgba(255,220,160,0.2)',
                                fontSize: 12,
                              }}
                            >
                              <div>
                                <strong>{formatTimestamp(b.createdAt)}</strong> ·{' '}
                                <span>
                                  {b.reason === 'before-admin-edit'
                                    ? '後台修改前備份'
                                    : b.reason === 'before-restore'
                                      ? '還原前備份'
                                      : '自動快照'}
                                </span>
                                {b.summary ? (
                                  <span style={{ marginLeft: 8, opacity: 0.85 }}>
                                    XP {b.summary.xp.toLocaleString()} · 罐頭 {b.summary.catfood.toLocaleString()} · 通關 {b.summary.clearedCount}
                                  </span>
                                ) : null}
                              </div>
                              <button
                                type="button"
                                className="bc-gold-btn"
                                style={{ padding: '3px 9px', fontSize: 12 }}
                                disabled={busyAction !== null}
                                onClick={() => void handleRestoreBackup(b.id)}
                              >
                                還原
                              </button>
                            </div>
                          ))}
                        </div>
                      )
                    ) : null}
                  </div>

                  <form className="account-password-card" onSubmit={handleChangePassword}>
                    <div className="account-section-head">
                      <h3>變更密碼</h3>
                      <p>定期更新密碼可保護雲端存檔安全。</p>
                    </div>

                    {passwordError ? (
                      <div className="account-alert error" role="alert">
                        {passwordError}
                      </div>
                    ) : null}
                    {passwordOk ? (
                      <div className="account-alert success" role="status">
                        {passwordOk}
                      </div>
                    ) : null}

                    <label className="account-field">
                      <span>目前密碼</span>
                      <input
                        type="password"
                        value={currentPassword}
                        onChange={(event) => setCurrentPassword(event.target.value)}
                        autoComplete="current-password"
                        placeholder="請輸入目前密碼"
                        disabled={busyAction !== null}
                      />
                    </label>
                    <div className="account-field-row">
                      <label className="account-field">
                        <span>新密碼</span>
                        <input
                          type="password"
                          value={newPassword}
                          onChange={(event) => setNewPassword(event.target.value)}
                          autoComplete="new-password"
                          placeholder="至少 6 個字元"
                          disabled={busyAction !== null}
                        />
                      </label>
                      <label className="account-field">
                        <span>確認新密碼</span>
                        <input
                          type="password"
                          value={confirmPassword}
                          onChange={(event) => setConfirmPassword(event.target.value)}
                          autoComplete="new-password"
                          placeholder="請再次輸入新密碼"
                          disabled={busyAction !== null}
                        />
                      </label>
                    </div>
                    <button type="submit" className="bc-gold-btn account-submit" disabled={busyAction !== null}>
                      {busyAction === 'password' ? '處理中…' : '變更密碼'}
                    </button>
                  </form>

                  <div className="account-logout-card">
                    <div>
                      <h3>登出</h3>
                      <p>登出後會切回遊客模式，並載入此瀏覽器的本機遊客存檔。</p>
                    </div>
                    <button
                      type="button"
                      className="account-danger-btn"
                      onClick={() => void handleLogout()}
                      disabled={busyAction !== null}
                    >
                      {busyAction === 'logout' ? '登出中…' : '登出（切回遊客模式）'}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

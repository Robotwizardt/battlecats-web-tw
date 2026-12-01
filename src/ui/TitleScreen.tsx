import { useEffect, useState } from 'react';
import type { AccountActions, AuthUser, SyncStatus } from '../game/authStore';
import type { SaveData } from '../game/saveStore';
import { createDefaultSave, createSandboxSave } from '../game/saveStore';
import { soundManager, type AudioPrefs } from '../engine/audio/soundManager';
import { AccountModal } from './AccountModal';
import { SpriteCut } from './ponos/SpriteCut';
import { IMG006, IMG011, IMG011_CHAPTER } from './ponos/cuts';
import './account.css';

interface Props {
  save: SaveData;
  updateSave: (updater: (prev: SaveData) => SaveData) => void;
  user: AuthUser | null;
  authReady: boolean;
  syncStatus: SyncStatus;
  lastSyncedAt: number | null;
  account: AccountActions;
  onStart: () => void;
  onOpenDev: () => void;
  onOpenAdmin?: () => void;
}

/**
 * 1:1 PONOS Official Title Screen verified directly against live Android 13 TW 15.7.0 screenshot:
 * - Clean official img012_tw.png illustration (zero invented marching cats parade!)
 * - Top-right plain bold white "Version 15.7.0"
 * - Centered large 貓咪大戰爭 logo (img011_logo.png)
 * - Horizontal dark translucent band behind equal-width 遊戲開始 & 選項 buttons
 * - Bottom-right © PONOS Corp.
 * - Authentic square white-bordered dark-olive PONOS dialog box for 選項
 */
export function TitleScreen({
  save,
  updateSave,
  user,
  authReady,
  syncStatus,
  lastSyncedAt,
  account,
  onStart,
  onOpenDev,
  onOpenAdmin,
}: Props) {
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [resetConfirm, setResetConfirm] = useState(false);
  const [audioPrefs, setAudioPrefs] = useState<AudioPrefs>(() => soundManager.getPrefs());

  useEffect(() => soundManager.subscribe(setAudioPrefs), []);

  const isAdmin = user?.role === 'admin';
  const accountLabel = !authReady
    ? '帳號狀態確認中…'
    : user
      ? isAdmin
        ? `管理員：${user.username}`
        : `帳號：${user.username}（雲端）`
      : '遊客模式（本機存檔） · 登入/註冊';

  const closeOptions = () => {
    setOptionsOpen(false);
    setResetConfirm(false);
  };

  return (
    <div className="bc-title-root real-1to1">
      <img src="/assets/ui/img012_tw.png" alt="" className="bc-title-bg" draggable={false} />

      <div className="bc-title-ver-tr">Version 15.7.0</div>

      <button type="button" className="bc-account-pill" onClick={() => setAccountOpen(true)} title="帳號與雲端存檔">
        <span
          className={`bc-account-pill-dot ${user ? (isAdmin ? 'admin' : 'online') : ''}`}
          aria-hidden="true"
        />
        <span>{accountLabel}</span>
      </button>

      <div className="bc-title-logo-wrap real-1to1">
        <SpriteCut cut={IMG011.logo} scale={1.12} />
      </div>

      {/* Authentic horizontal translucent dark band behind 遊戲開始 / 選項 (verified in Android 13 capture) */}
      <div className="bc-title-btn-band" aria-hidden="true" />

      <div className="bc-title-actions real-1to1">
        <button type="button" className="bc-ponos-cta" aria-label="遊戲開始" onClick={onStart}>
          <SpriteCut cut={IMG006.goldBtn} scale={1.66} />
          <span className="bc-ponos-cta-label">
            <SpriteCut cut={IMG011_CHAPTER.gameStartText} scale={1.16} />
          </span>
        </button>

        <button type="button" className="bc-ponos-cta secondary" aria-label="選項" onClick={() => setOptionsOpen(true)}>
          <SpriteCut cut={IMG006.goldBtn} scale={1.66} />
          <span className="bc-ponos-cta-label">
            <SpriteCut cut={IMG011_CHAPTER.optionsText} scale={1.16} />
          </span>
        </button>
      </div>

      <div className="bc-title-copy real-1to1">
        <SpriteCut cut={IMG011_CHAPTER.ponosCopy} scale={1.16} />
      </div>

      {optionsOpen ? (
        <div className="bc-modal-backdrop" onClick={closeOptions}>
          <div className="ponos-native-dialog" onClick={(e) => e.stopPropagation()}>
            <h2>選項</h2>

            <div className="account-options-summary">
              <div className="account-options-summary-text">
                <span className="account-options-label">目前帳號</span>
                <span className="account-options-value">
                  {user ? user.username : '遊客模式'}
                  {user ? (isAdmin ? '（管理員）' : '（一般玩家）') : '（本機存檔）'}
                </span>
                <span className="account-options-meta">
                  雲端同步：{syncStatus === 'synced' ? '已同步' : syncStatus === 'syncing' ? '同步中…' : syncStatus === 'error' ? '同步失敗' : '本機存檔'}
                </span>
              </div>
              <button
                type="button"
                className="bc-gold-btn"
                onClick={() => {
                  closeOptions();
                  setAccountOpen(true);
                }}
              >
                帳號與雲端存檔
              </button>
            </div>

            <p className="ponos-native-desc">
              目前模式：<b>{save.sandboxMode ? '沙盒自由測試模式（全系統解鎖）' : '原版零起步養成模式'}</b>
            </p>

            <div
              style={{
                display: 'grid',
                gap: 8,
                margin: '10px 0 12px',
                padding: '10px 12px',
                borderRadius: 10,
                background: 'rgba(0,0,0,0.28)',
                border: '1px solid rgba(255,255,255,0.16)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <span style={{ fontSize: 13, fontWeight: 800, letterSpacing: 1 }}>音樂與音效</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="bc-gold-btn"
                    style={{ padding: '4px 10px', fontSize: 12 }}
                    onClick={() => soundManager.setBgmMuted(!audioPrefs.bgmMuted)}
                  >
                    BGM：{audioPrefs.bgmMuted ? '關' : '開'}
                  </button>
                  <button
                    type="button"
                    className="bc-gold-btn"
                    style={{ padding: '4px 10px', fontSize: 12 }}
                    onClick={() => soundManager.setSfxMuted(!audioPrefs.sfxMuted)}
                  >
                    音效：{audioPrefs.sfxMuted ? '關' : '開'}
                  </button>
                </div>
              </div>

              <label style={{ display: 'grid', gridTemplateColumns: '46px 1fr 42px', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 12 }}>BGM</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(audioPrefs.bgmVolume * 100)}
                  onChange={(e) => soundManager.setBgmVolume(Number(e.target.value) / 100)}
                  style={{ width: '100%', accentColor: '#e8c469' }}
                />
                <span style={{ fontSize: 12, textAlign: 'right' }}>{Math.round(audioPrefs.bgmVolume * 100)}%</span>
              </label>

              <label style={{ display: 'grid', gridTemplateColumns: '46px 1fr 42px', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 12 }}>音效</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={Math.round(audioPrefs.sfxVolume * 100)}
                  onChange={(e) => soundManager.setSfxVolume(Number(e.target.value) / 100)}
                  style={{ width: '100%', accentColor: '#e8c469' }}
                />
                <span style={{ fontSize: 12, textAlign: 'right' }}>{Math.round(audioPrefs.sfxVolume * 100)}%</span>
              </label>
            </div>
            <div className="ponos-dialog-btns">
              {isAdmin ? (
                <>
                  <button
                    type="button"
                    className="bc-gold-btn primary"
                    onClick={() => updateSave((prev) => ({ ...prev, sandboxMode: !prev.sandboxMode }))}
                  >
                    切換為{save.sandboxMode ? '原版開荒模式' : '沙盒測試模式'}
                  </button>
                  <button
                    type="button"
                    className="bc-gold-btn"
                    onClick={() => {
                      updateSave(() => createSandboxSave());
                      closeOptions();
                    }}
                  >
                    載入沙盒滿配存檔
                  </button>
                  <button
                    type="button"
                    className="bc-gold-btn primary"
                    onClick={() => {
                      closeOptions();
                      onOpenAdmin?.();
                    }}
                  >
                    管理後台（關卡編輯 / 帳號）
                  </button>
                  <button
                    type="button"
                    className="bc-gold-btn"
                    onClick={() => {
                      closeOptions();
                      onOpenDev();
                    }}
                  >
                    開發者數據 / 圖集檢查器
                  </button>
                </>
              ) : (
                <p className="account-admin-note">沙盒測試模式僅限管理員帳號開啟</p>
              )}

              {resetConfirm ? (
                <div className="account-inline-confirm">
                  <span>確定要覆蓋目前存檔，重新開始嗎？</span>
                  <button
                    type="button"
                    className="bc-gold-btn primary"
                    onClick={() => {
                      updateSave(() => createDefaultSave());
                      closeOptions();
                    }}
                  >
                    確定新建
                  </button>
                  <button type="button" className="bc-gold-btn" onClick={() => setResetConfirm(false)}>
                    取消
                  </button>
                </div>
              ) : (
                <button type="button" className="bc-gold-btn" onClick={() => setResetConfirm(true)}>
                  新建零起步開荒存檔（Lv.1 貓咪）
                </button>
              )}

              <button type="button" className="bc-gold-btn" onClick={closeOptions}>
                關閉
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {accountOpen ? (
        <AccountModal
          user={user}
          syncStatus={syncStatus}
          lastSyncedAt={lastSyncedAt}
          onClose={() => setAccountOpen(false)}
          onOpenAdmin={onOpenAdmin}
          {...account}
        />
      ) : null}
    </div>
  );
}

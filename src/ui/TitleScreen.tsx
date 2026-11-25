import { useState } from 'react';
import type { SaveData } from '../game/saveStore';
import { createDefaultSave, createSandboxSave } from '../game/saveStore';
import { SpriteCut } from './ponos/SpriteCut';
import { IMG006, IMG011, IMG011_CHAPTER } from './ponos/cuts';

interface Props {
  save: SaveData;
  updateSave: (updater: (prev: SaveData) => SaveData) => void;
  onStart: () => void;
  onOpenDev: () => void;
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
export function TitleScreen({ save, updateSave, onStart, onOpenDev }: Props) {
  const [optionsOpen, setOptionsOpen] = useState(false);

  return (
    <div className="bc-title-root real-1to1">
      <img src="/assets/ui/img012_tw.png" alt="" className="bc-title-bg" draggable={false} />

      <div className="bc-title-ver-tr">Version 15.7.0</div>

      <div className="bc-title-logo-wrap real-1to1">
        <SpriteCut cut={IMG011.logo} scale={1.12} />
      </div>

      {/* Authentic horizontal translucent dark band behind 遊戲開始 / 選項 (verified in Android 13 capture) */}
      <div className="bc-title-btn-band" aria-hidden="true" />

      <div className="bc-title-actions real-1to1">
        <button type="button" className="bc-ponos-cta" onClick={onStart}>
          <SpriteCut cut={IMG006.goldBtn} scale={1.66} />
          <span className="bc-ponos-cta-label">
            <SpriteCut cut={IMG011_CHAPTER.gameStartText} scale={1.16} />
          </span>
        </button>

        <button type="button" className="bc-ponos-cta secondary" onClick={() => setOptionsOpen(true)}>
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
        <div className="bc-modal-backdrop" onClick={() => setOptionsOpen(false)}>
          <div className="ponos-native-dialog" onClick={(e) => e.stopPropagation()}>
            <h2>選項</h2>
            <p className="ponos-native-desc">
              目前模式：<b>{save.sandboxMode ? '沙盒自由測試模式（全系統解鎖）' : '原版零起步養成模式'}</b>
            </p>
            <div className="ponos-dialog-btns">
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
                  updateSave(() => createDefaultSave());
                  setOptionsOpen(false);
                }}
              >
                新建零起步開荒存檔（Lv.1 貓咪）
              </button>
              <button
                type="button"
                className="bc-gold-btn"
                onClick={() => {
                  updateSave(() => createSandboxSave());
                  setOptionsOpen(false);
                }}
              >
                載入沙盒滿配存檔
              </button>
              <button
                type="button"
                className="bc-gold-btn"
                onClick={() => {
                  setOptionsOpen(false);
                  onOpenDev();
                }}
              >
                開發者數據 / 圖集檢查器
              </button>
              <button type="button" className="bc-gold-btn" onClick={() => setOptionsOpen(false)}>
                關閉
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

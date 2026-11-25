import { useEffect, useRef, useState } from 'react';
import { drawAnimFrame, loadAnimByKey, type LoadedAnimBundle } from '../engine/anim';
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

const MARCH_CATS = ['cat_000_f', 'cat_001_f', 'cat_002_f', 'cat_003_f', 'cat_004_f'];

export function TitleScreen({ save, updateSave, onStart, onOpenDev }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [optionsOpen, setOptionsOpen] = useState(false);
  const [mailboxOpen, setMailboxOpen] = useState(false);

  // Authentic marching cats parade across the bottom of the Title Screen
  useEffect(() => {
    let alive = true;
    const loaded: LoadedAnimBundle[] = [];
    void Promise.all(MARCH_CATS.map((k) => loadAnimByKey(k).catch(() => null))).then((arr) => {
      if (!alive) return;
      for (const item of arr) {
        if (item) loaded.push(item);
      }
    });

    let rafId = 0;
    let frame = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(100, now - last);
      last = now;
      frame += (dt / 1000) * 30;

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          loaded.forEach((item, idx) => {
            const anim = item.bundle.anims['00'] ?? null;
            const dur = anim ? Math.max(1, anim.duration) : 16;
            const x = 1360 - ((frame * 2.5 + idx * 240) % 1560);
            drawAnimFrame(ctx, item, anim, (frame + idx * 5) % (dur + 1), {
              x,
              y: 120,
              scale: 0.62,
              flipX: false,
            });
          });
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      alive = false;
      cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div className="bc-title-root">
      <img src="/assets/ui/img012_tw.png" alt="" className="bc-title-bg" draggable={false} />

      <div className="bc-title-logo-wrap">
        <SpriteCut cut={IMG011.logo} scale={1.06} />
      </div>

      {/* Authentic PONOS 2-Button Stack: 遊戲開始 + 選項 (img011_00_chapter_button cuts 17 & 18) */}
      <div className="bc-title-actions">
        <button type="button" className="bc-ponos-cta" onClick={onStart}>
          <SpriteCut cut={IMG006.goldBtn} scale={1.38} />
          <span className="bc-ponos-cta-label">
            <SpriteCut cut={IMG011_CHAPTER.gameStartText} scale={1.04} />
          </span>
        </button>

        <button type="button" className="bc-ponos-cta secondary" onClick={() => setOptionsOpen(true)}>
          <SpriteCut cut={IMG006.goldBtn} scale={1.38} />
          <span className="bc-ponos-cta-label">
            <SpriteCut cut={IMG011_CHAPTER.optionsText} scale={1.04} />
          </span>
        </button>
      </div>

      {/* Bottom-RIGHT: Official Red Cat Mailbox + © PONOS Corp. (verified against TW App Store screenshot appstore_tw_4.jpg!) */}
      <button
        type="button"
        className="bc-title-mailbox right-corner"
        onClick={() => setMailboxOpen(true)}
        title="貓咪信箱"
      >
        <SpriteCut cut={IMG011_CHAPTER.mailbox} scale={0.96} />
      </button>

      <div className="bc-title-copy right-corner">
        <SpriteCut cut={IMG011_CHAPTER.ponosCopy} scale={1.08} />
      </div>

      <div className="bc-title-ver top-left">Ver 15.7.0 TW</div>

      <canvas ref={canvasRef} width={1280} height={140} className="bc-title-parade" />

      {optionsOpen ? (
        <div className="bc-modal-backdrop" onClick={() => setOptionsOpen(false)}>
          <div className="ponos-dialog-box" onClick={(e) => e.stopPropagation()}>
            <h2>選項</h2>
            <p className="ponos-dialog-desc">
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

      {mailboxOpen ? (
        <div className="bc-modal-backdrop" onClick={() => setMailboxOpen(false)}>
          <div className="ponos-dialog-box" onClick={(e) => e.stopPropagation()}>
            <h2>貓咪信箱</h2>
            <p className="ponos-dialog-desc">
              歡迎來到《貓咪大戰爭》TW 15.7.0 網頁 1:1 復刻版！<br />
              已收錄全部 6,429 關官方關卡、12 座官方高塔、99 套原版寶物組合與完整養成流程。
            </p>
            <div className="ponos-dialog-btns">
              <button type="button" className="bc-gold-btn primary" onClick={() => setMailboxOpen(false)}>
                確認
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

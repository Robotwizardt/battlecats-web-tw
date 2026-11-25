import { useEffect, useMemo, useRef, useState } from 'react';
import { drawAnimFrame, loadAnimByKey, type LoadedAnimBundle } from '../engine/anim';
import { UI_SFX } from '../engine/audio/soundManager';
import { executeGachaRoll, type GachaPullItem } from '../game/gacha';
import type { SaveData } from '../game/saveStore';
import type { GachaPoolDef, Unit } from '../game/types';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { SpriteNumber } from './ponos/SpriteNumber';
import { IMG006, IMG050 } from './ponos/cuts';

interface Props {
  save: SaveData;
  updateSave: (updater: (prev: SaveData) => SaveData) => void;
  initialPool?: GachaPoolDef['id'];
  onBack: () => void;
  onOpenStorage: () => void;
  onPlaySfx: (id: number) => void;
}

const POOL_TAB_CUTS = {
  normal: IMG050.normalGacha,
  rare: IMG050.rareGacha,
  uberfest: IMG050.legendGacha,
  platinum: IMG050.platinumGacha,
};

export function GachaScreen({ save, updateSave, initialPool = 'rare', onBack, onOpenStorage, onPlaySfx }: Props) {
  const unitsReq = useJson<Unit[]>('/data/units.json');
  const poolsReq = useJson<GachaPoolDef[]>('/data/gacha.json');

  const [poolId, setPoolId] = useState<GachaPoolDef['id']>(initialPool);
  useEffect(() => {
    setPoolId(initialPool);
  }, [initialPool]);
  const [spinning, setSpinning] = useState(false);
  const [results, setResults] = useState<GachaPullItem[] | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const normalAnimRef = useRef<LoadedAnimBundle | null>(null);
  const rareAnimRef = useRef<LoadedAnimBundle | null>(null);
  const spinFrameRef = useRef(0);
  const spinningRef = useRef(false);
  const pendingResultsRef = useRef<GachaPullItem[] | null>(null);

  useEffect(() => {
    let alive = true;
    void Promise.all([
      loadAnimByKey('fx_gatya_normal').catch(() => null),
      loadAnimByKey('fx_gatya_rare').catch(() => null),
    ]).then(([n, r]) => {
      if (!alive) return;
      normalAnimRef.current = n;
      rareAnimRef.current = r;
    });
    return () => {
      alive = false;
    };
  }, []);

  const unitByAsset = useMemo(() => {
    const m = new Map<number, Unit>();
    if (unitsReq.data) {
      for (const u of unitsReq.data) m.set(u.assetId, u);
    }
    return m;
  }, [unitsReq.data]);

  const currentPool = useMemo(() => {
    if (!poolsReq.data) return null;
    return poolsReq.data.find((p) => p.id === poolId) ?? poolsReq.data[0] ?? null;
  }, [poolsReq.data, poolId]);

  // Render authentic PONOS gatya_000 / gatya_001 skeletal capsule machine on Canvas 2D
  useEffect(() => {
    let rafId = 0;
    let last = performance.now();

    const loop = (now: number) => {
      const dt = Math.min(100, now - last);
      last = now;

      const loaded = poolId === 'normal' ? normalAnimRef.current : rareAnimRef.current ?? normalAnimRef.current;
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          if (loaded) {
            const anim = loaded.bundle.anims['00'] ?? null;
            const dur = anim ? Math.max(1, anim.duration) : 60;
            if (spinningRef.current) {
              spinFrameRef.current += (dt / 1000) * 30;
              if (spinFrameRef.current >= dur) {
                spinningRef.current = false;
                setSpinning(false);
                if (pendingResultsRef.current) {
                  setResults(pendingResultsRef.current);
                  pendingResultsRef.current = null;
                  onPlaySfx(27);
                }
              }
            }
            const frame = spinningRef.current ? Math.min(dur, spinFrameRef.current) : 0;
            drawAnimFrame(ctx, loaded, anim, frame, {
              x: Math.round(canvas.width * 0.5),
              y: Math.round(canvas.height * 0.56),
              scale: 0.72,
              flipX: false,
            });
          }
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [poolId, onPlaySfx]);

  const doPull = (mode: 'single' | 'multi', useTicket: boolean) => {
    if (!currentPool || spinning) return;
    setErrorMsg('');
    const res = executeGachaRoll(save, currentPool, unitByAsset, mode, useTicket);
    if (!res.ok) {
      onPlaySfx(UI_SFX.error);
      setErrorMsg(res.error ?? '無法轉蛋');
      window.setTimeout(() => setErrorMsg(''), 2000);
      return;
    }
    onPlaySfx(UI_SFX.confirm);
    updateSave(() => res.nextSave);
    setResults(null);
    pendingResultsRef.current = res.items;
    spinFrameRef.current = 0;
    spinningRef.current = true;
    setSpinning(true);
  };

  if (!poolsReq.data || !unitsReq.data || !currentPool) {
    return <div className="bc-screen-center loading">載入貓咪轉蛋機中…</div>;
  }

  return (
    <div className="bc-gacha-root">
      <div className="bc-ponos-topbar">
        <button type="button" className="bc-back-circle" onClick={onBack} title="返回基地">
          <SpriteCut cut={IMG006.backCircle} scale={0.62} />
          <span className="bc-back-arrow">
            <SpriteCut cut={IMG006.backArrow} scale={0.58} />
          </span>
        </button>

        <div className="bc-gacha-tabs">
          {poolsReq.data.map((p) => (
            <button
              key={p.id}
              type="button"
              className={`bc-gacha-tab-btn ${poolId === p.id ? 'active' : ''}`}
              disabled={spinning}
              onClick={() => {
                onPlaySfx(UI_SFX.tap);
                setPoolId(p.id);
                setResults(null);
              }}
            >
              <SpriteCut cut={POOL_TAB_CUTS[p.id]} scale={0.68} />
            </button>
          ))}
        </div>

        <div className="bc-gacha-currencies">
          <span className="cur-pill cf">🥫 {save.catfood}</span>
          <span className="cur-pill nt">🎫 銀 {save.normalTickets}</span>
          <span className="cur-pill rt">🎟 金 {save.rareTickets}</span>
          <span className="cur-pill nt">🔵 藍球 {save.blueOrbStorage.length}</span>
        </div>
      </div>

      <div className="bc-gacha-stage">
        <div className="bc-gacha-banner-info">
          <h1>{currentPool.name}</h1>
          <p>{currentPool.subtitle}</p>
          <div className="bc-gacha-rates">
            {Object.entries(currentPool.rates).map(([r, pct]) => (
              <span key={r} className={`rate-chip rarity-${r}`}>
                {r === 'normal'
                  ? '基本'
                  : r === 'rare'
                    ? '稀有'
                    : r === 'super_rare'
                      ? '激稀有'
                      : r === 'uber_rare'
                        ? '超激稀有'
                        : '傳說稀有'}{' '}
                {pct}%
              </span>
            ))}
          </div>
        </div>

        <div className="bc-gacha-machine-box">
          <canvas ref={canvasRef} width={760} height={380} className="bc-gacha-canvas" />
          {spinning ? (
            <button
              type="button"
              className="bc-skip-btn"
              onClick={() => {
                spinningRef.current = false;
                setSpinning(false);
                if (pendingResultsRef.current) {
                  setResults(pendingResultsRef.current);
                  pendingResultsRef.current = null;
                }
              }}
            >
              SKIP ⏭
            </button>
          ) : null}
        </div>
      </div>

      <div className="bc-gacha-bottombar">
        {currentPool.currency === 'normalTicket' ? (
          <>
            <button
              type="button"
              className="bc-gold-btn primary lg"
              disabled={spinning}
              onClick={() => doPull('single', true)}
            >
              單抽（銀券 ×1）
            </button>
            <button
              type="button"
              className="bc-gold-btn lg"
              disabled={spinning}
              onClick={() => doPull('multi', true)}
            >
              10 連抽（銀券 ×10）
            </button>
          </>
        ) : (
          <>
            {currentPool.ticketType === 'rareTicket' ? (
              <button
                type="button"
                className="bc-gold-btn lg"
                disabled={spinning}
                onClick={() => doPull('single', true)}
              >
                金券單抽（金券 ×1）
              </button>
            ) : null}
            <button
              type="button"
              className="bc-gold-btn primary lg"
              disabled={spinning}
              onClick={() => doPull('single', false)}
            >
              單抽（🥫 {currentPool.singleCost}）
            </button>
            <button
              type="button"
              className="bc-gold-btn super lg"
              disabled={spinning}
              onClick={() => doPull('multi', false)}
            >
              {currentPool.multiCount} 連抽（🥫 {currentPool.multiCost}
              {currentPool.guaranteedUber ? ' · 必中超激' : ''}）
            </button>
          </>
        )}
        <div className="bc-gacha-xp-mini">
          <SpriteCut cut={IMG006.xpIcon} scale={0.7} />
          <SpriteNumber value={String(save.xp)} font="xp" scale={0.54} gap={-2} />
        </div>
      </div>

      {errorMsg ? <div className="toast">{errorMsg}</div> : null}

      {results ? (
        <div className="bc-modal-backdrop" onClick={() => setResults(null)}>
          <div className="bc-gacha-result-modal" onClick={(e) => e.stopPropagation()}>
            <h2>轉蛋結果（共 {results.length} 隻）</h2>
            <div className="bc-gacha-result-grid">
              {results.map((item, idx) => (
                <div key={`${item.assetId}-${idx}`} className={`bc-pull-card rarity-${item.rarity}`}>
                  <span className={`pull-badge ${item.isNew ? 'new' : 'plus'}`}>
                    {item.isNew ? 'NEW!' : `+${item.newPlusLevel}`}
                  </span>
                  <div className="pull-art">
                    {item.blueOrbTechKey ? (
                      <span className="blue-orb-glyph">🔵</span>
                    ) : item.icon ? (
                      <img src={item.icon} alt="" draggable={false} />
                    ) : (
                      <span>#{item.unitId}</span>
                    )}
                  </div>
                  <div className="pull-name">{item.name}</div>
                  <div className="pull-rarity">{item.rarityLabel}</div>
                </div>
              ))}
            </div>
            <div className="bc-result-btns">
              <button type="button" className="bc-gold-btn primary" onClick={onOpenStorage}>
                前往儲藏庫（使用 / 換XP / 換NP）
              </button>
              <button type="button" className="bc-gold-btn" onClick={() => setResults(null)}>
                留在儲藏庫
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

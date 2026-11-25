import { useEffect, useMemo, useRef, useState } from 'react';
import { drawAnimFrame, loadAnimByKey, type LoadedAnimBundle } from '../engine/anim';
import { UI_SFX } from '../engine/audio/soundManager';
import { executeGachaRoll, type GachaPullItem } from '../game/gacha';
import type { SaveData } from '../game/saveStore';
import type { GachaPoolDef, Unit } from '../game/types';
import { useJson } from '../game/useJson';
import { PonosBottomBar, PonosTopBar } from './ponos/PonosChrome';
import { SpriteCut } from './ponos/SpriteCut';
import { GATYA001, IMG006, IMG007_UI, IMG010, IMG050 } from './ponos/cuts';

interface Props {
  save: SaveData;
  updateSave: (updater: (prev: SaveData) => SaveData) => void;
  initialPool?: GachaPoolDef['id'];
  onBack: () => void;
  onOpenStorage: () => void;
  onPlaySfx: (id: number) => void;
}

const POOL_BANNER_IMG: Record<GachaPoolDef['id'], string | null> = {
  normal: null,
  rare: '/assets/ui/gatya_bnr1004.png',
  uberfest: '/assets/ui/gatya_bnr1026.png',
  platinum: '/assets/ui/gatya_bnr1008.png',
};

const POOL_TOP_TITLE = {
  normal: IMG050.normalGacha,
  rare: IMG050.rareGacha,
  uberfest: IMG050.rareGacha,
  platinum: IMG050.platinumGacha,
};

/**
 * 1:1 PONOS Official Gacha Screen verified directly against live Android 13 TW 15.7.0 captures
 * (62_gacha_normal.png & 62b_gacha_rare_clean.png):
 * - Official smooth wood Top & Bottom bars (貓咪轉蛋 / 稀有轉蛋 / 白金轉蛋 + 經驗值 XP + Ticket Pill + 貓罐頭)
 * - Teal-slate spotlight (Normal) & Deep-purple spotlight (Rare/Uberfest/Platinum)
 * - Top-left rounded capsule pool selector tabs + top-right green (i) rates popup
 * - Center skeletal Cat Capsule machine (Normal / spinning) or official wide rounded PONOS gatya_bnr banner (Rare)
 * - Bottom-left 儲藏庫 fridge shortcut + Bottom-right giant yellow 轉蛋1次!! / 連續轉蛋10次!! buttons
 */
export function GachaScreen({ save, updateSave, initialPool = 'rare', onBack, onOpenStorage, onPlaySfx }: Props) {
  const unitsReq = useJson<Unit[]>('/data/units.json');
  const poolsReq = useJson<GachaPoolDef[]>('/data/gacha.json');

  const [poolId, setPoolId] = useState<GachaPoolDef['id']>(initialPool);
  useEffect(() => {
    setPoolId(initialPool);
  }, [initialPool]);
  const [spinning, setSpinning] = useState(false);
  const [results, setResults] = useState<GachaPullItem[] | null>(null);
  const [ratesOpen, setRatesOpen] = useState(false);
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

  const pools = poolsReq.data ?? [];
  const currentPoolIdx = Math.max(
    0,
    pools.findIndex((p) => p.id === poolId),
  );
  const currentPool = pools[currentPoolIdx] ?? null;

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
              y: Math.round(canvas.height * 0.58),
              scale: 0.84,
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

  const stepPool = (delta: number) => {
    if (spinning || pools.length === 0) return;
    onPlaySfx(UI_SFX.tap);
    const next = pools[(currentPoolIdx + delta + pools.length) % pools.length];
    setPoolId(next.id);
    setResults(null);
  };

  if (!poolsReq.data || !unitsReq.data || !currentPool) {
    return <div className="bc-screen-center loading">載入貓咪轉蛋機中…</div>;
  }

  const isNormal = currentPool.currency === 'normalTicket';
  const bannerImg = POOL_BANNER_IMG[currentPool.id];
  const hasRareTicket = currentPool.ticketType === 'rareTicket' && save.rareTickets > 0;
  const storageCount = save.storage.length + save.blueOrbStorage.length;

  return (
    <div className={`ponos-gacha-root real-1to1 ${isNormal ? 'normal-theme' : 'rare-theme'}`}>
      <PonosTopBar titleCut={POOL_TOP_TITLE[currentPool.id]} save={save} />

      <div className="ponos-gacha-stage">
        {/* Top-left Capsule Pool Tabs + Top-right Green (i) Info Button (62_gacha_normal.png / 62b_gacha_rare_clean.png) */}
        <div className="ponos-gacha-top-row">
          <div className="ponos-gacha-capsule-tabs">
            {pools.map((p) => {
              const pImg = POOL_BANNER_IMG[p.id];
              const active = p.id === poolId;
              return (
                <button
                  key={p.id}
                  type="button"
                  disabled={spinning}
                  className={`gacha-capsule-tab ${active ? 'active' : ''} ${p.id === 'normal' ? 'normal-tab' : 'rare-tab'}`}
                  onClick={() => {
                    onPlaySfx(UI_SFX.tap);
                    setPoolId(p.id);
                    setResults(null);
                  }}
                >
                  {pImg ? <img src={pImg} alt="" className="tab-bnr-bg" draggable={false} /> : null}
                  <span className="tab-label">{p.name}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            className="gacha-info-btn"
            onClick={() => setRatesOpen(true)}
            title="查看各稀有度機率與轉蛋說明"
          >
            <SpriteCut cut={IMG007_UI.infoBtn} scale={1.06} />
          </button>
        </div>

        {/* Left / Right Official Yellow Triangle Arrows */}
        <button type="button" className="gacha-side-tri left" onClick={() => stepPool(-1)} title="上一個轉蛋">
          ◀
        </button>
        <button type="button" className="gacha-side-tri right" onClick={() => stepPool(1)} title="下一個轉蛋">
          ▶
        </button>

        {/* Center Hero: Official Giant White Cat Capsule (Normal idle, 62_gacha_normal.png!), Official Wide Banner (Rare idle), or Skeletal Spin Canvas */}
        <div className="ponos-gacha-hero">
          {!spinning && bannerImg ? (
            <div className="ponos-gacha-banner-wrap">
              <div className="ponos-gacha-banner-frame">
                <img src={bannerImg} alt={currentPool.name} draggable={false} />
              </div>
              <div className="ponos-gacha-banner-sub">{currentPool.subtitle}</div>
            </div>
          ) : !spinning ? (
            <div className="ponos-normal-capsule-hero" onClick={() => doPull('single', true)} title="點擊進行貓咪轉蛋">
              <span className="cap-shadow">
                <SpriteCut cut={GATYA001.shadow} scale={1.15} />
              </span>
              <span className="cap-ear left">
                <SpriteCut cut={GATYA001.leftEar} scale={1.15} />
              </span>
              <span className="cap-ear right">
                <SpriteCut cut={GATYA001.rightEar} scale={1.15} />
              </span>
              <span className="cap-body">
                <SpriteCut cut={GATYA001.body} scale={1.15} />
              </span>
              <span className="cap-face">
                <SpriteCut cut={GATYA001.face} scale={1.15} />
              </span>
            </div>
          ) : (
            <div className="ponos-gacha-canvas-wrap">
              <canvas ref={canvasRef} width={760} height={380} className="bc-gacha-canvas" />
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
            </div>
          )}
        </div>

        {/* Bottom-Left Official Fridge Shortcut (儲藏庫) */}
        <button
          type="button"
          className="gacha-fridge-btn"
          onClick={onOpenStorage}
          title="開啟貓咪儲藏庫"
        >
          <SpriteCut cut={IMG010.storageIcon} scale={0.98} />
          <span className="gacha-fridge-lbl">
            <SpriteCut cut={IMG010.storageText} scale={0.96} />
          </span>
          {storageCount > 0 ? <span className="ponos-red-count">{storageCount}</span> : null}
        </button>

        {/* Bottom-Right Official Giant Yellow Pull Buttons (轉蛋1次!! / 連續轉蛋10次!!) */}
        <div className="gacha-pull-buttons">
          {isNormal ? (
            <>
              <button
                type="button"
                className="gacha-real-btn"
                disabled={spinning}
                onClick={() => doPull('single', true)}
              >
                <span className="gacha-btn-head">轉蛋1次!!</span>
                <span className="gacha-btn-cost">
                  <span className="ticket-chip silver">TICKET</span>
                  <span className="cost-num">1</span>
                </span>
              </button>

              <button
                type="button"
                className="gacha-real-btn"
                disabled={spinning}
                onClick={() => doPull('multi', true)}
              >
                <span className="gacha-btn-head">
                  <em className="red-em">連續</em>轉蛋10次!!
                </span>
                <span className="gacha-btn-cost">
                  <span className="ticket-chip silver">TICKET</span>
                  <span className="cost-num">10</span>
                </span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="gacha-real-btn"
                disabled={spinning}
                onClick={() => doPull('single', hasRareTicket)}
              >
                <span className="gacha-btn-head">轉蛋1次!!</span>
                <span className="gacha-btn-cost">
                  {hasRareTicket ? (
                    <>
                      <span className="ticket-chip gold">TICKET</span>
                      <span className="cost-num">1</span>
                    </>
                  ) : (
                    <>
                      <SpriteCut cut={IMG006.catfoodCan} scale={0.78} />
                      <span className="cost-num">{currentPool.singleCost}</span>
                    </>
                  )}
                </span>
              </button>

              <button
                type="button"
                className="gacha-real-btn"
                disabled={spinning}
                onClick={() => doPull('multi', false)}
              >
                <span className="gacha-btn-head">
                  <em className="red-em">連續</em>轉蛋{currentPool.multiCount}次!!
                </span>
                <span className="gacha-btn-cost">
                  <SpriteCut cut={IMG006.catfoodCan} scale={0.78} />
                  <span className="cost-num">{currentPool.multiCost}</span>
                </span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Bottom Smooth Wood Bar: Back Arrow (left) + Ticket Counter Pill (right-center) + 貓罐頭 (right) */}
      <PonosBottomBar
        save={save}
        onBack={onBack}
        backTitle="返回貓咪基地"
        rightSlot={
          <div className="gacha-bottom-ticket-pill" title={isNormal ? '持有貓咪轉蛋券' : '持有稀有轉蛋券'}>
            <span className={`ticket-chip ${isNormal ? 'silver' : 'gold'}`}>TICKET</span>
            <span className="ticket-pill-num">{isNormal ? save.normalTickets : save.rareTickets}</span>
          </div>
        }
      />

      {errorMsg ? <div className="bc-toast">{errorMsg}</div> : null}

      {/* Official PONOS Native Rates / Info Dialog */}
      {ratesOpen ? (
        <div className="bc-modal-backdrop" onClick={() => setRatesOpen(false)}>
          <div className="ponos-native-dialog" onClick={(e) => e.stopPropagation()}>
            <h2>{currentPool.name} — 出現機率</h2>
            <p className="ponos-native-desc">{currentPool.subtitle}</p>
            <div className="bc-gacha-rates" style={{ justifyContent: 'center' }}>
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
            <div className="ponos-dialog-btns">
              <button type="button" className="bc-gold-btn primary" onClick={() => setRatesOpen(false)}>
                OK
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {results ? (
        <div className="bc-modal-backdrop" onClick={() => setResults(null)}>
          <div className="ponos-native-dialog bc-gacha-result-modal" onClick={(e) => e.stopPropagation()}>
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
            <div className="ponos-dialog-btns">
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

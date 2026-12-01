import { useEffect, useMemo, useRef, useState } from 'react';
import { drawAnimFrame, loadAnimByKey, type LoadedAnimBundle } from '../engine/anim';
import { UI_SFX } from '../engine/audio/soundManager';
import { executeGachaRoll, type GachaPullItem } from '../game/gacha';
import type { SaveData } from '../game/saveStore';
import type { GachaPoolDef, Unit } from '../game/types';
import { useJson } from '../game/useJson';
import { PonosBottomBar, PonosTopBar } from './ponos/PonosChrome';
import { SpriteCut } from './ponos/SpriteCut';
import { UnitIcon } from './ponos/UnitIcon';
import { GATYA001, IMG006, IMG007_UI, IMG010, IMG050, type CutRect } from './ponos/cuts';

interface Props {
  save: SaveData;
  updateSave: (updater: (prev: SaveData) => SaveData) => void;
  initialPool?: GachaPoolDef['id'];
  onBack: () => void;
  onOpenStorage: () => void;
  onPlaySfx: (id: number) => void;
}

/** Official PONOS TW 15.7.0 gacha title plates (img050.imgcut): 貓咪轉蛋 / 白金轉蛋 / 稀有轉蛋. */
function getPoolTopTitle(pool: GachaPoolDef): CutRect {
  if (pool.id === 'normal') return IMG050.normalGacha;
  if (pool.id === 'platinum') return IMG050.platinumGacha;
  return IMG050.rareGacha;
}

const RARITY_ORDER: { key: string; label: string }[] = [
  { key: 'normal', label: '基本' },
  { key: 'special', label: 'EX' },
  { key: 'rare', label: '稀有' },
  { key: 'super_rare', label: '激稀有' },
  { key: 'uber_rare', label: '超激稀有' },
  { key: 'legend_rare', label: '傳說稀有' },
];

/**
 * 1:1 PONOS Official Gacha Screen verified directly against live Android 13 TW 15.7.0 captures
 * (62_gacha_normal.png & 62b_gacha_rare_clean.png):
 * - Official smooth wood Top & Bottom bars (貓咪轉蛋 / 稀有轉蛋 / 白金轉蛋 + 經驗值 XP + Ticket Pill + 貓罐頭)
 * - Teal-slate spotlight (Normal) & Deep-purple spotlight (Rare/Uberfest/Platinum)
 * - Top-left rounded capsule pool selector (all 15 official TW banners, horizontally scrollable) + top-right (i) rates popup
 * - Center skeletal Cat Capsule machine (Normal / spinning) or official wide rounded PONOS gatya_bnr banner (other 14)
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
  const tabsWrapRef = useRef<HTMLDivElement | null>(null);
  const tabRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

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

  const pools = useMemo(() => {
    return (poolsReq.data ?? []).map((p) =>
      p.id === 'platinum' && p.currency !== 'platinumTicket'
        ? {
            ...p,
            currency: 'platinumTicket' as const,
            ticketType: 'platinumTicket' as const,
            singleCost: 1,
            multiCost: 1,
          }
        : p,
    );
  }, [poolsReq.data]);
  const currentPoolIdx = Math.max(
    0,
    pools.findIndex((p) => p.id === poolId),
  );
  const currentPool = pools[currentPoolIdx] ?? null;

  // Keep the active banner pill centered inside the horizontally scrolling strip
  useEffect(() => {
    const wrap = tabsWrapRef.current;
    const el = tabRefs.current.get(poolId);
    if (!wrap || !el) return;
    const target = el.offsetLeft - wrap.clientWidth / 2 + el.clientWidth / 2;
    wrap.scrollTo({ left: Math.max(0, target), behavior: 'smooth' });
  }, [poolId, pools.length]);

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
    if (
      currentPool.currency === 'platinumTicket' &&
      !save.sandboxMode &&
      (save.platinumTickets ?? 0) < 1
    ) {
      onPlaySfx(UI_SFX.error);
      setErrorMsg('白金轉蛋券不足（通關世界3／未來3／宇宙1或達成 UR 10,000 任務可獲得）');
      window.setTimeout(() => setErrorMsg(''), 3000);
      return;
    }
    const res = executeGachaRoll(save, currentPool, unitByAsset, mode, useTicket);
    if (!res.ok) {
      onPlaySfx(UI_SFX.error);
      setErrorMsg(
        currentPool.currency === 'platinumTicket'
          ? '白金轉蛋券不足（通關世界3／未來3／宇宙1或達成 UR 10,000 任務可獲得）'
          : (res.error ?? '無法轉蛋'),
      );
      window.setTimeout(() => setErrorMsg(''), currentPool.currency === 'platinumTicket' ? 3000 : 2000);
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
  const isPlatinum = currentPool.currency === 'platinumTicket';
  const platinumCount = save.platinumTickets ?? 0;
  const bannerImg = currentPool.banner ?? null;
  const hasRareTicket = currentPool.ticketType === 'rareTicket' && save.rareTickets > 0;
  const storageCount = save.storage.length + save.blueOrbStorage.length;

  const featuredUnits = (currentPool.featuredAssetIds ?? [])
    .map((assetId) => unitByAsset.get(assetId))
    .filter((u): u is Unit => Boolean(u));

  const legendRate = currentPool.rates.legend_rare ?? 0;

  return (
    <div className={`ponos-gacha-root real-1to1 ${isNormal ? 'normal-theme' : 'rare-theme'}`}>
      <style>{GACHA_CSS}</style>

      <PonosTopBar titleCut={getPoolTopTitle(currentPool)} save={save} />

      <div className="ponos-gacha-stage">
        {/* Top-left Capsule Pool Tabs (all 15 TW banners) + Top-right Green (i) Info Button */}
        <div className="ponos-gacha-top-row">
          <div className="ponos-gacha-capsule-tabs gacha-pool-strip" ref={tabsWrapRef}>
            {pools.map((p) => {
              const pImg = p.banner ?? null;
              const active = p.id === poolId;
              return (
                <button
                  key={p.id}
                  ref={(el) => {
                    if (el) tabRefs.current.set(p.id, el);
                    else tabRefs.current.delete(p.id);
                  }}
                  type="button"
                  disabled={spinning}
                  className={`gacha-capsule-tab ${active ? 'active' : ''} ${p.id === 'normal' ? 'normal-tab' : 'rare-tab'}`}
                  onClick={() => {
                    onPlaySfx(UI_SFX.tap);
                    setPoolId(p.id);
                    setResults(null);
                  }}
                  title={p.name}
                >
                  {pImg ? <img src={pImg} alt="" className="tab-bnr-bg" draggable={false} /> : null}
                  <span className="tab-label">{p.name}</span>
                </button>
              );
            })}
          </div>

          <span className="gacha-pool-counter" title="左右切換或橫向捲動可查看全部轉蛋卡池">
            {Math.max(1, pools.findIndex((p) => p.id === poolId) + 1)} / {pools.length}
          </span>
          <button
            type="button"
            className="gacha-info-btn"
            onClick={() => setRatesOpen(true)}
            title="查看各稀有度機率與精選角色"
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

        {/* Center Hero: Official Giant White Cat Capsule (Normal idle), Official Wide Banner (other pools), or Spin Canvas */}
        <div className="ponos-gacha-hero">
          {!spinning && bannerImg ? (
            <div className="ponos-gacha-banner-wrap">
              <div className="ponos-gacha-banner-frame">
                <img src={bannerImg} alt={currentPool.name} draggable={false} />
              </div>
              <div className="ponos-gacha-banner-sub">
                <span className="sub-title-text">{currentPool.subtitle}</span>
                {currentPool.guaranteedUber && !isPlatinum ? <span className="gacha-sub-badge gold">11連必中超激</span> : null}
                {currentPool.isFestival && currentPool.rates.uber_rare ? (
                  <span className="gacha-sub-badge purple">超激機率 {currentPool.rates.uber_rare}%</span>
                ) : null}
                {legendRate > 0 ? <span className="gacha-sub-badge red">含傳說稀有 {legendRate}%</span> : null}
              </div>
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
                跳過 SKIP
              </button>
            </div>
          )}
        </div>

        {/* Bottom-Left Official Fridge Shortcut (儲藏庫) */}
        <button type="button" className="gacha-fridge-btn" onClick={onOpenStorage} title="開啟貓咪儲藏庫">
          <SpriteCut cut={IMG010.storageIcon} scale={0.98} />
          <span className="gacha-fridge-lbl">
            <SpriteCut cut={IMG010.storageText} scale={0.96} />
          </span>
          {storageCount > 0 ? <span className="ponos-red-count">{storageCount}</span> : null}
        </button>

        {isPlatinum && !save.sandboxMode && platinumCount < 1 ? (
          <div
            style={{
              position: 'absolute',
              right: 18,
              bottom: 112,
              maxWidth: 430,
              textAlign: 'right',
              padding: '8px 14px',
              borderRadius: 10,
              background: 'rgba(58, 35, 12, 0.88)',
              border: '2px solid #d99a2b',
              color: '#ffe9b0',
              fontSize: 13,
              fontWeight: 800,
              lineHeight: 1.45,
              pointerEvents: 'none',
            }}
          >
            白金轉蛋券不足（通關世界3／未來3／宇宙1或達成 UR 10,000 任務可獲得）
          </div>
        ) : null}

        {/* Bottom-Right Official Giant Yellow Pull Buttons (轉蛋1次!! / 連續轉蛋10次!!) */}
        <div className="gacha-pull-buttons">
          {isPlatinum ? (
            <button
              type="button"
              className="gacha-real-btn"
              disabled={spinning || (!save.sandboxMode && platinumCount < 1)}
              onClick={() => doPull('single', true)}
              title={`白金轉蛋券：${platinumCount} 張`}
              style={{ filter: platinumCount > 0 || save.sandboxMode ? 'saturate(1.12)' : 'grayscale(0.35)' }}
            >
              <span className="gacha-btn-head">白金轉蛋 1 次!!</span>
              <span className="gacha-btn-cost">
                <span
                  className="ticket-chip"
                  style={{
                    background: 'linear-gradient(180deg, #f4fbff 0%, #a9d8f2 45%, #5b8fb2 100%)',
                    color: '#15364d',
                    borderColor: '#2c5b7a',
                  }}
                >
                  PLATINUM
                </span>
                <span className="cost-num">1</span>
              </span>
            </button>
          ) : isNormal ? (
            <>
              <button type="button" className="gacha-real-btn" disabled={spinning} onClick={() => doPull('single', true)}>
                <span className="gacha-btn-head">轉蛋1次!!</span>
                <span className="gacha-btn-cost">
                  <span className="ticket-chip silver">TICKET</span>
                  <span className="cost-num">1</span>
                </span>
              </button>

              <button type="button" className="gacha-real-btn" disabled={spinning} onClick={() => doPull('multi', true)}>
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

              <button type="button" className="gacha-real-btn" disabled={spinning} onClick={() => doPull('multi', false)}>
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
          <div className="gacha-bottom-ticket-pill" title={isPlatinum ? '持有白金轉蛋券' : isNormal ? '持有貓咪轉蛋券' : '持有稀有轉蛋券'}>
            {isPlatinum ? (
              <>
                <span
                  className="ticket-chip"
                  style={{
                    background: 'linear-gradient(180deg, #f4fbff 0%, #a9d8f2 45%, #5b8fb2 100%)',
                    color: '#15364d',
                    borderColor: '#2c5b7a',
                  }}
                >
                  白金券
                </span>
                <span className="ticket-pill-num">{platinumCount}</span>
              </>
            ) : (
              <>
                <span className={`ticket-chip ${isNormal ? 'silver' : 'gold'}`}>TICKET</span>
                <span className="ticket-pill-num">{isNormal ? save.normalTickets : save.rareTickets}</span>
              </>
            )}
          </div>
        }
      />

      {errorMsg ? <div className="bc-toast">{errorMsg}</div> : null}

      {/* Official PONOS Native Rates / Featured-Unit Info Dialog */}
      {ratesOpen ? (
        <div className="bc-modal-backdrop" onClick={() => setRatesOpen(false)}>
          <div className="ponos-native-dialog gacha-rates-dialog" onClick={(e) => e.stopPropagation()}>
            <h2>{currentPool.name} — 出現機率</h2>
            <p className="ponos-native-desc">{currentPool.subtitle}</p>

            <div className="bc-gacha-rates" style={{ justifyContent: 'center' }}>
              {RARITY_ORDER.filter((r) => currentPool.rates[r.key] !== undefined).map((r) => (
                <span key={r.key} className={`rate-chip rarity-${r.key}`}>
                  {r.label} {currentPool.rates[r.key]}%
                </span>
              ))}
            </div>

            {featuredUnits.length > 0 ? (
              <>
                <div className="gacha-featured-head">
                  精選超激 / 傳說稀有角色 <span>（{featuredUnits.length}）</span>
                </div>
                <div className="gacha-featured-grid">
                  {featuredUnits.map((u) => (
                    <div
                      key={u.id}
                      className={`gacha-featured-card rarity-${u.rarity}`}
                      title={u.forms?.[0]?.description ?? u.name}
                    >
                      <div className="gacha-featured-art">
                        {u.icon ? <UnitIcon src={u.icon} alt={u.name} width={76} height={59} /> : <span>#{u.assetId}</span>}
                      </div>
                      <div className="gacha-featured-name">{u.name}</div>
                      <div className="gacha-featured-rarity">{u.rarityLabel}</div>
                    </div>
                  ))}
                </div>
              </>
            ) : null}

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
                  <span
                    className={`pull-badge ${
                      item.blueOrbTechKey ? 'orb' : item.isNew ? 'new' : item.sentToStorage ? 'storage' : 'plus'
                    }`}
                  >
                    {item.blueOrbTechKey
                      ? '藍球'
                      : item.isNew
                        ? 'NEW!'
                        : item.sentToStorage
                          ? '儲藏庫'
                          : `+${item.newPlusLevel}`}
                  </span>
                  <div className="pull-art">
                    {item.blueOrbTechKey ? (
                      <span className="blue-orb-glyph">藍球</span>
                    ) : item.icon ? (
                      <UnitIcon src={item.icon} alt={item.name} width={76} height={59} />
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

/** Scoped compact-pill + featured-grid styling for the 15 official TW banners (no global CSS edits). */
const GACHA_CSS = `
.ponos-gacha-root .ponos-gacha-capsule-tabs {
  flex: 1 1 auto;
  min-width: 0;
  max-width: 1000px;
  flex-wrap: nowrap;
  overflow-x: auto;
  overflow-y: hidden;
  gap: 7px;
  padding: 4px 6px 7px;
  scroll-behavior: smooth;
  scrollbar-width: thin;
  scrollbar-color: rgba(255, 227, 71, 0.6) rgba(0, 0, 0, 0.25);
}
.ponos-gacha-root .ponos-gacha-capsule-tabs::-webkit-scrollbar { height: 6px; }
.ponos-gacha-root .ponos-gacha-capsule-tabs::-webkit-scrollbar-track {
  background: rgba(0, 0, 0, 0.25); border-radius: 999px;
}
.ponos-gacha-root .ponos-gacha-capsule-tabs::-webkit-scrollbar-thumb {
  background: rgba(255, 227, 71, 0.6); border-radius: 999px;
}
.ponos-gacha-root .gacha-capsule-tab {
  flex: 0 0 auto;
  min-width: 154px;
  height: 44px;
  padding: 0 12px;
  border-width: 3px;
  border-radius: 24px;
  background: #241a10;
  overflow: hidden;
}
.ponos-gacha-root .gacha-capsule-tab .tab-bnr-bg { opacity: 0.34; filter: saturate(0.9); }
.ponos-gacha-root .gacha-capsule-tab {
  color: #f8efd8;
  border-color: rgba(255, 224, 140, 0.45);
}
.ponos-gacha-root .gacha-capsule-tab:hover {
  border-color: rgba(255, 227, 71, 0.85);
}
.ponos-gacha-root .gacha-capsule-tab .tab-label {
  position: relative;
  color: #fff4d6;
  font-size: 15px;
  font-weight: 900;
  -webkit-text-stroke: 2.4px #000000;
  paint-order: stroke fill;
  text-shadow: 0 1px 2px rgba(0, 0, 0, 0.85);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 138px;
}
.ponos-gacha-root .gacha-capsule-tab.active .tab-label {
  color: #fffbe6;
  font-size: 16px;
}
.ponos-gacha-root .gacha-pool-counter {
  flex: 0 0 auto;
  padding: 4px 10px;
  border-radius: 999px;
  border: 2px solid rgba(255, 227, 71, 0.65);
  background: rgba(18, 10, 26, 0.84);
  color: #fde68a;
  font-size: 13px;
  font-weight: 900;
  white-space: nowrap;
}

.ponos-gacha-root .ponos-gacha-banner-sub {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  justify-content: center;
  gap: 8px;
}
.ponos-gacha-root .gacha-sub-badge {
  padding: 2px 10px;
  border-radius: 999px;
  border: 2px solid #000000;
  font-size: 13px;
  font-weight: 900;
  color: #ffffff;
  -webkit-text-stroke: 0;
  text-shadow: none;
}
.ponos-gacha-root .gacha-sub-badge.gold { background: linear-gradient(180deg, #ffd75e, #d99400); color: #301c00; }
.ponos-gacha-root .gacha-sub-badge.purple { background: linear-gradient(180deg, #c084fc, #7e22ce); }
.ponos-gacha-root .gacha-sub-badge.red { background: linear-gradient(180deg, #fb7185, #be123c); }

.ponos-gacha-root .blue-orb-glyph {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 15px;
  font-weight: 900;
  color: #ffffff;
  padding: 4px 10px;
  border-radius: 999px;
  border: 2px solid #0ea5e9;
  background: radial-gradient(circle at 40% 30%, #7dd3fc, #0369a1);
}

.ponos-gacha-root .gacha-rates-dialog { width: 780px; }
.ponos-gacha-root .bc-toast {
  position: absolute; left: 50%; top: 74px; transform: translateX(-50%);
  z-index: 60; padding: 8px 20px; border-radius: 14px;
  background: linear-gradient(180deg, #ffe347 0%, #e8a400 100%);
  border: 3px solid #2b1608; color: #2b1608;
  font-size: 14px; font-weight: 900; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.32);
  pointer-events: none; white-space: nowrap;
}
.ponos-gacha-root .gacha-featured-head {
  margin: 12px 0 8px;
  font-size: 16px;
  font-weight: 900;
  color: #ffe347;
  text-align: center;
  text-shadow: 0 2px 0 #000000;
}
.ponos-gacha-root .gacha-featured-head span { color: #f8f5ec; font-size: 13px; }
.ponos-gacha-root .gacha-featured-grid {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: 8px;
  max-height: 260px;
  overflow-y: auto;
  padding: 10px;
  border-radius: 12px;
  background: rgba(255, 255, 255, 0.08);
  border: 2px solid rgba(255, 255, 255, 0.22);
}
.ponos-gacha-root .gacha-featured-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 6px 4px;
  border-radius: 10px;
  background: #fffdf4;
  border: 2px solid #2b1608;
  color: #2b1608;
}
.ponos-gacha-root .gacha-featured-card.rarity-uber_rare { border-color: #d97706; box-shadow: inset 0 0 0 2px #fde047; }
.ponos-gacha-root .gacha-featured-card.rarity-legend_rare { border-color: #e11d48; box-shadow: inset 0 0 0 2px #fda4af; }
.ponos-gacha-root .gacha-featured-art {
  width: 72px;
  height: 72px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 8px;
  background: #fff6dd;
  overflow: hidden;
}
.ponos-gacha-root .gacha-featured-art img { width: 68px; height: 68px; object-fit: contain; }
.ponos-gacha-root .gacha-featured-name {
  font-size: 11px;
  font-weight: 900;
  text-align: center;
  line-height: 1.2;
}
.ponos-gacha-root .gacha-featured-rarity { font-size: 10px; font-weight: 800; color: #7c2d12; }
`;

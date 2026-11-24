import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadAnimBundle, type AnimCatalogEntry, type LoadedAnimBundle } from '../engine/anim';
import { SoundManager } from '../engine/audio/soundManager';
import {
  BattleEngine,
  renderBattleCanvas,
  type BattleCamera,
  type BattleRenderAssets,
  type BattleSnapshot,
  type BgGradient,
  type EoCChapterData,
  type LineupSlotState,
} from '../engine/battle';
import type { Enemy, Unit } from '../game/types';
import { useJson } from '../game/useJson';

const STEP_MS = 1000 / 30;
const CANVAS_W = 1232;
const CANVAS_H = 420;

function loadImageOptional(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function BattleView() {
  const unitsReq = useJson<Unit[]>('/data/units.json');
  const enemiesReq = useJson<Enemy[]>('/data/enemies.json');
  const chaptersReq = useJson<EoCChapterData[]>('/data/stages_eoc.json');
  const bgsReq = useJson<BgGradient[]>('/data/bgs.json');
  const animsReq = useJson<AnimCatalogEntry[]>('/data/anims.json');

  const [chapterIdx, setChapterIdx] = useState(0);
  const [stageIdx, setStageIdx] = useState(0);
  const [catLevel, setCatLevel] = useState(5);
  const [formIndex, setFormIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [speedMult, setSpeedMult] = useState<1 | 2 | 3>(1);
  const [runToken, setRunToken] = useState(0);

  const [snapshot, setSnapshot] = useState<BattleSnapshot | null>(null);
  const [slots, setSlots] = useState<LineupSlotState[]>([]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<BattleEngine | null>(null);
  const soundRef = useRef<SoundManager | null>(null);
  const lastBossBgmRef = useRef(false);

  if (!soundRef.current) {
    soundRef.current = new SoundManager();
  }

  const assetsRef = useRef<BattleRenderAssets>({
    bgGradient: null,
    bgImage: null,
    enemyCastle: null,
    catCastle: null,
    anims: new Map(),
  });
  const cameraRef = useRef<BattleCamera>({ offsetX: 500, scale: 0.54 });
  const dragRef = useRef<{ active: boolean; startX: number; startOffset: number }>({
    active: false,
    startX: 0,
    startOffset: 0,
  });

  useEffect(() => {
    soundRef.current?.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    const snd = soundRef.current;
    return () => {
      snd?.stopBgm();
    };
  }, []);

  const enemiesMap = useMemo(() => {
    const m = new Map<number, Enemy>();
    if (enemiesReq.data) {
      for (const e of enemiesReq.data) m.set(e.id, e);
    }
    return m;
  }, [enemiesReq.data]);

  const animCatalogMap = useMemo(() => {
    const m = new Map<string, AnimCatalogEntry>();
    if (animsReq.data) {
      for (const a of animsReq.data) m.set(a.key, a);
    }
    return m;
  }, [animsReq.data]);

  const lineupUnits = useMemo(() => {
    if (!unitsReq.data) return [];
    return unitsReq.data.filter((u) => u.assetId >= 0 && u.assetId <= 9).sort((a, b) => a.assetId - b.assetId);
  }, [unitsReq.data]);

  const currentChapter = chaptersReq.data?.[chapterIdx] ?? null;
  const currentStage = currentChapter?.stages[stageIdx] ?? null;

  const syncHud = useCallback((eng: BattleEngine) => {
    const snap = eng.getSnapshot();
    setSnapshot(snap);
    setSlots(eng.slots.map((s) => ({ ...s })));
    if (snap.bossBgmActive && !lastBossBgmRef.current && eng.stage.bossBgmId >= 0) {
      lastBossBgmRef.current = true;
      soundRef.current?.playBgm(eng.stage.bossBgmId);
    }
  }, []);

  // Initialize battle engine & load assets
  useEffect(() => {
    if (!currentChapter || !currentStage || lineupUnits.length === 0 || enemiesMap.size === 0) return;

    let alive = true;
    const animDurations = new Map<string, number>();

    const lineupCfg = lineupUnits.map((unit) => ({
      unit,
      formIndex: Math.min(formIndex, unit.forms.length - 1),
      level: catLevel,
    }));

    const engine = new BattleEngine({
      stage: currentStage,
      lineup: lineupCfg,
      enemies: enemiesMap,
      animDurations,
      seed: 157000 + currentChapter.chapter * 1000 + currentStage.id * 31 + runToken,
      chapterCostMult: currentChapter.costMult,
      chapterEnemyMult: currentChapter.enemyMult,
      catBaseHp: 1000 + catLevel * 200,
      onEvent: (ev) => soundRef.current?.playEvent(ev),
    });
    engineRef.current = engine;
    lastBossBgmRef.current = false;
    setPaused(false);
    syncHud(engine);

    soundRef.current?.playBgm(currentStage.bgmId || 3);

    const visibleWorld = CANVAS_W / cameraRef.current.scale;
    const maxOffset = Math.max(0, engine.stageWidth - visibleWorld);
    cameraRef.current.offsetX = Math.max(0, Math.min(maxOffset, engine.catBaseX - visibleWorld + 220));

    const bgGrad = bgsReq.data?.find((b) => b.id === currentStage.bgId) ?? bgsReq.data?.[0] ?? null;
    assetsRef.current.bgGradient = bgGrad;

    const bgUrl = `/assets/ui/bg${String(currentStage.bgId).padStart(3, '0')}.png`;
    const enemyCastleUrl = `/assets/ui/ec${String(currentStage.castleId).padStart(3, '0')}_tw.png`;
    const catCastleUrl = `/assets/ui/rc000.png`;

    void Promise.all([
      loadImageOptional(bgUrl),
      loadImageOptional(enemyCastleUrl).then((img) => img ?? loadImageOptional('/assets/ui/ec000_tw.png')),
      loadImageOptional(catCastleUrl),
    ]).then(([bgImg, ecImg, rcImg]) => {
      if (!alive) return;
      assetsRef.current.bgImage = bgImg;
      assetsRef.current.enemyCastle = ecImg;
      assetsRef.current.catCastle = rcImg;
    });

    const keys = new Set<string>();
    for (const s of engine.slots) keys.add(s.animKey);
    for (const w of currentStage.waves) {
      keys.add(`enemy_${String(w.enemyId).padStart(3, '0')}_e`);
    }

    const animPromises: Promise<void>[] = [];
    for (const key of keys) {
      const entry = animCatalogMap.get(key);
      if (!entry) continue;
      if (assetsRef.current.anims.has(key)) {
        const cached = assetsRef.current.anims.get(key)!;
        const atkDur = cached.bundle.anims['02']?.duration;
        if (atkDur) engine.animDurations.set(key, atkDur);
        continue;
      }
      animPromises.push(
        loadAnimBundle(entry.bundleUrl)
          .then((loaded: LoadedAnimBundle) => {
            if (!alive) return;
            assetsRef.current.anims.set(key, loaded);
            const atkDur = loaded.bundle.anims['02']?.duration;
            if (atkDur) engine.animDurations.set(key, atkDur);
          })
          .catch(() => {}),
      );
    }
    void Promise.all(animPromises);

    return () => {
      alive = false;
    };
  }, [
    currentChapter,
    currentStage,
    lineupUnits,
    enemiesMap,
    bgsReq.data,
    animCatalogMap,
    catLevel,
    formIndex,
    runToken,
    syncHud,
  ]);

  // Fixed-timestep 30Hz loop + Canvas render
  useEffect(() => {
    let rafId = 0;
    let lastTime = performance.now();
    let acc = 0;
    let hudTick = 0;

    const loop = (now: number) => {
      const dt = Math.min(100, now - lastTime);
      lastTime = now;

      const engine = engineRef.current;
      if (engine) {
        if (!paused) {
          acc += dt * speedMult;
          let steps = 0;
          while (acc >= STEP_MS && steps < 6) {
            engine.step();
            acc -= STEP_MS;
            steps++;
          }
          if (steps > 0) {
            hudTick += steps;
            if (hudTick >= 2 || engine.outcome !== 'playing') {
              hudTick = 0;
              syncHud(engine);
            }
          }
        }

        const canvas = canvasRef.current;
        if (canvas) {
          const ctx = canvas.getContext('2d');
          if (ctx) {
            renderBattleCanvas(ctx, engine, assetsRef.current, cameraRef.current);
          }
        }
      }

      rafId = requestAnimationFrame(loop);
    };

    rafId = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(rafId);
  }, [paused, speedMult, syncHud]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      soundRef.current?.unlockFromGesture();
      const engine = engineRef.current;
      if (!engine) return;

      if (e.key >= '1' && e.key <= '9') {
        if (engine.spawnSlot(Number(e.key) - 1)) syncHud(engine);
      } else if (e.key === '0') {
        if (engine.spawnSlot(9)) syncHud(engine);
      } else if (e.key === 'q' || e.key === 'Q') {
        if (engine.upgradeWallet()) syncHud(engine);
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (engine.fireCannon()) syncHud(engine);
      } else if (e.key === 'p' || e.key === 'P') {
        setPaused((v) => !v);
      } else if (e.key === 'r' || e.key === 'R') {
        setRunToken((n) => n + 1);
      } else if (e.key === 'm' || e.key === 'M') {
        setMuted((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [syncHud]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    soundRef.current?.unlockFromGesture();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startX: e.clientX,
      startOffset: cameraRef.current.offsetX,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active || !engineRef.current) return;
    const dx = e.clientX - dragRef.current.startX;
    const cam = cameraRef.current;
    const visibleWorld = CANVAS_W / cam.scale;
    const maxOffset = Math.max(0, engineRef.current.stageWidth - visibleWorld);
    cam.offsetX = Math.max(0, Math.min(maxOffset, dragRef.current.startOffset - dx / cam.scale));
  };

  const handlePointerUp = () => {
    dragRef.current.active = false;
  };

  if (unitsReq.error || enemiesReq.error || chaptersReq.error) {
    return (
      <div className="view">
        <div className="error-box">
          <b>战斗数据加载失败</b>
          <p>{unitsReq.error ?? enemiesReq.error ?? chaptersReq.error}</p>
          <code>npm run data:build</code>
        </div>
      </div>
    );
  }

  if (!unitsReq.data || !enemiesReq.data || !chaptersReq.data || !currentChapter || !snapshot) {
    return <div className="view loading">正在初始化世界篇战斗引擎…</div>;
  }

  const engine = engineRef.current;
  const cannonPct = Math.min(100, Math.round((snapshot.cannonCharge / snapshot.cannonMaxCharge) * 100));
  const cannonReady = snapshot.cannonCharge >= snapshot.cannonMaxCharge && !snapshot.cannonBeam.active;
  const walletCanUpgrade =
    snapshot.walletUpgradeCost !== null && snapshot.money >= snapshot.walletUpgradeCost && snapshot.outcome === 'playing';
  const elapsedSec = (snapshot.frame / 30).toFixed(1);

  return (
    <div className="view battle-view" onPointerDown={() => soundRef.current?.unlockFromGesture()}>
      <div className="battle-topbar">
        <select
          value={chapterIdx}
          onChange={(e) => setChapterIdx(Number(e.target.value))}
          aria-label="选择章节"
          className="battle-select small"
        >
          {chaptersReq.data.map((ch, idx) => (
            <option key={ch.chapter} value={idx}>
              世界{ch.chapter}章
            </option>
          ))}
        </select>

        <select
          value={stageIdx}
          onChange={(e) => setStageIdx(Number(e.target.value))}
          aria-label="选择关卡"
          className="battle-select"
        >
          {currentChapter.stages.map((st) => (
            <option key={st.id} value={st.id}>
              #{String(st.id + 1).padStart(2, '0')} {st.name} (城HP {st.baseHp})
            </option>
          ))}
        </select>

        <select
          value={catLevel}
          onChange={(e) => setCatLevel(Number(e.target.value))}
          aria-label="猫咪等级"
          className="battle-select small"
        >
          {[1, 5, 10, 20, 30].map((lv) => (
            <option key={lv} value={lv}>
              猫 Lv.{lv}
            </option>
          ))}
        </select>

        <select
          value={formIndex}
          onChange={(e) => setFormIndex(Number(e.target.value))}
          aria-label="形态"
          className="battle-select small"
        >
          <option value={0}>一阶</option>
          <option value={1}>二阶</option>
          <option value={2}>三阶</option>
        </select>

        <div className="battle-ctrl-group">
          <button type="button" onClick={() => setPaused((p) => !p)}>
            {paused ? '继续' : '暂停'}
          </button>
          <button
            type="button"
            className={speedMult > 1 ? 'active' : ''}
            onClick={() => setSpeedMult((s) => (s === 1 ? 2 : s === 2 ? 3 : 1))}
          >
            {speedMult}x
          </button>
          <button type="button" className={muted ? 'active' : ''} onClick={() => setMuted((v) => !v)}>
            {muted ? '静音' : '音效'}
          </button>
          <button type="button" onClick={() => setRunToken((n) => n + 1)}>
            重开
          </button>
        </div>

        <div className="battle-status-pills">
          <span className="pill-money">
            {snapshot.money} / {snapshot.walletMax}¢
          </span>
          <span className="pill-meta">
            猫 {snapshot.catCount}/{snapshot.maxCats} · 敌 {snapshot.enemyCount}/{snapshot.maxEnemies} · {elapsedSec}s
          </span>
        </div>
      </div>

      <div className="battle-canvas-box">
        <canvas
          ref={canvasRef}
          width={CANVAS_W}
          height={CANVAS_H}
          className="battle-canvas"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
        />
        <div className="battle-hint">拖拽画面平移视角 · 1-0 出兵 / Q 升钱包 / Space 猫咪炮 / M 静音</div>

        {snapshot.outcome !== 'playing' ? (
          <div className="battle-overlay">
            <div className={`battle-result-card ${snapshot.outcome}`}>
              <h2>{snapshot.outcome === 'victory' ? 'VICTORY · 胜利！' : 'DEFEAT · 战败'}</h2>
              <p>
                {currentChapter.name} · {currentStage?.name} · 用时 {elapsedSec}s · 击杀 {snapshot.kills} · 消费{' '}
                {snapshot.totalSpent}¢
              </p>
              <div className="battle-result-actions">
                <button type="button" onClick={() => setRunToken((n) => n + 1)}>
                  再打一次
                </button>
                {snapshot.outcome === 'victory' && stageIdx + 1 < currentChapter.stages.length ? (
                  <button type="button" className="primary" onClick={() => setStageIdx((i) => i + 1)}>
                    下一关 →
                  </button>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}
      </div>

      <div className="battle-hud">
        <button
          type="button"
          className={`hud-side-btn wallet ${walletCanUpgrade ? 'ready' : ''}`}
          disabled={!walletCanUpgrade}
          onClick={() => {
            if (engine && engine.upgradeWallet()) syncHud(engine);
          }}
        >
          <span className="hud-btn-top">工作狂猫 Lv.{snapshot.walletLevel}</span>
          <b className="hud-btn-val">
            {snapshot.walletUpgradeCost === null ? 'MAX' : `${snapshot.walletUpgradeCost}¢`}
          </b>
          <span className="hud-btn-sub">快捷键 Q</span>
        </button>

        <div className="hud-slots">
          {slots.map((slot) => {
            const affordable = snapshot.money >= slot.cost && snapshot.outcome === 'playing';
            const onCd = slot.cooldownLeft > 0;
            const ready = affordable && !onCd && snapshot.catCount < snapshot.maxCats;
            const cdPct = onCd ? (slot.cooldownLeft / Math.max(1, slot.cooldownMax)) * 100 : 0;
            const keyLabel = slot.slotIndex === 9 ? '0' : String(slot.slotIndex + 1);

            return (
              <button
                key={slot.slotIndex}
                type="button"
                className={`hud-slot ${ready ? 'ready' : ''}`}
                disabled={!ready}
                onClick={() => {
                  if (engine && engine.spawnSlot(slot.slotIndex)) syncHud(engine);
                }}
                title={`${slot.name} (${slot.cost}¢)`}
              >
                <span className="slot-key">{keyLabel}</span>
                <div className="slot-art">
                  {slot.icon ? <img src={slot.icon} alt="" draggable={false} /> : <span>{slot.unitId}</span>}
                </div>
                <div className="slot-name">{slot.name}</div>
                <div className="slot-cost">{slot.cost}¢</div>
                {onCd ? <div className="slot-cd" style={{ height: `${cdPct}%` }} /> : null}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          className={`hud-side-btn cannon ${cannonReady ? 'ready' : ''}`}
          disabled={!cannonReady}
          onClick={() => {
            if (engine && engine.fireCannon()) syncHud(engine);
          }}
        >
          <span className="hud-btn-top">猫咪炮</span>
          <b className="hud-btn-val">{cannonReady ? 'FIRE!' : `${cannonPct}%`}</b>
          <div className="cannon-bar">
            <div className="cannon-fill" style={{ width: `${cannonPct}%` }} />
          </div>
        </button>
      </div>
    </div>
  );
}

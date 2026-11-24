import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadAnimBundle, type AnimCatalogEntry, type LoadedAnimBundle } from '../engine/anim';
import {
  BattleEngine,
  renderBattleCanvas,
  type BattleCamera,
  type BattleRenderAssets,
  type BattleSnapshot,
  type BgGradient,
  type LineupSlotState,
} from '../engine/battle';
import type { Enemy, StageDef, Unit } from '../game/types';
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
  const stagesReq = useJson<StageDef[]>('/data/stages_eoc1.json');
  const bgsReq = useJson<BgGradient[]>('/data/bgs.json');
  const animsReq = useJson<AnimCatalogEntry[]>('/data/anims.json');

  const [stageIdx, setStageIdx] = useState(0);
  const [catLevel, setCatLevel] = useState(5);
  const [formIndex, setFormIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [speedMult, setSpeedMult] = useState<1 | 2 | 3>(1);
  const [runToken, setRunToken] = useState(0);

  const [snapshot, setSnapshot] = useState<BattleSnapshot | null>(null);
  const [slots, setSlots] = useState<LineupSlotState[]>([]);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<BattleEngine | null>(null);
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
    // Basic 10 cats (assetId 0..9)
    return unitsReq.data.filter((u) => u.assetId >= 0 && u.assetId <= 9).sort((a, b) => a.assetId - b.assetId);
  }, [unitsReq.data]);

  const currentStage = stagesReq.data?.[stageIdx] ?? null;

  const syncHud = useCallback((eng: BattleEngine) => {
    setSnapshot(eng.getSnapshot());
    setSlots(eng.slots.map((s) => ({ ...s })));
  }, []);

  // Initialize battle engine & load stage/entity assets whenever stage/level/form/restart changes
  useEffect(() => {
    if (!currentStage || lineupUnits.length === 0 || enemiesMap.size === 0) return;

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
      seed: 157000 + currentStage.id * 31 + runToken,
      chapterCostMult: 1.0,
      chapterEnemyMult: 1.0,
      catBaseHp: 1000 + catLevel * 200,
    });
    engineRef.current = engine;
    setPaused(false);
    syncHud(engine);

    // Position camera showing the right-to-center battle lane cleanly
    const visibleWorld = CANVAS_W / cameraRef.current.scale;
    const maxOffset = Math.max(0, engine.stageWidth - visibleWorld);
    cameraRef.current.offsetX = Math.max(0, Math.min(maxOffset, engine.catBaseX - visibleWorld + 220));

    // Prepare background gradient & async images/anims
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

    // Collect all animation keys needed by lineup + stage waves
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
          .catch(() => {
            // fallback circle renderer handles missing anim gracefully
          }),
      );
    }
    void Promise.all(animPromises);

    return () => {
      alive = false;
    };
  }, [currentStage, lineupUnits, enemiesMap, bgsReq.data, animCatalogMap, catLevel, formIndex, runToken, syncHud]);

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

  // Keyboard shortcuts: 1-9/0 deploy, Q wallet, Space cannon, P pause, R restart
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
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
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [syncHud]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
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

  if (unitsReq.error || enemiesReq.error || stagesReq.error) {
    return (
      <div className="view">
        <div className="error-box">
          <b>战斗数据加载失败</b>
          <p>{unitsReq.error ?? enemiesReq.error ?? stagesReq.error}</p>
          <code>npm run data:build</code>
        </div>
      </div>
    );
  }

  if (!unitsReq.data || !enemiesReq.data || !stagesReq.data || !snapshot) {
    return <div className="view loading">正在初始化世界篇战斗引擎…</div>;
  }

  const engine = engineRef.current;
  const cannonPct = Math.min(100, Math.round((snapshot.cannonCharge / snapshot.cannonMaxCharge) * 100));
  const cannonReady = snapshot.cannonCharge >= snapshot.cannonMaxCharge && !snapshot.cannonBeam.active;
  const walletCanUpgrade =
    snapshot.walletUpgradeCost !== null && snapshot.money >= snapshot.walletUpgradeCost && snapshot.outcome === 'playing';
  const elapsedSec = (snapshot.frame / 30).toFixed(1);

  return (
    <div className="view battle-view">
      <div className="battle-topbar">
        <select
          value={stageIdx}
          onChange={(e) => setStageIdx(Number(e.target.value))}
          aria-label="选择关卡"
          className="battle-select"
        >
          {stagesReq.data.map((st) => (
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
        <div className="battle-hint">拖拽画面平移视角 · 快捷键 1-0 出兵 / Q 升钱包 / Space 猫咪炮</div>

        {snapshot.outcome !== 'playing' ? (
          <div className="battle-overlay">
            <div className={`battle-result-card ${snapshot.outcome}`}>
              <h2>{snapshot.outcome === 'victory' ? 'VICTORY · 胜利！' : 'DEFEAT · 战败'}</h2>
              <p>
                {currentStage?.name} · 用时 {elapsedSec}s · 击杀 {snapshot.kills} · 消费 {snapshot.totalSpent}¢
              </p>
              <div className="battle-result-actions">
                <button type="button" onClick={() => setRunToken((n) => n + 1)}>
                  再打一次
                </button>
                {snapshot.outcome === 'victory' && stageIdx + 1 < stagesReq.data.length ? (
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

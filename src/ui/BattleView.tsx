import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadAnimByKey, type LoadedAnimBundle } from '../engine/anim';
import { SoundManager, UI_SFX } from '../engine/audio/soundManager';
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
import { aggregateBonuses, matchActiveCombos } from '../game/combos';
import { computeTreasureSetBonuses } from '../game/progression';
import {
  applyAkuVictoryToSave,
  applyArchiveVictoryToSave,
  applyCatfruitVictoryToSave,
  applyDojoResultToSave,
  getAkuEffectiveCatLevel,
  applyEventVictoryToSave,
  applySolVictoryToSave,
  applyStageVictoryToSave,
  applyTowerVictoryToSave,
  getEffectiveCatLevel,
  getTreasureSummary,
  isStageUnlocked,
  spendCatfoodForMiracleInSave,
  type SaveData,
  type StageRewardResult,
} from '../game/saveStore';
import { applyTalentsToUnit } from '../game/talents';
import type { ArchiveStageDef, BattleItemsLoadout, CannonDef, CatCombo, CatfruitStageDef, DojoStageDef, Enemy, EventStageDef, GameItemDef, SolSubChapterDef, StageDef, TalentDef, TowerFloorDef, TreasureChapterDef, Unit } from '../game/types';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { SpriteNumber } from './ponos/SpriteNumber';
import { IMG001, IMG002, IMG004 } from './ponos/cuts';

const STEP_MS = 1000 / 30;
const CANVAS_W = 1280;
const CANVAS_H = 720;
const TREASURE_ICONS = ['', '🥉', '🥈', '🥇'];
const TREASURE_NAMES = ['', '粗製寶物(銅)', '普通寶物(銀)', '最高級寶物(金)'];

interface Props {
  save: SaveData;
  updateSave: (updater: (prev: SaveData) => SaveData) => void;
  chapterIdx: number;
  stageIdx: number;
  catfruitStage?: CatfruitStageDef | null;
  solRun?: { sub: SolSubChapterDef; stage: StageDef; crown: number } | null;
  eventStage?: EventStageDef | null;
  akuStage?: StageDef | null;
  towerFloor?: TowerFloorDef | null;
  dojoStage?: DojoStageDef | null;
  archiveStage?: ArchiveStageDef | null;
  battleItems?: BattleItemsLoadout;
  onChangeStage: (chapterIdx: number, stageIdx: number) => void;
  onExitToMap: () => void;
  onNavigate: (screen: 'title' | 'base' | 'map' | 'battle' | 'gacha' | 'lineup' | 'upgrade' | 'data' | 'atlas' | 'anim') => void;
}

function loadImageOptional(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export function BattleView({ save, updateSave, chapterIdx, stageIdx, catfruitStage = null, solRun = null, eventStage = null, akuStage = null, towerFloor = null, dojoStage = null, archiveStage = null, battleItems, onChangeStage, onExitToMap, onNavigate }: Props) {
  const unitsReq = useJson<Unit[]>('/data/units.json');
  const enemiesReq = useJson<Enemy[]>('/data/enemies.json');
  const chaptersReq = useJson<EoCChapterData[]>('/data/stages_eoc.json');
  const bgsReq = useJson<BgGradient[]>('/data/bgs.json');
  const combosReq = useJson<CatCombo[]>('/data/combos.json');
  const talentsReq = useJson<Record<string, TalentDef[]>>('/data/talents.json');
  const itemsReq = useJson<GameItemDef[]>('/data/items.json');
  const cannonsReq = useJson<CannonDef[]>('/data/cannons.json');
  const treasuresReq = useJson<TreasureChapterDef[]>('/data/treasures.json');

  const [menuOpen, setMenuOpen] = useState(false);
  const [godOpen, setGodOpen] = useState(false);
  const [godToast, setGodToast] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [speedMult, setSpeedMult] = useState<1 | 2 | 3>(battleItems?.speedUp ? 2 : 1);
  const [runToken, setRunToken] = useState(0);

  const [snapshot, setSnapshot] = useState<BattleSnapshot | null>(null);
  const [slots, setSlots] = useState<LineupSlotState[]>([]);
  const [lastReward, setLastReward] = useState<StageRewardResult | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<BattleEngine | null>(null);
  const soundRef = useRef<SoundManager | null>(null);
  const lastBossBgmRef = useRef(false);
  const lastCannonReadyRef = useRef(false);
  const rewardClaimedRef = useRef(false);

  if (!soundRef.current) {
    soundRef.current = new SoundManager();
  }

  const assetsRef = useRef<BattleRenderAssets>({
    bgGradient: null,
    bgImage: null,
    enemyCastle: null,
    catCastle: null,
    img001: null,
    img002: null,
    soulAnim: null,
    cannonCastleAnim: null,
    anims: new Map(),
  });
  const cameraRef = useRef<BattleCamera>({ offsetX: 500, scale: 0.58 });
  const dragRef = useRef<{ active: boolean; startX: number; startOffset: number }>({
    active: false,
    startX: 0,
    startOffset: 0,
  });

  // Load shared PONOS UI & FX atlases once
  useEffect(() => {
    let alive = true;
    void Promise.all([
      loadImageOptional('/assets/ui/img001_tw.png'),
      loadImageOptional('/assets/ui/img002_tw.png'),
      loadAnimByKey('fx_soul').catch(() => null),
      loadAnimByKey('fx_cannon_castle').catch(() => null),
    ]).then(([i1, i2, soul, cannonCastle]) => {
      if (!alive) return;
      assetsRef.current.img001 = i1;
      assetsRef.current.img002 = i2;
      assetsRef.current.soulAnim = soul;
      assetsRef.current.cannonCastleAnim = cannonCastle;
    });
    return () => {
      alive = false;
    };
  }, []);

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

  const unitByAsset = useMemo(() => {
    const m = new Map<number, Unit>();
    if (unitsReq.data) {
      for (const u of unitsReq.data) m.set(u.assetId, u);
    }
    return m;
  }, [unitsReq.data]);

  const activeLineup = useMemo(() => {
    const list: { unit: Unit; formIndex: number; level: number }[] = [];
    for (const aid of save.lineup) {
      if (aid === null) continue;
      const baseUnit = unitByAsset.get(aid);
      if (!baseUnit) continue;
      const fi = Math.min(save.catForms[aid] ?? 0, baseUnit.forms.length - 1);
      const lv = akuStage ? getAkuEffectiveCatLevel(save, aid) : getEffectiveCatLevel(save, aid);
      const u = applyTalentsToUnit(baseUnit, fi, talentsReq.data?.[String(aid)], save.catTalents[aid]);
      list.push({ unit: u, formIndex: fi, level: lv });
    }
    return list;
  }, [save, unitByAsset, talentsReq.data, akuStage]);

  const activeCombos = useMemo(() => {
    if (!combosReq.data) return [];
    const refs = save.lineup.map((aid) =>
      aid === null ? null : { assetId: aid, formIndex: save.catForms[aid] ?? 0 },
    );
    return matchActiveCombos(refs, combosReq.data);
  }, [save.lineup, save.catForms, combosReq.data]);

  const treasureBonuses = useMemo(
    () => (treasuresReq.data ? computeTreasureSetBonuses(save, treasuresReq.data) : null),
    [save, treasuresReq.data],
  );

  const aggregated = useMemo(() => {
    const treas = getTreasureSummary(save);
    return aggregateBonuses(activeCombos, save.tech, treas.pct, treasureBonuses, save.techPlus);
  }, [activeCombos, save, treasureBonuses]);

  const currentChapter = chaptersReq.data?.[chapterIdx] ?? null;
  const currentStage = archiveStage ?? dojoStage ?? towerFloor ?? akuStage ?? eventStage ?? solRun?.stage ?? catfruitStage ?? currentChapter?.stages[stageIdx] ?? null;

  const syncHud = useCallback(
    (eng: BattleEngine) => {
      const snap = eng.getSnapshot();
      setSnapshot(snap);
      setSlots(eng.slots.map((s) => ({ ...s })));
      if (snap.bossBgmActive && !lastBossBgmRef.current && eng.stage.bossBgmId >= 0) {
        lastBossBgmRef.current = true;
        soundRef.current?.playBgm(eng.stage.bossBgmId);
      }
      const isCannonReady = snap.cannonCharge >= snap.cannonMaxCharge && !snap.cannonBeam.active;
      if (isCannonReady && !lastCannonReadyRef.current) {
        lastCannonReadyRef.current = true;
        soundRef.current?.playSfxId(UI_SFX.cannonReady, 0.9);
      } else if (!isCannonReady) {
        lastCannonReadyRef.current = false;
      }
      if (snap.outcome === 'victory' && !rewardClaimedRef.current && currentChapter && currentStage) {
        rewardClaimedRef.current = true;
        let capturedReward: StageRewardResult | null = null;
        updateSave((prev) => {
          const res = archiveStage
            ? applyArchiveVictoryToSave(prev, archiveStage, aggregated.xpMult, Math.random, battleItems)
            : dojoStage
              ? applyDojoResultToSave(prev, dojoStage, snap.dojoScore, aggregated.xpMult, battleItems)
            : towerFloor
              ? applyTowerVictoryToSave(prev, towerFloor, aggregated.xpMult, Math.random, battleItems)
            : akuStage
              ? applyAkuVictoryToSave(prev, akuStage, aggregated.xpMult, Math.random, battleItems)
            : eventStage
              ? applyEventVictoryToSave(prev, eventStage, aggregated.xpMult, Math.random, battleItems)
            : solRun
              ? applySolVictoryToSave(prev, solRun.sub, solRun.stage, solRun.crown, aggregated.xpMult, Math.random, battleItems)
            : catfruitStage
              ? applyCatfruitVictoryToSave(prev, catfruitStage, aggregated.xpMult, Math.random, battleItems)
              : applyStageVictoryToSave(prev, currentChapter.chapter, currentStage, aggregated.xpMult, Math.random, battleItems);
          capturedReward = res.reward;
          return res.next;
        });
        setLastReward(capturedReward);
      }
    },
    [archiveStage, dojoStage, towerFloor, akuStage, eventStage, solRun, catfruitStage, currentChapter, currentStage, aggregated.xpMult, battleItems, updateSave],
  );

  // Initialize battle engine & load all stage/unit/enemy anims (supports all 882 cats + 792 enemies!)
  useEffect(() => {
    if (!currentChapter || !currentStage || activeLineup.length === 0 || enemiesMap.size === 0) return;

    let alive = true;
    const animDurations = new Map<string, number>();

    const archiveCostMult =
      archiveStage?.outbreakChapter === 0 ? 1.0 : archiveStage?.outbreakChapter === 2 ? 2.0 : 1.5;

    const engine = new BattleEngine({
      stage: currentStage,
      lineup: activeLineup,
      enemies: enemiesMap,
      animDurations,
      seed: 157000 + currentChapter.chapter * 1000 + currentStage.id * 31 + runToken,
      chapterCostMult: archiveStage
        ? archiveCostMult
        : dojoStage || towerFloor || akuStage || eventStage || solRun || catfruitStage
          ? 1.5
          : currentChapter.costMult,
      chapterEnemyMult: solRun
        ? (solRun.sub.crownMults[solRun.crown - 1] ?? 100) / 100
        : archiveStage || dojoStage || towerFloor || akuStage || eventStage || catfruitStage
          ? 1.0
          : currentChapter.enemyMult,
      catBaseHp: 1000 + ((save.cannonLevels[0] ?? 1) - 1) * 400 + (treasureBonuses?.baseHpBonus ?? 0),
      bonuses: aggregated.battle,
      battleItems,
      cannonType: save.equippedCannon ?? 0,
      cannonLevel: save.cannonLevels[save.equippedCannon ?? 0] ?? 1,
      timeLimitFrames: dojoStage ? dojoStage.timeLimitSeconds * 30 : 0,
      onEvent: (ev) => soundRef.current?.playEvent(ev),
    });
    engineRef.current = engine;
    lastBossBgmRef.current = false;
    lastCannonReadyRef.current = false;
    rewardClaimedRef.current = false;
    setLastReward(null);
    setMenuOpen(false);
    syncHud(engine);

    soundRef.current?.playBgm(currentStage.bgmId || 3);
    if (activeCombos.length > 0) {
      soundRef.current?.playSfxId(UI_SFX.combo, 0.85);
    }

    const visibleWorld = CANVAS_W / cameraRef.current.scale;
    const maxOffset = Math.max(0, engine.stageWidth - visibleWorld);
    cameraRef.current.offsetX = Math.max(0, Math.min(maxOffset, engine.catBaseX - visibleWorld + 260));

    const bgGrad = bgsReq.data?.find((b) => b.id === currentStage.bgId) ?? bgsReq.data?.[0] ?? null;
    assetsRef.current.bgGradient = bgGrad;

    const bgUrl = `/assets/ui/bg${String(currentStage.bgId).padStart(3, '0')}.png`;
    // Authentic TW EoC castle mapping: Taiwan (stage 0) has twIndex=45 -> ec045_tw.png (not Alaska ec000_tw.png!)
    const isMainlineEoc =
      !archiveStage &&
      !dojoStage &&
      !towerFloor &&
      !akuStage &&
      !eventStage &&
      !solRun &&
      !catfruitStage &&
      currentChapter.saga === 'eoc' &&
      typeof currentStage.twIndex === 'number';
    const resolvedCastleId = isMainlineEoc ? currentStage.twIndex! : currentStage.castleId;
    const enemyCastleUrl = `/assets/ui/ec${String(Math.max(0, resolvedCastleId)).padStart(3, '0')}_tw.png`;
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

    for (const key of keys) {
      if (assetsRef.current.anims.has(key)) {
        const cached = assetsRef.current.anims.get(key)!;
        const atkDur = cached.bundle.anims['02']?.duration;
        if (atkDur) engine.animDurations.set(key, atkDur);
        continue;
      }
      void loadAnimByKey(key)
        .then((loaded: LoadedAnimBundle) => {
          if (!alive) return;
          assetsRef.current.anims.set(key, loaded);
          const atkDur = loaded.bundle.anims['02']?.duration;
          if (atkDur) engine.animDurations.set(key, atkDur);
        })
        .catch(() => {});
    }

    return () => {
      alive = false;
    };
  }, [
    currentChapter,
    currentStage,
    activeLineup,
    activeCombos.length,
    enemiesMap,
    bgsReq.data,
    aggregated.battle,
    battleItems,
    save.equippedCannon,
    save.cannonLevels,
    dojoStage,
    towerFloor,
    akuStage,
    eventStage,
    solRun,
    runToken,
    syncHud,
  ]);

  // Fixed-timestep 30Hz loop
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
        if (!menuOpen && !godOpen) {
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
  }, [menuOpen, godOpen, speedMult, syncHud]);

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
      soundRef.current?.unlockFromGesture();
      const engine = engineRef.current;
      if (!engine) return;

      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        setMenuOpen((v) => !v);
        soundRef.current?.playSfxId(UI_SFX.tap);
        return;
      }
      if (menuOpen) return;

      if (e.key >= '1' && e.key <= '9') {
        const idx = Number(e.key) - 1;
        if (engine.spawnSlot(idx)) syncHud(engine);
        else soundRef.current?.playSfxId(UI_SFX.error, 0.5);
      } else if (e.key === '0') {
        if (engine.spawnSlot(9)) syncHud(engine);
        else soundRef.current?.playSfxId(UI_SFX.error, 0.5);
      } else if (e.key === 'q' || e.key === 'Q') {
        if (engine.upgradeWallet()) syncHud(engine);
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (engine.fireCannon()) syncHud(engine);
      } else if (e.key === 'r' || e.key === 'R') {
        setRunToken((n) => n + 1);
      } else if (e.key === 'm' || e.key === 'M') {
        setMuted((v) => !v);
      } else if (e.key === '=' || e.key === '+') {
        cameraRef.current.scale = Math.min(1.05, +(cameraRef.current.scale + 0.08).toFixed(2));
      } else if (e.key === '-' || e.key === '_') {
        cameraRef.current.scale = Math.max(0.38, +(cameraRef.current.scale - 0.08).toFixed(2));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen, syncHud]);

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
      <div className="bc-screen-center">
        <div className="error-box">
          <b>戰鬥資料載入失敗</b>
          <p>{unitsReq.error ?? enemiesReq.error ?? chaptersReq.error}</p>
        </div>
      </div>
    );
  }

  if (!unitsReq.data || !enemiesReq.data || !chaptersReq.data || !currentChapter || !currentStage || !snapshot) {
    return <div className="bc-screen-center loading">載入戰場中…</div>;
  }

  const engine = engineRef.current;
  const walletFull = snapshot.money >= snapshot.walletMax;
  const walletCanUpgrade =
    snapshot.walletUpgradeCost !== null &&
    snapshot.money >= snapshot.walletUpgradeCost &&
    snapshot.outcome === 'playing';
  const walletBlink = walletCanUpgrade && Math.floor(snapshot.frame / 10) % 2 === 0;

  const cannonRatio = Math.max(0, Math.min(1, snapshot.cannonCharge / snapshot.cannonMaxCharge));
  const cannonSteps = Math.floor(cannonRatio * 10);
  const cannonReady = snapshot.cannonCharge >= snapshot.cannonMaxCharge && !snapshot.cannonBeam.active;
  const cannonBlink = cannonReady && Math.floor(snapshot.frame / 8) % 2 === 0;

  // Authentic Battle Cats dock: 1 single row of 5 slots when <= 5 cats in lineup, 2 rows of 5 when 6..10 cats!
  const useTwoRows = slots.length > 5;
  const slotCount = useTwoRows ? 10 : 5;
  const paddedSlots: (LineupSlotState | null)[] = Array.from({ length: slotCount }, (_, i) => slots[i] ?? null);
  const showComboBanner = activeCombos.length > 0 && snapshot.frame > 0 && snapshot.frame < 95;

  return (
    <div className="bc-battle-root" onPointerDown={() => soundRef.current?.unlockFromGesture()}>
      <canvas
        ref={canvasRef}
        width={CANVAS_W}
        height={CANVAS_H}
        className="bc-battle-canvas"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onWheel={(e) => {
          const cam = cameraRef.current;
          const delta = e.deltaY < 0 ? 0.06 : -0.06;
          cam.scale = Math.max(0.38, Math.min(1.05, +(cam.scale + delta).toFixed(2)));
          if (engineRef.current) {
            const maxOff = Math.max(0, engineRef.current.stageWidth - CANVAS_W / cam.scale);
            cam.offsetX = Math.max(0, Math.min(maxOff, cam.offsetX));
          }
        }}
      />

      {/* TOP-LEFT: Authentic Pause Button + Plain Gold-Outlined Stage Name (matching appstore_tw_1.jpg!) + Speed Up + Cat God */}
      <div className="bc-hud-tl">
        <button
          type="button"
          className="bc-sprite-btn"
          title="選單 / 暫停 (Esc)"
          onClick={() => {
            soundRef.current?.playSfxId(UI_SFX.tap);
            setMenuOpen(true);
          }}
        >
          <SpriteCut cut={IMG002.optionsBtn} scale={0.95} />
        </button>

        <span className="bc-official-stage-title">{currentStage.name}</span>

        <button
          type="button"
          className={`bc-speed-item-btn ${speedMult > 1 ? 'active-item' : 'dim-item'}`}
          title={battleItems?.speedUp || save.sandboxMode ? '加速 (1x / 2x / 3x)' : '加速 (1x / 2x)'}
          onClick={() => {
            soundRef.current?.playSfxId(UI_SFX.tap);
            const allow3x = Boolean(battleItems?.speedUp || save.sandboxMode);
            setSpeedMult((s) => (s === 1 ? 2 : s === 2 && allow3x ? 3 : 1));
          }}
        >
          <img src="/assets/items/gatyaitemD_00_f.png" alt="加速" draggable={false} />
          <span className="bc-hud-speed-tag">{speedMult}×</span>
        </button>

        {battleItems?.catCpu ? (
          <button
            type="button"
            className={`bc-hud-item-toggle ${snapshot.catCpuEnabled ? 'on' : 'off'}`}
            title="切換貓型電腦 AI 出兵 ON/OFF"
            onClick={() => {
              if (!engine) return;
              soundRef.current?.playSfxId(UI_SFX.tap);
              engine.setCatCpuEnabled(!snapshot.catCpuEnabled);
              syncHud(engine);
            }}
          >
            <img src="/assets/items/gatyaitemD_03_f.png" alt="CPU" />
            <span>{snapshot.catCpuEnabled ? 'CPU ON' : 'CPU OFF'}</span>
          </button>
        ) : null}

        {battleItems?.sniperCat ? (
          <button
            type="button"
            className={`bc-hud-item-toggle ${snapshot.sniperEnabled ? 'on' : 'off'}`}
            title="切換狙擊手遠程支援 ON/OFF"
            onClick={() => {
              if (!engine) return;
              soundRef.current?.playSfxId(UI_SFX.tap);
              engine.setSniperEnabled(!snapshot.sniperEnabled);
              syncHud(engine);
            }}
          >
            <img src="/assets/items/gatyaitemD_05_f.png" alt="Sniper" />
            <span>{snapshot.sniperEnabled ? `${Math.ceil(snapshot.sniperCooldown / 30)}s` : 'OFF'}</span>
          </button>
        ) : null}

        {battleItems?.richCat ? <span className="bc-hud-active-chip">💰土豪貓</span> : null}
        {battleItems?.treasureRadar ? <span className="bc-hud-active-chip">📡雷達</span> : null}
        {battleItems?.catJobs ? <span className="bc-hud-active-chip">📘XP×1.5</span> : null}

        {!dojoStage && !towerFloor && !akuStage && !eventStage && !solRun && !catfruitStage ? (
          <button
            type="button"
            className="bc-god-sprite-btn"
            title="召喚貓咪神奇蹟（消耗貓罐頭）"
            onClick={() => {
              soundRef.current?.playSfxId(UI_SFX.tap);
              setGodOpen(true);
            }}
          >
            <SpriteCut cut={IMG002.godBg} scale={0.44} />
            <span className="bc-god-icon-inner">
              <SpriteCut cut={IMG002.godIcon} scale={0.58} />
            </span>
          </button>
        ) : null}

        {snapshot.babyBoomTimer > 0 ? (
          <span className="bc-hud-babyboom-pill">
            🔥 神速出擊 {Math.ceil(snapshot.babyBoomTimer / 30)}s（0円/0CD）
          </span>
        ) : null}

        {snapshot.timeLimitFrames > 0 ? (
          <span className="bc-hud-dojo-pill">
            ⏱ {String(Math.floor(Math.ceil(snapshot.timeLeftFrames / 30) / 60)).padStart(2, '0')}:
            {String(Math.ceil(snapshot.timeLeftFrames / 30) % 60).padStart(2, '0')} · 🏆{' '}
            {snapshot.dojoScore.toLocaleString()}
          </span>
        ) : null}
      </div>

      {/* TOP-RIGHT: Authentic img001_tw Big Gold Money Digits */}
      <div className="bc-hud-tr">
        <SpriteNumber
          value={`${snapshot.money}/${snapshot.walletMax}円`}
          font={walletFull ? 'moneyBigGlow' : 'moneyBig'}
          scale={0.88}
          gap={-3}
        />
      </div>

      {/* COMBO ACTIVATION RIBBON (first 3 seconds of battle) */}
      {showComboBanner ? (
        <div className="bc-combo-ribbon">
          {activeCombos.slice(0, 3).map((c) => (
            <div key={c.id} className="bc-combo-banner-row">
              <b>{c.name}</b>
              <span>
                {c.effectName} {c.levelLabel}
              </span>
            </div>
          ))}
        </div>
      ) : null}

      {/* BOTTOM HUD BAR: Left Worker Cat + Center 2x5 Deploy Slots + Right Cat Cannon */}
      <div className="bc-hud-bottom">
        {/* BOTTOM-LEFT: Authentic img002_tw Worker Cat Wallet Button */}
        <button
          type="button"
          className={`bc-worker-btn ${walletCanUpgrade ? 'can-press' : ''}`}
          disabled={!walletCanUpgrade}
          onClick={() => {
            if (engine && engine.upgradeWallet()) syncHud(engine);
          }}
          title="工作狂貓升級 (Q)"
        >
          <SpriteCut
            cut={walletBlink ? IMG002.workerBlink : walletCanUpgrade ? IMG002.workerOn : IMG002.workerOff}
            scale={1.06}
          />
          <span className="bc-worker-lv">
            <SpriteNumber
              value={`L${snapshot.walletLevel}`}
              font={walletCanUpgrade ? 'workerLevel' : 'workerLevelDim'}
              scale={0.82}
              gap={-1}
            />
          </span>
          <span className="bc-worker-cost">
            {snapshot.walletUpgradeCost === null ? (
              <SpriteCut cut={IMG001.moneySmallMax} scale={0.92} />
            ) : (
              <SpriteNumber
                value={`${snapshot.walletUpgradeCost}円`}
                font={walletCanUpgrade ? 'moneySmall' : 'moneySmallDim'}
                scale={0.9}
                gap={-2}
              />
            )}
          </span>
        </button>

        {/* BOTTOM-CENTER: Authentic 1x5 or 2x5 Cat Deploy Cards snugly seated over zig-zag dirt dock */}
        <div className={`bc-slot-grid-ponos ${useTwoRows ? 'two-rows' : 'one-row'}`}>
          {paddedSlots.map((slot, idx) => {
            if (!slot) {
              return (
                <div key={idx} className="bc-deploy-slot empty">
                  <div className="bc-slot-frame empty-frame subtle" />
                </div>
              );
            }
            const affordable = snapshot.money >= slot.cost && snapshot.outcome === 'playing';
            const onCd = slot.cooldownLeft > 0;
            const ready = affordable && !onCd && snapshot.catCount < snapshot.maxCats;
            const cdRatio = onCd ? 1 - slot.cooldownLeft / Math.max(1, slot.cooldownMax) : 1;

            return (
              <button
                key={slot.slotIndex}
                type="button"
                className={`bc-deploy-slot ${ready ? 'ready' : 'locked'}`}
                onClick={() => {
                  if (engine && engine.spawnSlot(slot.slotIndex)) {
                    syncHud(engine);
                  } else {
                    soundRef.current?.playSfxId(UI_SFX.error, 0.5);
                  }
                }}
                title={`${slot.name} Lv.${slot.level} (${slot.cost}円)`}
              >
                <div className="bc-slot-frame">
                  {slot.icon ? (
                    <img src={slot.icon} alt={slot.name} draggable={false} className="bc-slot-uni" />
                  ) : (
                    <span className="bc-slot-fallback">{slot.name}</span>
                  )}
                  {!ready ? <div className="bc-slot-dim" /> : null}
                  {onCd ? (
                    <div className="bc-slot-cd-track">
                      <div className="bc-slot-cd-fill" style={{ width: `${Math.round(cdRatio * 100)}%` }} />
                    </div>
                  ) : null}
                  <div className="bc-slot-price">
                    <SpriteNumber
                      value={`${slot.cost}円`}
                      font={ready ? 'moneySmall' : 'moneySmallDim'}
                      scale={0.76}
                      gap={-2}
                    />
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {/* BOTTOM-RIGHT: Authentic img002_tw Cat Cannon Button + 10-step rising gauge */}
        <button
          type="button"
          className={`bc-cannon-btn ${cannonReady ? 'can-press' : ''}`}
          disabled={!cannonReady}
          onClick={() => {
            if (engine && engine.fireCannon()) syncHud(engine);
          }}
          title={`${cannonsReq.data?.[snapshot.cannonType]?.name ?? '貓咪砲'} Lv.${snapshot.cannonLevel} (Space)`}
        >
          <SpriteCut cut={cannonBlink ? IMG002.cannonBlink : IMG002.cannonOff} scale={1.04} />
          {snapshot.cannonType > 0 ? (
            <span className="bc-cannon-name-tag">
              {cannonsReq.data?.[snapshot.cannonType]?.name ?? '貓咪砲'} Lv.{snapshot.cannonLevel}
            </span>
          ) : null}
          {!cannonReady && cannonSteps > 0 ? (
            <div className="bc-cannon-gauge-stack">
              {IMG002.cannonGaugeSteps.slice(0, cannonSteps).map((stepCut, i) => (
                <SpriteCut
                  key={i}
                  cut={stepCut}
                  scale={1.04}
                  style={{
                    position: 'absolute',
                    left: 0,
                    top: (stepCut.y - 124) * 1.04,
                  }}
                />
              ))}
            </div>
          ) : null}
          <span className="bc-cannon-label">
            <SpriteCut cut={cannonBlink ? IMG002.cannonFontBlink : IMG002.cannonFont} scale={0.86} />
          </span>
        </button>
      </div>

      {/* VICTORY / DEFEAT OVERLAY with Authentic img004_tw Banners */}
      {snapshot.outcome !== 'playing' ? (
        <div className="bc-modal-backdrop">
          <div className="bc-result-panel">
            <SpriteCut
              cut={snapshot.outcome === 'victory' ? IMG004.victoryBanner : IMG004.defeatBanner}
              scale={1.0}
            />
            {lastReward ? (
              <div className="bc-result-xp-row">
                <SpriteCut cut={IMG004.xpLabel} scale={0.85} />
                <SpriteNumber value={String(lastReward.xpEarned)} font="xp" scale={0.82} gap={-2} />
                <SpriteCut cut={IMG004.getLabel} scale={0.85} />
              </div>
            ) : null}
            {lastReward && lastReward.catfoodEarned > 0 ? (
              <div className="bc-result-cf">
                🥫 +{lastReward.catfoodEarned} 貓罐頭{lastReward.ticketEarned ? ' · 🎫 +1 貓咪轉蛋券' : ''}
              </div>
            ) : null}
            {lastReward && lastReward.droppedItemIds && lastReward.droppedItemIds.length > 0 ? (
              <div className="bc-result-cf-drops">
                {lastReward.droppedItemIds.map((iid, k) => {
                  const it = itemsReq.data?.find((x) => x.id === iid);
                  return (
                    <span key={`${iid}-${k}`} className="bc-cf-drop-chip">
                      {it?.icon ? <img src={it.icon} alt="" /> : null}
                      獲得 {it?.name ?? `貓薄荷 #${iid}`} ×1
                    </span>
                  );
                })}
              </div>
            ) : null}
            {lastReward && lastReward.treasureDropped > 0 ? (
              <div className="bc-result-treasure">
                {TREASURE_ICONS[lastReward.treasureDropped]} 獲得 {TREASURE_NAMES[lastReward.treasureDropped]}
                {lastReward.treasureUpgraded ? '（NEW!）' : ''}
              </div>
            ) : null}
            {lastReward && typeof lastReward.unlockedCatAssetId === 'number' ? (
              <div className="bc-result-unlock-cat">
                {unitByAsset.get(lastReward.unlockedCatAssetId)?.icon ? (
                  <img src={unitByAsset.get(lastReward.unlockedCatAssetId)!.icon!} alt="" />
                ) : null}
                <span>
                  🎉 獲得新角色：{unitByAsset.get(lastReward.unlockedCatAssetId)?.name ?? `貓咪 #${lastReward.unlockedCatAssetId}`}！
                </span>
              </div>
            ) : null}
            {lastReward && typeof lastReward.unlockedTrueFormAssetId === 'number' ? (
              <div className="bc-result-unlock-cat">
                <span>
                  🌟 解鎖三階進化：{unitByAsset.get(lastReward.unlockedTrueFormAssetId)?.name ?? `貓咪 #${lastReward.unlockedTrueFormAssetId}`}！
                </span>
              </div>
            ) : null}
            {lastReward && typeof lastReward.dojoScore === 'number' ? (
              <div className="bc-result-dojo-box">
                <b>
                  🥋 道場結算積分：{lastReward.dojoScore.toLocaleString()}（{lastReward.dojoRankLabel}）
                  {lastReward.dojoNewRecord ? ' 🎉 NEW RECORD!' : ''}
                </b>
              </div>
            ) : null}
            <div className="bc-result-stats-strip">
              <span>⚔ 總輸出 {snapshot.totalDamageDealt.toLocaleString()}</span>
              <span>💀 擊殺 {snapshot.kills}</span>
              <span>🐱 出兵 {snapshot.catsDeployed}</span>
              <span>⏱ {Math.round(snapshot.frame / 30)}s</span>
            </div>
            <div className="bc-result-btns">
              <button
                type="button"
                className="bc-gold-btn"
                onClick={() => {
                  soundRef.current?.playSfxId(UI_SFX.confirm);
                  setRunToken((n) => n + 1);
                }}
              >
                再打一次
              </button>
              {snapshot.outcome === 'victory' && stageIdx + 1 < currentChapter.stages.length ? (
                <button
                  type="button"
                  className="bc-gold-btn primary"
                  onClick={() => {
                    soundRef.current?.playSfxId(UI_SFX.confirm);
                    onChangeStage(chapterIdx, stageIdx + 1);
                  }}
                >
                  下一關 →
                </button>
              ) : null}
              <button
                type="button"
                className="bc-gold-btn"
                onClick={() => {
                  soundRef.current?.playSfxId(UI_SFX.cancel);
                  onExitToMap();
                }}
              >
                返回世界地圖
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* PAUSE / OPTIONS MODAL (Stage select, Lineup, Upgrade, Audio, Dev Tools) */}
      {godToast ? <div className="bc-toast">{godToast}</div> : null}

      {godOpen && snapshot.outcome === 'playing' ? (
        <div className="bc-battle-overlay" onClick={() => setGodOpen(false)}>
          <div className="bc-god-modal" onClick={(e) => e.stopPropagation()}>
            <h2>⚡ 貓咪神（CAT GOD）· 奇蹟召喚</h2>
            <p className="bc-god-sub">
              持有貓罐頭：🥫 {save.sandboxMode ? '∞（沙盒免費）' : save.catfood}
            </p>
            <div className="bc-god-grid">
              {(
                [
                  { id: 'money', title: '💰 金錢滿溢', cost: 10, desc: '立即將戰鬥錢包補滿至上限！' },
                  { id: 'heal', title: '💚 治癒之光', cost: 10, desc: '全體己方貓咪回滿 HP 並解除所有負面狀態！' },
                  { id: 'wrath', title: '⚡ 神之憤怒', cost: 20, desc: '對全場敵人降下天雷傷害並強力擊退！' },
                  { id: 'babyBoom', title: '🔥 神速出擊', cost: 90, desc: '60 秒內全體貓咪 0円 且 0 冷卻無限召喚！' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="bc-god-miracle-btn"
                  onClick={() => {
                    const spend = spendCatfoodForMiracleInSave(save, m.cost);
                    if (!spend.ok) {
                      setGodToast(spend.error ?? '貓罐頭不足');
                      window.setTimeout(() => setGodToast(null), 2200);
                      return;
                    }
                    updateSave(() => spend.next);
                    if (engine && engine.castCatGodMiracle(m.id)) {
                      syncHud(engine);
                    }
                    setGodOpen(false);
                  }}
                >
                  <div className="bc-god-m-head">
                    <b>{m.title}</b>
                    <span>🥫 {save.sandboxMode ? 0 : m.cost}</span>
                  </div>
                  <p>{m.desc}</p>
                </button>
              ))}
            </div>
            <button type="button" className="bc-mini-dev" onClick={() => setGodOpen(false)}>
              關閉返回戰場
            </button>
          </div>
        </div>
      ) : null}

      {menuOpen ? (
        <div className="bc-modal-backdrop" onClick={() => setMenuOpen(false)}>
          <div className="bc-pause-dialog" onClick={(e) => e.stopPropagation()}>
            <h2>戰鬥選單</h2>
            <div className="bc-pause-row">
              <label>章節</label>
              <select
                value={chapterIdx}
                onChange={(e) => {
                  onChangeStage(Number(e.target.value), 0);
                }}
              >
                {chaptersReq.data.map((ch, idx) => (
                  <option key={ch.chapter} value={idx} disabled={!isStageUnlocked(save, ch.chapter, 0)}>
                    {ch.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="bc-pause-row">
              <label>關卡</label>
              <select value={stageIdx} onChange={(e) => onChangeStage(chapterIdx, Number(e.target.value))}>
                {currentChapter.stages.map((st) => {
                  const unlocked = isStageUnlocked(save, currentChapter.chapter, st.id);
                  const cleared = (save.clearedStages[st.code] ?? 0) > 0;
                  const tr = save.treasures[st.code] ?? 0;
                  return (
                    <option key={st.id} value={st.id} disabled={!unlocked}>
                      {unlocked ? '' : '🔒 '}#{String(st.id + 1).padStart(2, '0')} {st.name}
                      {cleared ? ' ✓' : ''} {TREASURE_ICONS[tr]}
                    </option>
                  );
                })}
              </select>
            </div>

            <div className="bc-pause-actions">
              <button type="button" className="bc-gold-btn primary" onClick={() => setMenuOpen(false)}>
                繼續戰鬥
              </button>
              <button
                type="button"
                className="bc-gold-btn"
                onClick={() => {
                  setRunToken((n) => n + 1);
                  setMenuOpen(false);
                }}
              >
                重新開始
              </button>
              <button type="button" className="bc-gold-btn" onClick={() => setMuted((v) => !v)}>
                聲音：{muted ? '已靜音' : '開啟'}
              </button>
              <button type="button" className="bc-gold-btn" onClick={onExitToMap}>
                返回世界地圖
              </button>
              <button type="button" className="bc-gold-btn" onClick={() => onNavigate('lineup')}>
                編隊 / 貓聯組
              </button>
              <button type="button" className="bc-gold-btn" onClick={() => onNavigate('upgrade')}>
                升級 / 進化 / 存檔
              </button>
              <button type="button" className="bc-gold-btn muted" onClick={() => onNavigate('data')}>
                開發檢查器 (Dev)
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

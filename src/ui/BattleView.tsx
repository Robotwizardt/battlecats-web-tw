import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadAnimByKey, pinAnimKeys, unpinAnimKeys, type LoadedAnimBundle } from '../engine/anim';
import { soundManager, UI_SFX, type AudioPrefs } from '../engine/audio/soundManager';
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
import { describeRestriction, validateLineupForRestriction } from '../game/restrictions';
import {
  applyAkuVictoryToSave,
  applyArchiveVictoryToSave,
  applyCatfruitVictoryToSave,
  applyDefeatXpToSave,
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
  useFreeBabyBoomInSave,
  type SaveData,
  type StageRewardResult,
} from '../game/saveStore';
import { applyTalentsToUnit } from '../game/talents';
import { applyTalentOrbsToUnit } from '../game/talentOrbs';
import type { ArchiveStageDef, BattleItemsLoadout, CannonDef, CatCombo, CatfruitStageDef, CharaGroupDef, DojoStageDef, Enemy, EventStageDef, GameItemDef, SolSubChapterDef, StageDef, TalentDef, TalentOrbDef, TalentOrbsData, TowerFloorDef, TreasureChapterDef, Unit } from '../game/types';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { SpriteNumber } from './ponos/SpriteNumber';
import { IMG001, IMG002, IMG004, IMG019_ITEMS } from './ponos/cuts';

const STEP_MS = 1000 / 30;
const CANVAS_W = 1280;
const CANVAS_H = 720;
const TREASURE_ICONS = ['', '[銅]', '[銀]', '[金]'];
const TREASURE_NAMES = ['', '粗製寶物(銅)', '普通寶物(銀)', '最高級寶物(金)'];

interface Props {
  save: SaveData;
  updateSave: (updater: (prev: SaveData) => SaveData) => void;
  chapterIdx: number;
  stageIdx: number;
  runToken: number;
  catfruitStage?: CatfruitStageDef | null;
  solRun?: { sub: SolSubChapterDef; stage: StageDef; crown: number } | null;
  eventStage?: EventStageDef | null;
  akuStage?: StageDef | null;
  towerFloor?: TowerFloorDef | null;
  dojoStage?: DojoStageDef | null;
  archiveStage?: ArchiveStageDef | null;
  battleItems?: BattleItemsLoadout;
  activeEnergyCost?: number;
  battleError?: string | null;
  isAdmin?: boolean;
  onRetryBattle: () => void;
  onChangeStage: (chapterIdx: number, stageIdx: number, energyCost: number, restrictionError?: string) => void;
  onRetreatBattle?: (canRefund: boolean) => void;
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

export function BattleView({ save, updateSave, chapterIdx, stageIdx, runToken, catfruitStage = null, solRun = null, eventStage = null, akuStage = null, towerFloor = null, dojoStage = null, archiveStage = null, battleItems, activeEnergyCost = 0, battleError = null, isAdmin = false, onRetryBattle, onChangeStage, onRetreatBattle, onExitToMap, onNavigate }: Props) {
  const unitsReq = useJson<Unit[]>('/data/units.json');
  const enemiesReq = useJson<Enemy[]>('/data/enemies.json');
  const chaptersReq = useJson<EoCChapterData[]>('/data/stages_eoc.json');
  const bgsReq = useJson<BgGradient[]>('/data/bgs.json');
  const combosReq = useJson<CatCombo[]>('/data/combos.json');
  const talentsReq = useJson<Record<string, TalentDef[]>>('/data/talents.json');
  const cannonsReq = useJson<CannonDef[]>('/data/cannons.json');
  const orbsReq = useJson<TalentOrbsData>('/data/talent_orbs.json');
  const itemsReq = useJson<GameItemDef[]>('/data/items.json');
  const treasuresReq = useJson<TreasureChapterDef[]>('/data/treasures.json');
  const charaGroupsReq = useJson<Record<string, CharaGroupDef>>('/data/charagroups.json');

  const [menuOpen, setMenuOpen] = useState(false);
  const [godOpen, setGodOpen] = useState(false);
  const [godToast, setGodToast] = useState<string | null>(null);
  const [audioPrefs, setAudioPrefs] = useState<AudioPrefs>(() => soundManager.getPrefs());
  const [speedMult, setSpeedMult] = useState<1 | 2 | 3>(battleItems?.speedUp ? 2 : 1);

  const [snapshot, setSnapshot] = useState<BattleSnapshot | null>(null);
  const [slots, setSlots] = useState<LineupSlotState[]>([]);
  const [lastReward, setLastReward] = useState<StageRewardResult | null>(null);
  const [defeatXpEarned, setDefeatXpEarned] = useState<number>(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<BattleEngine | null>(null);
  const lastBossBgmRef = useRef(false);
  const lastCannonReadyRef = useRef(false);
  const rewardClaimedRef = useRef(false);

  const assetsRef = useRef<BattleRenderAssets>({
    bgGradient: null,
    bgImage: null,
    enemyCastle: null,
    catCastle: null,
    img001: null,
    img002: null,
    img015: null,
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
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const pinchRef = useRef<{ active: boolean; startDist: number; startScale: number; anchorWorldX: number }>({
    active: false,
    startDist: 0,
    startScale: 0.58,
    anchorWorldX: 0,
  });

  // Load shared PONOS UI & FX atlases once
  useEffect(() => {
    let alive = true;
    void Promise.all([
      loadImageOptional('/assets/ui/img001_tw.png'),
      loadImageOptional('/assets/ui/img002_tw.png'),
      loadImageOptional('/assets/ui/img015.png'),
      loadAnimByKey('fx_soul').catch(() => null),
      loadAnimByKey('fx_cannon_castle').catch(() => null),
    ]).then(([i1, i2, i15, soul, cannonCastle]) => {
      if (!alive) return;
      assetsRef.current.img001 = i1;
      assetsRef.current.img002 = i2;
      assetsRef.current.img015 = i15;
      assetsRef.current.soulAnim = soul;
      assetsRef.current.cannonCastleAnim = cannonCastle;
    });
    return () => {
      alive = false;
    };
  }, []);

  // Shared audio preferences (kept in sync with every other screen via the singleton)
  useEffect(() => soundManager.subscribe(setAudioPrefs), []);

  useEffect(() => {
    return () => {
      soundManager.stopBgm();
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

  const itemById = useMemo(() => {
    const m = new Map<number, GameItemDef>();
    for (const it of itemsReq.data ?? []) m.set(it.id, it);
    return m;
  }, [itemsReq.data]);

  const orbById = useMemo(() => {
    const m = new Map<number, TalentOrbDef>();
    for (const orb of orbsReq.data?.orbs ?? []) m.set(orb.id, orb);
    return m;
  }, [orbsReq.data]);

  const droppedItemSummary = useMemo(() => {
    const raw = lastReward?.droppedItemIds;
    if (!raw || raw.length === 0) return [];
    const counts = new Map<number, number>();
    for (const id of raw) counts.set(id, (counts.get(id) ?? 0) + 1);
    return Array.from(counts.entries()).map(([itemId, count]) => ({ itemId, count }));
  }, [lastReward]);

  const activeLineup = useMemo(() => {
    const list: { unit: Unit; formIndex: number; level: number }[] = [];
    for (const aid of save.lineup) {
      if (aid === null) continue;
      const baseUnit = unitByAsset.get(aid);
      if (!baseUnit) continue;
      const fi = Math.min(save.catForms[aid] ?? 0, baseUnit.forms.length - 1);
      const lv = akuStage ? getAkuEffectiveCatLevel(save, aid) : getEffectiveCatLevel(save, aid);
      const u = applyTalentsToUnit(baseUnit, fi, talentsReq.data?.[String(aid)], save.catTalents[aid]);
      const withOrbs = applyTalentOrbsToUnit(u, fi, save.catEquippedOrbs?.[aid], orbsReq.data);
      list.push({ unit: withOrbs, formIndex: fi, level: lv });
    }
    return list;
  }, [save, unitByAsset, talentsReq.data, orbsReq.data, akuStage]);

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

  // Keep latest save/config in refs so mutating save (on Victory reward or Cat God spend) NEVER resets the running battle!
  const latestRef = useRef({
    save,
    updateSave,
    currentChapter,
    currentStage,
    activeLineup,
    activeCombos,
    enemiesMap,
    unitByAsset,
    bgs: bgsReq.data,
    aggregated,
    treasureBonuses,
    battleItems,
    cannons: cannonsReq.data,
    orbs: orbsReq.data,
    archiveStage,
    dojoStage,
    towerFloor,
    akuStage,
    eventStage,
    solRun,
    catfruitStage,
  });
  latestRef.current = {
    save,
    updateSave,
    currentChapter,
    currentStage,
    activeLineup,
    activeCombos,
    enemiesMap,
    unitByAsset,
    bgs: bgsReq.data,
    aggregated,
    treasureBonuses,
    battleItems,
    cannons: cannonsReq.data,
    orbs: orbsReq.data,
    archiveStage,
    dojoStage,
    towerFloor,
    akuStage,
    eventStage,
    solRun,
    catfruitStage,
  };

  const syncHud = useCallback((eng: BattleEngine) => {
    const snap = eng.getSnapshot();
    setSnapshot(snap);
    setSlots(eng.slots.map((s) => ({ ...s })));
    if (snap.bossBgmActive && !lastBossBgmRef.current && eng.stage.bossBgmId >= 0) {
      lastBossBgmRef.current = true;
      soundManager.playBgm(eng.stage.bossBgmId);
    }
    const isCannonReady = snap.cannonCharge >= snap.cannonMaxCharge && !snap.cannonBeam.active;
    if (isCannonReady && !lastCannonReadyRef.current) {
      lastCannonReadyRef.current = true;
      soundManager.playSfxId(UI_SFX.cannonReady, 0.9);
    } else if (!isCannonReady) {
      lastCannonReadyRef.current = false;
    }
    const cur = latestRef.current;
    if (snap.outcome === 'victory' && !rewardClaimedRef.current && cur.currentChapter && cur.currentStage) {
      rewardClaimedRef.current = true;
      const res = cur.archiveStage
        ? applyArchiveVictoryToSave(cur.save, cur.archiveStage, cur.aggregated.xpMult, Math.random, cur.battleItems)
        : cur.dojoStage
          ? applyDojoResultToSave(cur.save, cur.dojoStage, snap.dojoScore, cur.aggregated.xpMult, cur.battleItems)
        : cur.towerFloor
          ? applyTowerVictoryToSave(cur.save, cur.towerFloor, cur.aggregated.xpMult, Math.random, cur.battleItems)
        : cur.akuStage
          ? applyAkuVictoryToSave(cur.save, cur.akuStage, cur.aggregated.xpMult, Math.random, cur.battleItems)
        : cur.eventStage
          ? applyEventVictoryToSave(cur.save, cur.eventStage, cur.aggregated.xpMult, Math.random, cur.battleItems)
        : cur.solRun
          ? applySolVictoryToSave(cur.save, cur.solRun.sub, cur.solRun.stage, cur.solRun.crown, cur.aggregated.xpMult, Math.random, cur.battleItems)
        : cur.catfruitStage
          ? applyCatfruitVictoryToSave(cur.save, cur.catfruitStage, cur.aggregated.xpMult, Math.random, cur.battleItems)
          : applyStageVictoryToSave(cur.save, cur.currentChapter.chapter, cur.currentStage, cur.aggregated.xpMult, Math.random, cur.battleItems, snap.frame);
      setLastReward(res.reward);
      cur.updateSave(() => res.next);
    }
    if (eng.outcome === 'defeat' && !rewardClaimedRef.current && cur.currentChapter && cur.currentStage) {
      rewardClaimedRef.current = true;
      const dmgRatio =
        eng.enemyBaseMaxHp > 0
          ? Math.max(0, Math.min(1, 1 - eng.enemyBaseHp / eng.enemyBaseMaxHp))
          : 0;
      const res = applyDefeatXpToSave(
        cur.save,
        cur.currentStage.energy || 10,
        dmgRatio,
        cur.aggregated.xpMult,
      );
      cur.updateSave(() => res.next);
      setDefeatXpEarned(res.xpEarned);
    }
  }, []);

  const isMainlineMode =
    !archiveStage && !dojoStage && !towerFloor && !akuStage && !eventStage && !solRun && !catfruitStage;
  const isMainlineStory = isMainlineMode && currentChapter?.saga === 'eoc';
  const isFreeBabyBoom = !save.sandboxMode && isMainlineStory && chapterIdx === 0 && !save.freeBabyBoomUsed;
  const workerUnlocked = save.sandboxMode || (save.clearedStages['eoc1-00'] ?? 0) > 0;
  const cannonUnlocked = save.sandboxMode || (save.clearedStages['eoc1-01'] ?? 0) > 0;

  const dataReady = Boolean(
    currentChapter &&
      currentStage &&
      activeLineup.length > 0 &&
      enemiesMap.size > 0 &&
      cannonsReq.data &&
      orbsReq.data &&
      treasuresReq.data &&
      combosReq.data &&
      talentsReq.data,
  );
  const battleKey = [
    chapterIdx,
    stageIdx,
    archiveStage?.code ?? '',
    dojoStage?.id ?? '',
    towerFloor?.id ?? '',
    akuStage?.code ?? '',
    eventStage?.code ?? '',
    solRun ? `${solRun.sub.id}:${solRun.stage.code}:${solRun.crown}` : '',
    catfruitStage?.id ?? '',
    runToken,
  ].join('|');

  // Initialize battle engine ONLY when data becomes ready or the selected stage / runToken changes!
  useEffect(() => {
    if (!dataReady) return;
    const cur = latestRef.current;
    if (!cur.currentChapter || !cur.currentStage || cur.activeLineup.length === 0 || cur.enemiesMap.size === 0) return;

    let alive = true;
    const animDurations = new Map<string, number>();

    const archiveCostMult =
      cur.archiveStage?.outbreakChapter === 0 ? 1.0 : cur.archiveStage?.outbreakChapter === 2 ? 2.0 : 1.5;

    // Ototo Base foundation (基座) & style (裝飾) currently equipped by the player.
    const foundationType = cur.save.equippedFoundation ?? 0;
    const styleType = cur.save.equippedStyle ?? 0;
    const foundationDef = cur.cannons?.find((c) => c.id === foundationType) ?? null;
    const styleDef = cur.cannons?.find((c) => c.id === styleType) ?? null;

    const engine = new BattleEngine({
      stage: cur.currentStage,
      lineup: cur.activeLineup,
      enemies: cur.enemiesMap,
      units: cur.unitByAsset,
      animDurations,
      seed: 157000 + cur.currentChapter.chapter * 1000 + cur.currentStage.id * 31 + runToken,
      chapterCostMult: cur.archiveStage
        ? archiveCostMult
        : cur.dojoStage || cur.towerFloor || cur.akuStage || cur.eventStage || cur.solRun || cur.catfruitStage
          ? 1.5
          : cur.currentChapter.costMult,
      chapterEnemyMult: cur.solRun
        ? (cur.solRun.sub.crownMults[cur.solRun.crown - 1] ?? 100) / 100
        : cur.archiveStage || cur.dojoStage || cur.towerFloor || cur.akuStage || cur.eventStage || cur.catfruitStage
          ? 1.0
          : cur.currentChapter.enemyMult,
      // Ototo cannon castle bonus adds cleanly on top of aggregated.battle.baseHpFlat (Tech Base HP + Treasures)
      catBaseHp: Math.max(0, ((cur.save.cannonLevels[0] ?? 1) - 1) * 400),
      bonuses: cur.aggregated.battle,
      battleItems: cur.battleItems,
      cannonType: cur.save.equippedCannon ?? 0,
      cannonLevel: cur.save.cannonLevels[cur.save.equippedCannon ?? 0] ?? 1,
      foundationType,
      foundationLevel: cur.save.foundationLevels?.[foundationType] ?? 0,
      foundationTrait: foundationDef?.foundationTrait ?? null,
      styleType,
      styleLevel: cur.save.styleLevels?.[styleType] ?? 0,
      styleEffect: styleDef?.styleEffect ?? null,
      workerUnlocked: cur.save.sandboxMode || (cur.save.clearedStages['eoc1-00'] ?? 0) > 0,
      cannonUnlocked: cur.save.sandboxMode || (cur.save.clearedStages['eoc1-01'] ?? 0) > 0,
      timeLimitFrames: cur.dojoStage ? cur.dojoStage.timeLimitSeconds * 30 : 0,
      onEvent: (ev) => soundManager.playEvent(ev),
    });
    engineRef.current = engine;
    lastBossBgmRef.current = false;
    lastCannonReadyRef.current = false;
    rewardClaimedRef.current = false;
    setDefeatXpEarned(0);
    setLastReward(null);
    setMenuOpen(false);
    setGodOpen(false);
    syncHud(engine);

    soundManager.playBgm(typeof cur.currentStage.bgmId === 'number' && cur.currentStage.bgmId >= 0 ? cur.currentStage.bgmId : 3);
    if (cur.activeCombos.length > 0) {
      soundManager.playSfxId(UI_SFX.combo, 0.85);
    }

    const visibleWorld = CANVAS_W / cameraRef.current.scale;
    const maxOffset = Math.max(0, engine.stageWidth - visibleWorld);
    cameraRef.current.offsetX = Math.max(0, Math.min(maxOffset, engine.catBaseX - visibleWorld + 260));

    const bgGrad = cur.bgs?.find((b) => b.id === cur.currentStage!.bgId) ?? cur.bgs?.[0] ?? null;
    assetsRef.current.bgGradient = bgGrad;

    const bgImgId = bgGrad?.imageId ?? cur.currentStage.bgId;
    const bgUrl = `/assets/ui/bg${String(bgImgId).padStart(3, '0')}.png`;
    // Authentic TW EoC castle mapping: Taiwan (stage 0) has twIndex=45 -> ec045_tw.png (not Alaska ec000_tw.png!)
    const isMainlineEoc =
      !cur.archiveStage &&
      !cur.dojoStage &&
      !cur.towerFloor &&
      !cur.akuStage &&
      !cur.eventStage &&
      !cur.solRun &&
      !cur.catfruitStage &&
      cur.currentChapter.saga === 'eoc' &&
      typeof cur.currentStage.twIndex === 'number';
    const isMainlineChapter =
      !cur.archiveStage &&
      !cur.dojoStage &&
      !cur.towerFloor &&
      !cur.akuStage &&
      !cur.eventStage &&
      !cur.solRun &&
      !cur.catfruitStage;
    const resolvedCastleId = isMainlineEoc ? cur.currentStage.twIndex! : Math.max(0, cur.currentStage.castleId ?? 0);
    // Authentic PONOS castle mapping: Mainline EoC/ItF/CotC use ecNNN_tw.png (0..48), while ALL Legend/Event/Prison/Special stages use rcNNN.png (0..185+, e.g. rc095.png 14th Anniv Gift Castle)
    const enemyCastleUrl = isMainlineChapter
      ? `/assets/ui/ec${String(resolvedCastleId).padStart(3, '0')}_tw.png`
      : `/assets/ui/rc${String(resolvedCastleId).padStart(3, '0')}.png`;
    const catCastleUrl = `/assets/ui/cat_castle_000.png`;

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
    for (const s of engine.slots) {
      keys.add(s.animKey);
      if (s.conjureSpiritId) {
        keys.add(`cat_${String(s.conjureSpiritId).padStart(3, '0')}_f`);
      }
    }
    for (const w of cur.currentStage.waves) {
      keys.add(`enemy_${String(w.enemyId).padStart(3, '0')}_e`);
    }

    // Pin active stage animation keys in global LRU cache & drop stale entries locally
    const pinnedKeys = [...keys];
    pinAnimKeys(pinnedKeys);
    for (const oldKey of [...assetsRef.current.anims.keys()]) {
      if (!keys.has(oldKey)) assetsRef.current.anims.delete(oldKey);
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
      unpinAnimKeys(pinnedKeys);
    };
  }, [dataReady, battleKey, runToken, syncHud]);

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
            if (hudTick >= 3 || engine.outcome !== 'playing') {
              hudTick = 0;
              syncHud(engine);
            }
          }
        }

        const canvas = canvasRef.current;
        if (canvas) {
          const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
          const targetW = Math.round(CANVAS_W * dpr);
          const targetH = Math.round(CANVAS_H * dpr);
          if (canvas.width !== targetW || canvas.height !== targetH) {
            canvas.width = targetW;
            canvas.height = targetH;
          }
          const ctx = canvas.getContext('2d');
          if (ctx) {
            renderBattleCanvas(
              ctx,
              engine,
              assetsRef.current,
              cameraRef.current,
              engine.slots.length > 5,
              CANVAS_W,
              CANVAS_H,
            );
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
      soundManager.unlockFromGesture();
      const engine = engineRef.current;
      if (!engine) return;

      if (godOpen) {
        if (e.key === 'Escape') {
          setGodOpen(false);
          soundManager.playSfxId(UI_SFX.cancel);
        }
        return;
      }
      if (e.key === 'Escape' || e.key === 'p' || e.key === 'P') {
        if (engine.outcome !== 'playing') return;
        setMenuOpen((v) => !v);
        soundManager.playSfxId(UI_SFX.tap);
        return;
      }
      if (menuOpen) return;

      if (e.key >= '1' && e.key <= '9') {
        const idx = Number(e.key) - 1;
        if (engine.spawnSlot(idx)) syncHud(engine);
        else soundManager.playSfxId(UI_SFX.error, 0.5);
      } else if (e.key === '0') {
        if (engine.spawnSlot(9)) syncHud(engine);
        else soundManager.playSfxId(UI_SFX.error, 0.5);
      } else if (e.key === 'q' || e.key === 'Q') {
        if (engine.upgradeWallet()) syncHud(engine);
      } else if (e.code === 'Space') {
        e.preventDefault();
        if (engine.fireCannon()) syncHud(engine);
      } else if (e.key === 'r' || e.key === 'R') {
        onRetryBattle();
      } else if (e.key === 'm' || e.key === 'M') {
        soundManager.setMuted(!soundManager.isMuted());
      } else if (e.key === '=' || e.key === '+') {
        cameraRef.current.scale = Math.min(1.05, +(cameraRef.current.scale + 0.08).toFixed(2));
      } else if (e.key === '-' || e.key === '_') {
        cameraRef.current.scale = Math.max(0.38, +(cameraRef.current.scale - 0.08).toFixed(2));
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [menuOpen, godOpen, onRetryBattle, syncHud]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    soundManager.unlockFromGesture();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore synthetic events
    }
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (pointersRef.current.size === 2) {
      const [p1, p2] = [...pointersRef.current.values()];
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const rect = e.currentTarget.getBoundingClientRect();
      const stageScale = rect.width > 0 ? rect.width / CANVAS_W : 1;
      const midCanvasX = ((p1.x + p2.x) / 2 - rect.left) / stageScale;
      const cam = cameraRef.current;
      dragRef.current.active = false;
      pinchRef.current = {
        active: true,
        startDist: Math.max(10, dist),
        startScale: cam.scale,
        anchorWorldX: cam.offsetX + midCanvasX / cam.scale,
      };
      return;
    }

    if (pointersRef.current.size === 1) {
      pinchRef.current.active = false;
      dragRef.current = {
        active: true,
        startX: e.clientX,
        startOffset: cameraRef.current.offsetX,
      };
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!engineRef.current) return;
    if (pointersRef.current.has(e.pointerId)) {
      pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }
    const rect = e.currentTarget.getBoundingClientRect();
    const stageScale = rect.width > 0 ? rect.width / CANVAS_W : 1;
    const cam = cameraRef.current;

    if (pinchRef.current.active && pointersRef.current.size >= 2) {
      const [p1, p2] = [...pointersRef.current.values()];
      const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
      const ratio = dist / pinchRef.current.startDist;
      const nextScale = Math.max(0.38, Math.min(1.05, +(pinchRef.current.startScale * ratio).toFixed(3)));
      const midCanvasX = ((p1.x + p2.x) / 2 - rect.left) / stageScale;
      cam.scale = nextScale;
      const maxOffset = Math.max(0, engineRef.current.stageWidth - CANVAS_W / nextScale);
      cam.offsetX = Math.max(0, Math.min(maxOffset, pinchRef.current.anchorWorldX - midCanvasX / nextScale));
      return;
    }

    if (!dragRef.current.active) return;
    const dx = (e.clientX - dragRef.current.startX) / stageScale;
    const visibleWorld = CANVAS_W / cam.scale;
    const maxOffset = Math.max(0, engineRef.current.stageWidth - visibleWorld);
    cam.offsetX = Math.max(0, Math.min(maxOffset, dragRef.current.startOffset - dx / cam.scale));
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(e.pointerId);
    if (pointersRef.current.size < 2) {
      pinchRef.current.active = false;
    }
    if (pointersRef.current.size === 1) {
      const [remaining] = [...pointersRef.current.values()];
      dragRef.current = {
        active: true,
        startX: remaining.x,
        startOffset: cameraRef.current.offsetX,
      };
    } else {
      dragRef.current.active = false;
    }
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

  if (unitsReq.data && activeLineup.length === 0) {
    return (
      <div className="bc-screen-center">
        <div className="ponos-native-dialog" style={{ maxWidth: 440, textAlign: 'center' }}>
          <h2>無法出擊</h2>
          <p className="ponos-native-desc">目前出擊編隊沒有任何貓咪，請先前往編隊加入至少 1 隻貓咪。</p>
          <div className="ponos-dialog-btns">
            <button type="button" className="bc-gold-btn primary" onClick={() => onNavigate('lineup')}>
              前往編隊
            </button>
            <button type="button" className="bc-gold-btn" onClick={onExitToMap}>
              返回地圖
            </button>
          </div>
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
    <div className="bc-battle-root" onPointerDown={() => soundManager.unlockFromGesture()}>
      <canvas
        ref={canvasRef}
        width={CANVAS_W}
        height={CANVAS_H}
        className="bc-battle-canvas"
        style={{ touchAction: 'none' }}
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

      {/* TOP-LEFT: 1:1 Android 13 — ONLY (||) Pause + Plain Gold-Outlined Stage Name */}
      <div className="bc-hud-tl">
        <button
          type="button"
          className="bc-sprite-btn"
          title="選單 / 暫停 (Esc)"
          onClick={() => {
            if (snapshot.outcome !== 'playing') return;
            soundManager.playSfxId(UI_SFX.tap);
            setMenuOpen(true);
          }}
        >
          <SpriteCut cut={IMG002.optionsBtn} scale={1.06} />
        </button>

        <span className="bc-official-stage-title">{currentStage.name}</span>
        {snapshot.maxCats < 50 ? (
          <span
            className={`bc-battle-cap-pill ${snapshot.catCount >= snapshot.maxCats ? 'full' : ''}`}
            title="本關卡限制同時出擊上限"
          >
            出擊 {snapshot.catCount}/{snapshot.maxCats}
          </span>
        ) : null}

        {battleItems?.catCpu ? (
          <button
            type="button"
            className={`bc-hud-item-toggle ${snapshot.catCpuEnabled ? 'on' : 'off'}`}
            title="切換貓型電腦 AI 出兵 ON/OFF"
            onClick={() => {
              if (!engine) return;
              soundManager.playSfxId(UI_SFX.tap);
              engine.setCatCpuEnabled(!snapshot.catCpuEnabled);
              syncHud(engine);
            }}
          >
            <SpriteCut cut={snapshot.catCpuEnabled ? IMG019_ITEMS.on[3] : IMG019_ITEMS.off[3]} scale={0.44} />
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
              soundManager.playSfxId(UI_SFX.tap);
              engine.setSniperEnabled(!snapshot.sniperEnabled);
              syncHud(engine);
            }}
          >
            <SpriteCut cut={snapshot.sniperEnabled ? IMG019_ITEMS.on[5] : IMG019_ITEMS.off[5]} scale={0.44} />
            <span>{snapshot.sniperEnabled ? `${Math.ceil(snapshot.sniperCooldown / 30)}s` : 'OFF'}</span>
          </button>
        ) : null}

        {battleItems?.richCat ? <span className="bc-hud-active-chip">土豪貓</span> : null}
        {battleItems?.treasureRadar ? <span className="bc-hud-active-chip">寶物雷達</span> : null}
        {battleItems?.catJobs ? <span className="bc-hud-active-chip">XP×1.5</span> : null}

        {snapshot.babyBoomTimer > 0 ? (
          <span className="bc-hud-babyboom-pill">
            神速出擊 {Math.ceil(snapshot.babyBoomTimer / 30)}s（0元/0CD）
          </span>
        ) : null}

        {snapshot.timeLimitFrames > 0 ? (
          <span className="bc-hud-dojo-pill">
            ⏱ {String(Math.floor(Math.ceil(snapshot.timeLeftFrames / 30) / 60)).padStart(2, '0')}:
            {String(Math.ceil(snapshot.timeLeftFrames / 30) % 60).padStart(2, '0')} · 得分{' '}
            {snapshot.dojoScore.toLocaleString()}
          </span>
        ) : null}
      </div>

      {/* TOP-RIGHT: 1:1 Android 13 — Big Gold Money Digits + Circular SPEED UP Button Directly Beneath! */}
      <div className="bc-hud-tr real-1to1">
        <SpriteNumber
          value={`${snapshot.money}/${snapshot.walletMax}円`}
          font={walletFull ? 'moneyBigGlow' : 'moneyBig'}
          scale={0.96}
          gap={-3}
        />

        <div className="bc-hud-tr-sub">
          <button
            type="button"
            className={`bc-real-speedup-btn ${speedMult > 1 ? 'on' : 'off'}`}
            title={battleItems?.speedUp || save.sandboxMode ? '加速 (1x / 2x / 3x)' : '加速 (1x / 2x)'}
            onClick={() => {
              soundManager.playSfxId(UI_SFX.tap);
              const allow3x = Boolean(battleItems?.speedUp || save.sandboxMode);
              setSpeedMult((s) => (s === 1 ? 2 : s === 2 && allow3x ? 3 : 1));
            }}
          >
            <SpriteCut cut={speedMult > 1 ? IMG019_ITEMS.on[0] : IMG019_ITEMS.off[0]} scale={1.04} />
            {speedMult > 1 ? <span className="bc-speed-mult-badge">{speedMult}×</span> : null}
          </button>

          {!dojoStage && !towerFloor && !akuStage && !eventStage && !solRun && !catfruitStage && (save.clearedStages['eoc1-02'] || save.sandboxMode) ? (
            <button
              type="button"
              className="bc-god-sprite-btn"
              title="召喚貓咪神奇蹟（消耗貓罐頭）"
              onClick={() => {
                soundManager.playSfxId(UI_SFX.tap);
                setGodOpen(true);
              }}
            >
              <SpriteCut cut={IMG002.godBg} scale={0.44} />
              <span className="bc-god-icon-inner">
                <SpriteCut cut={IMG002.godIcon} scale={0.58} />
              </span>
            </button>
          ) : null}
        </div>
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

      {snapshot.outcome === 'playing' && snapshot.catCount >= snapshot.maxCats ? (
        <div className={`bc-battle-cap-banner ${useTwoRows ? '' : 'one-row'}`} role="status">
          無法再出擊了！（{snapshot.catCount}/{snapshot.maxCats}）
        </div>
      ) : null}

      {/* BOTTOM HUD BAR: Left Worker Cat + Center 2x5 Deploy Slots + Right Cat Cannon */}
      <div className="bc-hud-bottom">
        {/* BOTTOM-LEFT: Authentic img002_tw Worker Cat Wallet Button (hidden on Day-1 Stage 1 just like real APK 14_victory.png!) */}
        {workerUnlocked ? (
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
        ) : (
          <div className="bc-worker-btn locked-hidden" aria-hidden="true" />
        )}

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
            const conjureReady = Boolean(slot.conjureReady && snapshot.outcome === 'playing');
            const affordable = snapshot.money >= slot.cost && snapshot.outcome === 'playing';
            const onCd = slot.cooldownLeft > 0;
            const ready =
              conjureReady ||
              (affordable &&
                !onCd &&
                snapshot.catCount < snapshot.maxCats &&
                (engine ? engine.canSpawnSlot(slot.slotIndex) : true));
            const cdRatio = onCd ? 1 - slot.cooldownLeft / Math.max(1, slot.cooldownMax) : 1;

            return (
              <button
                key={slot.slotIndex}
                type="button"
                className={`bc-deploy-slot ${ready ? 'ready' : 'locked'} ${conjureReady ? 'conjure-ready' : ''}`}
                onClick={() => {
                  if (engine && engine.spawnSlot(slot.slotIndex)) {
                    syncHud(engine);
                  } else {
                    soundManager.playSfxId(UI_SFX.error, 0.5);
                  }
                }}
                title={conjureReady ? `發動召喚：${slot.name}` : `${slot.name} Lv.${slot.level} (${slot.cost}元)`}
              >
                <div className="bc-slot-frame">
                  {slot.icon ? (
                    <img src={slot.icon} alt={slot.name} draggable={false} className="bc-slot-uni" />
                  ) : (
                    <span className="bc-slot-fallback">{slot.name}</span>
                  )}
                  {!ready ? <div className="bc-slot-dim" /> : null}
                  {conjureReady ? (
                    <div className="bc-slot-conjure-badge">召喚!</div>
                  ) : onCd ? (
                    <div className="bc-slot-cd-track real-1to1">
                      <div className="bc-slot-cd-fill real-1to1" style={{ width: `${Math.round(cdRatio * 100)}%` }} />
                    </div>
                  ) : (
                    <div className="bc-slot-price">
                      <SpriteNumber
                        value={`${slot.cost}円`}
                        font={ready ? 'moneySmall' : 'moneySmallDim'}
                        scale={0.82}
                        gap={-2}
                      />
                    </div>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* BOTTOM-RIGHT: Authentic img002_tw Cat Cannon Button + 10-step rising gauge (hidden until unlocked in EoC1 Stage 2!) */}
        {cannonUnlocked ? (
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
            {cannonReady ? (
              <span className="bc-cannon-label">
                <SpriteCut cut={cannonBlink ? IMG002.cannonFontBlink : IMG002.cannonFont} scale={0.86} />
              </span>
            ) : null}
          </button>
        ) : (
          <div className="bc-cannon-btn locked-hidden" aria-hidden="true" />
        )}
      </div>

      {/* 1:1 Android 13 VICTORY / DEFEAT OVERLAY (No dark modal box! Battlefield stays visible with full-width navy XP ribbon!) */}
      {snapshot.outcome !== 'playing' ? (
        <div className="bc-real-result-overlay">
          <div className="bc-real-result-banner">
            <SpriteCut
              cut={snapshot.outcome === 'victory' ? IMG004.victoryBanner : IMG004.defeatBanner}
              scale={1.1}
            />
            {snapshot.outcome === 'defeat' && defeatXpEarned > 0 ? (
              <div
                style={{
                  width: 'fit-content',
                  margin: '6px auto 0',
                  padding: '5px 18px',
                  border: '2px solid #7a4a12',
                  borderRadius: 999,
                  background: 'linear-gradient(180deg, #fff7d6 0%, #f3cf63 52%, #d99b1f 100%)',
                  boxShadow: '0 3px 0 #7a4a12, 0 5px 12px rgba(0, 0, 0, 0.38)',
                  color: '#4a2500',
                  fontSize: 20,
                  fontWeight: 900,
                  letterSpacing: 0.5,
                  whiteSpace: 'nowrap',
                  textShadow: '0 1px 0 rgba(255, 255, 255, 0.7)',
                }}
              >
                敗北保底經驗值 +{defeatXpEarned.toLocaleString()} XP
              </div>
            ) : null}
          </div>
          {lastReward ? (
            <div className="bc-real-xp-ribbon">
              <span className="ribbon-zh">獲得</span>
              <SpriteNumber value={String(lastReward.xpEarned)} font="moneyBig" scale={0.94} gap={-2} />
              <span className="ribbon-zh">經驗值!!</span>
              {lastReward.catfoodEarned > 0 ? <span className="ribbon-bonus">貓罐頭 +{lastReward.catfoodEarned}</span> : null}
              {lastReward.rareTicketsEarned && lastReward.rareTicketsEarned > 0 ? (
                <span className="ribbon-bonus">稀有轉蛋券 +{lastReward.rareTicketsEarned}</span>
              ) : lastReward.ticketEarned ? (
                <span className="ribbon-bonus">貓咪轉蛋券 +1</span>
              ) : null}
              {lastReward.treasureDropped > 0 ? (
                <span className="ribbon-bonus">
                  {TREASURE_ICONS[lastReward.treasureDropped]} {TREASURE_NAMES[lastReward.treasureDropped]}
                </span>
              ) : null}
              {typeof lastReward.unlockedCatAssetId === 'number' ? (
                <span className="ribbon-bonus">
                  解鎖 {unitByAsset.get(lastReward.unlockedCatAssetId)?.name ?? `貓咪 #${lastReward.unlockedCatAssetId}`}
                </span>
              ) : null}
              {typeof lastReward.unlockedTrueFormAssetId === 'number' ? (
                <span className="ribbon-bonus">
                  三階解鎖{' '}
                  {unitByAsset.get(lastReward.unlockedTrueFormAssetId)?.forms[2]?.name ??
                    unitByAsset.get(lastReward.unlockedTrueFormAssetId)?.name ??
                    `貓咪 #${lastReward.unlockedTrueFormAssetId}`}
                </span>
              ) : null}
              {droppedItemSummary.map(({ itemId, count }) => {
                const it = itemById.get(itemId);
                return (
                  <span key={`drop-${itemId}`} className="ribbon-bonus">
                    {it?.name ?? `道具 #${itemId}`} ×{count}
                  </span>
                );
              })}
              {typeof lastReward.droppedOrbId === 'number' ? (
                <span className="ribbon-bonus">
                  本能玉 {orbById.get(lastReward.droppedOrbId)?.name ?? `#${lastReward.droppedOrbId}`}
                </span>
              ) : null}
              {typeof lastReward.dojoScore === 'number' ? (
                <span className="ribbon-bonus">道場 {lastReward.dojoScore.toLocaleString()} ({lastReward.dojoRankLabel})</span>
              ) : null}
              {typeof lastReward.timedScore === 'number' ? (
                <span className="ribbon-bonus timed">限時分數 {lastReward.timedScore.toLocaleString()}</span>
              ) : null}
              {(lastReward.timedRewardsClaimed ?? []).map((r) => (
                <span key={`timed-${r.score}-${r.itemId}`} className="ribbon-bonus timed-reward">
                  {r.label}
                </span>
              ))}
            </div>
          ) : null}
          <div className="bc-real-result-actions">
            {snapshot.outcome === 'defeat' && !snapshot.noContinues ? (
              <button
                type="button"
                className="bc-gold-btn continue-btn"
                onClick={() => {
                  if (!engine) return;
                  const spend = spendCatfoodForMiracleInSave(save, 30);
                  if (!spend.ok) {
                    soundManager.playSfxId(UI_SFX.error, 0.7);
                    setGodToast(spend.error ?? '貓罐頭不足（續關需 30 罐頭）');
                    window.setTimeout(() => setGodToast(null), 2200);
                    return;
                  }
                  updateSave(() => spend.next);
                  if (engine.continueBattle()) {
                    setMenuOpen(false);
                    rewardClaimedRef.current = false;
                    setDefeatXpEarned(0);
                    soundManager.playSfxId(UI_SFX.confirm);
                    syncHud(engine);
                  }
                }}
              >
                復活續關（{save.sandboxMode ? '免費' : '30 罐頭'}）
              </button>
            ) : null}
            <button
              type="button"
              className="bc-gold-btn"
              onClick={() => {
                setMenuOpen(false);
                soundManager.playSfxId(UI_SFX.confirm);
                onRetryBattle();
              }}
            >
              再打一次
            </button>
            <button
              type="button"
              className="bc-gold-btn primary wide-ok"
              onClick={() => {
                soundManager.playSfxId(UI_SFX.confirm);
                onExitToMap();
              }}
            >
              OK
            </button>
            {isMainlineMode && snapshot.outcome === 'victory' && stageIdx + 1 < currentChapter.stages.length ? (
              <button
                type="button"
                className="bc-gold-btn"
                onClick={() => {
                  const nextSt = currentChapter.stages[stageIdx + 1];
                  const restCheck = save.sandboxMode
                    ? { ok: true, errors: [] }
                    : validateLineupForRestriction(save.lineup, save.catForms, unitByAsset, currentChapter.costMult, nextSt.restriction, charaGroupsReq.data);
                  const errMsg = !restCheck.ok
                    ? `編隊不符出擊限制（${describeRestriction(nextSt.restriction, charaGroupsReq.data).join(' / ')}）：${restCheck.errors[0] ?? ''}`
                    : undefined;
                  setMenuOpen(false);
                  soundManager.playSfxId(UI_SFX.confirm);
                  onChangeStage(chapterIdx, stageIdx + 1, nextSt.energy || 0, errMsg);
                }}
              >
                下一關 →
              </button>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* PAUSE / OPTIONS MODAL (Stage select, Lineup, Upgrade, Audio, Dev Tools) */}
      {godToast || battleError ? <div className="bc-toast">{godToast ?? battleError}</div> : null}

      {godOpen && snapshot.outcome === 'playing' ? (
        <div className="bc-modal-backdrop" onClick={() => setGodOpen(false)}>
          <div className="bc-god-modal" onClick={(e) => e.stopPropagation()}>
            <h2>貓咪神（CAT GOD）· 奇蹟召喚</h2>
            <p className="bc-god-sub">
              持有貓罐頭：{save.sandboxMode ? '∞（沙盒免費）' : save.catfood}
            </p>
            <div className="bc-god-grid">
              {(
                [
                  { id: 'money', title: '金錢滿溢', cost: 10, desc: '立即將戰鬥錢包補滿至上限！' },
                  { id: 'heal', title: '治癒之光', cost: 10, desc: '全體己方貓咪回滿 HP 並解除所有負面狀態！' },
                  { id: 'wrath', title: '神之憤怒', cost: 20, desc: '對全場敵人降下天雷傷害並強力擊退！' },
                  { id: 'babyBoom', title: '神速出擊', cost: 90, desc: '60 秒內全體貓咪 0元 且 0 冷卻無限召喚！' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  className="bc-god-miracle-btn"
                  onClick={() => {
                    if (m.id === 'babyBoom' && isFreeBabyBoom) {
                      const free = useFreeBabyBoomInSave(save);
                      if (!free.ok) {
                        setGodToast('首次免費神速出擊已使用');
                        window.setTimeout(() => setGodToast(null), 2200);
                        return;
                      }
                      updateSave(() => free.next);
                    } else {
                      const spend = spendCatfoodForMiracleInSave(save, m.cost);
                      if (!spend.ok) {
                        setGodToast(spend.error ?? '貓罐頭不足');
                        window.setTimeout(() => setGodToast(null), 2200);
                        return;
                      }
                      updateSave(() => spend.next);
                    }
                    if (engine && engine.castCatGodMiracle(m.id)) {
                      syncHud(engine);
                    }
                    setGodOpen(false);
                  }}
                >
                  <div className="bc-god-m-head">
                    <b>{m.title}</b>
                    <span>
                      {m.id === 'babyBoom' && isFreeBabyBoom
                        ? '首次免費 (0 罐頭)'
                        : `貓罐頭 ${save.sandboxMode ? 0 : m.cost}`}
                    </span>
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

      {menuOpen && snapshot.outcome === 'playing' ? (
        <div className="bc-modal-backdrop" onClick={() => setMenuOpen(false)}>
          <div className="ponos-native-dialog bc-pause-native" onClick={(e) => e.stopPropagation()}>
            <h2>戰鬥選單</h2>
            {isMainlineMode ? (
              <>
                <div className="bc-pause-row">
                  <label>章節</label>
                  <select
                    value={chapterIdx}
                    onChange={(e) => {
                      const nextChIdx = Number(e.target.value);
                      const nextCh = chaptersReq.data?.[nextChIdx];
                      const nextSt = nextCh?.stages[0];
                      if (!nextCh || !nextSt) return;
                      const restCheck = save.sandboxMode
                        ? { ok: true, errors: [] }
                        : validateLineupForRestriction(save.lineup, save.catForms, unitByAsset, nextCh.costMult, nextSt.restriction, charaGroupsReq.data);
                      const errMsg = !restCheck.ok ? `編隊不符出擊限制：${restCheck.errors[0] ?? ''}` : undefined;
                      if (!errMsg) setMenuOpen(false);
                      onChangeStage(nextChIdx, 0, nextSt.energy || 0, errMsg);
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
                  <select
                    value={stageIdx}
                    onChange={(e) => {
                      const nextStIdx = Number(e.target.value);
                      const nextSt = currentChapter.stages[nextStIdx];
                      if (!nextSt) return;
                      const restCheck = save.sandboxMode
                        ? { ok: true, errors: [] }
                        : validateLineupForRestriction(save.lineup, save.catForms, unitByAsset, currentChapter.costMult, nextSt.restriction, charaGroupsReq.data);
                      const errMsg = !restCheck.ok ? `編隊不符出擊限制：${restCheck.errors[0] ?? ''}` : undefined;
                      if (!errMsg) setMenuOpen(false);
                      onChangeStage(chapterIdx, nextStIdx, nextSt.energy || 0, errMsg);
                    }}
                  >
                    {currentChapter.stages.map((st) => {
                      const unlocked = isStageUnlocked(save, currentChapter.chapter, st.id);
                      const cleared = (save.clearedStages[st.code] ?? 0) > 0;
                      const tr = save.treasures[st.code] ?? 0;
                      return (
                        <option key={st.id} value={st.id} disabled={!unlocked}>
                          {unlocked ? '' : '（未解鎖）'}#{String(st.id + 1).padStart(2, '0')} {st.name}
                          {cleared ? ' 已通關' : ''} {TREASURE_ICONS[tr]}
                        </option>
                      );
                    })}
                  </select>
                </div>
              </>
            ) : null}

            <div className="bc-pause-actions">
              <button type="button" className="bc-gold-btn primary" onClick={() => setMenuOpen(false)}>
                繼續戰鬥
              </button>
              <button
                type="button"
                className="bc-gold-btn"
                onClick={() => {
                  setMenuOpen(false);
                  onRetryBattle();
                }}
              >
                重新開始
              </button>
              <button
                type="button"
                className={`bc-gold-btn ${audioPrefs.bgmMuted && audioPrefs.sfxMuted ? 'muted' : ''}`}
                onClick={() => {
                  const allMuted = audioPrefs.bgmMuted && audioPrefs.sfxMuted;
                  soundManager.setMuted(!allMuted);
                  setAudioPrefs(soundManager.getPrefs());
                }}
              >
                全部聲音：{audioPrefs.bgmMuted && audioPrefs.sfxMuted ? '已靜音' : '開啟'}
              </button>
              <button
                type="button"
                className={`bc-gold-btn ${audioPrefs.bgmMuted ? 'muted' : ''}`}
                onClick={() => soundManager.setBgmMuted(!audioPrefs.bgmMuted)}
              >
                BGM：{audioPrefs.bgmMuted ? '關' : '開'}
              </button>
              <button
                type="button"
                className={`bc-gold-btn ${audioPrefs.sfxMuted ? 'muted' : ''}`}
                onClick={() => soundManager.setSfxMuted(!audioPrefs.sfxMuted)}
              >
                音效：{audioPrefs.sfxMuted ? '關' : '開'}
              </button>
              <button
                type="button"
                className={`bc-gold-btn ${snapshot.canRefundRetreat && activeEnergyCost > 0 ? 'refund-btn' : ''}`}
                onClick={() => {
                  if (onRetreatBattle) onRetreatBattle(snapshot.canRefundRetreat);
                  else onExitToMap();
                }}
              >
                {snapshot.canRefundRetreat && activeEnergyCost > 0
                  ? `撤退（10秒內返還統率力 +${activeEnergyCost}）`
                  : '撤退返回地圖'}
              </button>
              <button type="button" className="bc-gold-btn" onClick={() => onNavigate('lineup')}>
                編隊 / 貓聯組
              </button>
              <button type="button" className="bc-gold-btn" onClick={() => onNavigate('upgrade')}>
                升級 / 進化 / 存檔
              </button>
              {isAdmin ? (
                <button type="button" className="bc-gold-btn muted" onClick={() => onNavigate('data')}>
                  開發檢查器 (Dev)
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

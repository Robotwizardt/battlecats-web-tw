import { Suspense, lazy, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { soundManager, UI_SFX } from './engine/audio/soundManager';
import { useAccountSaveStore } from './game/authStore';
import { computeTreasureSetBonuses } from './game/progression';
import {
  EMPTY_BATTLE_LOADOUT,
  getMaxEnergy,
  refundRetreatEnergyAndItemsInSave,
  spendEnergyAndItemsForStage,
  syncEnergyInSave,
  toggleBattleItemInSave,
  useLeadershipInSave,
} from './game/saveStore';
import type {
  ArchiveStageDef,
  BattleItemsLoadout,
  CatfruitStageDef,
  DojoStageDef,
  EventStageDef,
  SolSubChapterDef,
  StageDef,
  TowerFloorDef,
  TreasureChapterDef,
} from './game/types';
import { useJson } from './game/useJson';
import { BaseMenuScreen } from './ui/BaseMenuScreen';
import { ChapterSelectScreen } from './ui/ChapterSelectScreen';
import { LineupView } from './ui/LineupView';
import { Stage } from './ui/Stage';
import { TitleScreen } from './ui/TitleScreen';
import { WorldMapScreen } from './ui/WorldMapScreen';

// Route-level code splitting: core hub screens stay eager, the heavier ones load on demand.
const BattleView = lazy(() => import('./ui/BattleView').then((m) => ({ default: m.BattleView })));
const UpgradeView = lazy(() => import('./ui/UpgradeView').then((m) => ({ default: m.UpgradeView })));
const GuideScreen = lazy(() => import('./ui/GuideScreen').then((m) => ({ default: m.GuideScreen })));
const AllStagesScreen = lazy(() => import('./ui/AllStagesScreen').then((m) => ({ default: m.AllStagesScreen })));
const OtotoScreen = lazy(() => import('./ui/OtotoScreen').then((m) => ({ default: m.OtotoScreen })));
const GamatotoScreen = lazy(() => import('./ui/GamatotoScreen').then((m) => ({ default: m.GamatotoScreen })));
const SolStagesScreen = lazy(() => import('./ui/SolStagesScreen').then((m) => ({ default: m.SolStagesScreen })));
const EventStagesScreen = lazy(() => import('./ui/EventStagesScreen').then((m) => ({ default: m.EventStagesScreen })));
const CatfruitStagesScreen = lazy(() =>
  import('./ui/CatfruitStagesScreen').then((m) => ({ default: m.CatfruitStagesScreen })),
);
const AkuRealmsScreen = lazy(() => import('./ui/AkuRealmsScreen').then((m) => ({ default: m.AkuRealmsScreen })));
const TowerScreen = lazy(() => import('./ui/TowerScreen').then((m) => ({ default: m.TowerScreen })));
const DojoScreen = lazy(() => import('./ui/DojoScreen').then((m) => ({ default: m.DojoScreen })));
const TreasureScreen = lazy(() => import('./ui/TreasureScreen').then((m) => ({ default: m.TreasureScreen })));
const UserRankScreen = lazy(() => import('./ui/UserRankScreen').then((m) => ({ default: m.UserRankScreen })));
const MissionsShrineScreen = lazy(() =>
  import('./ui/MissionsShrineScreen').then((m) => ({ default: m.MissionsShrineScreen })),
);
const GachaScreen = lazy(() => import('./ui/GachaScreen').then((m) => ({ default: m.GachaScreen })));
const DataView = lazy(() => import('./ui/DataView').then((m) => ({ default: m.DataView })));
const AtlasView = lazy(() => import('./ui/AtlasView').then((m) => ({ default: m.AtlasView })));
const AnimView = lazy(() => import('./ui/AnimView').then((m) => ({ default: m.AnimView })));
const AdminConsoleScreen = lazy(() =>
  import('./ui/AdminConsoleScreen').then((m) => ({ default: m.AdminConsoleScreen })),
);

const SCREEN_FALLBACK = <div className="bc-screen-center loading">載入畫面中…</div>;

type Screen =
  | 'title'
  | 'chapters'
  | 'base'
  | 'map'
  | 'catfruit'
  | 'sol'
  | 'events'
  | 'aku'
  | 'tower'
  | 'allstages'
  | 'treasures'
  | 'missions'
  | 'dojo'
  | 'userrank'
  | 'ototo'
  | 'gamatoto'
  | 'guide'
  | 'battle'
  | 'gacha'
  | 'lineup'
  | 'upgrade'
  | 'data'
  | 'atlas'
  | 'anim'
  | 'admin';

function readInitialScreen(): Screen {
  const h = window.location.hash.replace(/^#/, '');
  if (
    h === 'title' ||
    h === 'chapters' ||
    h === 'base' ||
    h === 'map' ||
    h === 'catfruit' ||
    h === 'sol' ||
    h === 'events' ||
    h === 'aku' ||
    h === 'tower' ||
    h === 'allstages' ||
    h === 'treasures' ||
    h === 'missions' ||
    h === 'dojo' ||
    h === 'userrank' ||
    h === 'ototo' ||
    h === 'gamatoto' ||
    h === 'guide' ||
    h === 'battle' ||
    h === 'gacha' ||
    h === 'lineup' ||
    h === 'upgrade' ||
    h === 'data' ||
    h === 'atlas' ||
    h === 'anim' ||
    h === 'admin'
  ) {
    return h;
  }
  if (h === 'dev') return 'data';
  return 'title';
}

function screenToHash(next: Screen): string {
  return next === 'title' ? '' : next;
}

export default function App() {
  const [screen, setScreen] = useState<Screen>(readInitialScreen);
  const [prevGameScreen, setPrevGameScreen] = useState<'base' | 'map' | 'sol' | 'aku' | 'tower' | 'events' | 'catfruit' | 'dojo' | 'allstages' | 'ototo'>('base');
  const [prevHubScreen, setPrevHubScreen] = useState<'chapters' | 'base'>('base');
  const [upgradeTab, setUpgradeTab] = useState<'cats' | 'shop' | 'catfruit' | 'storage' | 'tech'>('cats');
  const [guideInitialTab, setGuideInitialTab] = useState<'cats' | 'enemies'>('cats');
  const [gachaInitialPool, setGachaInitialPool] = useState<'normal' | 'rare'>('rare');
  const [chapterIdx, setChapterIdx] = useState(0);
  const [stageIdx, setStageIdx] = useState(0);
  const [activeCatfruitStage, setActiveCatfruitStage] = useState<CatfruitStageDef | null>(null);
  const [activeSolRun, setActiveSolRun] = useState<{ sub: SolSubChapterDef; stage: StageDef; crown: number } | null>(null);
  const [activeEventStage, setActiveEventStage] = useState<EventStageDef | null>(null);
  const [activeAkuStage, setActiveAkuStage] = useState<StageDef | null>(null);
  const [activeTowerFloor, setActiveTowerFloor] = useState<TowerFloorDef | null>(null);
  const [activeDojoStage, setActiveDojoStage] = useState<DojoStageDef | null>(null);
  const [activeArchiveStage, setActiveArchiveStage] = useState<ArchiveStageDef | null>(null);
  const [archiveReturnScreen, setArchiveReturnScreen] = useState<'allstages' | 'map' | 'admin'>('allstages');
  const [activeBattleLoadout, setActiveBattleLoadout] = useState<BattleItemsLoadout>({ ...EMPTY_BATTLE_LOADOUT });
  const [activeBattleEnergyCost, setActiveBattleEnergyCost] = useState(0);
  const [battleRunToken, setBattleRunToken] = useState(0);
  const [battleError, setBattleError] = useState<string | null>(null);
  const {
    save,
    applyServerSave,
    updateSave,
    user,
    authReady,
    syncStatus,
    lastSyncedAt,
    register,
    login,
    logout,
    manualSyncNow,
    saveConflict,
    resolveConflictUseServer,
    resolveConflictForceLocal,
  } = useAccountSaveStore();
  const isAdmin = user?.role === 'admin';
  const treasuresReq = useJson<TreasureChapterDef[]>('/data/treasures.json');

  // Keeps the hash listener from fighting our own programmatic navigation.
  const screenRef = useRef<Screen>(screen);
  screenRef.current = screen;
  const pendingHashRef = useRef<string | null>(null);

  const treasureBonuses = useMemo(
    () => (treasuresReq.data ? computeTreasureSetBonuses(save, treasuresReq.data) : null),
    [save, treasuresReq.data],
  );
  const treasureEnergyBonus = treasureBonuses?.maxEnergyBonus ?? 0;
  const energyRecoveryMs = treasureBonuses?.energyRecoveryMs ?? 60_000;
  const maxEnergy = getMaxEnergy(save, treasureEnergyBonus);

  // Natural Energy recovery (authentic 1 Energy / 60s -> down to 30s with ItF Time Machine treasures!)
  useEffect(() => {
    updateSave((prev) => syncEnergyInSave(prev, Date.now(), treasureEnergyBonus, energyRecoveryMs));
    const timer = window.setInterval(() => {
      updateSave((prev) => syncEnergyInSave(prev, Date.now(), treasureEnergyBonus, energyRecoveryMs));
    }, 15_000);
    return () => window.clearInterval(timer);
  }, [updateSave, treasureEnergyBonus, energyRecoveryMs]);

  const flashBattleError = (msg: string) => {
    setBattleError(msg);
    window.setTimeout(() => setBattleError((cur) => (cur === msg ? null : cur)), 2600);
  };

  const handleUseLeadership = () => {
    const res = useLeadershipInSave(save, Date.now(), treasureEnergyBonus, energyRecoveryMs);
    if (!res.ok) {
      flashBattleError(res.error ?? '首領旗不足');
      return;
    }
    soundManager.playSfxId(UI_SFX.confirm);
    updateSave((prev) => useLeadershipInSave(prev, Date.now(), treasureEnergyBonus, energyRecoveryMs).next);
  };

  const handleToggleBattleItem = (key: keyof BattleItemsLoadout) => {
    soundManager.playSfxId(UI_SFX.tap);
    updateSave((prev) => toggleBattleItemInSave(prev, key));
  };

  const launchBattle = (
    energyCost: number,
    cfStage: CatfruitStageDef | null,
    solRun: { sub: SolSubChapterDef; stage: StageDef; crown: number } | null = null,
    evStage: EventStageDef | null = null,
    akuSt: StageDef | null = null,
    twFloor: TowerFloorDef | null = null,
    djStage: DojoStageDef | null = null,
    arStage: ArchiveStageDef | null = null,
    returnTo: 'allstages' | 'map' | 'admin' = 'allstages',
  ) => {
    if (!save.lineup.some((id) => id !== null)) {
      soundManager.playSfxId(UI_SFX.cancel);
      flashBattleError('編隊不可為空，請先至「編隊」放入至少 1 隻貓咪！');
      return;
    }
    if (returnTo === 'admin') {
      setActiveBattleLoadout({ ...EMPTY_BATTLE_LOADOUT });
      setActiveBattleEnergyCost(0);
    } else {
      const res = spendEnergyAndItemsForStage(save, energyCost, Date.now(), treasureEnergyBonus, energyRecoveryMs);
      if (!res.ok) {
        soundManager.playSfxId(UI_SFX.cancel);
        flashBattleError(res.error ?? '統率力不足');
        return;
      }
      updateSave(() => res.next);
      setActiveBattleLoadout(res.loadout);
      setActiveBattleEnergyCost(Math.max(0, Math.floor(energyCost)));
    }
    setBattleRunToken((n) => n + 1);
    setActiveCatfruitStage(cfStage);
    setActiveSolRun(solRun);
    setActiveEventStage(evStage);
    setActiveAkuStage(akuSt);
    setActiveTowerFloor(twFloor);
    setActiveDojoStage(djStage);
    setActiveArchiveStage(arStage);
    setArchiveReturnScreen(returnTo);
    go('battle', UI_SFX.confirm);
  };

  const handleRetryBattle = () => {
    if (!save.lineup.some((id) => id !== null)) {
      soundManager.playSfxId(UI_SFX.cancel);
      flashBattleError('編隊不可為空，請先至「編隊」放入至少 1 隻貓咪！');
      return;
    }
    if (activeArchiveStage && archiveReturnScreen === 'admin') {
      setActiveBattleLoadout({ ...EMPTY_BATTLE_LOADOUT });
      setBattleRunToken((n) => n + 1);
      return;
    }
    const res = spendEnergyAndItemsForStage(
      save,
      activeBattleEnergyCost,
      Date.now(),
      treasureEnergyBonus,
      energyRecoveryMs,
    );
    if (!res.ok) {
      soundManager.playSfxId(UI_SFX.cancel);
      flashBattleError(res.error ?? '統率力不足');
      return;
    }
    updateSave(() => res.next);
    setActiveBattleLoadout(res.loadout);
    setBattleRunToken((n) => n + 1);
  };

  const handleAdvanceMainlineStage = (nextCh: number, nextSt: number, energyCost: number, restrictionError?: string) => {
    if (!save.lineup.some((id) => id !== null)) {
      soundManager.playSfxId(UI_SFX.cancel);
      flashBattleError('編隊不可為空，請先至「編隊」放入至少 1 隻貓咪！');
      return;
    }
    if (restrictionError) {
      soundManager.playSfxId(UI_SFX.cancel);
      flashBattleError(restrictionError);
      return;
    }
    const res = spendEnergyAndItemsForStage(save, energyCost, Date.now(), treasureEnergyBonus, energyRecoveryMs);
    if (!res.ok) {
      soundManager.playSfxId(UI_SFX.cancel);
      flashBattleError(res.error ?? '統率力不足');
      return;
    }
    updateSave(() => res.next);
    setActiveBattleLoadout(res.loadout);
    setActiveBattleEnergyCost(Math.max(0, Math.floor(energyCost)));
    setActiveCatfruitStage(null);
    setActiveSolRun(null);
    setActiveEventStage(null);
    setActiveAkuStage(null);
    setActiveTowerFloor(null);
    setActiveDojoStage(null);
    setActiveArchiveStage(null);
    setChapterIdx(nextCh);
    setStageIdx(nextSt);
    setBattleRunToken((n) => n + 1);
  };

  const exitBattleTarget = () =>
    activeArchiveStage
      ? archiveReturnScreen
      : activeDojoStage
        ? 'dojo'
        : activeTowerFloor
          ? 'tower'
          : activeAkuStage
            ? 'aku'
            : activeEventStage
              ? 'events'
              : activeSolRun
                ? 'sol'
                : activeCatfruitStage
                  ? 'catfruit'
                  : 'map';

  const handleRetreatBattle = (canRefund: boolean) => {
    if (canRefund) {
      updateSave((prev) =>
        refundRetreatEnergyAndItemsInSave(prev, activeBattleEnergyCost, activeBattleLoadout, treasureEnergyBonus),
      );
      setActiveBattleEnergyCost(0);
    }
    go(exitBattleTarget(), UI_SFX.cancel);
  };

  // Authentic PONOS per-screen BGM switching (000 Title/Chapters, 001 Base/Menus, 002 EoC/Events, 047 ItF, 075 CotC, 058 Gamatoto/Ototo, 062 Dojo)
  useEffect(() => {
    if (screen === 'battle') {
      soundManager.stopBgm();
      return;
    }
    const bgmId =
      screen === 'title' || screen === 'chapters'
        ? 0
        : screen === 'map'
          ? chapterIdx < 3
            ? 2
            : chapterIdx < 6
              ? 47
              : 75
          : screen === 'gamatoto' || screen === 'ototo'
            ? 58
            : screen === 'dojo'
              ? 62
              : screen === 'sol' ||
                  screen === 'events' ||
                  screen === 'catfruit' ||
                  screen === 'tower' ||
                  screen === 'aku' ||
                  screen === 'allstages'
                ? 2
                : 1;
    soundManager.playBgm(bgmId);
  }, [screen, chapterIdx]);

  // Unlock browser audio cleanly on first gesture (including Title screen BGM)
  useEffect(() => {
    const unlock = () => soundManager.unlockFromGesture();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const go = (next: Screen, sfx: number = UI_SFX.confirm) => {
    soundManager.unlockFromGesture();
    soundManager.playSfxId(sfx);
    if (screen === 'base' || screen === 'map') {
      setPrevGameScreen(screen);
    }
    if (screen === 'chapters' || screen === 'base') {
      setPrevHubScreen(screen);
    }
    setScreen(next);
    const nextHash = screenToHash(next);
    if (window.location.hash.replace(/^#/, '') !== nextHash) {
      pendingHashRef.current = nextHash;
      window.location.hash = nextHash;
    }
  };

  // Browser Back/Forward: keep the hash and the active screen in sync, safely.
  useEffect(() => {
    const onHashChange = () => {
      const raw = window.location.hash.replace(/^#/, '');
      if (pendingHashRef.current !== null && pendingHashRef.current === raw) {
        pendingHashRef.current = null;
        return;
      }
      pendingHashRef.current = null;
      const next = readInitialScreen();
      const current = screenRef.current;
      if ((next === 'data' || next === 'atlas' || next === 'anim' || next === 'admin') && !isAdmin) {
        screenRef.current = 'title';
        setScreen('title');
        window.location.hash = '';
        return;
      }
      if (next === 'battle' && current !== 'battle') {
        // Stale #battle history entry (no live battle state) — never mount a broken battle.
        screenRef.current = 'map';
        setScreen('map');
        window.location.hash = 'map';
        return;
      }
      if (next !== current) {
        screenRef.current = next;
        setScreen(next);
      }
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [isAdmin]);

  const openDevTools = () => {
    if (!isAdmin) return;
    go('data', UI_SFX.tap);
  };

  const openAdminConsole = () => {
    if (!isAdmin) return;
    go('admin', UI_SFX.tap);
  };

  // Dev data / atlas / animation viewers are strictly admin-only.
  useEffect(() => {
    if (!authReady || isAdmin) return;
    if (screen === 'data' || screen === 'atlas' || screen === 'anim' || screen === 'admin') {
      setScreen('title');
      window.location.hash = '';
    }
  }, [authReady, isAdmin, screen]);

  const renderScreen = (): ReactNode => {
    if (screen === 'title') {
      return (
        <Stage>
          <TitleScreen
            save={save}
            updateSave={updateSave}
            user={user}
            authReady={authReady}
            syncStatus={syncStatus}
            lastSyncedAt={lastSyncedAt}
            account={{ register, login, logout, manualSyncNow, applyServerSave }}
            onStart={() => {
              soundManager.unlockFromGesture();
              soundManager.playBgm(0);
              go('chapters', UI_SFX.confirm);
            }}
            onOpenDev={openDevTools}
            onOpenAdmin={openAdminConsole}
          />
        </Stage>
      );
    }

    if (screen === 'chapters') {
      return (
        <Stage>
          <ChapterSelectScreen
            save={save}
            chapterIdx={chapterIdx}
            onEnterChapterBase={(idx) => {
              setChapterIdx(idx);
              setStageIdx(0);
              go('base', UI_SFX.confirm);
            }}
            onOpenSol={() => go('sol', UI_SFX.confirm)}
            onOpenEvents={() => go('events', UI_SFX.confirm)}
            onOpenDojo={() => go('dojo', UI_SFX.confirm)}
            onOpenAku={() => go('aku', UI_SFX.confirm)}
            onOpenTower={() => go('tower', UI_SFX.confirm)}
            onOpenAllStages={() => go('allstages', UI_SFX.confirm)}
            onUseLeadership={handleUseLeadership}
            onBackTitle={() => go('title', UI_SFX.cancel)}
          />
        </Stage>
      );
    }

    if (screen === 'base') {
      return (
        <Stage>
          <BaseMenuScreen
            save={save}
            user={user}
            syncStatus={syncStatus}
            lastSyncedAt={lastSyncedAt}
            account={{ register, login, logout, manualSyncNow, applyServerSave }}
            chapterIdx={chapterIdx}
            onEnterMap={() => {
              setActiveCatfruitStage(null);
              go('map', UI_SFX.confirm);
            }}
            onOpenLineup={() => { setPrevGameScreen('allstages'); go('lineup', UI_SFX.tap); }}
            onOpenUpgrade={() => {
              setUpgradeTab('cats');
              go('upgrade', UI_SFX.tap);
            }}
            onOpenStorage={() => {
              setUpgradeTab('storage');
              go('upgrade', UI_SFX.tap);
            }}
            onOpenGacha={(pool) => {
              setGachaInitialPool(pool ?? 'rare');
              go('gacha', UI_SFX.confirm);
            }}
            onOpenTreasures={() => go('treasures', UI_SFX.confirm)}
            onOpenCatfruit={() => go('catfruit', UI_SFX.confirm)}
            onOpenSol={() => go('sol', UI_SFX.confirm)}
            onOpenEvents={() => go('events', UI_SFX.confirm)}
            onOpenAku={() => go('aku', UI_SFX.confirm)}
            onOpenTower={() => go('tower', UI_SFX.confirm)}
            onOpenAllStages={() => go('allstages', UI_SFX.confirm)}
            onOpenMissions={() => go('missions', UI_SFX.confirm)}
            onOpenDojo={() => go('dojo', UI_SFX.confirm)}
            onOpenUserRank={() => go('userrank', UI_SFX.confirm)}
            onOpenOtoto={() => go('ototo', UI_SFX.confirm)}
            onOpenGamatoto={() => go('gamatoto', UI_SFX.confirm)}
            onOpenGuide={(tab) => {
              setGuideInitialTab(tab ?? 'cats');
              go('guide', UI_SFX.tap);
            }}
            onQuickGoalAction={(target) => {
              if (target === 'upgrade') setUpgradeTab('shop');
              go(target, UI_SFX.confirm);
            }}
            onToggleSandbox={() => {
              if (!isAdmin) return;
              soundManager.playSfxId(UI_SFX.tap);
              updateSave((prev) => ({ ...prev, sandboxMode: !prev.sandboxMode }));
            }}
            onUseLeadership={handleUseLeadership}
            onOpenDev={openDevTools}
            onOpenAdmin={openAdminConsole}
            onBackChapters={() => go('chapters', UI_SFX.cancel)}
            updateSave={updateSave}
          />
        </Stage>
      );
    }

    if (screen === 'map') {
      return (
        <Stage>
          <WorldMapScreen
            save={save}
            maxEnergy={maxEnergy}
            chapterIdx={chapterIdx}
            selectedStageIdx={stageIdx}
            onSelectStage={(idx) => {
              soundManager.playSfxId(UI_SFX.tap);
              setStageIdx(idx);
            }}
            onStartBattle={(energyCost) => launchBattle(energyCost, null)}
            onStartOutbreak={(st) => launchBattle(st.energy || 0, null, null, null, null, null, null, st, 'map')}
            onToggleBattleItem={handleToggleBattleItem}
            onUseLeadership={handleUseLeadership}
            battleError={battleError}
            onBack={() => go('base', UI_SFX.cancel)}
            onOpenLineup={() => { setPrevGameScreen('allstages'); go('lineup', UI_SFX.tap); }}
            onOpenUpgrade={() => {
              setUpgradeTab('cats');
              go('upgrade', UI_SFX.tap);
            }}
          />
        </Stage>
      );
    }

    if (screen === 'catfruit') {
      return (
        <Stage>
          <Suspense fallback={SCREEN_FALLBACK}>
            <CatfruitStagesScreen
              save={save}
              maxEnergy={maxEnergy}
              onSelectStage={(st) => launchBattle(st.energy || 0, st)}
              onToggleBattleItem={handleToggleBattleItem}
              onUseLeadership={handleUseLeadership}
              onOpenLineup={() => { setPrevGameScreen('catfruit'); go('lineup', UI_SFX.confirm); }}
              battleError={battleError}
              onBack={() => go('base', UI_SFX.cancel)}
            />
          </Suspense>
        </Stage>
      );
    }

    if (screen === 'gacha') {
      return (
        <Stage>
          <Suspense fallback={SCREEN_FALLBACK}>
            <GachaScreen
              save={save}
              updateSave={updateSave}
              initialPool={gachaInitialPool}
              onBack={() => go('base', UI_SFX.cancel)}
              onOpenStorage={() => {
                setUpgradeTab('storage');
                go('upgrade', UI_SFX.confirm);
              }}
              onPlaySfx={(id) => soundManager.playSfxId(id)}
            />
          </Suspense>
        </Stage>
      );
    }

    if (screen === 'lineup') {
      return (
        <Stage>
          <LineupView
            save={save}
            updateSave={updateSave}
            onBack={() => go(prevGameScreen, UI_SFX.cancel)}
          />
        </Stage>
      );
    }

    if (screen === 'upgrade') {
      return (
        <Stage>
          <Suspense fallback={SCREEN_FALLBACK}>
            <UpgradeView
              save={save}
              updateSave={updateSave}
              initialSubTab={upgradeTab}
              isAdmin={isAdmin}
              onOpenCatfruitStages={() => go('catfruit', UI_SFX.confirm)}
              onBack={() => go(prevGameScreen, UI_SFX.cancel)}
            />
          </Suspense>
        </Stage>
      );
    }

    if (screen === 'sol') {
      return (
        <Stage>
          <Suspense fallback={SCREEN_FALLBACK}>
            <SolStagesScreen
              save={save}
              maxEnergy={maxEnergy}
              onLaunchSolStage={(sub, st, crown) => launchBattle(st.energy || 0, null, { sub, stage: st, crown })}
              onToggleBattleItem={handleToggleBattleItem}
              onUseLeadership={handleUseLeadership}
              onOpenLineup={() => { setPrevGameScreen('sol'); go('lineup', UI_SFX.confirm); }}
              battleError={battleError}
              onBack={() => go(prevHubScreen, UI_SFX.cancel)}
            />
          </Suspense>
        </Stage>
      );
    }

    if (screen === 'events') {
      return (
        <Stage>
          <Suspense fallback={SCREEN_FALLBACK}>
            <EventStagesScreen
              save={save}
              maxEnergy={maxEnergy}
              onSelectStage={(st) => launchBattle(st.energy || 0, null, null, st)}
              onToggleBattleItem={handleToggleBattleItem}
              onUseLeadership={handleUseLeadership}
              onOpenLineup={() => { setPrevGameScreen('events'); go('lineup', UI_SFX.confirm); }}
              battleError={battleError}
              onBack={() => go(prevHubScreen, UI_SFX.cancel)}
            />
          </Suspense>
        </Stage>
      );
    }

    if (screen === 'aku') {
      return (
        <Stage>
          <Suspense fallback={SCREEN_FALLBACK}>
            <AkuRealmsScreen
              save={save}
              maxEnergy={maxEnergy}
              onSelectStage={(st) => launchBattle(st.energy || 0, null, null, null, st)}
              onToggleBattleItem={handleToggleBattleItem}
              onUseLeadership={handleUseLeadership}
              onOpenLineup={() => { setPrevGameScreen('aku'); go('lineup', UI_SFX.confirm); }}
              battleError={battleError}
              onBack={() => go(prevHubScreen, UI_SFX.cancel)}
            />
          </Suspense>
        </Stage>
      );
    }

    if (screen === 'tower') {
      return (
        <Stage>
          <Suspense fallback={SCREEN_FALLBACK}>
            <TowerScreen
              save={save}
              maxEnergy={maxEnergy}
              onSelectFloor={(fl) => launchBattle(fl.energy || 0, null, null, null, null, fl)}
              onToggleBattleItem={handleToggleBattleItem}
              onUseLeadership={handleUseLeadership}
              onOpenLineup={() => { setPrevGameScreen('tower'); go('lineup', UI_SFX.confirm); }}
              battleError={battleError}
              onBack={() => go(prevHubScreen, UI_SFX.cancel)}
            />
          </Suspense>
        </Stage>
      );
    }

    if (screen === 'allstages') {
      return (
        <Stage>
          <Suspense fallback={SCREEN_FALLBACK}>
            <AllStagesScreen
              save={save}
              maxEnergy={maxEnergy}
              onLaunchStage={(st) => launchBattle(st.energy || 0, null, null, null, null, null, null, st, 'allstages')}
              onToggleBattleItem={handleToggleBattleItem}
              onUseLeadership={handleUseLeadership}
              onOpenLineup={() => { setPrevGameScreen('allstages'); go('lineup', UI_SFX.tap); }}
              battleError={battleError}
              onBack={() => go(prevHubScreen, UI_SFX.cancel)}
            />
          </Suspense>
        </Stage>
      );
    }

    if (screen === 'treasures') {
      return (
        <Stage>
          <Suspense fallback={SCREEN_FALLBACK}>
            <TreasureScreen
              save={save}
              onJumpToStage={(chIdx, stIdx) => {
                setChapterIdx(chIdx);
                setStageIdx(stIdx);
                go('map', UI_SFX.confirm);
              }}
              onBack={() => go('base', UI_SFX.cancel)}
            />
          </Suspense>
        </Stage>
      );
    }

    if (screen === 'missions') {
      return (
        <Stage>
          <Suspense fallback={SCREEN_FALLBACK}>
            <MissionsShrineScreen
              save={save}
              onUpdateSave={updateSave}
              onBack={() => go('base', UI_SFX.cancel)}
            />
          </Suspense>
        </Stage>
      );
    }

    if (screen === 'dojo') {
      return (
        <Stage>
          <Suspense fallback={SCREEN_FALLBACK}>
            <DojoScreen
              save={save}
              maxEnergy={maxEnergy}
              onSelectDojo={(st) => launchBattle(st.energy || 0, null, null, null, null, null, st)}
              onToggleBattleItem={handleToggleBattleItem}
              onUseLeadership={handleUseLeadership}
              onOpenLineup={() => { setPrevGameScreen('dojo'); go('lineup', UI_SFX.confirm); }}
              battleError={battleError}
              onBack={() => go(prevHubScreen, UI_SFX.cancel)}
            />
          </Suspense>
        </Stage>
      );
    }

    if (screen === 'userrank') {
      return (
        <Stage>
          <Suspense fallback={SCREEN_FALLBACK}>
            <UserRankScreen
              save={save}
              onUpdateSave={updateSave}
              onBack={() => go('base', UI_SFX.cancel)}
            />
          </Suspense>
        </Stage>
      );
    }

    if (screen === 'ototo') {
      return (
        <Stage>
          <Suspense fallback={SCREEN_FALLBACK}>
            <OtotoScreen
              save={save}
              onUpdateSave={updateSave}
              onOpenBaseTech={() => {
                setPrevGameScreen('ototo');
                setUpgradeTab('tech');
                go('upgrade', UI_SFX.confirm);
              }}
              onBack={() => go('base', UI_SFX.cancel)}
            />
          </Suspense>
        </Stage>
      );
    }

    if (screen === 'gamatoto') {
      return (
        <Stage>
          <Suspense fallback={SCREEN_FALLBACK}>
            <GamatotoScreen
              save={save}
              onUpdateSave={updateSave}
              onBack={() => go('base', UI_SFX.cancel)}
            />
          </Suspense>
        </Stage>
      );
    }

    if (screen === 'guide') {
      return (
        <Stage>
          <Suspense fallback={SCREEN_FALLBACK}>
            <GuideScreen save={save} initialTab={guideInitialTab} onBack={() => go('base', UI_SFX.cancel)} />
          </Suspense>
        </Stage>
      );
    }

    if (screen === 'battle') {
      return (
        <Stage>
          <Suspense fallback={SCREEN_FALLBACK}>
            <BattleView
              save={save}
              updateSave={updateSave}
              chapterIdx={chapterIdx}
              stageIdx={stageIdx}
              runToken={battleRunToken}
              catfruitStage={activeCatfruitStage}
              solRun={activeSolRun}
              eventStage={activeEventStage}
              akuStage={activeAkuStage}
              towerFloor={activeTowerFloor}
              dojoStage={activeDojoStage}
              archiveStage={activeArchiveStage}
              battleItems={activeBattleLoadout}
              activeEnergyCost={activeBattleEnergyCost}
              battleError={battleError}
              isAdmin={isAdmin}
              onRetryBattle={handleRetryBattle}
              onChangeStage={handleAdvanceMainlineStage}
              onRetreatBattle={handleRetreatBattle}
              onExitToMap={() => go(exitBattleTarget(), UI_SFX.cancel)}
              onNavigate={(next) => go(next, UI_SFX.tap)}
            />
          </Suspense>
        </Stage>
      );
    }

    if (screen === 'admin') {
      return (
        <Stage>
          {!authReady || !isAdmin || !user ? (
            <div style={{ display: 'grid', placeItems: 'center', width: '100%', height: '100%', color: '#f5e6bd', fontSize: 18, fontWeight: 800 }}>
              管理後台僅限管理員使用，正在返回標題畫面…
            </div>
          ) : (
            <Suspense fallback={SCREEN_FALLBACK}>
              <AdminConsoleScreen
                currentUser={user}
                onBack={() => go('base', UI_SFX.cancel)}
                onOpenDevTab={(t) => go(t, UI_SFX.tap)}
                onTestPlayStage={(st) => launchBattle(0, null, null, null, null, null, null, st, 'admin')}
                onOwnSaveUpdated={(nextSave, updatedAt) => applyServerSave(nextSave, updatedAt)}
              />
            </Suspense>
          )}
        </Stage>
      );
    }

    if ((screen === 'data' || screen === 'atlas' || screen === 'anim') && (!authReady || !isAdmin)) {
      return (
        <Stage>
          <div style={{ display: 'grid', placeItems: 'center', width: '100%', height: '100%', color: '#f5e6bd', fontSize: 18, fontWeight: 800 }}>
            開發者工具僅限管理員使用，正在返回標題畫面…
          </div>
        </Stage>
      );
    }

    return (
      <Stage>
        <div className="app">
          <div className="app-bar">
            <div className="brand">
              <span className="brand-mark">猫</span>
              <span>
                NYANKO <b>DEV</b>
              </span>
            </div>
            <nav className="tabs">
              <button type="button" onClick={() => go('base', UI_SFX.cancel)}>
                ← 返回遊戲
              </button>
              <button type="button" className={screen === 'data' ? 'active' : ''} onClick={() => go('data', UI_SFX.tap)}>
                數據
              </button>
              <button type="button" className={screen === 'atlas' ? 'active' : ''} onClick={() => go('atlas', UI_SFX.tap)}>
                圖集
              </button>
              <button type="button" className={screen === 'anim' ? 'active' : ''} onClick={() => go('anim', UI_SFX.tap)}>
                動畫
              </button>
              <button type="button" onClick={() => go('admin', UI_SFX.tap)}>
                管理後台
              </button>
            </nav>
            <div className="header-meta">
              <div className="build-tag">TW 15.7.0 + JP 16.0.3</div>
            </div>
          </div>

          <main className="app-main">
            <Suspense fallback={SCREEN_FALLBACK}>
              {screen === 'data' ? <DataView /> : screen === 'atlas' ? <AtlasView /> : <AnimView />}
            </Suspense>
          </main>
        </div>
      </Stage>
    );
  };

  // Multi-device cloud save conflict: blocks the whole UI until the player decides.
  const conflictOverlay = saveConflict ? (
    <div className="bc-modal-backdrop">
      <div className="ponos-native-dialog" onClick={(e) => e.stopPropagation()}>
        <h2>雲端存檔衝突</h2>
        <p className="ponos-native-desc">
          偵測到其他裝置更新了雲端存檔
          <br />
          雲端更新時間：<b>{new Date(saveConflict.serverUpdatedAt).toLocaleString('zh-TW')}</b>
        </p>
        <p className="ponos-native-desc">
          載入雲端存檔會覆蓋目前本機進度；以本機進度覆蓋雲端則會以這台裝置的進度為準。
        </p>
        <div className="ponos-dialog-btns">
          <button type="button" className="bc-gold-btn primary" onClick={() => resolveConflictUseServer()}>
            載入最新雲端存檔（推薦）
          </button>
          <button type="button" className="bc-gold-btn" onClick={() => void resolveConflictForceLocal()}>
            以目前本機進度覆蓋雲端
          </button>
        </div>
      </div>
    </div>
  ) : null;

  return (
    <>
      {renderScreen()}
      {conflictOverlay}
    </>
  );
}

import { useEffect, useMemo, useRef, useState } from 'react';
import { SoundManager, UI_SFX } from './engine/audio/soundManager';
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
import { AllStagesScreen } from './ui/AllStagesScreen';
import { AnimView } from './ui/AnimView';
import { AtlasView } from './ui/AtlasView';
import { BaseMenuScreen } from './ui/BaseMenuScreen';
import { BattleView } from './ui/BattleView';
import { CatfruitStagesScreen } from './ui/CatfruitStagesScreen';
import { ChapterSelectScreen } from './ui/ChapterSelectScreen';
import { DataView } from './ui/DataView';
import { GachaScreen } from './ui/GachaScreen';
import { LineupView } from './ui/LineupView';
import { Stage } from './ui/Stage';
import { TitleScreen } from './ui/TitleScreen';
import { UpgradeView } from './ui/UpgradeView';
import { OtotoScreen } from './ui/OtotoScreen';
import { AkuRealmsScreen } from './ui/AkuRealmsScreen';
import { DojoScreen } from './ui/DojoScreen';
import { MissionsShrineScreen } from './ui/MissionsShrineScreen';
import { TowerScreen } from './ui/TowerScreen';
import { EventStagesScreen } from './ui/EventStagesScreen';
import { GamatotoScreen } from './ui/GamatotoScreen';
import { GuideScreen } from './ui/GuideScreen';
import { ItemShopModal } from './ui/ItemShopModal';
import { SolStagesScreen } from './ui/SolStagesScreen';
import { TreasureScreen } from './ui/TreasureScreen';
import { UserRankScreen } from './ui/UserRankScreen';
import { WorldMapScreen } from './ui/WorldMapScreen';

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
  | 'itemshop'
  | 'gacha'
  | 'lineup'
  | 'upgrade'
  | 'data'
  | 'atlas'
  | 'anim';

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
    h === 'itemshop' ||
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
    h === 'anim'
  ) {
    return h;
  }
  if (h === 'dev') return 'data';
  return 'title';
}

export default function App() {
  const [screen, setScreen] = useState<Screen>(readInitialScreen);
  const [prevGameScreen, setPrevGameScreen] = useState<'base' | 'map'>('base');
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
  const [archiveReturnScreen, setArchiveReturnScreen] = useState<'allstages' | 'map'>('allstages');
  const [activeBattleLoadout, setActiveBattleLoadout] = useState<BattleItemsLoadout>({ ...EMPTY_BATTLE_LOADOUT });
  const [activeBattleEnergyCost, setActiveBattleEnergyCost] = useState(0);
  const [battleRunToken, setBattleRunToken] = useState(0);
  const [battleError, setBattleError] = useState<string | null>(null);
  const {
    save,
    updateSave,
    user,
    authReady,
    syncStatus,
    lastSyncedAt,
    register,
    login,
    logout,
    manualSyncNow,
  } = useAccountSaveStore();
  const isAdmin = user?.role === 'admin';
  const treasuresReq = useJson<TreasureChapterDef[]>('/data/treasures.json');
  const menuSndRef = useRef<SoundManager | null>(null);

  if (!menuSndRef.current) {
    menuSndRef.current = new SoundManager();
  }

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
    menuSndRef.current?.playSfxId(UI_SFX.confirm);
    updateSave((prev) => useLeadershipInSave(prev, Date.now(), treasureEnergyBonus, energyRecoveryMs).next);
  };

  const handleToggleBattleItem = (key: keyof BattleItemsLoadout) => {
    menuSndRef.current?.playSfxId(UI_SFX.tap);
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
    returnTo: 'allstages' | 'map' = 'allstages',
  ) => {
    const res = spendEnergyAndItemsForStage(save, energyCost, Date.now(), treasureEnergyBonus, energyRecoveryMs);
    if (!res.ok) {
      menuSndRef.current?.playSfxId(UI_SFX.cancel);
      flashBattleError(res.error ?? '統率力不足');
      return;
    }
    updateSave(() => res.next);
    setActiveBattleLoadout(res.loadout);
    setActiveBattleEnergyCost(Math.max(0, Math.floor(energyCost)));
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
    const res = spendEnergyAndItemsForStage(
      save,
      activeBattleEnergyCost,
      Date.now(),
      treasureEnergyBonus,
      energyRecoveryMs,
    );
    if (!res.ok) {
      menuSndRef.current?.playSfxId(UI_SFX.cancel);
      flashBattleError(res.error ?? '統率力不足');
      return;
    }
    updateSave(() => res.next);
    setActiveBattleLoadout(res.loadout);
    setBattleRunToken((n) => n + 1);
  };

  const handleAdvanceMainlineStage = (nextCh: number, nextSt: number, energyCost: number, restrictionError?: string) => {
    if (restrictionError) {
      menuSndRef.current?.playSfxId(UI_SFX.cancel);
      flashBattleError(restrictionError);
      return;
    }
    const res = spendEnergyAndItemsForStage(save, energyCost, Date.now(), treasureEnergyBonus, energyRecoveryMs);
    if (!res.ok) {
      menuSndRef.current?.playSfxId(UI_SFX.cancel);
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
    const snd = menuSndRef.current;
    if (!snd) return;
    if (screen === 'battle') {
      snd.stopBgm();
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
    snd.playBgm(bgmId);
  }, [screen, chapterIdx]);

  // Unlock browser audio cleanly on first gesture (including Title screen BGM)
  useEffect(() => {
    const unlock = () => menuSndRef.current?.unlockFromGesture();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const go = (next: Screen, sfx: number = UI_SFX.confirm) => {
    menuSndRef.current?.unlockFromGesture();
    menuSndRef.current?.playSfxId(sfx);
    if (screen === 'base' || screen === 'map') {
      setPrevGameScreen(screen);
    }
    if (screen === 'chapters' || screen === 'base') {
      setPrevHubScreen(screen);
    }
    setScreen(next);
    window.location.hash = next === 'title' ? '' : next;
  };

  const openDevTools = () => {
    if (!isAdmin) return;
    go('data', UI_SFX.tap);
  };

  // Dev data / atlas / animation viewers are strictly admin-only.
  useEffect(() => {
    if (!authReady || isAdmin) return;
    if (screen === 'data' || screen === 'atlas' || screen === 'anim') {
      setScreen('title');
      window.location.hash = '';
    }
  }, [authReady, isAdmin, screen]);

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
          account={{ register, login, logout, manualSyncNow }}
          onStart={() => {
            menuSndRef.current?.unlockFromGesture();
            menuSndRef.current?.playBgm(0);
            go('chapters', UI_SFX.confirm);
          }}
          onOpenDev={openDevTools}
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
          account={{ register, login, logout, manualSyncNow }}
          chapterIdx={chapterIdx}
          onEnterMap={() => {
            setActiveCatfruitStage(null);
            go('map', UI_SFX.confirm);
          }}
          onOpenLineup={() => go('lineup', UI_SFX.tap)}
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
            menuSndRef.current?.playSfxId(UI_SFX.tap);
            updateSave((prev) => ({ ...prev, sandboxMode: !prev.sandboxMode }));
          }}
          onUseLeadership={handleUseLeadership}
          onOpenDev={openDevTools}
          onBackChapters={() => go('chapters', UI_SFX.cancel)}
          updateSave={updateSave}
          onOpenItemShop={() => go('itemshop', UI_SFX.confirm)}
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
            menuSndRef.current?.playSfxId(UI_SFX.tap);
            setStageIdx(idx);
          }}
          onStartBattle={(energyCost) => launchBattle(energyCost, null)}
          onStartOutbreak={(st) => launchBattle(st.energy || 0, null, null, null, null, null, null, st, 'map')}
          onToggleBattleItem={handleToggleBattleItem}
          onUseLeadership={handleUseLeadership}
          battleError={battleError}
          onBack={() => go('base', UI_SFX.cancel)}
          onOpenLineup={() => go('lineup', UI_SFX.tap)}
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
        <CatfruitStagesScreen
          save={save}
          maxEnergy={maxEnergy}
          onSelectStage={(st) => launchBattle(st.energy || 0, st)}
          onToggleBattleItem={handleToggleBattleItem}
          onUseLeadership={handleUseLeadership}
          battleError={battleError}
          onBack={() => go('base', UI_SFX.cancel)}
        />
      </Stage>
    );
  }

  if (screen === 'gacha') {
    return (
      <Stage>
        <GachaScreen
          save={save}
          updateSave={updateSave}
          initialPool={gachaInitialPool}
          onBack={() => go('base', UI_SFX.cancel)}
          onOpenStorage={() => {
            setUpgradeTab('storage');
            go('upgrade', UI_SFX.confirm);
          }}
          onPlaySfx={(id) => menuSndRef.current?.playSfxId(id)}
        />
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
        <UpgradeView
          save={save}
          updateSave={updateSave}
          initialSubTab={upgradeTab}
          onOpenCatfruitStages={() => go('catfruit', UI_SFX.confirm)}
          onBack={() => go(prevGameScreen, UI_SFX.cancel)}
        />
      </Stage>
    );
  }

  if (screen === 'sol') {
    return (
      <Stage>
        <SolStagesScreen
          save={save}
          maxEnergy={maxEnergy}
          onLaunchSolStage={(sub, st, crown) => launchBattle(st.energy || 0, null, { sub, stage: st, crown })}
          onToggleBattleItem={handleToggleBattleItem}
          onUseLeadership={handleUseLeadership}
          onOpenLineup={() => go('lineup', UI_SFX.tap)}
          battleError={battleError}
          onBack={() => go(prevHubScreen, UI_SFX.cancel)}
        />
      </Stage>
    );
  }

  if (screen === 'events') {
    return (
      <Stage>
        <EventStagesScreen
          save={save}
          maxEnergy={maxEnergy}
          onSelectStage={(st) => launchBattle(st.energy || 0, null, null, st)}
          onToggleBattleItem={handleToggleBattleItem}
          onUseLeadership={handleUseLeadership}
          battleError={battleError}
          onBack={() => go(prevHubScreen, UI_SFX.cancel)}
        />
      </Stage>
    );
  }

  if (screen === 'aku') {
    return (
      <Stage>
        <AkuRealmsScreen
          save={save}
          maxEnergy={maxEnergy}
          onSelectStage={(st) => launchBattle(st.energy || 0, null, null, null, st)}
          onToggleBattleItem={handleToggleBattleItem}
          onUseLeadership={handleUseLeadership}
          battleError={battleError}
          onBack={() => go(prevHubScreen, UI_SFX.cancel)}
        />
      </Stage>
    );
  }

  if (screen === 'tower') {
    return (
      <Stage>
        <TowerScreen
          save={save}
          maxEnergy={maxEnergy}
          onSelectFloor={(fl) => launchBattle(fl.energy || 0, null, null, null, null, fl)}
          onToggleBattleItem={handleToggleBattleItem}
          onUseLeadership={handleUseLeadership}
          battleError={battleError}
          onBack={() => go(prevHubScreen, UI_SFX.cancel)}
        />
      </Stage>
    );
  }

  if (screen === 'allstages') {
    return (
      <Stage>
        <AllStagesScreen
          save={save}
          maxEnergy={maxEnergy}
          onLaunchStage={(st) => launchBattle(st.energy || 0, null, null, null, null, null, null, st, 'allstages')}
          onToggleBattleItem={handleToggleBattleItem}
          onUseLeadership={handleUseLeadership}
          onOpenLineup={() => go('lineup', UI_SFX.tap)}
          battleError={battleError}
          onBack={() => go(prevHubScreen, UI_SFX.cancel)}
        />
      </Stage>
    );
  }

  if (screen === 'treasures') {
    return (
      <Stage>
        <TreasureScreen
          save={save}
          onJumpToStage={(chIdx, stIdx) => {
            setChapterIdx(chIdx);
            setStageIdx(stIdx);
            go('map', UI_SFX.confirm);
          }}
          onBack={() => go('base', UI_SFX.cancel)}
        />
      </Stage>
    );
  }

  if (screen === 'missions') {
    return (
      <Stage>
        <MissionsShrineScreen
          save={save}
          onUpdateSave={updateSave}
          onBack={() => go('base', UI_SFX.cancel)}
        />
      </Stage>
    );
  }

  if (screen === 'itemshop') {
    return (
      <Stage>
        <ItemShopModal save={save} updateSave={updateSave} onBack={() => go('base', UI_SFX.cancel)} />
      </Stage>
    );
  }

  if (screen === 'dojo') {
    return (
      <Stage>
        <DojoScreen
          save={save}
          maxEnergy={maxEnergy}
          onSelectDojo={(st) => launchBattle(st.energy || 0, null, null, null, null, null, st)}
          onToggleBattleItem={handleToggleBattleItem}
          onUseLeadership={handleUseLeadership}
          battleError={battleError}
          onBack={() => go(prevHubScreen, UI_SFX.cancel)}
        />
      </Stage>
    );
  }

  if (screen === 'userrank') {
    return (
      <Stage>
        <UserRankScreen
          save={save}
          onUpdateSave={updateSave}
          onBack={() => go('base', UI_SFX.cancel)}
        />
      </Stage>
    );
  }

  if (screen === 'ototo') {
    return (
      <Stage>
        <OtotoScreen
          save={save}
          onUpdateSave={updateSave}
          onBack={() => go('base', UI_SFX.cancel)}
        />
      </Stage>
    );
  }

  if (screen === 'gamatoto') {
    return (
      <Stage>
        <GamatotoScreen
          save={save}
          onUpdateSave={updateSave}
          onBack={() => go('base', UI_SFX.cancel)}
        />
      </Stage>
    );
  }

  if (screen === 'guide') {
    return (
      <Stage>
        <GuideScreen save={save} initialTab={guideInitialTab} onBack={() => go('base', UI_SFX.cancel)} />
      </Stage>
    );
  }

  if (screen === 'battle') {
    return (
      <Stage>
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
          onRetryBattle={handleRetryBattle}
          onChangeStage={handleAdvanceMainlineStage}
          onRetreatBattle={handleRetreatBattle}
          onExitToMap={() => go(exitBattleTarget(), UI_SFX.cancel)}
          onNavigate={(next) => go(next, UI_SFX.tap)}
        />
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
          </nav>
          <div className="header-meta">
            <div className="build-tag">TW 15.7.0</div>
          </div>
        </div>

        <main className="app-main">
          {screen === 'data' ? <DataView /> : screen === 'atlas' ? <AtlasView /> : <AnimView />}
        </main>
      </div>
    </Stage>
  );
}

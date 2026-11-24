import { useEffect, useRef, useState } from 'react';
import { SoundManager, UI_SFX } from './engine/audio/soundManager';
import { useSaveStore } from './game/saveStore';
import type { CatfruitStageDef } from './game/types';
import { AnimView } from './ui/AnimView';
import { AtlasView } from './ui/AtlasView';
import { BaseMenuScreen } from './ui/BaseMenuScreen';
import { BattleView } from './ui/BattleView';
import { CatfruitStagesScreen } from './ui/CatfruitStagesScreen';
import { DataView } from './ui/DataView';
import { GachaScreen } from './ui/GachaScreen';
import { LineupView } from './ui/LineupView';
import { Stage } from './ui/Stage';
import { TitleScreen } from './ui/TitleScreen';
import { UpgradeView } from './ui/UpgradeView';
import { WorldMapScreen } from './ui/WorldMapScreen';

type Screen =
  | 'title'
  | 'base'
  | 'map'
  | 'catfruit'
  | 'battle'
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
    h === 'base' ||
    h === 'map' ||
    h === 'catfruit' ||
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
  const [upgradeTab, setUpgradeTab] = useState<'cats' | 'catfruit' | 'storage' | 'tech'>('cats');
  const [chapterIdx, setChapterIdx] = useState(0);
  const [stageIdx, setStageIdx] = useState(0);
  const [activeCatfruitStage, setActiveCatfruitStage] = useState<CatfruitStageDef | null>(null);
  const { save, updateSave } = useSaveStore();
  const menuSndRef = useRef<SoundManager | null>(null);

  if (!menuSndRef.current) {
    menuSndRef.current = new SoundManager();
  }

  useEffect(() => {
    const snd = menuSndRef.current;
    if (!snd) return;
    if (screen === 'battle') {
      snd.stopBgm();
    } else if (screen !== 'title') {
      snd.playBgm(0);
    }
  }, [screen]);

  const go = (next: Screen, sfx: number = UI_SFX.confirm) => {
    menuSndRef.current?.unlockFromGesture();
    menuSndRef.current?.playSfxId(sfx);
    if (screen === 'base' || screen === 'map') {
      setPrevGameScreen(screen);
    }
    setScreen(next);
    window.location.hash = next === 'title' ? '' : next;
  };

  if (screen === 'title') {
    return (
      <Stage>
        <TitleScreen
          onStart={() => {
            menuSndRef.current?.unlockFromGesture();
            menuSndRef.current?.playBgm(0);
            go('base', UI_SFX.confirm);
          }}
          onOpenDev={() => go('data', UI_SFX.tap)}
        />
      </Stage>
    );
  }

  if (screen === 'base') {
    return (
      <Stage>
        <BaseMenuScreen
          save={save}
          chapterIdx={chapterIdx}
          onSelectChapter={(idx) => {
            menuSndRef.current?.playSfxId(UI_SFX.tap);
            setChapterIdx(idx);
            setStageIdx(0);
          }}
          onEnterMap={() => {
            setActiveCatfruitStage(null);
            go('map', UI_SFX.confirm);
          }}
          onOpenLineup={() => go('lineup', UI_SFX.tap)}
          onOpenUpgrade={() => {
            setUpgradeTab('cats');
            go('upgrade', UI_SFX.tap);
          }}
          onOpenGacha={() => go('gacha', UI_SFX.confirm)}
          onOpenCatfruit={() => go('catfruit', UI_SFX.confirm)}
          onOpenDev={() => go('data', UI_SFX.tap)}
          onBackTitle={() => go('title', UI_SFX.cancel)}
        />
      </Stage>
    );
  }

  if (screen === 'map') {
    return (
      <Stage>
        <WorldMapScreen
          save={save}
          chapterIdx={chapterIdx}
          selectedStageIdx={stageIdx}
          onSelectStage={(idx) => {
            menuSndRef.current?.playSfxId(UI_SFX.tap);
            setStageIdx(idx);
          }}
          onStartBattle={() => {
            setActiveCatfruitStage(null);
            go('battle', UI_SFX.confirm);
          }}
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
          onSelectStage={(st) => {
            setActiveCatfruitStage(st);
            go('battle', UI_SFX.confirm);
          }}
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

  if (screen === 'battle') {
    return (
      <Stage>
        <BattleView
          save={save}
          updateSave={updateSave}
          chapterIdx={chapterIdx}
          stageIdx={stageIdx}
          catfruitStage={activeCatfruitStage}
          onChangeStage={(ch, st) => {
            setActiveCatfruitStage(null);
            setChapterIdx(ch);
            setStageIdx(st);
          }}
          onExitToMap={() => go(activeCatfruitStage ? 'catfruit' : 'map', UI_SFX.cancel)}
          onNavigate={(next) => go(next, UI_SFX.tap)}
        />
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

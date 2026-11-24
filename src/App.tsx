import { useState } from 'react';
import { AnimView } from './ui/AnimView';
import { AtlasView } from './ui/AtlasView';
import { BattleView } from './ui/BattleView';
import { DataView } from './ui/DataView';
import { Stage } from './ui/Stage';

type Tab = 'battle' | 'data' | 'atlas' | 'anim';

function readInitialTab(): Tab {
  if (window.location.hash === '#atlas') return 'atlas';
  if (window.location.hash === '#anim') return 'anim';
  if (window.location.hash === '#data') return 'data';
  return 'battle';
}

export default function App() {
  const [tab, setTab] = useState<Tab>(readInitialTab);

  const go = (next: Tab) => {
    setTab(next);
    window.location.hash = next === 'battle' ? '' : next;
  };

  return (
    <Stage>
      <div className="app">
        <div className="app-bar">
          <div className="brand">
            <span className="brand-mark">猫</span>
            <span>
              NYANKO <b>WEB</b>
            </span>
          </div>
          <nav className="tabs">
            <button type="button" className={tab === 'battle' ? 'active' : ''} onClick={() => go('battle')}>
              战斗
            </button>
            <button type="button" className={tab === 'data' ? 'active' : ''} onClick={() => go('data')}>
              数据
            </button>
            <button type="button" className={tab === 'atlas' ? 'active' : ''} onClick={() => go('atlas')}>
              图集
            </button>
            <button type="button" className={tab === 'anim' ? 'active' : ''} onClick={() => go('anim')}>
              动画
            </button>
          </nav>
          <div className="build-tag">TW 15.7.0</div>
        </div>

        <main className="app-main">
          {tab === 'battle' ? (
            <BattleView />
          ) : tab === 'data' ? (
            <DataView />
          ) : tab === 'atlas' ? (
            <AtlasView />
          ) : (
            <AnimView />
          )}
        </main>

        <footer className="app-foot">
          <span>LOCAL DEV BUILD</span>
          <span>NOT AFFILIATED WITH PONOS</span>
        </footer>
      </div>
    </Stage>
  );
}

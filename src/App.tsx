import { useState } from 'react';
import { useSaveStore } from './game/saveStore';
import { AnimView } from './ui/AnimView';
import { AtlasView } from './ui/AtlasView';
import { BattleView } from './ui/BattleView';
import { DataView } from './ui/DataView';
import { LineupView } from './ui/LineupView';
import { Stage } from './ui/Stage';
import { UpgradeView } from './ui/UpgradeView';

type Tab = 'battle' | 'lineup' | 'upgrade' | 'data' | 'atlas' | 'anim';

function readInitialTab(): Tab {
  const h = window.location.hash.replace(/^#/, '');
  if (h === 'lineup' || h === 'upgrade' || h === 'data' || h === 'atlas' || h === 'anim') return h;
  return 'battle';
}

export default function App() {
  const [tab, setTab] = useState<Tab>(readInitialTab);
  const { save, updateSave } = useSaveStore();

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
            <button type="button" className={tab === 'lineup' ? 'active' : ''} onClick={() => go('lineup')}>
              编队
            </button>
            <button type="button" className={tab === 'upgrade' ? 'active' : ''} onClick={() => go('upgrade')}>
              升级
            </button>
            <span className="tab-divider" />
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
          <div className="header-meta">
            <span className="header-xp">XP {save.xp.toLocaleString('zh-TW')}</span>
            {save.sandboxMode ? <span className="sandbox-badge">SANDBOX</span> : null}
            <div className="build-tag">TW 15.7.0</div>
          </div>
        </div>

        <main className="app-main">
          {tab === 'battle' ? (
            <BattleView save={save} updateSave={updateSave} />
          ) : tab === 'lineup' ? (
            <LineupView save={save} updateSave={updateSave} />
          ) : tab === 'upgrade' ? (
            <UpgradeView save={save} updateSave={updateSave} />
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

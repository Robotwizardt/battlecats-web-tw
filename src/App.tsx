import { useState } from 'react';
import { AtlasView } from './ui/AtlasView';
import { DataView } from './ui/DataView';
import { Stage } from './ui/Stage';

type Tab = 'data' | 'atlas';

export default function App() {
  const [tab, setTab] = useState<Tab>(() => (window.location.hash === '#atlas' ? 'atlas' : 'data'));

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
            <button type="button" className={tab === 'data' ? 'active' : ''} onClick={() => { setTab('data'); window.location.hash = ''; }}>
              数据
            </button>
            <button type="button" className={tab === 'atlas' ? 'active' : ''} onClick={() => { setTab('atlas'); window.location.hash = 'atlas'; }}>
              图集
            </button>
          </nav>
          <div className="build-tag">TW 15.7.0</div>
        </div>

        <main className="app-main">{tab === 'data' ? <DataView /> : <AtlasView />}</main>

        <footer className="app-foot">
          <span>LOCAL DEV BUILD</span>
          <span>NOT AFFILIATED WITH PONOS</span>
        </footer>
      </div>
    </Stage>
  );
}

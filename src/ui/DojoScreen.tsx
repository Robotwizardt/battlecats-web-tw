import {
  BATTLE_ITEM_LIST,
  getDojoRankLabel,
  getMaxEnergy,
  type SaveData,
} from '../game/saveStore';
import type { BattleItemsLoadout, DojoStageDef } from '../game/types';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { IMG006 } from './ponos/cuts';

interface Props {
  save: SaveData;
  maxEnergy?: number;
  onSelectDojo: (stage: DojoStageDef) => void;
  onToggleBattleItem: (key: keyof BattleItemsLoadout) => void;
  onUseLeadership: () => void;
  battleError?: string | null;
  onBack: () => void;
}

export function DojoScreen({
  save,
  maxEnergy,
  onSelectDojo,
  onToggleBattleItem,
  onUseLeadership,
  battleError,
  onBack,
}: Props) {
  const dojoReq = useJson<DojoStageDef[]>('/data/stages_dojo.json');

  if (!dojoReq.data) {
    return <div className="bc-screen-center loading">載入貓咪道場（Catclaw Dojo）資料中…</div>;
  }

  const totalBest = Object.values(save.dojoBestScores).reduce((a, b) => a + b, 0);
  const highestSingle = Math.max(0, ...Object.values(save.dojoBestScores));

  return (
    <div className="bc-ponos-page bc-dojo-page">
      <div className="bc-ponos-topbar">
        <button type="button" className="bc-back-circle" onClick={onBack} title="返回基地">
          <SpriteCut cut={IMG006.backCircle} scale={0.62} />
          <span className="bc-back-arrow">
            <SpriteCut cut={IMG006.backArrow} scale={0.58} />
          </span>
        </button>

        <div className="bc-base-banner-title">🥋 貓咪道場（CATCLAW DOJO）· 限時連戰積分賽</div>

        <div className="bc-resource-pills">
          <span className="pill-gold">最高段位：{getDojoRankLabel(highestSingle)}</span>
          <span className="pill-dark">累計高分 {totalBest.toLocaleString()}</span>
        </div>
      </div>

      {battleError ? <div className="bc-toast">{battleError}</div> : null}

      <div className="bc-cf-prep-row">
        <div className="bc-energy-pill">
          <span>⚡ {save.energy}/{maxEnergy ?? getMaxEnergy(save)}</span>
          <button
            type="button"
            className="bc-flag-btn"
            disabled={!save.sandboxMode && save.leadership < 1}
            onClick={onUseLeadership}
            title="使用首領旗回復統率力"
          >
            🚩 {save.leadership}
          </button>
        </div>

        <div className="bc-battle-items-bar">
          {BATTLE_ITEM_LIST.map((b) => {
            const active = save.activeBattleItems[b.key];
            const count = save.items[b.itemId] ?? 0;
            const disabled = !active && !save.sandboxMode && count <= 0;
            return (
              <button
                key={b.key}
                type="button"
                disabled={disabled}
                className={`bc-bitem-btn ${active ? 'active' : ''}`}
                onClick={() => onToggleBattleItem(b.key)}
                title={`${b.name}（${b.short}）`}
              >
                <img src={`/assets/items/gatyaitemD_${String(b.itemId).padStart(2, '0')}_f.png`} alt={b.name} />
                <span className="bc-bitem-name">{b.name}</span>
                <span className="bc-bitem-cnt">{save.sandboxMode ? '∞' : `×${count}`}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="bc-ponos-content">
        <div className="bc-section-tag">
          在限定時間內盡可能擊殺敵軍與轟擊道場木樁以衝高積分！刷新歷史新高即可領取貓罐頭獎勵與段位稱號。
        </div>

        <div className="bc-dojo-grid">
          {dojoReq.data.map((st) => {
            const best = save.dojoBestScores[st.code] ?? 0;
            const rank = getDojoRankLabel(best);
            const mins = Math.round(st.timeLimitSeconds / 60);
            return (
              <button
                key={st.code}
                type="button"
                className="bc-dojo-card"
                style={{ borderLeftColor: st.color }}
                onClick={() => onSelectDojo(st)}
              >
                <div className="bc-dojo-head">
                  <b>{st.name}</b>
                  <span className="lv-tag">⏱ {mins} 分鐘</span>
                </div>
                <p className="bc-dojo-desc">{st.description}</p>
                <div className="bc-dojo-score-row">
                  <span className="best-score">
                    🏆 最高紀錄：{best > 0 ? best.toLocaleString() : '尚未挑戰'}
                  </span>
                  {best > 0 ? <span className="rank-chip">{rank}</span> : null}
                </div>
                <div className="cf-card-meta">
                  <span>⚡ 統率力 {st.energy === 0 ? '免費' : st.energy}</span>
                  <span>木樁城 HP {st.baseHp.toLocaleString()}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

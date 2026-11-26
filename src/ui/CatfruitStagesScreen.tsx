import { useMemo } from 'react';
import { BATTLE_ITEM_LIST, getMaxEnergy, type SaveData } from '../game/saveStore';
import type { BattleItemsLoadout, CatfruitStageDef, GameItemDef } from '../game/types';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { IMG006 } from './ponos/cuts';

interface Props {
  save: SaveData;
  maxEnergy?: number;
  onSelectStage: (stage: CatfruitStageDef) => void;
  onToggleBattleItem: (key: keyof BattleItemsLoadout) => void;
  onUseLeadership: () => void;
  battleError?: string | null;
  onBack: () => void;
}

export function CatfruitStagesScreen({ save, maxEnergy, onSelectStage, onToggleBattleItem, onUseLeadership, battleError, onBack }: Props) {
  const stagesReq = useJson<CatfruitStageDef[]>('/data/stages_catfruit.json');
  const itemsReq = useJson<GameItemDef[]>('/data/items.json');

  const itemById = useMemo(() => {
    const m = new Map<number, GameItemDef>();
    if (itemsReq.data) {
      for (const it of itemsReq.data) m.set(it.id, it);
    }
    return m;
  }, [itemsReq.data]);

  if (!stagesReq.data || !itemsReq.data) {
    return <div className="bc-screen-center loading">載入貓薄荷素材關卡…</div>;
  }

  return (
    <div className="bc-ponos-page bc-catfruit-page">
      <div className="bc-ponos-topbar">
        <button type="button" className="bc-back-circle" onClick={onBack} title="返回">
          <SpriteCut cut={IMG006.backCircle} scale={0.62} />
          <span className="bc-back-arrow">
            <SpriteCut cut={IMG006.backArrow} scale={0.58} />
          </span>
        </button>

        <div className="bc-base-banner-title">星期貓薄荷關卡 · 農三階進化素材</div>
      </div>

      {battleError ? <div className="bc-toast">{battleError}</div> : null}

      <div className="bc-cf-prep-row">
        <div className="bc-energy-pill">
          <span>統率力 {save.energy}/{maxEnergy ?? getMaxEnergy(save)}</span>
          <button
            type="button"
            className="bc-flag-btn"
            disabled={!save.sandboxMode && save.leadership < 1}
            onClick={onUseLeadership}
            title="使用首領旗回復統率力"
          >
            首領旗 {save.leadership}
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
        <div className="bc-section-tag">通關必掉對應色貓薄荷種子或果實，高難度高機率追加彩虹貓薄荷！</div>
        <div className="bc-cf-stage-grid">
          {stagesReq.data.map((st) => {
            const seed = itemById.get(st.seedItemId);
            const fruit = itemById.get(st.fruitItemId);
            const epic = itemById.get(st.epicItemId);
            const clears = save.clearedStages[st.code] ?? 0;

            return (
              <button
                key={st.code}
                type="button"
                className="bc-cf-stage-card"
                style={{ borderLeftColor: st.color }}
                onClick={() => onSelectStage(st)}
              >
                <div className="cf-card-head">
                  <b>{st.name}</b>
                  <span className="cf-diff">{st.difficulty}</span>
                </div>
                <div className="cf-card-drops">
                  {seed?.icon ? <img src={seed.icon} alt="" title={seed.name} /> : null}
                  {fruit?.icon ? <img src={fruit.icon} alt="" title={fruit.name} /> : null}
                  {epic?.icon ? <img src={epic.icon} alt="" title={epic.name} /> : null}
                  <span>
                    果實 {Math.round(st.fruitChance * 100)}% · 彩虹 {Math.round(st.epicChance * 100)}%
                  </span>
                </div>
                <div className="cf-card-meta">
                  <span>城HP {st.baseHp.toLocaleString()}</span>
                  <span>統率力 {st.energy}</span>
                  <span>已通關 {clears} 次</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

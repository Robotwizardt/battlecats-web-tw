import { useMemo } from 'react';
import type { SaveData } from '../game/saveStore';
import type { BattleItemsLoadout, CatfruitStageDef, GameItemDef } from '../game/types';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { BattlePrepBar } from './ponos/BattlePrepBar';
import { ItemIcon } from './ponos/ItemIcon';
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

      <BattlePrepBar save={save} maxEnergy={maxEnergy} onToggleBattleItem={onToggleBattleItem} onUseLeadership={onUseLeadership} />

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
                  {seed?.icon ? (
                    <span className="cf-drop-icon-wrap" title={seed.name}>
                      <ItemIcon src={seed.icon} alt={seed.name} size={32} />
                    </span>
                  ) : null}
                  {fruit?.icon ? (
                    <span className="cf-drop-icon-wrap" title={fruit.name}>
                      <ItemIcon src={fruit.icon} alt={fruit.name} size={32} />
                    </span>
                  ) : null}
                  {epic?.icon ? (
                    <span className="cf-drop-icon-wrap" title={epic.name}>
                      <ItemIcon src={epic.icon} alt={epic.name} size={32} />
                    </span>
                  ) : null}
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

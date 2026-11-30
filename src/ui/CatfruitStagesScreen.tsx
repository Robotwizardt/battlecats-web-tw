import { useMemo, useState } from 'react';
import type { SaveData } from '../game/saveStore';
import type { BattleItemsLoadout, CatfruitStageDef, GameItemDef } from '../game/types';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { StageEnemiesPreview } from './ponos/StageEnemiesPreview';
import { BattlePrepBar } from './ponos/BattlePrepBar';
import { ItemIcon } from './ponos/ItemIcon';
import { IMG006 } from './ponos/cuts';

interface Props {
  save: SaveData;
  maxEnergy?: number;
  onSelectStage: (stage: CatfruitStageDef) => void;
  onToggleBattleItem: (key: keyof BattleItemsLoadout) => void;
  onUseLeadership: () => void;
  onOpenLineup?: () => void;
  battleError?: string | null;
  onBack: () => void;
}

export function CatfruitStagesScreen({ save, maxEnergy, onSelectStage, onToggleBattleItem, onUseLeadership, onOpenLineup, battleError, onBack }: Props) {
  const stagesReq = useJson<CatfruitStageDef[]>('/data/stages_catfruit.json');
  const itemsReq = useJson<GameItemDef[]>('/data/items.json');
  const [previewStage, setPreviewStage] = useState<CatfruitStageDef | null>(null);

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
        {onOpenLineup ? (
          <div className="bc-resource-pills">
            <button type="button" className="bc-gold-btn" onClick={onOpenLineup}>編隊</button>
          </div>
        ) : null}
      </div>

      {battleError ? <div className="bc-toast">{battleError}</div> : null}

      <BattlePrepBar save={save} maxEnergy={maxEnergy} onToggleBattleItem={onToggleBattleItem} onUseLeadership={onUseLeadership} />

      <div className="bc-ponos-content">
        <div className="bc-section-tag">100% 確定掉落（免看臉）：初級必掉種子 ×1、上級必掉果實 ×1、超上級必掉果實 ×1＋彩虹貓薄荷 ×1！</div>
        <div className="bc-cf-stage-grid">
          {stagesReq.data.map((st) => {
            const seed = itemById.get(st.seedItemId);
            const fruit = itemById.get(st.fruitItemId);
            const epic = itemById.get(st.epicItemId);
            const clears = save.clearedStages[st.code] ?? 0;
            const dropText =
              st.difficulty === '初級'
                ? '必掉：種子 ×1'
                : st.difficulty === '上級'
                  ? '必掉：果實 ×1'
                  : '必掉：果實 ×1 ＋ 彩虹 ×1';

            return (
              <div
                key={st.code}
                role="button"
                tabIndex={0}
                className="bc-cf-stage-card"
                style={{ borderLeftColor: st.color }}
                onClick={() => onSelectStage(st)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectStage(st); } }}
              >
                <div className="cf-card-head">
                  <b>{st.name}</b>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      className="bc-stage-preview-btn compact"
                      onClick={(e) => { e.stopPropagation(); setPreviewStage(st); }}
                      title="查看本關敵人陣容"
                    >
                      情報
                    </button>
                    <span className="cf-diff">{st.difficulty}</span>
                  </div>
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
                  <span>{dropText}</span>
                </div>
                <div className="cf-card-meta">
                  <span>城HP {st.baseHp.toLocaleString()}</span>
                  <span>統率力 {st.energy}</span>
                  <span>已通關 {clears} 次</span>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      {previewStage ? (
        <StageEnemiesPreview stage={previewStage} onClose={() => setPreviewStage(null)} />
      ) : null}
    </div>
  );
}

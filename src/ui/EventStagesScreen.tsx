import { useMemo, useState } from 'react';
import type { SaveData } from '../game/saveStore';
import type { BattleItemsLoadout, EventStageDef, GameItemDef, Unit } from '../game/types';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { StageEnemiesPreview } from './ponos/StageEnemiesPreview';
import { BattlePrepBar } from './ponos/BattlePrepBar';
import { ItemIcon } from './ponos/ItemIcon';
import { UnitIcon } from './ponos/UnitIcon';
import { IMG006 } from './ponos/cuts';

interface Props {
  save: SaveData;
  maxEnergy?: number;
  onSelectStage: (stage: EventStageDef) => void;
  onToggleBattleItem: (key: keyof BattleItemsLoadout) => void;
  onUseLeadership: () => void;
  onOpenLineup?: () => void;
  battleError?: string | null;
  onBack: () => void;
}

export function EventStagesScreen({
  save,
  maxEnergy,
  onSelectStage,
  onToggleBattleItem,
  onUseLeadership,
  onOpenLineup,
  battleError,
  onBack,
}: Props) {
  const evReq = useJson<EventStageDef[]>('/data/stages_events.json');
  const unitsReq = useJson<Unit[]>('/data/units.json');
  const itemsReq = useJson<GameItemDef[]>('/data/items.json');
  const [catTab, setCatTab] = useState<'crazed' | 'manic' | 'xp' | 'behemoth'>('crazed');
  const [previewStage, setPreviewStage] = useState<EventStageDef | null>(null);

  const itemById = useMemo(() => {
    const m = new Map<number, GameItemDef>();
    for (const it of itemsReq.data ?? []) m.set(it.id, it);
    return m;
  }, [itemsReq.data]);

  const unitByAsset = useMemo(() => {
    const m = new Map<number, Unit>();
    for (const u of unitsReq.data ?? []) m.set(u.assetId, u);
    return m;
  }, [unitsReq.data]);

  if (!evReq.data || !unitsReq.data) {
    return <div className="bc-screen-center loading">載入狂亂 / 大狂亂 / 經驗值活動關卡中…</div>;
  }

  const list = evReq.data.filter((s) => s.category === catTab);
  const ownedSet = new Set(save.unlockedAssetIds);

  return (
    <div className="bc-ponos-page bc-event-page">
      <div className="bc-ponos-topbar">
        <button type="button" className="bc-back-circle" onClick={onBack} title="返回基地">
          <SpriteCut cut={IMG006.backCircle} scale={0.62} />
          <span className="bc-back-arrow">
            <SpriteCut cut={IMG006.backArrow} scale={0.58} />
          </span>
        </button>

        <div className="bc-upgrade-tabs">
          <button type="button" className={catTab === 'crazed' ? 'active' : ''} onClick={() => setCatTab('crazed')}>
            狂亂降臨 (9)
          </button>
          <button type="button" className={catTab === 'manic' ? 'active' : ''} onClick={() => setCatTab('manic')}>
            大狂亂降臨 (9)
          </button>
          <button type="button" className={catTab === 'xp' ? 'active' : ''} onClick={() => setCatTab('xp')}>
            經驗值 (4)
          </button>
          <button type="button" className={catTab === 'behemoth' ? 'active' : ''} onClick={() => setCatTab('behemoth')}>
            獸石狩獵 (10)
          </button>
        </div>

        <div className="bc-resource-pills">
          <span className="pill-gold">XP {save.xp.toLocaleString()}</span>
          {onOpenLineup ? (
            <button type="button" className="bc-gold-btn" onClick={onOpenLineup}>編隊</button>
          ) : null}
        </div>
      </div>

      {battleError ? <div className="bc-toast">{battleError}</div> : null}

      <BattlePrepBar save={save} maxEnergy={maxEnergy} onToggleBattleItem={onToggleBattleItem} onUseLeadership={onUseLeadership} />

      <div className="bc-ponos-content">
        <div className="bc-section-tag">
          {catTab === 'crazed'
            ? '通關狂亂降臨即可 100% 獲得對應狂亂貓咪！'
            : catTab === 'manic'
              ? '通關大狂亂降臨即可 100% 解鎖對應狂亂貓咪的三階大狂亂形態！'
              : catTab === 'behemoth' ? '超獸狩獵關卡：通關 100% 必掉對應區域獸石 ×1 ＋ 獸結晶 ×1！' : '專為刷 XP 設計的高額經驗值關卡，搭配「洞悉先機」可再享 1.5 倍 XP！'}
        </div>

        <div className="bc-ev-grid">
          {list.map((st) => {
            const clears = save.clearedStages[st.code] ?? 0;
            const rewardUnit =
              typeof st.unlockUnitAssetId === 'number'
                ? unitByAsset.get(st.unlockUnitAssetId)
                : typeof st.unlockTrueFormAssetId === 'number'
                  ? unitByAsset.get(st.unlockTrueFormAssetId)
                  : null;
            const rewardForm =
              rewardUnit && typeof st.unlockTrueFormAssetId === 'number'
                ? rewardUnit.forms[2] ?? rewardUnit.forms[0]
                : rewardUnit?.forms[0];
            const alreadyUnlocked =
              typeof st.unlockUnitAssetId === 'number'
                ? ownedSet.has(st.unlockUnitAssetId)
                : typeof st.unlockTrueFormAssetId === 'number'
                  ? Boolean(save.evolvedTrueForms[st.unlockTrueFormAssetId])
                  : false;

            return (
              <div
                key={st.code}
                role="button"
                tabIndex={0}
                className={`bc-ev-card ${clears > 0 ? 'cleared' : ''}`}
                style={{ borderLeftColor: st.color }}
                onClick={() => onSelectStage(st)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectStage(st); } }}
              >
                <div className="bc-ev-head">
                  {rewardForm?.icon || rewardUnit?.icon ? (
                    <UnitIcon
                      src={rewardForm?.icon || rewardUnit?.icon}
                      alt={rewardForm?.name ?? st.name}
                      width={64}
                      height={50}
                      className="ev-reward-unit-icon"
                    />
                  ) : st.dropItemPool?.[0] && itemById.get(st.dropItemPool[0])?.icon ? (
                    <ItemIcon
                      src={itemById.get(st.dropItemPool[0])!.icon}
                      alt={itemById.get(st.dropItemPool[0])!.name}
                      size={28}
                    />
                  ) : (
                    <span className="bc-ev-xp-badge">XP</span>
                  )}
                  <div className="bc-ev-titles">
                    <div className="bc-ev-name-row">
                      <b>{st.name}</b>
                      <span className="lv-tag">{st.difficulty}</span>
                      <button
                        type="button"
                        className="bc-stage-preview-btn compact"
                        style={{ marginLeft: 'auto' }}
                        onClick={(e) => { e.stopPropagation(); setPreviewStage(st); }}
                        title="查看本關敵人陣容"
                      >
                        情報
                      </button>
                    </div>
                    {st.stageSubtitle ? <span className="bc-ev-sub">{st.stageSubtitle}</span> : null}
                    <div className="bc-ev-reward-line">
                      {rewardForm ? (
                        <span className={alreadyUnlocked ? 'ok' : 'gold'}>
                          {alreadyUnlocked ? '已取得：' : '通關解鎖：'}
                          {rewardForm.name}
                        </span>
                      ) : st.dropItemPool && st.dropItemPool.length > 0 ? (
                        <span className="gold">
                          必掉：{st.dropItemPool.slice(0, 3).map((id) => itemById.get(id)?.name ?? `#${id}`).join(' / ')}
                        </span>
                      ) : (
                        <span className="gold">基礎通關獎勵 +{st.bonusXp.toLocaleString()} XP</span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="cf-card-meta">
                  <span>敵城 HP {st.baseHp.toLocaleString()}</span>
                  <span>統率力 {st.energy}</span>
                  <span>通關 {clears} 次</span>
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

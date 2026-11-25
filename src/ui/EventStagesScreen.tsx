import { useMemo, useState } from 'react';
import {
  BATTLE_ITEM_LIST,
  getMaxEnergy,
  type SaveData,
} from '../game/saveStore';
import type { BattleItemsLoadout, EventStageDef, GameItemDef, Unit } from '../game/types';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { IMG006 } from './ponos/cuts';

interface Props {
  save: SaveData;
  maxEnergy?: number;
  onSelectStage: (stage: EventStageDef) => void;
  onToggleBattleItem: (key: keyof BattleItemsLoadout) => void;
  onUseLeadership: () => void;
  battleError?: string | null;
  onBack: () => void;
}

export function EventStagesScreen({
  save,
  maxEnergy,
  onSelectStage,
  onToggleBattleItem,
  onUseLeadership,
  battleError,
  onBack,
}: Props) {
  const evReq = useJson<EventStageDef[]>('/data/stages_events.json');
  const unitsReq = useJson<Unit[]>('/data/units.json');
  const itemsReq = useJson<GameItemDef[]>('/data/items.json');
  const [catTab, setCatTab] = useState<'crazed' | 'manic' | 'xp' | 'behemoth'>('crazed');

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
            🔥 狂亂降臨 (9)
          </button>
          <button type="button" className={catTab === 'manic' ? 'active' : ''} onClick={() => setCatTab('manic')}>
            💀 大狂亂降臨 (9)
          </button>
          <button type="button" className={catTab === 'xp' ? 'active' : ''} onClick={() => setCatTab('xp')}>
            ✨ 經驗值 (4)
          </button>
          <button type="button" className={catTab === 'behemoth' ? 'active' : ''} onClick={() => setCatTab('behemoth')}>
            💎 獸石狩獵 (10)
          </button>
        </div>

        <div className="bc-resource-pills">
          <span className="pill-gold">XP {save.xp.toLocaleString()}</span>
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
          {catTab === 'crazed'
            ? '通關狂亂降臨即可 100% 獲得對應狂亂貓咪！'
            : catTab === 'manic'
              ? '通關大狂亂降臨即可 100% 解鎖對應狂亂貓咪的三階大狂亂形態！'
              : catTab === 'behemoth' ? '超獸狩獵關卡：通關必掉對應區域獸石，高機率（或帶寶物雷達 100%）追加獸結晶與彩虹獸石！' : '專為刷 XP 設計的高額經驗值關卡，搭配「洞悉先機」可再享 1.5 倍 XP！'}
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
              <button
                key={st.code}
                type="button"
                className={`bc-ev-card ${clears > 0 ? 'cleared' : ''}`}
                style={{ borderLeftColor: st.color }}
                onClick={() => onSelectStage(st)}
              >
                <div className="bc-ev-head">
                  {rewardForm?.icon || rewardUnit?.icon ? (
                    <img src={(rewardForm?.icon || rewardUnit?.icon)!} alt="" className="bc-ev-icon" />
                  ) : st.dropItemPool?.[0] && itemById.get(st.dropItemPool[0])?.icon ? (
                    <img src={itemById.get(st.dropItemPool[0])!.icon!} alt="" className="bc-ev-icon" />
                  ) : (
                    <span className="bc-ev-xp-badge">XP</span>
                  )}
                  <div className="bc-ev-titles">
                    <div className="bc-ev-name-row">
                      <b>{st.name}</b>
                      <span className="lv-tag">{st.difficulty}</span>
                    </div>
                    {st.stageSubtitle ? <span className="bc-ev-sub">{st.stageSubtitle}</span> : null}
                    <div className="bc-ev-reward-line">
                      {rewardForm ? (
                        <span className={alreadyUnlocked ? 'ok' : 'gold'}>
                          {alreadyUnlocked ? '✔ 已取得：' : '🎁 通關解鎖：'}
                          {rewardForm.name}
                        </span>
                      ) : st.dropItemPool && st.dropItemPool.length > 0 ? (
                        <span className="gold">
                          💎 掉落：{st.dropItemPool.slice(0, 3).map((id) => itemById.get(id)?.name ?? `#${id}`).join(' / ')}
                        </span>
                      ) : (
                        <span className="gold">✨ 基礎通關獎勵 +{st.bonusXp.toLocaleString()} XP</span>
                      )}
                    </div>
                  </div>
                </div>
                <div className="cf-card-meta">
                  <span>敵城 HP {st.baseHp.toLocaleString()}</span>
                  <span>⚡ 統率力 {st.energy}</span>
                  <span>通關 {clears} 次</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

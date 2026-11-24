import { useMemo, useState } from 'react';
import {
  BATTLE_ITEM_LIST,
  getMaxEnergy,
  getTowerHighestFloor,
  isTowerFloorUnlocked,
  type SaveData,
} from '../game/saveStore';
import type { BattleItemsLoadout, GameItemDef, TowerFloorDef, TowerStagesData } from '../game/types';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { IMG006 } from './ponos/cuts';

interface Props {
  save: SaveData;
  onSelectFloor: (floor: TowerFloorDef) => void;
  onToggleBattleItem: (key: keyof BattleItemsLoadout) => void;
  onUseLeadership: () => void;
  battleError?: string | null;
  onBack: () => void;
}

export function TowerScreen({
  save,
  onSelectFloor,
  onToggleBattleItem,
  onUseLeadership,
  battleError,
  onBack,
}: Props) {
  const towerReq = useJson<TowerStagesData>('/data/stages_tower.json');
  const itemsReq = useJson<GameItemDef[]>('/data/items.json');
  const [tab, setTab] = useState<'heavenly' | 'infernal'>('heavenly');

  const itemById = useMemo(() => {
    const m = new Map<number, GameItemDef>();
    for (const it of itemsReq.data ?? []) m.set(it.id, it);
    return m;
  }, [itemsReq.data]);

  if (!towerReq.data || !itemsReq.data) {
    return <div className="bc-screen-center loading">載入風雲貓咪塔 & 異界貓咪塔（100 層）中…</div>;
  }

  const floors = tab === 'infernal' ? towerReq.data.infernal : towerReq.data.heavenly;
  const highestHeavenly = getTowerHighestFloor(save, 'heavenly');
  const highestCur = getTowerHighestFloor(save, tab);
  const infernalLocked = !save.sandboxMode && highestHeavenly < 40;

  return (
    <div className="bc-ponos-page bc-tower-page">
      <div className="bc-ponos-topbar">
        <button type="button" className="bc-back-circle" onClick={onBack} title="返回基地">
          <SpriteCut cut={IMG006.backCircle} scale={0.62} />
          <span className="bc-back-arrow">
            <SpriteCut cut={IMG006.backArrow} scale={0.58} />
          </span>
        </button>

        <div className="bc-upgrade-tabs">
          <button type="button" className={tab === 'heavenly' ? 'active' : ''} onClick={() => setTab('heavenly')}>
            🗼 風雲貓咪塔 (50F)
          </button>
          <button type="button" className={tab === 'infernal' ? 'active' : ''} onClick={() => setTab('infernal')}>
            🔥 異界貓咪塔 (50F){infernalLocked ? ' 🔒' : ''}
          </button>
        </div>

        <div className="bc-resource-pills">
          <span className="pill-gold">最高制霸：{highestCur} / 50F</span>
        </div>
      </div>

      {battleError ? <div className="bc-toast">{battleError}</div> : null}

      <div className="bc-cf-prep-row">
        <div className="bc-energy-pill">
          <span>⚡ {save.energy}/{getMaxEnergy(save)}</span>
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
          {tab === 'heavenly'
            ? '風雲貓咪塔：第 30/40/50 樓通關解鎖「貓咪仙人 / 神秘假面烏拉拉 / 達人烏嚕哩」，每 5 樓送貓眼石與首領旗！'
            : infernalLocked
              ? '※ 異界貓咪塔需先制霸風雲貓咪塔 40 樓解鎖（或開啟沙盒模式立即挑戰）！'
              : '異界貓咪塔：第 30/40/50 樓解鎖三大塔神三階形態，高層大量產出暗黑貓眼石！'}
        </div>

        <div className="bc-tower-grid">
          {floors.map((fl) => {
            const cleared = (save.clearedStages[fl.code] ?? 0) > 0;
            const unlocked = isTowerFloorUnlocked(save, tab, fl.floor);
            const isBoss = fl.floor === 30 || fl.floor === 40 || fl.floor === 50;
            const rewardItem = typeof fl.reward.itemId === 'number' ? itemById.get(fl.reward.itemId) : null;

            return (
              <button
                key={fl.code}
                type="button"
                disabled={!unlocked}
                className={`bc-tower-card ${tab} ${cleared ? 'cleared' : ''} ${isBoss ? 'boss' : ''}`}
                onClick={() => onSelectFloor(fl)}
              >
                <div className="bc-tower-head">
                  <span className="bc-tower-floor">{fl.floor}F</span>
                  <b>{fl.name}</b>
                  {isBoss ? <span className="lv-tag">塔神</span> : null}
                  {!unlocked ? <span>🔒</span> : cleared ? <span className="ok">✔</span> : null}
                </div>
                <div className="bc-tower-reward">
                  {rewardItem?.icon ? <img src={rewardItem.icon} alt="" /> : null}
                  <span>{cleared ? '✔ 首通已領：' : '🎁 '}{fl.reward.label}</span>
                </div>
                <div className="cf-card-meta">
                  <span>城HP {fl.baseHp.toLocaleString()}</span>
                  <span>⚡ {fl.energy}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

import { useMemo, useState } from 'react';
import {
  BATTLE_ITEM_LIST,
  getMaxEnergy,
  getTowerHighestFloor,
  isTowerFloorUnlocked,
  type SaveData,
} from '../game/saveStore';
import type { BattleItemsLoadout, GameItemDef, TowerDef, TowerFloorDef, TowerStagesData } from '../game/types';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { IMG006 } from './ponos/cuts';

interface Props {
  save: SaveData;
  maxEnergy?: number;
  onSelectFloor: (floor: TowerFloorDef) => void;
  onToggleBattleItem: (key: keyof BattleItemsLoadout) => void;
  onUseLeadership: () => void;
  battleError?: string | null;
  onBack: () => void;
}

export function TowerScreen({
  save,
  maxEnergy,
  onSelectFloor,
  onToggleBattleItem,
  onUseLeadership,
  battleError,
  onBack,
}: Props) {
  const towerReq = useJson<TowerStagesData>('/data/stages_tower.json');
  const itemsReq = useJson<GameItemDef[]>('/data/items.json');
  const [selectedKey, setSelectedKey] = useState<string>('heavenly');

  const itemById = useMemo(() => {
    const m = new Map<number, GameItemDef>();
    for (const it of itemsReq.data ?? []) m.set(it.id, it);
    return m;
  }, [itemsReq.data]);

  const towers: TowerDef[] = useMemo(() => {
    if (!towerReq.data) return [];
    if (towerReq.data.towers && towerReq.data.towers.length > 0) return towerReq.data.towers;
    return [
      {
        id: 0,
        key: 'heavenly',
        mapId: 7000,
        name: '風雲貓咪塔',
        color: '#38bdf8',
        unlockHint: '第 30/40/50 樓通關解鎖塔神',
        floors: towerReq.data.heavenly,
      },
      {
        id: 6,
        key: 'infernal',
        mapId: 7006,
        name: '異界貓咪塔',
        color: '#f97316',
        unlockHint: '需先制霸風雲貓咪塔 40 樓解鎖',
        floors: towerReq.data.infernal,
      },
    ];
  }, [towerReq.data]);

  if (!towerReq.data || !itemsReq.data) {
    return <div className="bc-screen-center loading">載入全部 12 座官方貓咪高塔（260 層）中…</div>;
  }

  const activeTower = towers.find((t) => t.key === selectedKey) ?? towers[0];
  const floors = activeTower?.floors ?? [];
  const totalFloorsAll = towers.reduce((acc, t) => acc + t.floors.length, 0);
  const totalClearedAll = towers.reduce(
    (acc, t) => acc + t.floors.filter((fl) => (save.clearedStages[fl.code] ?? 0) > 0).length,
    0,
  );
  const highestHeavenly = getTowerHighestFloor(save, 'heavenly', 50);
  const highestCur = getTowerHighestFloor(save, activeTower.key, floors.length);
  const infernalLocked = activeTower.key === 'infernal' && !save.sandboxMode && highestHeavenly < 40;

  return (
    <div className="bc-ponos-page bc-tower-page">
      <div className="bc-ponos-topbar">
        <button type="button" className="bc-back-circle" onClick={onBack} title="返回基地">
          <SpriteCut cut={IMG006.backCircle} scale={0.62} />
          <span className="bc-back-arrow">
            <SpriteCut cut={IMG006.backArrow} scale={0.58} />
          </span>
        </button>

        <div className="bc-base-banner-title">
          官方貓咪高塔全集（12 座塔 · {totalFloorsAll} 層）
        </div>

        <div className="bc-resource-pills">
          <span className="pill-gold">
            本塔：{highestCur}/{floors.length}F · 全塔：{totalClearedAll}/{totalFloorsAll}F
          </span>
        </div>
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

      <div className="bc-tower-selector-strip">
        {towers.map((t) => {
          const clearedCnt = t.floors.filter((fl) => (save.clearedStages[fl.code] ?? 0) > 0).length;
          const isLocked = t.key === 'infernal' && !save.sandboxMode && highestHeavenly < 40;
          return (
            <button
              key={t.key}
              type="button"
              className={`bc-tower-tab-pill ${activeTower.key === t.key ? 'active' : ''}`}
              style={{ borderColor: activeTower.key === t.key ? t.color : undefined }}
              onClick={() => setSelectedKey(t.key)}
            >
              <span className="dot" style={{ background: t.color }} />
              <b>{t.name}</b>
              <span className="cnt">
                {clearedCnt}/{t.floors.length}F{isLocked ? ' 未解鎖' : ''}
              </span>
            </button>
          );
        })}
      </div>

      <div className="bc-ponos-content">
        <div className="bc-section-tag" style={{ borderLeftColor: activeTower.color }}>
          {infernalLocked
            ? '※ 異界貓咪塔需先制霸風雲貓咪塔 40 樓解鎖（或開啟沙盒模式立即挑戰）！'
            : `${activeTower.name}（共 ${floors.length} 層）：${activeTower.unlockHint}`}
        </div>

        <div className="bc-tower-grid">
          {floors.map((fl) => {
            const cleared = (save.clearedStages[fl.code] ?? 0) > 0;
            const unlocked = isTowerFloorUnlocked(save, activeTower.key, fl.floor);
            const isBoss =
              (activeTower.key === 'heavenly' || activeTower.key === 'infernal')
                ? fl.floor === 30 || fl.floor === 40 || fl.floor === 50
                : fl.floor === floors.length || fl.floor % 10 === 0;
            const rewardItem = typeof fl.reward.itemId === 'number' ? itemById.get(fl.reward.itemId) : null;

            return (
              <button
                key={fl.code}
                type="button"
                disabled={!unlocked}
                className={`bc-tower-card ${activeTower.key === 'infernal' ? 'infernal' : 'heavenly'} ${cleared ? 'cleared' : ''} ${isBoss ? 'boss' : ''}`}
                onClick={() => onSelectFloor(fl)}
              >
                <div className="bc-tower-head">
                  <span className="bc-tower-floor" style={{ background: activeTower.color, color: '#111' }}>
                    {fl.floor}F
                  </span>
                  <b>{fl.name}</b>
                  {isBoss ? <span className="lv-tag">BOSS</span> : null}
                  {!unlocked ? <span>未解鎖</span> : cleared ? <span className="ok">已通關</span> : null}
                </div>
                <div className="bc-tower-reward">
                  {rewardItem?.icon ? <img src={rewardItem.icon} alt="" /> : null}
                  <span>{cleared ? '首通已領：' : '掉落：'}{fl.reward.label}</span>
                </div>
                <div className="cf-card-meta">
                  <span>城HP {fl.baseHp.toLocaleString()}</span>
                  <span>統率力 {fl.energy}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

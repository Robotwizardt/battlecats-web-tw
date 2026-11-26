import { BATTLE_ITEM_LIST, getMaxEnergy, type SaveData } from '../../game/saveStore';
import type { BattleItemsLoadout } from '../../game/types';
import { SpriteCut } from './SpriteCut';
import { IMG019_ITEMS } from './cuts';

interface Props {
  save: SaveData;
  maxEnergy?: number;
  onToggleBattleItem: (key: keyof BattleItemsLoadout) => void;
  onUseLeadership: () => void;
}

export function BattlePrepBar({ save, maxEnergy, onToggleBattleItem, onUseLeadership }: Props) {
  return (
    <div className="bc-cf-prep-row ponos-prep-bar">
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
      <div className="ponos-prep-items">
        {BATTLE_ITEM_LIST.map((b, bi) => {
          const active = save.activeBattleItems[b.key];
          const count = save.items[b.itemId] ?? 0;
          const disabled = !active && !save.sandboxMode && count <= 0;
          return (
            <button
              key={b.key}
              type="button"
              disabled={disabled}
              className={`ponos-prep-item-btn ${active ? 'active' : ''}`}
              onClick={() => onToggleBattleItem(b.key)}
              title={`${b.name}（${b.short}）`}
            >
              <span className="ponos-prep-item-sprite">
                <SpriteCut cut={active ? IMG019_ITEMS.on[bi] : IMG019_ITEMS.off[bi]} scale={0.68} />
                {active ? (
                  <span className="ponos-prep-item-ring">
                    <SpriteCut cut={IMG019_ITEMS.ringYellow} scale={0.68} />
                  </span>
                ) : null}
              </span>
              <span className="ponos-prep-item-meta">
                <span className="ponos-prep-item-name">{b.name}</span>
                <span className="ponos-prep-item-cnt">{save.sandboxMode ? '∞' : `×${count}`}</span>
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

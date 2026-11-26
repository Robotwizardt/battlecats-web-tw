import {
  BATTLE_ITEM_LIST,
  getAkuAltarCap,
  getAkuClearedCount,
  getMaxEnergy,
  isAkuStageUnlocked,
  type SaveData,
} from '../game/saveStore';
import type { BattleItemsLoadout, StageDef } from '../game/types';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { IMG006 } from './ponos/cuts';

interface Props {
  save: SaveData;
  maxEnergy?: number;
  onSelectStage: (stage: StageDef) => void;
  onToggleBattleItem: (key: keyof BattleItemsLoadout) => void;
  onUseLeadership: () => void;
  battleError?: string | null;
  onBack: () => void;
}

export function AkuRealmsScreen({
  save,
  maxEnergy,
  onSelectStage,
  onToggleBattleItem,
  onUseLeadership,
  battleError,
  onBack,
}: Props) {
  const akuReq = useJson<StageDef[]>('/data/stages_aku.json');

  if (!akuReq.data) {
    return <div className="bc-screen-center loading">載入魔界篇（49 關）資料中…</div>;
  }

  const cleared = getAkuClearedCount(save);
  const altarCap = getAkuAltarCap(save);
  const sealBroken = altarCap === null;

  return (
    <div className="bc-ponos-page bc-aku-page">
      <div className="bc-ponos-topbar">
        <button type="button" className="bc-back-circle" onClick={onBack} title="返回基地">
          <SpriteCut cut={IMG006.backCircle} scale={0.62} />
          <span className="bc-back-arrow">
            <SpriteCut cut={IMG006.backArrow} scale={0.58} />
          </span>
        </button>

        <div className="bc-base-banner-title">魔界篇（AKU REALMS）· 全 49 關</div>

        <div className="bc-resource-pills">
          <span className={sealBroken ? 'pill-gold' : 'pill-aku'}>
            {sealBroken ? '祭壇封印已完全解除！' : `惡魔祭壇封印：Lv.${altarCap} 上限`}
          </span>
          <span className="pill-dark">已解放 {cleared} / 49</span>
        </div>
      </div>

      {battleError ? <div className="bc-toast">{battleError}</div> : null}

      <div className="bc-aku-seal-bar">
        <div className="bc-aku-seal-text">
          {sealBroken
            ? '所有魔界領土的等級封印已解除，貓咪可發揮 100% 真實等級！通關魔界關卡必掉「惡貓薄荷種子 / 惡貓薄荷」。'
            : `目前出戰魔界篇時，所有貓咪等級將被封印至最高 Lv.${altarCap}（每首次通關 1 關提升 1 級，打通第 49 關「月球」徹底破封）。`}
        </div>
        <div className="bc-aku-progress-track">
          <div className="bc-aku-progress-fill" style={{ width: `${Math.round((cleared / 49) * 100)}%` }} />
        </div>
      </div>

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
        <div className="bc-aku-grid">
          {akuReq.data.map((st) => {
            const clears = save.clearedStages[st.code] ?? 0;
            const unlocked = isAkuStageUnlocked(save, st.id);
            const isFinal = st.id === 48;
            return (
              <button
                key={st.code}
                type="button"
                disabled={!unlocked}
                className={`bc-aku-card ${clears > 0 ? 'cleared' : ''} ${isFinal ? 'final' : ''}`}
                onClick={() => onSelectStage(st)}
              >
                <div className="bc-aku-head">
                  <span className="bc-aku-num">#{String(st.id + 1).padStart(2, '0')}</span>
                  <b>{st.name}</b>
                  {isFinal ? <span className="lv-tag">破封最終戰</span> : null}
                  {!unlocked ? <span className="bc-aku-lock">未解鎖</span> : null}
                </div>
                <div className="cf-card-meta">
                  <span>敵城 HP {st.baseHp.toLocaleString()}</span>
                  <span>統率力 {st.energy}</span>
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

import {
  getAkuAltarCap,
  getAkuClearedCount,
  isAkuStageUnlocked,
  type SaveData,
} from '../game/saveStore';
import type { BattleItemsLoadout, StageDef } from '../game/types';
import { useState } from 'react';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { StageEnemiesPreview } from './ponos/StageEnemiesPreview';
import { BattlePrepBar } from './ponos/BattlePrepBar';
import { IMG006 } from './ponos/cuts';

interface Props {
  save: SaveData;
  maxEnergy?: number;
  onSelectStage: (stage: StageDef) => void;
  onToggleBattleItem: (key: keyof BattleItemsLoadout) => void;
  onUseLeadership: () => void;
  onOpenLineup?: () => void;
  battleError?: string | null;
  onBack: () => void;
}

export function AkuRealmsScreen({
  save,
  maxEnergy,
  onSelectStage,
  onToggleBattleItem,
  onUseLeadership,
  onOpenLineup,
  battleError,
  onBack,
}: Props) {
  const akuReq = useJson<StageDef[]>('/data/stages_aku.json');
  const [previewStage, setPreviewStage] = useState<StageDef | null>(null);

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
          {onOpenLineup ? (
            <button type="button" className="bc-gold-btn" onClick={onOpenLineup}>編隊</button>
          ) : null}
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

      <BattlePrepBar save={save} maxEnergy={maxEnergy} onToggleBattleItem={onToggleBattleItem} onUseLeadership={onUseLeadership} />

      <div className="bc-ponos-content">
        <div className="bc-aku-grid">
          {akuReq.data.map((st) => {
            const clears = save.clearedStages[st.code] ?? 0;
            const unlocked = isAkuStageUnlocked(save, st.id);
            const isFinal = st.id === 48;
            return (
              <div
                key={st.code}
                role="button"
                tabIndex={unlocked ? 0 : -1}
                aria-disabled={!unlocked}
                className={`bc-aku-card ${clears > 0 ? 'cleared' : ''} ${isFinal ? 'final' : ''} ${!unlocked ? 'is-disabled' : ''}`}
                onClick={() => { if (unlocked) onSelectStage(st); }}
                onKeyDown={(e) => { if (unlocked && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); onSelectStage(st); } }}
              >
                <div className="bc-aku-head">
                  <span className="bc-aku-num">#{String(st.id + 1).padStart(2, '0')}</span>
                  <b>{st.name}</b>
                  {isFinal ? <span className="lv-tag">破封最終戰</span> : null}
                  <button
                    type="button"
                    className="bc-stage-preview-btn compact"
                    style={{ marginLeft: 'auto' }}
                    onClick={(e) => { e.stopPropagation(); setPreviewStage(st); }}
                    title="查看本關敵人陣容"
                  >
                    情報
                  </button>
                  {!unlocked ? <span className="bc-aku-lock">未解鎖</span> : null}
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

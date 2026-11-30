import {
  getDojoRankLabel,
  type SaveData,
} from '../game/saveStore';
import type { BattleItemsLoadout, DojoStageDef } from '../game/types';
import { useState } from 'react';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { StageEnemiesPreview } from './ponos/StageEnemiesPreview';
import { BattlePrepBar } from './ponos/BattlePrepBar';
import { IMG006 } from './ponos/cuts';

interface Props {
  save: SaveData;
  maxEnergy?: number;
  onSelectDojo: (stage: DojoStageDef) => void;
  onToggleBattleItem: (key: keyof BattleItemsLoadout) => void;
  onUseLeadership: () => void;
  onOpenLineup?: () => void;
  battleError?: string | null;
  onBack: () => void;
}

export function DojoScreen({
  save,
  maxEnergy,
  onSelectDojo,
  onToggleBattleItem,
  onUseLeadership,
  onOpenLineup,
  battleError,
  onBack,
}: Props) {
  const dojoReq = useJson<DojoStageDef[]>('/data/stages_dojo.json');
  const [previewStage, setPreviewStage] = useState<DojoStageDef | null>(null);

  if (!dojoReq.data) {
    return <div className="bc-screen-center loading">載入貓咪道場（Catclaw Dojo）資料中…</div>;
  }

  const totalBest = Object.values(save.dojoBestScores).reduce((a, b) => a + b, 0);
  const highestSingle = Math.max(0, ...Object.values(save.dojoBestScores));

  return (
    <div className="bc-ponos-page bc-dojo-page">
      <div className="bc-ponos-topbar">
        <button type="button" className="bc-back-circle" onClick={onBack} title="返回基地">
          <SpriteCut cut={IMG006.backCircle} scale={0.62} />
          <span className="bc-back-arrow">
            <SpriteCut cut={IMG006.backArrow} scale={0.58} />
          </span>
        </button>

        <div className="bc-base-banner-title">貓咪道場（CATCLAW DOJO）· 限時連戰積分賽</div>

        <div className="bc-resource-pills">
          <span className="pill-gold">最高段位：{getDojoRankLabel(highestSingle)}</span>
          <span className="pill-dark">累計高分 {totalBest.toLocaleString()}</span>
          {onOpenLineup ? (
            <button type="button" className="bc-gold-btn" onClick={onOpenLineup}>編隊</button>
          ) : null}
        </div>
      </div>

      {battleError ? <div className="bc-toast">{battleError}</div> : null}

      <BattlePrepBar save={save} maxEnergy={maxEnergy} onToggleBattleItem={onToggleBattleItem} onUseLeadership={onUseLeadership} />

      <div className="bc-ponos-content">
        <div className="bc-section-tag">
          在限定時間內盡可能擊殺敵軍與轟擊道場木樁以衝高積分！刷新歷史新高即可領取貓罐頭獎勵與段位稱號。
        </div>

        <div className="bc-dojo-grid">
          {dojoReq.data.map((st) => {
            const best = save.dojoBestScores[st.code] ?? 0;
            const rank = getDojoRankLabel(best);
            const mins = Math.round(st.timeLimitSeconds / 60);
            return (
              <div
                key={st.code}
                role="button"
                tabIndex={0}
                className="bc-dojo-card"
                style={{ borderLeftColor: st.color }}
                onClick={() => onSelectDojo(st)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onSelectDojo(st); } }}
              >
                <div className="bc-dojo-head">
                  <b>{st.name}</b>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      className="bc-stage-preview-btn compact"
                      onClick={(e) => { e.stopPropagation(); setPreviewStage(st); }}
                      title="查看本道場敵人陣容"
                    >
                      情報
                    </button>
                    <span className="lv-tag">限時 {mins} 分鐘</span>
                  </div>
                </div>
                <p className="bc-dojo-desc">{st.description}</p>
                <div className="bc-dojo-score-row">
                  <span className="best-score">
                    最高紀錄：{best > 0 ? best.toLocaleString() : '尚未挑戰'}
                  </span>
                  {best > 0 ? <span className="rank-chip">{rank}</span> : null}
                </div>
                <div className="cf-card-meta">
                  <span>統率力 {st.energy === 0 ? '免費' : st.energy}</span>
                  <span>木樁城 HP {st.baseHp.toLocaleString()}</span>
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

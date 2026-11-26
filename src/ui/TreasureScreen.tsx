import { useMemo, useState } from 'react';
import { computeTreasureSetBonuses, getTreasureSetStatus } from '../game/progression';
import { isStageUnlocked, type SaveData } from '../game/saveStore';
import type { TreasureChapterDef } from '../game/types';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { IMG006 } from './ponos/cuts';

interface Props {
  save: SaveData;
  onJumpToStage: (chapterIdx: number, stageIdx: number) => void;
  onBack: () => void;
}

const GRADE_ICON = ['', '[銅]', '[銀]', '[金]'];

export function TreasureScreen({ save, onJumpToStage, onBack }: Props) {
  const treasuresReq = useJson<TreasureChapterDef[]>('/data/treasures.json');
  const [chapterIdx, setChapterIdx] = useState(0);

  const bonuses = useMemo(
    () => computeTreasureSetBonuses(save, treasuresReq.data),
    [save, treasuresReq.data],
  );

  if (!treasuresReq.data) {
    return <div className="bc-screen-center loading">載入原版 9 章 99 套寶物圖鑑中…</div>;
  }

  const chapter = treasuresReq.data[chapterIdx] ?? treasuresReq.data[0];

  return (
    <div className="bc-ponos-page bc-treasure-page">
      <div className="bc-ponos-topbar">
        <button type="button" className="bc-back-circle" onClick={onBack} title="返回基地">
          <SpriteCut cut={IMG006.backCircle} scale={0.62} />
          <span className="bc-back-arrow">
            <SpriteCut cut={IMG006.backArrow} scale={0.58} />
          </span>
        </button>

        <div className="bc-base-banner-title">
          寶物圖鑑 · 已發動 {bonuses.activatedSets}/{bonuses.totalSets} 套原版寶物組
        </div>

        <div className="bc-resource-pills">
          <span className="pill-gold">
            攻×{bonuses.attackMult.toFixed(2)} · 血×{bonuses.hpMult.toFixed(2)} · 統率+{bonuses.maxEnergyBonus} · XP×{bonuses.xpMult.toFixed(2)}
          </span>
        </div>
      </div>

      <div className="bc-tower-selector-strip">
        {treasuresReq.data.map((ch, idx) => {
          const unlocked = isStageUnlocked(save, ch.chapter, 0);
          const chGold = ch.sets.reduce(
            (acc, s) => acc + s.stages.filter((st) => (save.treasures[st.stageCode] ?? 0) === 3).length,
            0,
          );
          return (
            <button
              key={ch.chapterIdx}
              type="button"
              className={`bc-tower-tab-pill ${chapterIdx === idx ? 'active' : ''}`}
              onClick={() => setChapterIdx(idx)}
            >
              <b>{ch.name}</b>
              <span className="cnt">
                金寶 {chGold}/48{!unlocked ? ' 未解鎖' : ''}
              </span>
            </button>
          );
        })}
      </div>

      <div className="bc-ponos-content">
        <div className="bc-section-tag">
          {chapter.name}：寶物嘉年華常駐 100%（首次通關必得最高級金寶）！集滿各寶物組全部城市即可發揮 100% 威力，點擊任意城市可直接前往挑戰。
        </div>

        <div className="bc-treasure-grid">
          {chapter.sets.map((set) => {
            const st = getTreasureSetStatus(save, set);
            return (
              <div
                key={`${chapter.chapterIdx}-${set.id}`}
                className={`bc-treasure-card ${st.isActivated ? 'active' : ''} ${st.activePct >= 100 ? 'perfect' : ''}`}
              >
                <div className="tr-head">
                  <b>{set.name}</b>
                  <span className={`tr-badge ${st.isActivated ? 'on' : 'off'}`}>
                    {st.isActivated ? `發動中 ${st.activePct}%` : `未啟動 (${st.collected}/${st.total})`}
                  </span>
                </div>
                <div className="tr-desc">{set.description}</div>
                <div className="tr-bar">
                  <div className="tr-bar-fill" style={{ width: `${Math.round((st.points / st.maxPoints) * 100)}%` }} />
                </div>
                <div className="tr-stage-chips">
                  {set.stages.map((ref) => {
                    const grade = save.treasures[ref.stageCode] ?? 0;
                    const unlocked = isStageUnlocked(save, chapter.chapter, ref.stageId);
                    return (
                      <button
                        key={ref.stageCode}
                        type="button"
                        disabled={!unlocked}
                        className={`tr-stage-chip g-${grade}`}
                        onClick={() => onJumpToStage(chapter.chapterIdx, ref.stageId)}
                        title={unlocked ? `前往 ${ref.stageName} 刷寶` : `尚未解鎖 ${ref.stageName}`}
                      >
                        <span>{GRADE_ICON[grade]}</span>
                        <span>{ref.stageName}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

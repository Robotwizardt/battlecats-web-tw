import { useMemo, useState } from 'react';
import {
  describeRestriction,
  validateLineupForRestriction,
} from '../game/restrictions';
import {
  BATTLE_ITEM_LIST,
  getMaxEnergy,
  getSolCrownClearedCount,
  getSolStageClearKey,
  isSolCrownUnlocked,
  type SaveData,
} from '../game/saveStore';
import type { BattleItemsLoadout, SolSubChapterDef, StageDef, Unit } from '../game/types';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { IMG006 } from './ponos/cuts';

interface Props {
  save: SaveData;
  maxEnergy?: number;
  onLaunchSolStage: (sub: SolSubChapterDef, stage: StageDef, crown: number) => void;
  onToggleBattleItem: (key: keyof BattleItemsLoadout) => void;
  onUseLeadership: () => void;
  onOpenLineup: () => void;
  battleError?: string | null;
  onBack: () => void;
}

export function SolStagesScreen({
  save,
  maxEnergy,
  onLaunchSolStage,
  onToggleBattleItem,
  onUseLeadership,
  onOpenLineup,
  battleError,
  onBack,
}: Props) {
  const solReq = useJson<SolSubChapterDef[]>('/data/stages_sol.json');
  const ulReq = useJson<SolSubChapterDef[]>('/data/stages_ul.json');
  const zlReq = useJson<SolSubChapterDef[]>('/data/stages_zl.json');
  const unitsReq = useJson<Unit[]>('/data/units.json');
  const [saga, setSaga] = useState<'sol' | 'ul' | 'zl'>('sol');
  const [selectedSubIdx, setSelectedSubIdx] = useState(0);
  const [selectedCrown, setSelectedCrown] = useState(1);

  const unitByAsset = useMemo(() => {
    const m = new Map<number, Unit>();
    for (const u of unitsReq.data ?? []) m.set(u.assetId, u);
    return m;
  }, [unitsReq.data]);

  if (!solReq.data || !ulReq.data || !zlReq.data || !unitsReq.data) {
    return <div className="bc-screen-center loading">載入傳奇關卡（49 大章）資料中…</div>;
  }

  const subchapters = saga === 'zl' ? zlReq.data : saga === 'ul' ? ulReq.data : solReq.data;
  const sub = subchapters[selectedSubIdx] ?? subchapters[0];
  const crown = Math.max(1, Math.min(sub.maxCrowns, selectedCrown));
  const activeRestriction = crown === 4 ? sub.fourStarRestriction : null;
  const restTags = describeRestriction(activeRestriction);
  const restCheck = save.sandboxMode
    ? { ok: true, errors: [] }
    : validateLineupForRestriction(save.lineup, save.catForms, unitByAsset, 1.5, activeRestriction);

  const clearedInCrown = getSolCrownClearedCount(save, sub, crown);
  const crownMult = sub.crownMults[crown - 1] ?? 100;

  return (
    <div className="bc-ponos-page bc-sol-page">
      <div className="bc-ponos-topbar">
        <button type="button" className="bc-back-circle" onClick={onBack} title="返回基地">
          <SpriteCut cut={IMG006.backCircle} scale={0.62} />
          <span className="bc-back-arrow">
            <SpriteCut cut={IMG006.backArrow} scale={0.58} />
          </span>
        </button>

        <div className="bc-upgrade-tabs">
          <button
            type="button"
            className={saga === 'sol' ? 'active' : ''}
            onClick={() => {
              setSaga('sol');
              setSelectedSubIdx(0);
              setSelectedCrown(1);
            }}
          >
            傳奇關卡 (SoL · {solReq.data.length}章)
          </button>
          <button
            type="button"
            className={saga === 'ul' ? 'active' : ''}
            onClick={() => {
              setSaga('ul');
              setSelectedSubIdx(0);
              setSelectedCrown(1);
            }}
          >
            真・傳奇關卡 (UL · {ulReq.data.length}章)
          </button>
          <button
            type="button"
            className={saga === 'zl' ? 'active' : ''}
            onClick={() => {
              setSaga('zl');
              setSelectedSubIdx(0);
              setSelectedCrown(1);
            }}
          >
            零・傳奇 (ZL · {zlReq.data.length}章)
          </button>
        </div>

        <div className="bc-resource-pills">
          <button type="button" className="bc-gold-btn" onClick={onOpenLineup}>
            編隊
          </button>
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

      <div className="bc-sol-split">
        {/* Left: 49 Official SoL Sub-Chapters */}
        <div className="bc-sol-chapters">
          {subchapters.map((ch, idx) => {
            const c1 = getSolCrownClearedCount(save, ch, 1) >= ch.stages.length;
            const c2 = getSolCrownClearedCount(save, ch, 2) >= ch.stages.length;
            const c3 = getSolCrownClearedCount(save, ch, 3) >= ch.stages.length;
            const c4 = getSolCrownClearedCount(save, ch, 4) >= ch.stages.length;
            const crownsDone = [c1, c2, c3, c4].slice(0, ch.maxCrowns);
            return (
              <button
                key={ch.code}
                type="button"
                className={`bc-sol-ch-btn ${idx === selectedSubIdx ? 'active' : ''}`}
                onClick={() => {
                  setSelectedSubIdx(idx);
                  if (selectedCrown > ch.maxCrowns) setSelectedCrown(1);
                }}
              >
                <span className="bc-sol-ch-num">{String(ch.id + 1).padStart(2, '0')}</span>
                <span className="bc-sol-ch-name">{ch.name}</span>
                <span className="bc-sol-crowns-mini">
                  {crownsDone.map((done, ci) => (
                    <span key={ci} className={done ? 'star-on' : 'star-off'}>
                      ★
                    </span>
                  ))}
                </span>
              </button>
            );
          })}
        </div>

        {/* Right: Crown Selector + Restriction Check + Stages */}
        <div className="bc-sol-detail">
          <div className="bc-sol-detail-head">
            <div>
              <h2>
                #{String(sub.id + 1).padStart(2, '0')} {sub.name}
              </h2>
              <div className="bc-sol-submeta">
                目前進度 {clearedInCrown}/{sub.stages.length} 關 · 敵人倍率 {crownMult}% · 首次通關全章獎勵 +30 貓罐頭 & 首領旗×1
              </div>
            </div>

            <div className="bc-sol-crown-tabs">
              {Array.from({ length: sub.maxCrowns }, (_, i) => i + 1).map((c) => {
                const unlocked = isSolCrownUnlocked(save, sub, c);
                const mult = sub.crownMults[c - 1] ?? 100;
                return (
                  <button
                    key={c}
                    type="button"
                    disabled={!unlocked}
                    className={`bc-crown-btn ${crown === c ? 'active' : ''}`}
                    onClick={() => setSelectedCrown(c)}
                  >
                    {'★'.repeat(c)} {mult}%{!unlocked ? ' 未解鎖' : ''}
                  </button>
                );
              })}
            </div>
          </div>

          {restTags.length > 0 ? (
            <div className={`bc-rest-banner ${restCheck.ok ? 'ok' : 'fail'}`}>
              <b>出擊限制（{crown}★）：{restTags.join(' · ')}</b>
              {!restCheck.ok ? (
                <span>
                  編隊不符：{restCheck.errors.slice(0, 2).join('；')}
                  {restCheck.errors.length > 2 ? ` 等 ${restCheck.errors.length} 項` : ''}
                </span>
              ) : (
                <span>目前編隊符合條件，可直接出擊！</span>
              )}
            </div>
          ) : null}

          <div className="bc-sol-stage-list">
            {sub.stages.map((st, sIdx) => {
              const clears = save.clearedStages[getSolStageClearKey(st.code, crown)] ?? 0;
              const prevCleared =
                sIdx === 0 ||
                save.sandboxMode ||
                (save.clearedStages[getSolStageClearKey(sub.stages[sIdx - 1].code, crown)] ?? 0) > 0;
              const canLaunch = prevCleared && restCheck.ok;

              return (
                <div key={st.code} className={`bc-sol-stage-row ${clears > 0 ? 'cleared' : ''}`}>
                  <div className="bc-sol-stage-info">
                    <span className="bc-sol-stage-idx">{sIdx + 1}</span>
                    <div>
                      <b>{st.name}</b>
                      <div className="bc-sol-stage-meta">
                        <span>統率力 {st.energy}</span>
                        <span>敵城 HP {st.baseHp.toLocaleString()}</span>
                        <span>寬度 {st.width}</span>
                        <span>通關 {clears} 次</span>
                      </div>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="bc-gold-btn"
                    disabled={!canLaunch}
                    onClick={() => onLaunchSolStage(sub, st, crown)}
                    title={!prevCleared ? '請先通關前一關' : !restCheck.ok ? '請調整編隊以符合出擊限制' : '開始戰鬥'}
                  >
                    {!prevCleared ? '未解鎖' : !restCheck.ok ? '限制：編隊不符' : '出擊'}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

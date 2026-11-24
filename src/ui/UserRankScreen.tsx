import { useMemo, useState } from 'react';
import {
  claimUserRankRewardInSave,
  computeUserRank,
  type SaveData,
} from '../game/saveStore';
import type { GameItemDef, UserRankRewardDef } from '../game/types';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { IMG006 } from './ponos/cuts';

interface Props {
  save: SaveData;
  onUpdateSave: (updater: (prev: SaveData) => SaveData) => void;
  onBack: () => void;
}

export function UserRankScreen({ save, onUpdateSave, onBack }: Props) {
  const rankReq = useJson<UserRankRewardDef[]>('/data/user_rank.json');
  const itemsReq = useJson<GameItemDef[]>('/data/items.json');
  const [filter, setFilter] = useState<'claimable' | 'all' | 'claimed'>('claimable');
  const [toast, setToast] = useState<string | null>(null);

  const curRank = useMemo(() => computeUserRank(save), [save]);
  const itemById = useMemo(() => {
    const m = new Map<number, GameItemDef>();
    for (const it of itemsReq.data ?? []) m.set(it.id, it);
    return m;
  }, [itemsReq.data]);

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2400);
  };

  if (!rankReq.data || !itemsReq.data) {
    return <div className="bc-screen-center loading">載入使用者等級獎勵表…</div>;
  }

  const allMilestones = rankReq.data;
  const claimedSet = new Set(save.claimedRankRewards);
  const claimableList = allMilestones.filter(
    (m) => !claimedSet.has(m.rank) && (save.sandboxMode || curRank >= m.rank),
  );
  const nextMilestone = allMilestones.find((m) => m.rank > curRank) ?? null;

  const visibleList =
    filter === 'claimable'
      ? allMilestones.filter((m) => !claimedSet.has(m.rank)).slice(0, 60)
      : filter === 'claimed'
        ? allMilestones.filter((m) => claimedSet.has(m.rank))
        : allMilestones.slice(0, 120);

  const claimOne = (m: UserRankRewardDef) => {
    const res = claimUserRankRewardInSave(save, m);
    if (!res.ok) {
      flash(res.error ?? '無法領取');
      return;
    }
    onUpdateSave((prev) => claimUserRankRewardInSave(prev, m).next);
    flash(`👑 Rank ${m.rank}：${res.summary ?? m.message}`);
  };

  const claimAll = () => {
    if (claimableList.length === 0) return;
    let count = 0;
    onUpdateSave((prev) => {
      let cur = prev;
      for (const m of allMilestones) {
        if (cur.claimedRankRewards.includes(m.rank)) continue;
        if (!cur.sandboxMode && computeUserRank(cur) < m.rank) continue;
        const r = claimUserRankRewardInSave(cur, m);
        if (r.ok) {
          cur = r.next;
          count++;
        }
      }
      return cur;
    });
    flash(`🎉 已領取 ${claimableList.length} 項使用者等級獎勵（附首領旗 ×${claimableList.length}）！`);
  };

  return (
    <div className="bc-ponos-page bc-rank-page">
      <div className="bc-ponos-topbar">
        <button type="button" className="bc-back-circle" onClick={onBack} title="返回">
          <SpriteCut cut={IMG006.backCircle} scale={0.62} />
          <span className="bc-back-arrow">
            <SpriteCut cut={IMG006.backArrow} scale={0.58} />
          </span>
        </button>

        <div className="bc-base-banner-title">👑 使用者等級（USER RANK）· 當前等級 {curRank}</div>

        <div className="bc-resource-pills">
          <span className="pill-gold">🚩 首領旗 {save.leadership}</span>
          <span className="pill-dark">已領 {claimedSet.size} / {allMilestones.length}</span>
          {nextMilestone ? <span className="pill-dark">下一目標 {nextMilestone.rank}</span> : null}
        </div>
      </div>

      {toast ? <div className="bc-toast">{toast}</div> : null}

      <div className="bc-rank-toolbar">
        <div className="bc-upgrade-tabs">
          <button
            type="button"
            className={filter === 'claimable' ? 'active' : ''}
            onClick={() => setFilter('claimable')}
          >
            待領取 / 進行中 ({claimableList.length} 可領)
          </button>
          <button
            type="button"
            className={filter === 'claimed' ? 'active' : ''}
            onClick={() => setFilter('claimed')}
          >
            已領取 ({claimedSet.size})
          </button>
          <button
            type="button"
            className={filter === 'all' ? 'active' : ''}
            onClick={() => setFilter('all')}
          >
            前 120 階一覽
          </button>
        </div>

        <button
          type="button"
          className="bc-gold-btn"
          disabled={claimableList.length === 0}
          onClick={claimAll}
        >
          一鍵全領 ({claimableList.length})
        </button>
      </div>

      <div className="bc-ponos-content">
        <div className="bc-rank-grid">
          {visibleList.map((m) => {
            const isClaimed = claimedSet.has(m.rank);
            const canClaim = !isClaimed && (save.sandboxMode || curRank >= m.rank);
            const itemDef = itemById.get(m.rewardId);
            return (
              <div
                key={m.rank}
                className={`bc-rank-card ${isClaimed ? 'claimed' : canClaim ? 'ready' : 'locked'}`}
              >
                <div className="bc-rank-num">RANK {m.rank}</div>
                <div className="bc-rank-body">
                  {itemDef?.icon ? (
                    <img src={itemDef.icon} alt="" className="bc-rank-icon" />
                  ) : (
                    <span className="bc-rank-emoji">
                      {m.rewardId === 6 ? '✨' : m.rewardId === 21 ? '🎟️' : m.rewardId === 20 ? '🎫' : '🏆'}
                    </span>
                  )}
                  <div className="bc-rank-desc">
                    <b>{m.message}</b>
                    <span>領取加贈首領旗 ×1 · 統率力上限 +5</span>
                  </div>
                </div>
                <button
                  type="button"
                  className={isClaimed ? 'bc-mini-dev' : 'bc-gold-btn'}
                  disabled={!canClaim}
                  onClick={() => claimOne(m)}
                >
                  {isClaimed ? '已領取' : canClaim ? '領取' : `差 ${Math.max(0, m.rank - curRank)}`}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

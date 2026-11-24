import { useMemo, useState } from 'react';
import { CATNIP_MISSIONS, getMissionProgress } from '../game/missions';
import {
  claimMissionRewardInSave,
  getShrineLevel,
  offerToShrineInSave,
  type SaveData,
  type ShrineOfferingResult,
  type ShrineTier,
} from '../game/saveStore';
import type { GameItemDef } from '../game/types';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { IMG006 } from './ponos/cuts';

interface Props {
  save: SaveData;
  onUpdateSave: (updater: (prev: SaveData) => SaveData) => void;
  onBack: () => void;
}

export function MissionsShrineScreen({ save, onUpdateSave, onBack }: Props) {
  const itemsReq = useJson<GameItemDef[]>('/data/items.json');
  const [tab, setTab] = useState<'missions' | 'shrine'>('missions');
  const [filter, setFilter] = useState<'all' | 'story' | 'growth' | 'endgame'>('all');
  const [lastShrine, setLastShrine] = useState<ShrineOfferingResult | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const itemById = useMemo(() => {
    const m = new Map<number, GameItemDef>();
    for (const it of itemsReq.data ?? []) m.set(it.id, it);
    return m;
  }, [itemsReq.data]);

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2400);
  };

  const claimedSet = new Set(save.claimedMissions);
  const claimable = CATNIP_MISSIONS.filter(
    (m) => !claimedSet.has(m.id) && (save.sandboxMode || getMissionProgress(save, m).done),
  );
  const visibleMissions = CATNIP_MISSIONS.filter((m) => filter === 'all' || m.category === filter);
  const shrineLv = getShrineLevel(save.shrineXp);

  const claimAllMissions = () => {
    if (claimable.length === 0) return;
    onUpdateSave((prev) => {
      let cur = prev;
      for (const m of CATNIP_MISSIONS) {
        if (cur.claimedMissions.includes(m.id)) continue;
        const done = getMissionProgress(cur, m).done;
        const res = claimMissionRewardInSave(cur, m.id, done, m.reward);
        if (res.ok) cur = res.next;
      }
      return cur;
    });
    flash(`🎉 已領取 ${claimable.length} 項貓咪任務獎勵！`);
  };

  const handleOffer = (tier: ShrineTier) => {
    const res = offerToShrineInSave(save, tier);
    if (!res.ok || !res.result) {
      flash(res.error ?? 'XP 不足');
      return;
    }
    onUpdateSave(() => res.next);
    setLastShrine(res.result);
  };

  return (
    <div className="bc-ponos-page bc-missions-page">
      <div className="bc-ponos-topbar">
        <button type="button" className="bc-back-circle" onClick={onBack} title="返回基地">
          <SpriteCut cut={IMG006.backCircle} scale={0.62} />
          <span className="bc-back-arrow">
            <SpriteCut cut={IMG006.backArrow} scale={0.58} />
          </span>
        </button>

        <div className="bc-upgrade-tabs">
          <button type="button" className={tab === 'missions' ? 'active' : ''} onClick={() => setTab('missions')}>
            📋 貓咪任務 ({claimable.length} 可領)
          </button>
          <button type="button" className={tab === 'shrine' ? 'active' : ''} onClick={() => setTab('shrine')}>
            ⛩️ 貓咪神社 (Lv.{shrineLv})
          </button>
        </div>

        <div className="bc-resource-pills">
          <span className="pill-gold">XP {save.xp.toLocaleString()}</span>
          <span className="pill-dark">🥫 {save.catfood} · 🎟 {save.rareTickets}</span>
        </div>
      </div>

      {toast ? <div className="bc-toast">{toast}</div> : null}

      {tab === 'missions' ? (
        <>
          <div className="bc-rank-toolbar">
            <div className="bc-upgrade-tabs">
              {(
                [
                  ['all', '全部任務'],
                  ['story', '主線/寶物'],
                  ['growth', '養成/設施'],
                  ['endgame', '狂亂/魔界/塔'],
                ] as const
              ).map(([k, label]) => (
                <button key={k} type="button" className={filter === k ? 'active' : ''} onClick={() => setFilter(k)}>
                  {label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="bc-gold-btn"
              disabled={claimable.length === 0}
              onClick={claimAllMissions}
            >
              一鍵全領 ({claimable.length})
            </button>
          </div>

          <div className="bc-ponos-content">
            <div className="bc-rank-grid">
              {visibleMissions.map((m) => {
                const prog = getMissionProgress(save, m);
                const isClaimed = claimedSet.has(m.id);
                const canClaim = !isClaimed && (save.sandboxMode || prog.done);
                const rewardItem = typeof m.reward.itemId === 'number' ? itemById.get(m.reward.itemId) : null;
                return (
                  <div
                    key={m.id}
                    className={`bc-rank-card ${isClaimed ? 'claimed' : canClaim ? 'ready' : 'locked'}`}
                  >
                    <div className="bc-rank-body">
                      {rewardItem?.icon ? (
                        <img src={rewardItem.icon} alt="" className="bc-rank-icon" />
                      ) : (
                        <span className="bc-rank-emoji">🏅</span>
                      )}
                      <div className="bc-rank-desc">
                        <b>
                          {m.title}（{prog.current}/{prog.target}）
                        </b>
                        <span>{m.description}</span>
                        <span className="bc-mission-rew">🎁 {m.reward.label}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className={isClaimed ? 'bc-mini-dev' : 'bc-gold-btn'}
                      disabled={!canClaim}
                      onClick={() => {
                        const res = claimMissionRewardInSave(save, m.id, prog.done, m.reward);
                        if (!res.ok) {
                          flash(res.error ?? '無法領取');
                          return;
                        }
                        onUpdateSave(() => res.next);
                        flash(`🎉 領取「${m.title}」：${m.reward.label}`);
                      }}
                    >
                      {isClaimed ? '已領取' : canClaim ? '領取' : `${Math.round((prog.current / prog.target) * 100)}%`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </>
      ) : (
        <div className="bc-ponos-content">
          <div className="bc-shrine-box">
            <div className="bc-shrine-header">
              <h2>⛩️ 貓咪神社 · 神社等級 Lv.{shrineLv}</h2>
              <div className="bc-shrine-meta">
                <span>累計香油錢：{save.shrineXp.toLocaleString()} XP</span>
                <span>累計參拜：{save.shrineOfferings} 次</span>
                <span className="pill-gold">黃金貓薄荷保底：{save.shrineGoldPity} / 30</span>
              </div>
            </div>

            {lastShrine ? (
              <div className={`bc-shrine-result ${lastShrine.goldPityTriggered ? 'pity' : ''}`}>
                <div className="bc-shrine-fortune">{lastShrine.fortune}</div>
                <div className="bc-shrine-drop">
                  {typeof lastShrine.itemId === 'number' && itemById.get(lastShrine.itemId)?.icon ? (
                    <img src={itemById.get(lastShrine.itemId)!.icon!} alt="" />
                  ) : null}
                  <b>獲得：{lastShrine.rewardLabel}</b>
                </div>
              </div>
            ) : null}

            <div className="bc-shrine-tiers">
              {(
                [
                  { tier: '100k', title: '小額參拜', cost: '100,000 XP', desc: '隨機獲得 6 種戰鬥道具 ×2' },
                  { tier: '1m', title: '中額奉納', cost: '1,000,000 XP', desc: '貓眼石×2 / 稀有券 / 8% 黃金貓薄荷（計入保底）' },
                  { tier: '3m', title: '高額奉納', cost: '3,000,000 XP', desc: '稀有券 / 貓眼石×3 / 25% 暗黑貓眼石（計入保底）' },
                  { tier: '5m', title: '大額奉納', cost: '5,000,000 XP', desc: '黃金貓薄荷 / 黃金種子 / 暗黑貓眼石×2（計入保底）' },
                ] as const
              ).map((t) => (
                <div key={t.tier} className="bc-shrine-tier-card">
                  <b>{t.title}</b>
                  <span className="lv-tag">{t.cost}</span>
                  <p>{t.desc}</p>
                  <button type="button" className="bc-gold-btn" onClick={() => handleOffer(t.tier)}>
                    ⛩️ 供奉香油錢
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

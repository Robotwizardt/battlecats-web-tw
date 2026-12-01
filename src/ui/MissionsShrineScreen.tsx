import { useMemo, useState } from 'react';
import {
  CATNIP_MISSIONS,
  evaluateOfficialMission,
  getMissionProgress,
  getOfficialMissionSaveId,
  type MissionReward,
} from '../game/missions';
import { getFeatureUnlocks } from '../game/progression';
import {
  claimMissionRewardInSave,
  getShrineLevel,
  offerToShrineInSave,
  type SaveData,
  type ShrineOfferingResult,
  type ShrineTier,
} from '../game/saveStore';
import type { GameItemDef, OfficialMissionDef } from '../game/types';
import { useJson } from '../game/useJson';
import { ItemIcon } from './ponos/ItemIcon';
import { PonosBottomBar, PonosTopBar } from './ponos/PonosChrome';
import { IMG008 } from './ponos/cuts';

interface Props {
  save: SaveData;
  onUpdateSave: (updater: (prev: SaveData) => SaveData) => void;
  onBack: () => void;
}

/** 官方任務分頁（public/data/missions_official.json，1,120 項）。 */
type MissionFilter = 'featured' | 'main' | 'monthly' | 'special';

const FILTER_TABS: { key: MissionFilter; label: string }[] = [
  { key: 'featured', label: '精選里程碑' },
  { key: 'main', label: '官方主要' },
  { key: 'monthly', label: '每月 / 每週' },
  { key: 'special', label: '官方特別' },
];

/** 每頁 24 項，讓 1,120 項官方任務也能順暢瀏覽。 */
const MISSIONS_PER_PAGE = 24;

interface MissionRow {
  key: string;
  saveId: string;
  title: string;
  description: string;
  current: number;
  target: number;
  done: boolean;
  claimed: boolean;
  canClaim: boolean;
  rewardLabel: string;
  reward: MissionReward;
  itemId: number | null;
  official: boolean;
  category: OfficialMissionDef['category'] | null;
}

/** 可領取 → 進行中 → 已領取。 */
function rowRank(row: MissionRow): number {
  if (row.claimed) return 2;
  return row.canClaim ? 0 : 1;
}

export function MissionsShrineScreen({ save, onUpdateSave, onBack }: Props) {
  const itemsReq = useJson<GameItemDef[]>('/data/items.json');
  const officialReq = useJson<OfficialMissionDef[]>('/data/missions_official.json');
  const [tab, setTab] = useState<'missions' | 'shrine'>('missions');
  const [filter, setFilter] = useState<MissionFilter>('featured');
  const [page, setPage] = useState(0);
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

  const claimedSet = useMemo(() => new Set(save.claimedMissions), [save.claimedMissions]);

  /** 官方任務是否屬於目前分頁。 */
  const inFilter = (cat: OfficialMissionDef['category']): boolean => {
    if (filter === 'main') return cat === 'main';
    if (filter === 'monthly') return cat === 'monthly' || cat === 'weekly';
    if (filter === 'special') return cat === 'special';
    return false;
  };

  const featuredRows = useMemo<MissionRow[]>(() => {
    return CATNIP_MISSIONS.map((m) => {
      const prog = getMissionProgress(save, m);
      const claimed = claimedSet.has(m.id);
      return {
        key: m.id,
        saveId: m.id,
        title: m.title,
        description: m.description,
        current: prog.current,
        target: prog.target,
        done: prog.done,
        claimed,
        canClaim: !claimed && (save.sandboxMode || prog.done),
        rewardLabel: m.reward.label,
        reward: m.reward,
        itemId: typeof m.reward.itemId === 'number' ? m.reward.itemId : null,
        official: false,
        category: null,
      };
    });
  }, [save, claimedSet]);

  const officialRowsAll = useMemo<MissionRow[]>(() => {
    const list = officialReq.data ?? [];
    return list.map((m) => {
      const ev = evaluateOfficialMission(save, m);
      const saveId = getOfficialMissionSaveId(m.id);
      const claimed = claimedSet.has(saveId);
      return {
        key: saveId,
        saveId,
        title: m.title,
        description: m.description,
        current: ev.current,
        target: ev.target,
        done: ev.done,
        claimed,
        canClaim: !claimed && (save.sandboxMode || ev.done),
        rewardLabel: ev.reward.label,
        reward: ev.reward,
        itemId: typeof ev.reward.itemId === 'number' ? ev.reward.itemId : null,
        official: true,
        category: m.category,
      };
    });
  }, [save, claimedSet, officialReq.data]);

  const activeRows = useMemo<MissionRow[]>(() => {
    if (filter === 'featured') return [...featuredRows].sort((a, b) => rowRank(a) - rowRank(b));
    return officialRowsAll
      .filter((row) => (row.category ? inFilter(row.category) : false))
      .sort((a, b) => rowRank(a) - rowRank(b));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filter, featuredRows, officialRowsAll]);

  const claimableInTab = activeRows.filter((r) => r.canClaim);
  const claimableTotal = featuredRows.filter((r) => r.canClaim).length + officialRowsAll.filter((r) => r.canClaim).length;

  const pageCount = Math.max(1, Math.ceil(activeRows.length / MISSIONS_PER_PAGE));
  const safePage = Math.min(page, pageCount - 1);
  const pageRows = activeRows.slice(safePage * MISSIONS_PER_PAGE, safePage * MISSIONS_PER_PAGE + MISSIONS_PER_PAGE);

  const shrineLv = getShrineLevel(save.shrineXp);
  const shrineUnlocked = getFeatureUnlocks(save).shrine;

  const claimRow = (row: MissionRow) => {
    const res = claimMissionRewardInSave(save, row.saveId, row.done, row.reward);
    if (!res.ok) {
      flash(res.error ?? '無法領取');
      return;
    }
    onUpdateSave(() => res.next);
    flash(`領取「${row.title}」：${row.rewardLabel}`);
  };

  const claimAllMissions = () => {
    const targets = [...claimableInTab];
    if (targets.length === 0) return;
    onUpdateSave((prev) => {
      let cur = prev;
      for (const row of targets) {
        if (cur.claimedMissions.includes(row.saveId)) continue;
        const res = claimMissionRewardInSave(cur, row.saveId, row.done, row.reward);
        if (res.ok) cur = res.next;
      }
      return cur;
    });
    flash(`已領取 ${targets.length} 項任務獎勵！`);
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
    <div className="ponos-cream-page ponos-sub-real-page bc-missions-page">
      <PonosTopBar
        titleCut={IMG008.titleBase}
        subtitle={tab === 'missions' ? '貓咪任務' : shrineUnlocked ? `貓咪神社 Lv.${shrineLv}` : '貓咪神社（未解鎖）'}
        save={save}
        centerSlot={
          <div className="ponos-sub-tabs top">
            <button type="button" className={tab === 'missions' ? 'active' : ''} onClick={() => setTab('missions')}>
              貓咪任務 ({claimableTotal} 可領)
            </button>
            <button
              type="button"
              className={tab === 'shrine' ? 'active' : ''}
              disabled={!shrineUnlocked}
              title={!shrineUnlocked ? '通關世界篇第3章・月球後解鎖' : undefined}
              onClick={() => setTab('shrine')}
            >
              {shrineUnlocked ? `貓咪神社 (Lv.${shrineLv})` : '貓咪神社（世界3月球解鎖）'}
            </button>
          </div>
        }
      />

      {toast ? <div className="bc-toast">{toast}</div> : null}

      {tab === 'shrine' && !shrineUnlocked ? (
        <div className="ponos-sub-scroll">
          <div
            className="bc-shrine-box real-1to1"
            style={{ textAlign: 'center', padding: '48px 28px', maxWidth: 760, margin: '40px auto' }}
          >
            <h2 style={{ margin: '0 0 12px' }}>貓咪神社・尚未開放</h2>
            <p style={{ fontSize: 18, fontWeight: 800, lineHeight: 1.7, margin: '0 0 22px' }}>
              通關「世界篇 第3章・月球」後開放貓咪神社參拜系統！
            </p>
            <button type="button" className="bc-gold-btn primary" onClick={() => setTab('missions')}>
              返回貓咪任務
            </button>
          </div>
        </div>
      ) : tab === 'missions' ? (
        <>
          <div className="ponos-sub-toolbar">
            <div className="ponos-sub-tabs">
              {FILTER_TABS.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  className={filter === t.key ? 'active' : ''}
                  onClick={() => {
                    setFilter(t.key);
                    setPage(0);
                  }}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              className="bc-gold-btn primary"
              disabled={claimableInTab.length === 0}
              onClick={claimAllMissions}
            >
              一鍵全領 ({claimableInTab.length})
            </button>
          </div>

          <div className="ponos-sub-scroll">
            <div className="bc-missions-meta">
              <span>
                {filter === 'featured' ? '精選里程碑' : '官方任務'}共 {activeRows.length} 項 · 第 {safePage + 1} /{' '}
                {pageCount} 頁
              </span>
              {officialReq.error && filter !== 'featured' ? <span>官方任務讀取失敗</span> : null}
            </div>

            <div className="ponos-sub-grid">
              {pageRows.map((row) => {
                const rewardItem = row.itemId !== null ? itemById.get(row.itemId) : null;
                return (
                  <div
                    key={row.key}
                    className={`ponos-sub-card ${row.claimed ? 'claimed' : row.canClaim ? 'ready' : 'locked'}`}
                  >
                    <div className="sub-card-body">
                      {rewardItem?.icon ? <ItemIcon src={rewardItem.icon} alt={rewardItem.name} size={40} className="sub-card-icon" /> : null}
                      <div className="sub-card-desc">
                        <b>
                          {row.title}（{row.current}/{row.target}）
                        </b>
                        <span>{row.description}</span>
                        <span className="sub-card-rew">獎勵：{row.rewardLabel}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      className={row.claimed ? 'ponos-sub-done-btn' : 'bc-gold-btn primary'}
                      disabled={!row.canClaim}
                      onClick={() => claimRow(row)}
                    >
                      {row.claimed
                        ? '已領取'
                        : row.canClaim
                          ? '領取'
                          : `${Math.min(100, Math.round((row.current / row.target) * 100))}%`}
                    </button>
                  </div>
                );
              })}
              {pageRows.length === 0 ? (
                <div className="bc-missions-empty">此分類目前沒有任務</div>
              ) : null}
            </div>

            {pageCount > 1 ? (
              <div className="bc-missions-pager">
                <button
                  type="button"
                  className="bc-gold-btn"
                  disabled={safePage <= 0}
                  onClick={() => setPage(Math.max(0, safePage - 1))}
                >
                  上一頁
                </button>
                <span className="bc-missions-pager-label">
                  {safePage + 1} / {pageCount}
                </span>
                <button
                  type="button"
                  className="bc-gold-btn"
                  disabled={safePage >= pageCount - 1}
                  onClick={() => setPage(Math.min(pageCount - 1, safePage + 1))}
                >
                  下一頁
                </button>
              </div>
            ) : null}
          </div>
        </>
      ) : (
        <div className="ponos-sub-scroll">
          <div className="bc-shrine-box real-1to1">
            <div className="bc-shrine-header">
              <h2>貓咪神社 · 神社等級 Lv.{shrineLv}</h2>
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
                    <ItemIcon src={itemById.get(lastShrine.itemId)!.icon!} alt={itemById.get(lastShrine.itemId)?.name ?? ''} size={32} />
                  ) : null}
                  <b>獲得：{lastShrine.rewardLabel}</b>
                </div>
              </div>
            ) : null}

            <div className="bc-shrine-tiers">
              {(
                [
                  { tier: '100k', title: '小額參拜', costXp: 100_000, cost: '100,000 XP', desc: '隨機獲得 6 種戰鬥道具 ×2' },
                  { tier: '1m', title: '中額奉納', costXp: 1_000_000, cost: '1,000,000 XP', desc: '貓眼石×2 / 稀有券 / 8% 黃金貓薄荷（計入保底）' },
                  { tier: '3m', title: '高額奉納', costXp: 3_000_000, cost: '3,000,000 XP', desc: '稀有券 / 貓眼石×3 / 25% 暗黑貓眼石（計入保底）' },
                  { tier: '5m', title: '大額奉納', costXp: 5_000_000, cost: '5,000,000 XP', desc: '黃金貓薄荷 / 黃金種子 / 暗黑貓眼石×2（計入保底）' },
                ] as const
              ).map((t) => {
                const affordable = save.sandboxMode || save.xp >= t.costXp;
                return (
                  <div key={t.tier} className={`bc-shrine-tier-card real-1to1 ${affordable ? '' : 'unaffordable'}`}>
                    <b>{t.title}</b>
                    <span className="lv-tag">{t.cost}</span>
                    <p>{t.desc}</p>
                    <button
                      type="button"
                      className="bc-gold-btn primary"
                      disabled={!affordable}
                      onClick={() => handleOffer(t.tier)}
                    >
                      {affordable ? '供奉香油錢' : 'XP 不足'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <PonosBottomBar save={save} onBack={onBack} backTitle="返回貓咪基地" />
    </div>
  );
}

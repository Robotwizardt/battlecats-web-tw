import { useMemo, useState } from 'react';
import {
  EMPTY_ORB_SLOT,
  combineTalentOrbsInSave,
  equipTalentOrbInSave,
  hasTrueFormUnlocked,
  sellTalentOrbForNpInSave,
  unequipTalentOrbInSave,
  type SaveData,
} from '../game/saveStore';
import { getCatOrbSlots } from '../game/talentOrbs';
import type { TalentOrbDef, TalentOrbsData, Unit } from '../game/types';

export interface TalentOrbModalProps {
  unit: Unit;
  save: SaveData;
  orbsData: TalentOrbsData;
  updateSave: (updater: (prev: SaveData) => SaveData) => void;
  onClose: () => void;
}

type OrbTab = 'equip' | 'manage';
type OrbGradeFilter = 'all' | 'S' | 'A' | 'B' | 'C' | 'D';

const GRADE_FILTERS: OrbGradeFilter[] = ['all', 'S', 'A', 'B', 'C', 'D'];

const GRADE_COLORS: Record<string, { bg: string; fg: string }> = {
  S: { bg: 'linear-gradient(180deg, #fde047, #d97706)', fg: '#1c1208' },
  A: { bg: 'linear-gradient(180deg, #c084fc, #7e22ce)', fg: '#ffffff' },
  B: { bg: 'linear-gradient(180deg, #60a5fa, #1d4ed8)', fg: '#ffffff' },
  C: { bg: 'linear-gradient(180deg, #86efac, #15803d)', fg: '#08240f' },
  D: { bg: 'linear-gradient(180deg, #d6d3d1, #78716c)', fg: '#1c1208' },
};

/**
 * 本能玉裝著／合成 (Talent Orbs) — authentic Battle Cats TW 15.7.0 rules:
 * - A cat can hold 1 or 2 orb slots (`slotsByAsset`), only after its True Form (三階) is unlocked.
 * - 卸下 costs the grade's `removeNp` (10 NP), 合成升階 merges D→C→B→A→S, 換 NP trades for NP.
 */
export function TalentOrbModal({ unit, save, orbsData, updateSave, onClose }: TalentOrbModalProps) {
  const [tab, setTab] = useState<OrbTab>('equip');
  const [gradeFilter, setGradeFilter] = useState<OrbGradeFilter>('all');
  const [activeSlot, setActiveSlot] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2400);
  };

  const maxSlots = Math.max(1, getCatOrbSlots(unit.assetId, orbsData));
  const slot = Math.max(0, Math.min(activeSlot, maxSlots - 1));
  const equippedIds = save.catEquippedOrbs?.[unit.assetId] ?? [];
  const tfLocked = !hasTrueFormUnlocked(save, unit);

  const orbById = useMemo(() => {
    const m = new Map<number, TalentOrbDef>();
    for (const orb of orbsData.orbs ?? []) m.set(orb.id, orb);
    return m;
  }, [orbsData.orbs]);

  const gradeOf = (orb: TalentOrbDef) => orbsData.grades.find((g) => g.gradeId === orb.gradeId);

  const ownedOrbs = useMemo(() => {
    const rows: { orb: TalentOrbDef; count: number }[] = [];
    for (const [rawId, count] of Object.entries(save.talentOrbsOwned ?? {})) {
      if (count <= 0) continue;
      const orb = orbById.get(Number(rawId));
      if (!orb) continue;
      rows.push({ orb, count });
    }
    rows.sort((a, b) => b.orb.gradeId - a.orb.gradeId || a.orb.id - b.orb.id);
    return rows;
  }, [save.talentOrbsOwned, orbById]);

  const visibleOrbs = useMemo(
    () => (gradeFilter === 'all' ? ownedOrbs : ownedOrbs.filter((row) => row.orb.gradeLabel === gradeFilter)),
    [ownedOrbs, gradeFilter],
  );

  const doEquip = (orb: TalentOrbDef) => {
    const res = equipTalentOrbInSave(save, unit.assetId, slot, orb.id, orbsData);
    if (!res.ok) {
      flash(res.error ?? '無法裝著本能玉');
      return;
    }
    updateSave(() => res.next);
    flash(`${orb.name} 已裝著至欄位 ${slot + 1}`);
  };

  const doUnequip = (slotIndex: number) => {
    const res = unequipTalentOrbInSave(save, unit.assetId, slotIndex, orbsData);
    if (!res.ok) {
      flash(res.error ?? '無法卸下本能玉');
      return;
    }
    updateSave(() => res.next);
    flash(`欄位 ${slotIndex + 1} 的本能玉已卸下並放回持有清單`);
  };

  const doCombine = (orb: TalentOrbDef) => {
    const res = combineTalentOrbsInSave(save, orb, orbsData);
    if (!res.ok) {
      flash(res.error ?? '無法合成本能玉');
      return;
    }
    updateSave(() => res.next);
    flash(`合成成功：${orb.name} → ${res.nextOrb?.name ?? '更高階本能玉'}`);
  };

  const doSell = (orb: TalentOrbDef) => {
    const res = sellTalentOrbForNpInSave(save, orb.id, 1, orbsData);
    if (!res.ok) {
      flash(res.error ?? '無法兌換 NP');
      return;
    }
    updateSave(() => res.next);
    flash(`${orb.name} 兌換 +${res.gainedNp ?? gradeOf(orb)?.sellNp ?? 0} NP`);
  };

  return (
    <div className="bc-modal-backdrop" onClick={onClose}>
      <div className="bc-talent-modal bc-orb-modal" onClick={(e) => e.stopPropagation()} style={{ width: 880, maxHeight: 640 }}>
        <h2>本能玉裝著・{unit.forms[2]?.name ?? unit.name}</h2>

        <div style={{ display: 'flex', justifyContent: 'center', gap: 10 }}>
          <span className="bc-np-pill">持有 NP {save.np}</span>
          <span className="bc-np-pill" style={{ background: '#0f766e' }}>
            本能玉欄位 {maxSlots}
          </span>
          {save.sandboxMode ? (
            <span className="bc-np-pill" style={{ background: '#b45309' }}>
              沙盒模式：免消耗
            </span>
          ) : null}
        </div>

        {tfLocked ? (
          <div className="bc-talent-lock">※ 需先完成三階進化（True Form）才能裝著本能玉，或開啟沙盒模式。</div>
        ) : null}

        {/* SLOT SELECTOR BAR */}
        <div className="bc-orb-slots" style={{ display: 'flex', gap: 10 }}>
          {Array.from({ length: maxSlots }, (_, idx) => {
            const orbId = equippedIds[idx] ?? EMPTY_ORB_SLOT;
            const orb = orbId >= 0 ? orbById.get(orbId) : undefined;
            const removeNp = orb ? gradeOf(orb)?.removeNp ?? 10 : 10;
            const isActive = idx === slot;
            const colors = GRADE_COLORS[orb?.gradeLabel ?? 'D'];
            return (
              <div
                key={idx}
                className={`bc-orb-slot ${isActive ? 'active' : ''}`}
                onClick={() => setActiveSlot(idx)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: '8px 10px',
                  border: `3px solid ${isActive ? '#ffd54f' : '#000'}`,
                  borderRadius: 10,
                  background: isActive ? 'rgba(255, 213, 79, 0.16)' : 'rgba(255, 248, 230, 0.08)',
                  cursor: 'pointer',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{ fontSize: 13, fontWeight: 900, color: '#ffe9ad' }}>欄位 {idx + 1}</span>
                  {orb ? (
                    <span
                      className={`bc-orb-grade bc-orb-grade-${orb.gradeLabel}`}
                      style={{
                        padding: '1px 8px',
                        border: '2px solid #000',
                        borderRadius: 999,
                        fontSize: 12,
                        fontWeight: 900,
                        background: colors.bg,
                        color: colors.fg,
                      }}
                    >
                      {orb.gradeLabel}
                    </span>
                  ) : (
                    <span style={{ fontSize: 12, color: '#cbb894' }}>空欄位</span>
                  )}
                </div>

                {orb ? (
                  <>
                    <div style={{ fontSize: 13, fontWeight: 900, marginTop: 4 }}>{orb.name}</div>
                    <div style={{ fontSize: 11, color: '#e9d8b4', marginTop: 2 }}>{orb.description}</div>
                    <button
                      type="button"
                      className="bc-gold-btn muted"
                      style={{ marginTop: 6, height: 30, fontSize: 12, padding: '0 10px' }}
                      onClick={(e) => {
                        e.stopPropagation();
                        doUnequip(idx);
                      }}
                    >
                      卸下 ({save.sandboxMode ? '免費' : `${removeNp} NP`})
                    </button>
                  </>
                ) : (
                  <div style={{ fontSize: 11, color: '#cbb894', marginTop: 6 }}>
                    尚未裝著本能玉，請從下方清單挑選。
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* TABS */}
        <div className="bc-subtabs">
          <button type="button" className={tab === 'equip' ? 'active' : ''} onClick={() => setTab('equip')}>
            裝著本能玉
          </button>
          <button type="button" className={tab === 'manage' ? 'active' : ''} onClick={() => setTab('manage')}>
            合成 / 換 NP
          </button>
        </div>

        {/* GRADE FILTER CHIPS */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span style={{ fontSize: 12, fontWeight: 900, color: '#ffe9ad' }}>階級</span>
          <div className="bc-subtabs">
            {GRADE_FILTERS.map((g) => (
              <button
                key={g}
                type="button"
                className={gradeFilter === g ? 'active' : ''}
                onClick={() => setGradeFilter(g)}
              >
                {g === 'all' ? '全部' : g}
              </button>
            ))}
          </div>
        </div>

        {/* OWNED ORB LIST */}
        <div
          className="bc-orb-list"
          style={{ flex: '1 1 auto', minHeight: 110, maxHeight: 210, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          {visibleOrbs.length === 0 ? (
            <div style={{ fontSize: 13, color: '#e9d8b4', textAlign: 'center', padding: '18px 0' }}>
              目前沒有這個階級的本能玉，通關未來3月球後可透過魔界篇 / 貓咪高塔 / 活動關卡或貓咪神社取得。
            </div>
          ) : (
            visibleOrbs.map(({ orb, count }) => {
              const grade = gradeOf(orb);
              const mergeCount = grade?.mergeCount ?? -1;
              const sellNp = grade?.sellNp ?? 0;
              const canMerge = mergeCount > 0 && (save.sandboxMode || count >= mergeCount);
              const colors = GRADE_COLORS[orb.gradeLabel];
              return (
                <div
                  key={orb.id}
                  className="bc-orb-row"
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    padding: '8px 10px',
                    border: '2px solid #000',
                    borderRadius: 10,
                    background: 'rgba(255, 248, 230, 0.08)',
                  }}
                >
                  <span
                    className={`bc-orb-grade bc-orb-grade-${orb.gradeLabel}`}
                    style={{
                      flex: 'none',
                      width: 30,
                      height: 30,
                      display: 'grid',
                      placeItems: 'center',
                      border: '2px solid #000',
                      borderRadius: 8,
                      fontSize: 14,
                      fontWeight: 900,
                      color: colors.fg,
                      background: colors.bg,
                    }}
                  >
                    {orb.gradeLabel}
                  </span>

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13, fontWeight: 900 }}>{orb.name}</div>
                    <div style={{ fontSize: 11, color: '#e9d8b4' }}>{orb.description}</div>
                  </div>

                  <span style={{ flex: 'none', fontSize: 12, fontWeight: 900, color: '#ffe9ad' }}>持有 ×{count}</span>

                  {tab === 'equip' ? (
                    <button
                      type="button"
                      className={`bc-gold-btn ${tfLocked ? 'muted' : 'primary'}`}
                      style={{ height: 32, fontSize: 12, padding: '0 12px', flex: 'none' }}
                      disabled={tfLocked}
                      onClick={() => doEquip(orb)}
                      title={tfLocked ? '需先完成三階進化' : `裝著至欄位 ${slot + 1}`}
                    >
                      裝著至欄位 {slot + 1}
                    </button>
                  ) : (
                    <div style={{ display: 'flex', gap: 6, flex: 'none' }}>
                      {mergeCount > 0 ? (
                        <button
                          type="button"
                          className={`bc-gold-btn ${canMerge ? 'primary' : 'muted'}`}
                          style={{ height: 32, fontSize: 12, padding: '0 10px' }}
                          disabled={!canMerge}
                          onClick={() => doCombine(orb)}
                          title={`需要 ${mergeCount} 個同種本能玉`}
                        >
                          合成升階 ({mergeCount}→1)
                        </button>
                      ) : null}
                      <button
                        type="button"
                        className="bc-gold-btn"
                        style={{ height: 32, fontSize: 12, padding: '0 10px' }}
                        onClick={() => doSell(orb)}
                        title={`兌換 ${sellNp} NP`}
                      >
                        換 +{sellNp} NP
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        <div className="bc-result-btns">
          <button type="button" className="bc-gold-btn" onClick={onClose}>
            關閉
          </button>
        </div>

        {toast ? <div className="toast">{toast}</div> : null}
      </div>
    </div>
  );
}

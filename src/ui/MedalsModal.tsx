import { useMemo, useState } from 'react';
import { evaluateAllMedals } from '../game/medals';
import type { SaveData } from '../game/saveStore';
import type { MedalDef } from '../game/types';
import { useJson } from '../game/useJson';

/**
 * 喵星勳章 (Meow Medals) gallery — authentic PONOS medal list (`public/data/medals.json`, 127 medals).
 * Every unlock state comes from `evaluateAllMedals(save, medals)`; locked medals use the official
 * `unknownIcon` silhouette, so no invented artwork is ever shown.
 */

type MedalTab = 'all' | 'eoc' | 'itf' | 'cotc' | 'outbreak' | 'sol' | 'tower' | 'event' | 'special';

interface MedalsModalProps {
  save: SaveData;
  onClose: () => void;
}

const TABS: { key: MedalTab; label: string; categories: MedalDef['category'][] }[] = [
  { key: 'all', label: '全部', categories: [] },
  { key: 'eoc', label: '世界篇', categories: ['eoc'] },
  { key: 'itf', label: '未來篇', categories: ['itf'] },
  { key: 'cotc', label: '宇宙篇', categories: ['cotc'] },
  { key: 'outbreak', label: '不死襲來', categories: ['outbreak'] },
  { key: 'sol', label: '傳奇', categories: ['sol', 'ul', 'zl'] },
  { key: 'tower', label: '高塔', categories: ['tower'] },
  { key: 'event', label: '活動', categories: ['event'] },
  { key: 'special', label: '特別', categories: ['special'] },
];

export const MEDAL_GRADE_LABELS = ['銅', '銀', '金', '白金'] as const;

export function getMedalGradeLabel(grade: number): string {
  return MEDAL_GRADE_LABELS[grade] ?? MEDAL_GRADE_LABELS[0];
}

export function MedalsModal({ save, onClose }: MedalsModalProps) {
  const medalsReq = useJson<MedalDef[]>('/data/medals.json');
  const [tab, setTab] = useState<MedalTab>('all');
  const [selectedId, setSelectedId] = useState<number | null>(null);

  const medals = useMemo(() => medalsReq.data ?? [], [medalsReq.data]);

  const evaluation = useMemo(() => evaluateAllMedals(save, medals), [save, medals]);

  const visible = useMemo(() => {
    const active = TABS.find((t) => t.key === tab) ?? TABS[0];
    const list =
      active.categories.length === 0
        ? medals
        : medals.filter((m) => active.categories.includes(m.category));
    return [...list].sort((a, b) => a.line - b.line || a.id - b.id);
  }, [medals, tab]);

  const selected = useMemo(() => {
    if (selectedId !== null) {
      const found = medals.find((m) => m.id === selectedId);
      if (found) return found;
    }
    return visible[0] ?? medals[0] ?? null;
  }, [medals, selectedId, visible]);

  const selectedUnlocked = selected ? evaluation.unlockedIds.has(selected.id) : false;

  return (
    <div className="bc-modal-backdrop" onClick={onClose}>
      <div className="bc-medals-modal" onClick={(e) => e.stopPropagation()}>
        <div className="bc-medals-head">
          <div className="bc-medals-head-text">
            <h2>喵星勳章</h2>
            <span className="bc-medals-counter">
              喵星勳章 · 已取得 {evaluation.unlockedCount} / {evaluation.totalCount || medals.length}
            </span>
          </div>
          <button type="button" className="ponos-menu-x-circle" onClick={onClose} title="關閉">
            ✕
          </button>
        </div>

        <div className="bc-medals-tabs">
          {TABS.map((t) => (
            <button
              key={t.key}
              type="button"
              className={`bc-medals-tab ${tab === t.key ? 'active' : ''}`}
              onClick={() => setTab(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>

        {medalsReq.error ? <div className="bc-medals-error">讀取勳章資料失敗：{medalsReq.error}</div> : null}

        <div className="bc-medals-grid">
          {visible.map((m) => {
            const unlocked = evaluation.unlockedIds.has(m.id);
            return (
              <button
                key={m.id}
                type="button"
                className={`bc-medal-tile ${unlocked ? 'unlocked' : 'locked'} ${
                  selected && selected.id === m.id ? 'selected' : ''
                }`}
                onClick={() => setSelectedId(m.id)}
                title={`${m.name}（${unlocked ? '已獲得' : '尚未獲得'}）`}
              >
                <img src={unlocked ? m.icon : m.unknownIcon} alt={m.name} draggable={false} />
                <span className="bc-medal-name">{m.name}</span>
              </button>
            );
          })}
          {!medalsReq.data ? <div className="bc-medals-loading">載入勳章中…</div> : null}
        </div>

        {selected ? (
          <div className="bc-medal-detail">
            <img
              className="bc-medal-detail-icon"
              src={selectedUnlocked ? selected.icon : selected.unknownIcon}
              alt={selected.name}
              draggable={false}
            />
            <div className="bc-medal-detail-body">
              <div className="bc-medal-detail-title">
                <b>{selected.name}</b>
                <span className={`bc-medal-grade g${selected.grade}`}>{getMedalGradeLabel(selected.grade)}</span>
              </div>
              <p className="bc-medal-detail-desc">{selected.description}</p>
            </div>
            <span className={`bc-medal-status ${selectedUnlocked ? 'earned' : 'missing'}`}>
              {selectedUnlocked ? '已獲得' : '尚未獲得'}
            </span>
          </div>
        ) : null}
      </div>
    </div>
  );
}

import { useMemo } from 'react';
import type { Enemy, StageDef } from '../../game/types';
import { useJson } from '../../game/useJson';
import './stage-preview.css';

interface Props {
  stage: StageDef;
  chapterEnemyMult?: number;
  onClose: () => void;
}

interface AggregatedEnemyRow {
  enemyId: number;
  enemy: Enemy | null;
  isBoss: boolean;
  maxMult: number;
  totalCount: number;
  earliestBaseHpPct: number;
}

const TRAIT_DISPLAY_TW: Record<string, string> = {
  红: '紅色',
  黑: '黑色',
  浮: '漂浮',
  天: '天使',
  钢: '鋼鐵',
  僵尸: '不死生物',
  异星: '異星戰士',
  '异星(星)': '異星(星)',
  古代: '古代種',
  魔: '惡魔',
  恶魔: '惡魔',
  无: '無屬性',
  白: '無屬性',
  无属性: '無屬性',
  超兽: '超獸',
  超生命体: '超生命體',
  超贤者: '超賢者',
  怪人: '怪人',
  魔女: '魔女',
  使徒: '使徒',
};

function displayTrait(tr: string): string {
  return TRAIT_DISPLAY_TW[tr] ?? tr;
}

function displayEnemyName(e: Enemy | null, enemyId: number): string {
  if (!e || !e.name) return `敵人 #${enemyId}`;
  if (e.name.trim() === 'ダミー') {
    if ((e.speed ?? 1) === 0 && (e.damage ?? 0) >= 999999) return '道場木樁（底座）';
    return `特殊敵人 #${enemyId}`;
  }
  return e.name;
}

export function StageEnemiesPreview({ stage, chapterEnemyMult = 1, onClose }: Props) {
  const enemiesReq = useJson<Enemy[]>('/data/enemies.json');

  const rows = useMemo<AggregatedEnemyRow[]>(() => {
    const enemyMap = new Map<number, Enemy>();
    for (const e of enemiesReq.data ?? []) enemyMap.set(e.id, e);

    const byId = new Map<number, AggregatedEnemyRow>();
    for (const w of stage.waves ?? []) {
      const enemyObj = enemyMap.get(w.enemyId);
      if (enemyObj && (enemyObj.speed ?? 1) === 0 && (enemyObj.damage ?? 0) === 0 && (enemyObj.range ?? 0) === 0) {
        continue;
      }
      const mult = ((w.magnification || 100) / 100) * chapterEnemyMult;
      const isBoss = (w.bossType ?? 0) > 0;
      const existing = byId.get(w.enemyId);
      if (!existing) {
        byId.set(w.enemyId, {
          enemyId: w.enemyId,
          enemy: enemyMap.get(w.enemyId) ?? null,
          isBoss,
          maxMult: mult,
          totalCount: w.count <= 0 ? 0 : w.count,
          earliestBaseHpPct: w.baseHpPercent ?? 100,
        });
      } else {
        existing.isBoss = existing.isBoss || isBoss;
        existing.maxMult = Math.max(existing.maxMult, mult);
        existing.totalCount =
          existing.totalCount === 0 || w.count <= 0 ? 0 : existing.totalCount + w.count;
        existing.earliestBaseHpPct = Math.max(existing.earliestBaseHpPct, w.baseHpPercent ?? 100);
      }
    }

    return [...byId.values()].sort(
      (a, b) => Number(b.isBoss) - Number(a.isBoss) || b.maxMult * (b.enemy?.hp ?? 0) - a.maxMult * (a.enemy?.hp ?? 0),
    );
  }, [enemiesReq.data, stage.waves, chapterEnemyMult]);

  return (
    <div className="bc-stage-preview-backdrop" onClick={onClose} onPointerDown={(e) => e.stopPropagation()}>
      <div className="bc-stage-preview-modal" onClick={(e) => e.stopPropagation()}>
        <div className="bc-stage-preview-head">
          <div>
            <h3>敵人情報 · {stage.name}</h3>
            <div className="bc-stage-preview-meta">
              敵城體力 {(stage.baseHp || 0).toLocaleString()} · 同時出擊上限 {stage.maxEnemies || 10} · 戰場寬度 {stage.width || 3000}
            </div>
          </div>
          <button type="button" className="bc-stage-preview-close" onClick={onClose}>
            關閉
          </button>
        </div>

        <div className="bc-stage-preview-list">
          {rows.length === 0 ? (
            <div className="bc-stage-preview-stats">本關尚無敵人波次資料</div>
          ) : (
            rows.map((row) => {
              const e = row.enemy;
              const effHp = e ? Math.max(1, Math.round((e.hp ?? 0) * row.maxMult)) : 0;
              const effAtk = e ? Math.max(1, Math.round((e.damage ?? 0) * row.maxMult)) : 0;
              const pctLabel = Math.round(row.maxMult * 100);
              return (
                <div key={row.enemyId} className={`bc-stage-preview-card ${row.isBoss ? 'is-boss' : ''}`}>
                  <div className="bc-stage-preview-row">
                    <span className="bc-stage-preview-name">
                      {displayEnemyName(e, row.enemyId)}
                    </span>
                    {row.isBoss ? <span className="bc-stage-preview-boss">BOSS</span> : null}
                  </div>
                  <div className="bc-stage-preview-traits">
                    {(e?.traits && e.traits.length > 0 ? e.traits : ['無屬性']).map((tr) => (
                      <span key={tr} className="bc-stage-preview-trait">
                        {displayTrait(tr)}
                      </span>
                    ))}
                    <span className="bc-stage-preview-trait">倍率 {pctLabel}%</span>
                    <span className="bc-stage-preview-trait">
                      數量 {row.totalCount === 0 ? '無限' : `${row.totalCount}隻`}
                    </span>
                  </div>
                  {e ? (
                    <div className="bc-stage-preview-stats">
                      HP {effHp.toLocaleString()} · ATK {effAtk.toLocaleString()} · 射程 {e.range}
                      {row.earliestBaseHpPct < 100 ? ` · 敵城≤${row.earliestBaseHpPct}%登場` : ''}
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

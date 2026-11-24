import { useMemo, useState } from 'react';
import { aggregateBonuses, matchActiveCombos } from '../game/combos';
import {
  getTreasureSummary,
  getUnlockedMaxForm,
  type SaveData,
} from '../game/saveStore';
import type { CatCombo, Unit } from '../game/types';
import { useJson } from '../game/useJson';

interface Props {
  save: SaveData;
  updateSave: (updater: (prev: SaveData) => SaveData) => void;
}

const FORM_LABELS = ['一阶', '二阶', '三阶', '四阶'];

export function LineupView({ save, updateSave }: Props) {
  const unitsReq = useJson<Unit[]>('/data/units.json');
  const combosReq = useJson<CatCombo[]>('/data/combos.json');
  const [selectedSlot, setSelectedSlot] = useState(0);

  const unitByAsset = useMemo(() => {
    const m = new Map<number, Unit>();
    if (unitsReq.data) {
      for (const u of unitsReq.data) m.set(u.assetId, u);
    }
    return m;
  }, [unitsReq.data]);

  const unlockedUnits = useMemo(() => {
    const list: Unit[] = [];
    for (const aid of save.unlockedAssetIds) {
      const u = unitByAsset.get(aid);
      if (u) list.push(u);
    }
    return list.sort((a, b) => a.assetId - b.assetId);
  }, [save.unlockedAssetIds, unitByAsset]);

  const lineupRefs = useMemo(
    () =>
      save.lineup.map((aid) =>
        aid === null
          ? null
          : {
              assetId: aid,
              formIndex: save.catForms[aid] ?? 0,
            },
      ),
    [save.lineup, save.catForms],
  );

  const activeCombos = useMemo(() => {
    if (!combosReq.data) return [];
    return matchActiveCombos(lineupRefs, combosReq.data);
  }, [lineupRefs, combosReq.data]);

  const treas = useMemo(() => getTreasureSummary(save), [save]);
  const bonuses = useMemo(
    () => aggregateBonuses(activeCombos, save.tech, treas.pct),
    [activeCombos, save.tech, treas.pct],
  );

  const placeCat = (assetId: number) => {
    updateSave((prev) => {
      const nextLineup = [...prev.lineup];
      const existingIdx = nextLineup.indexOf(assetId);
      if (existingIdx !== -1) {
        // Swap with selected slot
        const displaced = nextLineup[selectedSlot];
        nextLineup[selectedSlot] = assetId;
        nextLineup[existingIdx] = displaced;
      } else {
        nextLineup[selectedSlot] = assetId;
      }
      return { ...prev, lineup: nextLineup };
    });
  };

  const clearSlot = (slotIdx: number) => {
    updateSave((prev) => {
      const nextLineup = [...prev.lineup];
      nextLineup[slotIdx] = null;
      return { ...prev, lineup: nextLineup };
    });
  };

  const cycleForm = (assetId: number, totalForms: number) => {
    const lv = save.catLevels[assetId] ?? 1;
    const maxForm = getUnlockedMaxForm(lv, totalForms, save.sandboxMode);
    if (maxForm <= 0) return;
    updateSave((prev) => {
      const cur = prev.catForms[assetId] ?? 0;
      const next = (cur + 1) % (maxForm + 1);
      return { ...prev, catForms: { ...prev.catForms, [assetId]: next } };
    });
  };

  if (!unitsReq.data || !combosReq.data) {
    return <div className="view loading">正在加载编队与猫联组数据…</div>;
  }

  return (
    <div className="view lineup-view">
      <header className="view-head">
        <div>
          <div className="eyebrow">TEAM FORMATION / NYANCOMBO</div>
          <h1>编队与猫联组</h1>
        </div>
        <div className="head-badge">
          激活 {activeCombos.length} 个联组 · 宝物 {treas.pct}%
        </div>
      </header>

      <div className="lineup-layout">
        <div className="lineup-main">
          <div className="section-label">出战阵容（前排 1–5 格触发猫联组；点击槽位再点下方猫咪替换）</div>
          <div className="lineup-grid-10">
            {save.lineup.map((aid, idx) => {
              const u = aid !== null ? unitByAsset.get(aid) : undefined;
              const fi = aid !== null ? Math.min(save.catForms[aid] ?? 0, (u?.forms.length ?? 1) - 1) : 0;
              const form = u?.forms[fi];
              const lv = aid !== null ? save.catLevels[aid] ?? 1 : 1;
              const maxForm = u ? getUnlockedMaxForm(lv, u.forms.length, save.sandboxMode) : 0;
              const isFront = idx < 5;

              return (
                <div
                  key={idx}
                  className={`lineup-slot-card ${selectedSlot === idx ? 'selected' : ''} ${isFront ? 'front' : ''}`}
                  onClick={() => setSelectedSlot(idx)}
                >
                  <div className="slot-card-head">
                    <span className="slot-idx">
                      #{idx + 1} {isFront ? '联组' : ''}
                    </span>
                    {u ? (
                      <button
                        type="button"
                        className="mini-x"
                        onClick={(e) => {
                          e.stopPropagation();
                          clearSlot(idx);
                        }}
                        title="移出阵容"
                      >
                        ×
                      </button>
                    ) : null}
                  </div>
                  {u && form ? (
                    <>
                      <div className="lineup-slot-art">
                        {form.icon || u.icon ? (
                          <img src={(form.icon || u.icon)!} alt="" draggable={false} />
                        ) : (
                          <span>{u.id}</span>
                        )}
                      </div>
                      <div className="lineup-slot-name">{form.name}</div>
                      <div className="lineup-slot-meta">
                        <span>Lv.{lv}</span>
                        <button
                          type="button"
                          className="mini-form-btn"
                          disabled={maxForm <= 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            cycleForm(u.assetId, u.forms.length);
                          }}
                        >
                          {FORM_LABELS[fi] ?? `形态${fi + 1}`}
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="lineup-slot-empty">空槽位</div>
                  )}
                </div>
              );
            })}
          </div>

          <div className="section-label">可用猫咪（点击放入当前选中槽位 #{selectedSlot + 1}）</div>
          <div className="roster-strip">
            {unlockedUnits.map((u) => {
              const fi = Math.min(save.catForms[u.assetId] ?? 0, u.forms.length - 1);
              const form = u.forms[fi];
              const inLineup = save.lineup.includes(u.assetId);
              const lv = save.catLevels[u.assetId] ?? 1;
              return (
                <button
                  key={u.id}
                  type="button"
                  className={`roster-btn ${inLineup ? 'in-team' : ''}`}
                  onClick={() => placeCat(u.assetId)}
                >
                  <div className="roster-art">
                    {form.icon || u.icon ? <img src={(form.icon || u.icon)!} alt="" draggable={false} /> : <span>{u.id}</span>}
                  </div>
                  <div className="roster-name">{form.name}</div>
                  <div className="roster-sub">
                    Lv.{lv} · {form.cost ?? 0}¢
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <aside className="combo-panel">
          <h3>已激活猫联组</h3>
          {activeCombos.length === 0 ? (
            <div className="combo-empty">
              前排 1–5 格尚未凑齐猫联组。
              <br />
              示例：前排放入 貓咪 + 坦克貓 + 戰鬥貓 + 噁心貓 + 牛貓 可触发「貓咪軍團（初始所持金额 +300¢）」。
            </div>
          ) : (
            <div className="combo-list">
              {activeCombos.map((c) => (
                <div key={c.id} className="combo-item">
                  <div className="combo-name">
                    {c.name} <span>{c.levelLabel}</span>
                  </div>
                  <div className="combo-eff">
                    {c.effectName} (+{c.value})
                  </div>
                </div>
              ))}
            </div>
          )}

          <h3>当前总加成（联组 + 科技 + 宝物）</h3>
          <div className="bonus-summary">
            <div><span>猫攻击</span><b>×{(bonuses.battle.attackMult ?? 1).toFixed(2)}</b></div>
            <div><span>猫体力</span><b>×{(bonuses.battle.hpMult ?? 1).toFixed(2)}</b></div>
            <div><span>移速</span><b>×{(bonuses.battle.speedMult ?? 1).toFixed(2)}</b></div>
            <div><span>初始金钱</span><b>+{bonuses.battle.startMoney ?? 0}¢</b></div>
            <div><span>初钱包</span><b>Lv.{1 + (bonuses.battle.startWalletLevel ?? 0)}</b></div>
            <div><span>产钱效率</span><b>×{(bonuses.battle.walletIncomeMult ?? 1).toFixed(2)}</b></div>
            <div><span>基地体力</span><b>×{(bonuses.battle.baseHpMult ?? 1).toFixed(2)}</b></div>
            <div><span>结算 XP</span><b>×{bonuses.xpMult.toFixed(2)}</b></div>
          </div>
        </aside>
      </div>
    </div>
  );
}

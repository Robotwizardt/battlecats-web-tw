import { useMemo, useState } from 'react';
import { aggregateBonuses, matchActiveCombos } from '../game/combos';
import {
  getEffectiveCatLevel,
  getTreasureSummary,
  copyLineupSlotInSave,
  getUnlockedMaxForm,
  renameLineupSlotInSave,
  switchLineupSlotInSave,
  updateActiveLineupInSave,
  type SaveData,
} from '../game/saveStore';
import type { CatCombo, Unit } from '../game/types';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { IMG006, IMG029, IMG060_TRAITS } from './ponos/cuts';

interface Props {
  save: SaveData;
  updateSave: (updater: (prev: SaveData) => SaveData) => void;
  onBack: () => void;
}

const FORM_LABELS = ['一階', '二階', '三階', '四階'];

export function LineupView({ save, updateSave, onBack }: Props) {
  const unitsReq = useJson<Unit[]>('/data/units.json');
  const combosReq = useJson<CatCombo[]>('/data/combos.json');
  const [selectedSlot, setSelectedSlot] = useState(0);
  const [traitFilter, setTraitFilter] = useState<string | null>(null);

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
      if (!u) continue;
      if (traitFilter) {
        const fi = Math.min(save.catForms[aid] ?? 0, u.forms.length - 1);
        if (!u.forms[fi]?.targets.includes(traitFilter)) continue;
      }
      list.push(u);
    }
    return list.sort((a, b) => a.assetId - b.assetId);
  }, [save.unlockedAssetIds, save.catForms, unitByAsset, traitFilter]);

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
        const displaced = nextLineup[selectedSlot];
        nextLineup[selectedSlot] = assetId;
        nextLineup[existingIdx] = displaced;
      } else {
        nextLineup[selectedSlot] = assetId;
      }
      return updateActiveLineupInSave(prev, nextLineup);
    });
  };

  const clearSlot = (slotIdx: number) => {
    updateSave((prev) => {
      const nextLineup = [...prev.lineup];
      nextLineup[slotIdx] = null;
      return updateActiveLineupInSave(prev, nextLineup);
    });
  };

  const cycleForm = (assetId: number, totalForms: number) => {
    const effLv = getEffectiveCatLevel(save, assetId);
    const uObj = unitByAsset.get(assetId);
    const maxForm = getUnlockedMaxForm(effLv, totalForms, save.sandboxMode, uObj, save);
    if (maxForm <= 0) return;
    updateSave((prev) => {
      const cur = prev.catForms[assetId] ?? 0;
      const next = (cur + 1) % (maxForm + 1);
      return { ...prev, catForms: { ...prev.catForms, [assetId]: next } };
    });
  };

  if (!unitsReq.data || !combosReq.data) {
    return <div className="bc-screen-center loading">載入編隊與貓聯組中…</div>;
  }

  return (
    <div className="bc-ponos-page bc-lineup-page">
      <div className="bc-ponos-topbar">
        <button type="button" className="bc-back-circle" onClick={onBack} title="返回">
          <SpriteCut cut={IMG006.backCircle} scale={0.62} />
          <span className="bc-back-arrow">
            <SpriteCut cut={IMG006.backArrow} scale={0.58} />
          </span>
        </button>

        <SpriteCut cut={IMG029.deploySlotsText} scale={1.08} />

        <div className="bc-trait-filter-bar">
          <button
            type="button"
            className={`bc-trait-chip ${traitFilter === null ? 'active' : ''}`}
            onClick={() => setTraitFilter(null)}
          >
            全部 ({save.unlockedAssetIds.length})
          </button>
          {IMG060_TRAITS.map((t) => (
            <button
              key={t.key}
              type="button"
              className={`bc-trait-chip icon ${traitFilter === t.key ? 'active' : ''}`}
              onClick={() => setTraitFilter((cur) => (cur === t.key ? null : t.key))}
              title={`篩選對「${t.label}」有效`}
            >
              <SpriteCut cut={t.cut} scale={0.85} />
            </button>
          ))}
        </div>

        <div className="bc-top-badge">
          聯組 ×{activeCombos.length} · 寶物 {treas.pct}%
        </div>
      </div>

      <div className="bc-lineup-presets-bar">
        <div className="bc-lineup-preset-tabs">
          {save.lineupSlots.map((_, idx) => (
            <button
              key={idx}
              type="button"
              className={`bc-preset-btn ${save.activeLineupSlot === idx ? 'active' : ''}`}
              onClick={() => updateSave((prev) => switchLineupSlotInSave(prev, idx))}
              title={save.lineupNames[idx]}
            >
              {idx + 1}. {save.lineupNames[idx]}
            </button>
          ))}
        </div>
        <div className="bc-lineup-preset-tools">
          <button
            type="button"
            className="bc-mini-dev"
            onClick={() => {
              const cur = save.lineupNames[save.activeLineupSlot] ?? '';
              const next = window.prompt('輸入此編隊名稱：', cur);
              if (next !== null) {
                updateSave((prev) => renameLineupSlotInSave(prev, prev.activeLineupSlot, next));
              }
            }}
          >
            ✎ 改名
          </button>
          <button
            type="button"
            className="bc-mini-dev"
            onClick={() => {
              const nextIdx = (save.activeLineupSlot + 1) % 10;
              updateSave((prev) => copyLineupSlotInSave(prev, prev.activeLineupSlot, nextIdx));
            }}
            title="將目前編隊複製到下一個槽位"
          >
            📋 複製到槽 {((save.activeLineupSlot + 1) % 10) + 1}
          </button>
        </div>
      </div>

      <div className="bc-ponos-content lineup-layout">
        <div className="lineup-main">
          <div className="bc-section-tag">出戰陣容（前排 1–5 格觸發貓聯組 · 點擊槽位再選下方貓咪替換）</div>
          <div className="lineup-grid-10">
            {save.lineup.map((aid, idx) => {
              const u = aid !== null ? unitByAsset.get(aid) : undefined;
              const fi = aid !== null ? Math.min(save.catForms[aid] ?? 0, (u?.forms.length ?? 1) - 1) : 0;
              const form = u?.forms[fi];
              const lv = aid !== null ? save.catLevels[aid] ?? 1 : 1;
              const plus = aid !== null ? save.catPlusLevels[aid] ?? 0 : 0;
              const maxForm = u ? getUnlockedMaxForm(lv + plus, u.forms.length, save.sandboxMode, u, save) : 0;
              const isFront = idx < 5;

              return (
                <div
                  key={idx}
                  className={`lineup-slot-card ${selectedSlot === idx ? 'selected' : ''} ${isFront ? 'front' : ''}`}
                  onClick={() => setSelectedSlot(idx)}
                >
                  <div className="slot-card-head">
                    <span className="slot-idx">
                      #{idx + 1} {isFront ? '聯組' : ''}
                    </span>
                    {u ? (
                      <button
                        type="button"
                        className="mini-x"
                        onClick={(e) => {
                          e.stopPropagation();
                          clearSlot(idx);
                        }}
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
                        <span>
                          Lv.{lv}
                          {plus > 0 ? `+${plus}` : ''}
                        </span>
                        <button
                          type="button"
                          className="mini-form-btn"
                          disabled={maxForm <= 0}
                          onClick={(e) => {
                            e.stopPropagation();
                            cycleForm(u.assetId, u.forms.length);
                          }}
                        >
                          {FORM_LABELS[fi]}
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

          <div className="bc-section-tag">已持有貓咪（點擊放入槽位 #{selectedSlot + 1}）</div>
          <div className="roster-strip">
            {unlockedUnits.map((u) => {
              const fi = Math.min(save.catForms[u.assetId] ?? 0, u.forms.length - 1);
              const form = u.forms[fi];
              const inLineup = save.lineup.includes(u.assetId);
              const lv = save.catLevels[u.assetId] ?? 1;
              const plus = save.catPlusLevels[u.assetId] ?? 0;
              return (
                <button
                  key={u.id}
                  type="button"
                  className={`roster-btn rarity-${u.rarity} ${inLineup ? 'in-team' : ''}`}
                  onClick={() => placeCat(u.assetId)}
                >
                  <div className="roster-art">
                    {form.icon || u.icon ? (
                      <img src={(form.icon || u.icon)!} alt="" draggable={false} />
                    ) : (
                      <span>{u.id}</span>
                    )}
                  </div>
                  <div className="roster-name">{form.name}</div>
                  <div className="roster-sub">
                    Lv.{lv}
                    {plus > 0 ? `+${plus}` : ''} · {form.cost ?? 0}¢
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <aside className="combo-panel">
          <h3>已激活貓聯組</h3>
          {activeCombos.length === 0 ? (
            <div className="combo-empty">
              前排 1–5 格尚未觸發貓聯組。
              <br />
              示例：前排放入 貓咪+坦克貓+戰鬥貓+噁心貓+牛貓 → 「貓咪軍團（初始所持金額 +300¢）」。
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

          <h3>實時戰鬥總加成</h3>
          <div className="bonus-summary">
            <div><span>貓攻擊</span><b>×{(bonuses.battle.attackMult ?? 1).toFixed(2)}</b></div>
            <div><span>貓體力</span><b>×{(bonuses.battle.hpMult ?? 1).toFixed(2)}</b></div>
            <div><span>移速</span><b>×{(bonuses.battle.speedMult ?? 1).toFixed(2)}</b></div>
            <div><span>初始金額</span><b>+{bonuses.battle.startMoney ?? 0}¢</b></div>
            <div><span>初錢包</span><b>Lv.{1 + (bonuses.battle.startWalletLevel ?? 0)}</b></div>
            <div><span>產錢效率</span><b>×{(bonuses.battle.walletIncomeMult ?? 1).toFixed(2)}</b></div>
            <div><span>基地體力</span><b>×{(bonuses.battle.baseHpMult ?? 1).toFixed(2)}</b></div>
            <div><span>結算 XP</span><b>×{bonuses.xpMult.toFixed(2)}</b></div>
          </div>
        </aside>
      </div>
    </div>
  );
}

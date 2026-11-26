import { useMemo, useState } from 'react';
import { aggregateBonuses, matchActiveCombos } from '../game/combos';
import { computeTreasureSetBonuses } from '../game/progression';
import {
  copyLineupSlotInSave,
  getEffectiveCatLevel,
  getTreasureSummary,
  getUnlockedMaxForm,
  renameLineupSlotInSave,
  switchLineupSlotInSave,
  updateActiveLineupInSave,
  type SaveData,
} from '../game/saveStore';
import type { CatCombo, TreasureChapterDef, Unit } from '../game/types';
import { useJson } from '../game/useJson';
import { PonosBottomBar, PonosTopBar } from './ponos/PonosChrome';
import { SpriteCut } from './ponos/SpriteCut';
import { IMG008, IMG029, IMG060_TRAITS } from './ponos/cuts';

interface Props {
  save: SaveData;
  updateSave: (updater: (prev: SaveData) => SaveData) => void;
  onBack: () => void;
}

const FORM_LABELS = ['一階', '二階', '三階', '四階'];

type SortMode = 'id' | 'level' | 'cost' | 'rarity';

const RARITY_PILLS: { id: string | null; label: string }[] = [
  { id: null, label: '全部' },
  { id: 'normal', label: '基本' },
  { id: 'special', label: 'EX' },
  { id: 'rare', label: '稀有' },
  { id: 'super_rare', label: '激稀有' },
  { id: 'uber_rare', label: '超激' },
  { id: 'legend_rare', label: '傳說' },
];

const SORT_PILLS: { id: SortMode; label: string }[] = [
  { id: 'id', label: '編號' },
  { id: 'level', label: '等級' },
  { id: 'cost', label: '成本' },
  { id: 'rarity', label: '稀有度' },
];

const RARITY_ORDER: Record<string, number> = {
  normal: 0,
  special: 1,
  rare: 2,
  super_rare: 3,
  uber_rare: 4,
  legend_rare: 5,
};

/**
 * 1:1 PONOS Equip / 隊伍編成 Screen (libnative-lib.so 0x58191c, img008_tw + img029_tw + img015.png):
 * - Japanese Wooden Kumiko Top & Bottom Bars
 * - Warm Cream-to-Gold Background (img029_tw.png)
 * - Official Green 貓咪聯組圖鑑 Button + Official 10-Trait Icons from img015.png
 * - Authentic 2x5 Formation Deck with Bold Brown Slot Numbers 1..10
 */
export function LineupView({ save, updateSave, onBack }: Props) {
  const unitsReq = useJson<Unit[]>('/data/units.json');
  const combosReq = useJson<CatCombo[]>('/data/combos.json');
  const treasuresReq = useJson<TreasureChapterDef[]>('/data/treasures.json');
  const [selectedSlot, setSelectedSlot] = useState(0);
  const [traitFilter, setTraitFilter] = useState<string | null>(null);
  const [rarityFilter, setRarityFilter] = useState<string | null>(null);
  const [sortMode, setSortMode] = useState<SortMode>('id');
  const [comboModalOpen, setComboModalOpen] = useState(false);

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
      if (rarityFilter && u.rarity !== rarityFilter) continue;
      const fi = Math.min(save.catForms[aid] ?? 0, u.forms.length - 1);
      if (traitFilter && !u.forms[fi]?.targets.includes(traitFilter)) continue;
      list.push(u);
    }
    const costOf = (u: Unit) => {
      const fi = Math.min(save.catForms[u.assetId] ?? 0, u.forms.length - 1);
      return u.forms[fi]?.cost ?? 0;
    };
    if (sortMode === 'level') {
      list.sort(
        (a, b) => getEffectiveCatLevel(save, b.assetId) - getEffectiveCatLevel(save, a.assetId) || a.assetId - b.assetId,
      );
    } else if (sortMode === 'cost') {
      list.sort((a, b) => costOf(a) - costOf(b) || a.assetId - b.assetId);
    } else if (sortMode === 'rarity') {
      list.sort(
        (a, b) => (RARITY_ORDER[a.rarity] ?? 9) - (RARITY_ORDER[b.rarity] ?? 9) || a.assetId - b.assetId,
      );
    } else {
      list.sort((a, b) => a.assetId - b.assetId);
    }
    return list;
  }, [save, unitByAsset, traitFilter, rarityFilter, sortMode]);

  const lineupRefs = useMemo(
    () =>
      save.lineup.map((aid) =>
        aid === null ? null : { assetId: aid, formIndex: save.catForms[aid] ?? 0 },
      ),
    [save.lineup, save.catForms],
  );

  const activeCombos = useMemo(() => {
    if (!combosReq.data) return [];
    return matchActiveCombos(lineupRefs, combosReq.data);
  }, [lineupRefs, combosReq.data]);

  const treas = useMemo(() => getTreasureSummary(save), [save]);
  const treasureBonuses = useMemo(
    () => (treasuresReq.data ? computeTreasureSetBonuses(save, treasuresReq.data) : null),
    [save, treasuresReq.data],
  );
  const bonuses = useMemo(
    () => aggregateBonuses(activeCombos, save.tech, treas.pct, treasureBonuses, save.techPlus),
    [activeCombos, save.tech, save.techPlus, treas.pct, treasureBonuses],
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

  /** Sort the currently active 2x5 deck ascending by the cat's current-form production cost (empty slots to the end). */
  const sortDeckByCost = () => {
    updateSave((prev) => {
      const filled = prev.lineup.filter((aid): aid is number => typeof aid === 'number');
      const costInPrev = (aid: number) => {
        const u = unitByAsset.get(aid);
        if (!u) return 0;
        const fi = Math.min(prev.catForms[aid] ?? 0, u.forms.length - 1);
        return u.forms[fi]?.cost ?? 0;
      };
      const sorted = [...filled].sort((a, b) => costInPrev(a) - costInPrev(b));
      const next: (number | null)[] = Array.from({ length: 10 }, (_, i) => sorted[i] ?? null);
      return updateActiveLineupInSave(prev, next);
    });
    setSelectedSlot(0);
  };

  /** Clear every slot of the active deck so players can rebuild from scratch. */
  const clearDeck = () => {
    updateSave((prev) =>
      updateActiveLineupInSave(
        prev,
        Array.from({ length: 10 }, () => null) as (number | null)[],
      ),
    );
    setSelectedSlot(0);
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
    return <div className="bc-screen-center loading">載入隊伍編成中…</div>;
  }

  return (
    <div className="ponos-cream-page ponos-lineup-page real-1to1">
      <style>{LINEUP_TRAY_CSS}</style>
      <PonosTopBar
        titleCut={IMG008.titleLineup}
        save={save}
        showEnergy={false}
      />

      <div className="ponos-lineup-body">
        {/* Top Control Row: Official Green Combo Book Button + Outgoing Deck Switcher (1..10) + Real 10 Trait Filters */}
        <div className="ponos-lineup-controls">
          <button
            type="button"
            className="ponos-combo-book-btn"
            onClick={() => setComboModalOpen(true)}
            title="查看目前啟動的貓咪聯組與全隊加成"
          >
            <SpriteCut cut={IMG029.comboBookBtn} scale={0.78} />
            {activeCombos.length > 0 ? <span className="combo-cnt-pill">×{activeCombos.length}</span> : null}
          </button>

          <div className="ponos-preset-bar">
            <button
              type="button"
              className="ponos-preset-arrow"
              onClick={() => updateSave((prev) => switchLineupSlotInSave(prev, (prev.activeLineupSlot + 9) % 10))}
            >
              ‹
            </button>
            <span className="ponos-preset-label">
              出陣列表 {save.activeLineupSlot + 1}：{save.lineupNames[save.activeLineupSlot]}
            </span>
            <button
              type="button"
              className="ponos-preset-arrow"
              onClick={() => updateSave((prev) => switchLineupSlotInSave(prev, (prev.activeLineupSlot + 1) % 10))}
            >
              ›
            </button>
            <button
              type="button"
              className="ponos-mini-cream-btn"
              onClick={() => {
                const cur = save.lineupNames[save.activeLineupSlot] ?? '';
                const next = window.prompt('輸入此出陣列表名稱：', cur);
                if (next !== null) updateSave((prev) => renameLineupSlotInSave(prev, prev.activeLineupSlot, next));
              }}
            >
              改名
            </button>
            <button
              type="button"
              className="ponos-mini-cream-btn"
              onClick={() =>
                updateSave((prev) => copyLineupSlotInSave(prev, prev.activeLineupSlot, (prev.activeLineupSlot + 1) % 10))
              }
            >
              複製→{((save.activeLineupSlot + 1) % 10) + 1}
            </button>
          </div>

          {/* Authentic 10 Trait Filter Badges from img015.png */}
          <div className="ponos-trait-strip">
            <button
              type="button"
              className={`ponos-trait-btn ${traitFilter === null ? 'active' : ''}`}
              onClick={() => setTraitFilter(null)}
            >
              全
            </button>
            {IMG060_TRAITS.map((t) => (
              <button
                key={t.key}
                type="button"
                className={`ponos-trait-btn icon ${traitFilter === t.key ? 'active' : ''}`}
                onClick={() => setTraitFilter((cur) => (cur === t.key ? null : t.key))}
                title={`篩選對「${t.label}」有效`}
              >
                <SpriteCut cut={t.cut} scale={0.56} />
              </button>
            ))}
          </div>
        </div>

        {/* UPPER HALF: Authentic 2x5 PONOS Formation Deck using REAL img029_tw 94x74 Slot Sprites */}
        <div className="ponos-deck-2x5 native-slots">
          {save.lineup.map((aid, idx) => {
            const unit = aid !== null ? unitByAsset.get(aid) ?? null : null;
            const fi = unit ? Math.min(save.catForms[unit.assetId] ?? 0, unit.forms.length - 1) : 0;
            const form = unit?.forms[fi] ?? null;
            const lv = unit ? getEffectiveCatLevel(save, unit.assetId) : 0;
            const maxForm = unit ? getUnlockedMaxForm(lv, unit.forms.length, save.sandboxMode, unit, save) : 0;
            const isSel = selectedSlot === idx;
            const frameCut = !unit
              ? IMG029.slotLocked
              : fi === 0
                ? IMG029.slotForm1
                : fi === 1
                  ? IMG029.slotForm2
                  : fi === 2
                    ? IMG029.slotForm3
                    : IMG029.slotForm4;

            return (
              <div
                key={idx}
                className={`ponos-native-slot ${isSel ? 'selected' : ''} ${unit ? 'filled' : 'empty-slot'}`}
                onClick={() => setSelectedSlot(idx)}
              >
                <SpriteCut cut={frameCut} scale={1.74} />
                <span className="ponos-native-slot-num">{idx + 1}</span>
                {unit && form ? (
                  <>
                    <div className="ponos-native-slot-art">
                      {form.icon || unit.icon ? (
                        <img src={(form.icon || unit.icon)!} alt={form.name} draggable={false} />
                      ) : (
                        <span>#{unit.id}</span>
                      )}
                    </div>
                    <span className="ponos-native-slot-lv">Lv.{lv}</span>
                    {maxForm > 0 ? (
                      <button
                        type="button"
                        className="ponos-slot-form-btn"
                        title="切換形態"
                        onClick={(e) => {
                          e.stopPropagation();
                          cycleForm(unit.assetId, unit.forms.length);
                        }}
                      >
                        {FORM_LABELS[fi]}
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="ponos-slot-clear"
                      title="移出槽位"
                      onClick={(e) => {
                        e.stopPropagation();
                        clearSlot(idx);
                      }}
                    >
                      ×
                    </button>
                  </>
                ) : null}
              </div>
            );
          })}
        </div>

        {/* LOWER HALF: Authentic Horizontal Scrolling Unit Strip (img029_tw 可編成角色 + 裝備中 red stamp!) */}
        <div className="ponos-tray-wrap native-tray">
          <div className="ponos-tray-head">
            <span className="tray-title-sprite">
              <SpriteCut cut={IMG029.equippableText} scale={0.82} />
              <small>（持有 {unlockedUnits.length} 隻 · 點擊放入 #{selectedSlot + 1}）</small>
            </span>
            {activeCombos.length > 0 ? (
              <button
                type="button"
                className="ponos-combo-inline"
                onClick={() => setComboModalOpen(true)}
                title="點選查看貓咪聯組圖鑑"
              >
                發動聯組 ({activeCombos.length})：{activeCombos.map((c) => c.name).join('、')}
              </button>
            ) : (
              <span className="ponos-combo-inline muted">前排 1–5 格可發動貓咪聯組</span>
            )}
          </div>

          {/* Rarity Filter + Sort Mode + Deck Convenience Actions */}
          <div className="ponos-tray-toolbar">
            <div className="ptb-group">
              <span className="ptb-label">稀有度</span>
              {RARITY_PILLS.map((r) => (
                <button
                  key={r.label}
                  type="button"
                  className={`ponos-trait-btn ptb-pill ${rarityFilter === r.id ? 'active' : ''}`}
                  onClick={() => setRarityFilter(r.id)}
                >
                  {r.label}
                </button>
              ))}
            </div>
            <div className="ptb-group">
              <span className="ptb-label">排序</span>
              {SORT_PILLS.map((sm) => (
                <button
                  key={sm.id}
                  type="button"
                  className={`ponos-trait-btn ptb-pill ${sortMode === sm.id ? 'active' : ''}`}
                  onClick={() => setSortMode(sm.id)}
                >
                  {sm.label}
                </button>
              ))}
            </div>
            <div className="ptb-group actions">
              <button type="button" className="ponos-mini-cream-btn ptb-action" onClick={sortDeckByCost}>
                按成本排序隊伍
              </button>
              <button type="button" className="ponos-mini-cream-btn ptb-action danger" onClick={clearDeck}>
                清空隊伍
              </button>
            </div>
          </div>
          <div className="ponos-unit-ribbon">
            {unlockedUnits.length === 0 ? (
              <div className="ponos-ribbon-empty">
                此條件下沒有可編成的貓咪，請放寬稀有度或特性篩選。
              </div>
            ) : null}
            {unlockedUnits.map((unit) => {
              const fi = Math.min(save.catForms[unit.assetId] ?? 0, unit.forms.length - 1);
              const form = unit.forms[fi];
              const lv = getEffectiveCatLevel(save, unit.assetId);
              const equippedIdx = save.lineup.indexOf(unit.assetId);

              return (
                <button
                  key={unit.id}
                  type="button"
                  className={`ponos-ribbon-unit-card ${equippedIdx !== -1 ? 'equipped' : ''}`}
                  onClick={() => placeCat(unit.assetId)}
                >
                  <div className="ribbon-unit-art">
                    {form.icon || unit.icon ? (
                      <img src={(form.icon || unit.icon)!} alt={form.name} draggable={false} />
                    ) : (
                      <span>#{unit.id}</span>
                    )}
                    {equippedIdx !== -1 ? (
                      <span className="native-equipped-stamp">
                        <SpriteCut cut={IMG029.equippedStamp} scale={0.95} />
                      </span>
                    ) : null}
                  </div>
                  <div className="ribbon-unit-foot">
                    <span className="name">{form.name}</span>
                    <span className="lv">Lv.{lv}</span>
                    <span className="cost" title="生產成本">
                      {form.cost ?? 0}元
                    </span>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <PonosBottomBar save={save} onBack={onBack} backTitle="返回">
        <div className="ponos-bottom-stat-strip">
          <span>攻×{(bonuses.battle.attackMult ?? 1).toFixed(2)}</span>
          <span>血×{(bonuses.battle.hpMult ?? 1).toFixed(2)}</span>
          <span>產錢×{(bonuses.battle.walletIncomeMult ?? 1).toFixed(2)}</span>
          <span>XP×{bonuses.xpMult.toFixed(2)}</span>
        </div>
      </PonosBottomBar>

      {comboModalOpen ? (
        <div className="bc-modal-backdrop" onClick={() => setComboModalOpen(false)}>
          <div className="ponos-native-dialog" onClick={(e) => e.stopPropagation()}>
            <h2>貓咪聯組圖鑑（已發動 {activeCombos.length} 項）</h2>
            {activeCombos.length === 0 ? (
              <p className="ponos-native-desc">
                目前尚未發動貓咪聯組。將對應組合放在前排 1–5 格即可發動！<br />
                例：貓咪＋坦克貓＋戰鬥貓＋噁心貓＋牛貓 →「貓咪軍團（初始金額 +300元）」
              </p>
            ) : (
              <div className="ponos-combo-modal-list">
                {activeCombos.map((c) => (
                  <div key={c.id} className="ponos-combo-modal-row">
                    <b>{c.name}</b>
                    <span>
                      {c.effectName} {c.levelLabel}
                    </span>
                  </div>
                ))}
              </div>
            )}
            <div className="ponos-dialog-btns">
              <button type="button" className="bc-gold-btn primary" onClick={() => setComboModalOpen(false)}>
                關閉
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * 1:1 PONOS Tray Toolbar polish: rarity filter + sort mode pills, deck convenience actions,
 * clickable 發動聯組 summary and per-card 生產成本 chip. Scoped to .ponos-lineup-page.
 */
const LINEUP_TRAY_CSS = `
.ponos-lineup-page .ponos-tray-toolbar {
  flex: none;
  display: flex;
  align-items: center;
  gap: 8px 14px;
  flex-wrap: wrap;
  padding: 6px 10px;
  border: 2.5px solid #2b1808;
  border-radius: 10px;
  background: linear-gradient(180deg, rgba(255, 253, 240, 0.97), rgba(247, 214, 150, 0.92));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.85), 0 2px 0 rgba(43, 24, 8, 0.28);
}
.ponos-lineup-page .ptb-group {
  display: flex;
  align-items: center;
  gap: 4px;
}
.ponos-lineup-page .ptb-group.actions {
  margin-left: auto;
  gap: 6px;
}
.ponos-lineup-page .ptb-label {
  font-size: 11px;
  font-weight: 900;
  letter-spacing: 0.04em;
  color: #6d4a1e;
}
.ponos-lineup-page .ptb-pill {
  height: 26px;
  min-width: 0;
  padding: 0 10px;
  border-width: 2px;
  border-radius: 999px;
  font-size: 11px;
  box-shadow: 0 1px 0 rgba(43, 24, 8, 0.3);
}
.ponos-lineup-page .ptb-pill.active {
  background: linear-gradient(180deg, #ffe066, #f0a92a);
  color: #3a220a;
}
.ponos-lineup-page .ptb-action {
  height: 28px;
  padding: 0 12px;
  border-width: 2.5px;
  font-weight: 900;
  box-shadow: 0 2px 0 rgba(43, 24, 8, 0.3);
}
.ponos-lineup-page .ptb-action.danger {
  background: linear-gradient(180deg, #fff3f3, #f6b4b4);
  border-color: #7f1d1d;
  color: #7f1d1d;
}
.ponos-lineup-page .ptb-action:active {
  transform: translateY(1px);
  box-shadow: 0 1px 0 rgba(43, 24, 8, 0.3);
}
.ponos-lineup-page button.ponos-combo-inline {
  font: inherit;
  font-size: 12px;
  font-weight: 900;
  cursor: pointer;
  max-width: 52%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ponos-lineup-page button.ponos-combo-inline:hover {
  background: #fde047;
  border-color: #92400e;
}
.ponos-lineup-page .ponos-ribbon-empty {
  flex: none;
  align-self: center;
  padding: 10px 16px;
  border: 2px dashed #8a602c;
  border-radius: 10px;
  background: rgba(255, 253, 240, 0.8);
  color: #6d4a1e;
  font-size: 12px;
  font-weight: 900;
}
.ponos-lineup-page .ribbon-unit-foot .cost {
  flex: none;
  padding: 0 6px;
  border: 1.5px solid #b45309;
  border-radius: 999px;
  background: #fff7db;
  color: #7c2d12;
  font-size: 10px;
  font-weight: 900;
  line-height: 1.5;
}
`;


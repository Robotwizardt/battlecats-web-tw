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
              ◀
            </button>
            <span className="ponos-preset-label">
              出陣列表 {save.activeLineupSlot + 1}：{save.lineupNames[save.activeLineupSlot]}
            </span>
            <button
              type="button"
              className="ponos-preset-arrow"
              onClick={() => updateSave((prev) => switchLineupSlotInSave(prev, (prev.activeLineupSlot + 1) % 10))}
            >
              ▶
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
              <span className="ponos-combo-inline">
                ✨ 發動聯組：{activeCombos.map((c) => c.name).join('、')}
              </span>
            ) : (
              <span className="ponos-combo-inline muted">前排 1–5 格可發動貓咪聯組</span>
            )}
          </div>
          <div className="ponos-unit-ribbon">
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

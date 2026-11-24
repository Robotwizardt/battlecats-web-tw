import { useMemo, useState } from 'react';
import { computeCatStats } from '../engine/battle';
import { getEoc1ClearedCount, getNextLevelCapHint } from '../game/progression';
import {
  MAX_TECH_LEVEL,
  MAX_TECH_PLUS,
  RARITY_CATSEYE_ID,
  RARITY_NP_VALUE,
  RARITY_XP_VALUE,
  SEED_TO_FRUIT,
  TECH_META,
  buyCatFromShopInSave,
  computeUserRank,
  createDefaultSave,
  createSandboxSave,
  evolveTrueFormInSave,
  evolveUltraFormInSave,
  exchangeBlueOrbsForRareTicketInSave,
  getCatLevelCap,
  getCatUpgradeCost,
  getEffectiveCatLevel,
  getTechUpgradeCost,
  getTreasureSummary,
  getUnlockedMaxForm,
  hasTrueFormUnlocked,
  hasUltraFormUnlocked,
  normalizeSave,
  resolveStorageItemInSave,
  synthesizeCatfruitInSave,
  upgradeCatInSave,
  upgradeTalentInSave,
  upgradeTechInSave,
  useBlueOrbInSave,
  useCatseyeInSave,
  type SaveData,
} from '../game/saveStore';
import type { GameItemDef, TalentDef, Unit } from '../game/types';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { SpriteNumber } from './ponos/SpriteNumber';
import { IMG006, IMG022 } from './ponos/cuts';

interface Props {
  save: SaveData;
  updateSave: (updater: (prev: SaveData) => SaveData) => void;
  onBack: () => void;
  onOpenCatfruitStages: () => void;
  initialSubTab?: 'cats' | 'shop' | 'catfruit' | 'storage' | 'tech';
}

const FORM_LABELS = ['一階', '二階', '三階', '四階'];

export function UpgradeView({ save, updateSave, onBack, onOpenCatfruitStages, initialSubTab = 'cats' }: Props) {
  const unitsReq = useJson<Unit[]>('/data/units.json');
  const itemsReq = useJson<GameItemDef[]>('/data/items.json');
  const talentsReq = useJson<Record<string, TalentDef[]>>('/data/talents.json');

  const [subTab, setSubTab] = useState<'cats' | 'shop' | 'catfruit' | 'storage' | 'tech'>(initialSubTab);
  const [evolveModalUnit, setEvolveModalUnit] = useState<Unit | null>(null);
  const [ultraModalUnit, setUltraModalUnit] = useState<Unit | null>(null);
  const [talentModalUnit, setTalentModalUnit] = useState<Unit | null>(null);
  const [importText, setImportText] = useState('');
  const [notice, setNotice] = useState('');

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 2200);
  };

  const unitByAsset = useMemo(() => {
    const m = new Map<number, Unit>();
    if (unitsReq.data) {
      for (const u of unitsReq.data) m.set(u.assetId, u);
    }
    return m;
  }, [unitsReq.data]);

  const itemById = useMemo(() => {
    const m = new Map<number, GameItemDef>();
    if (itemsReq.data) {
      for (const it of itemsReq.data) m.set(it.id, it);
    }
    return m;
  }, [itemsReq.data]);

  const unlockedUnits = useMemo(() => {
    const list: Unit[] = [];
    for (const aid of save.unlockedAssetIds) {
      const u = unitByAsset.get(aid);
      if (u) list.push(u);
    }
    return list.sort((a, b) => a.assetId - b.assetId);
  }, [save.unlockedAssetIds, unitByAsset]);

  const shopUnits = useMemo(() => {
    const all = unitsReq.data ?? [];
    const basicBuy = all.filter((u) => u.assetId >= 4 && u.assetId <= 8);
    const exBuy = all.filter((u) => u.unlockType === 1 && (u.buyPrice ?? 0) > 0);
    return [...basicBuy, ...exBuy].sort((a, b) => (a.unlockStage ?? 0) - (b.unlockStage ?? 0) || a.assetId - b.assetId);
  }, [unitsReq.data]);

  const treas = useMemo(() => getTreasureSummary(save), [save]);
  const userRank = useMemo(() => computeUserRank(save), [save]);
  const eoc1Cleared = useMemo(() => getEoc1ClearedCount(save), [save]);
  const clearedCount = Object.keys(save.clearedStages).length;

  const handleExport = async () => {
    const json = JSON.stringify(save, null, 2);
    try {
      await navigator.clipboard.writeText(json);
      flash('已複製存檔 JSON 到剪貼簿');
    } catch {
      setImportText(json);
      flash('已輸出存檔 JSON 至下方文本框');
    }
  };

  const handleImport = () => {
    try {
      const parsed = normalizeSave(JSON.parse(importText));
      updateSave(() => parsed);
      setImportText('');
      flash('存檔匯入成功');
    } catch {
      flash('存檔 JSON 格式無效');
    }
  };

  if (!unitsReq.data || !itemsReq.data || !talentsReq.data) {
    return <div className="bc-screen-center loading">載入強化、貓薄荷與本能資料中…</div>;
  }
  const itemsData = itemsReq.data;
  const talentsData = talentsReq.data;

  return (
    <div className="bc-ponos-page bc-upgrade-page">
      <div className="bc-ponos-topbar">
        <button type="button" className="bc-back-circle" onClick={onBack} title="返回">
          <SpriteCut cut={IMG006.backCircle} scale={0.62} />
          <span className="bc-back-arrow">
            <SpriteCut cut={IMG006.backArrow} scale={0.58} />
          </span>
        </button>

        <SpriteCut cut={IMG022.powerUpText} scale={0.66} />

        <div className="bc-subtabs">
          <button type="button" className={subTab === 'cats' ? 'active' : ''} onClick={() => setSubTab('cats')}>
            貓咪強化
          </button>
          <button type="button" className={subTab === 'shop' ? 'active' : ''} onClick={() => setSubTab('shop')}>
            🛒 貓咪商店
          </button>
          <button
            type="button"
            className={subTab === 'catfruit' ? 'active' : ''}
            onClick={() => setSubTab('catfruit')}
          >
            貓薄荷/貓眼石
          </button>
          <button type="button" className={subTab === 'storage' ? 'active' : ''} onClick={() => setSubTab('storage')}>
            儲藏庫 ({save.storage.length + save.blueOrbStorage.length})
          </button>
          <button type="button" className={subTab === 'tech' ? 'active' : ''} onClick={() => setSubTab('tech')}>
            科技與存檔
          </button>
        </div>

        <label className="bc-sandbox-pill">
          <input
            type="checkbox"
            checked={save.sandboxMode}
            onChange={(e) => updateSave((prev) => ({ ...prev, sandboxMode: e.target.checked }))}
          />
          <span>沙盒</span>
        </label>

        <span className="bc-np-pill">NP {save.np}</span>

        <div className="bc-base-xp-box compact">
          <SpriteCut cut={IMG006.xpIcon} scale={0.72} />
          <SpriteNumber value={String(save.xp)} font="xp" scale={0.55} gap={-2} />
        </div>
      </div>

      {/* SUBTAB 1: CATS UPGRADE + CATFRUIT EVOLUTION + TALENTS + CATSEYES */}
      {subTab === 'cats' ? (
        <div className="bc-ponos-content">
          <div className="bc-section-tag">
            持有 {unlockedUnits.length} 隻貓咪 · 三階貓薄荷進化 / 本能(NP) / 貓眼石突破上限
          </div>
          <div className="upgrade-list full">
            {unlockedUnits.map((unit) => {
              const lv = save.catLevels[unit.assetId] ?? 1;
              const plus = save.catPlusLevels[unit.assetId] ?? 0;
              const cap = getCatLevelCap(save, unit);
              const effLv = getEffectiveCatLevel(save, unit.assetId);
              const fi = Math.min(save.catForms[unit.assetId] ?? 0, unit.forms.length - 1);
              const form = unit.forms[fi];
              const maxForm = getUnlockedMaxForm(effLv, unit.forms.length, save.sandboxMode, unit, save);
              const cost = getCatUpgradeCost(unit, lv, cap);
              const curStats = computeCatStats(unit, form, effLv, 1.0, 1.0);
              const canBuy = cost !== null && (save.sandboxMode || save.xp >= cost);
              const tfUnlocked = hasTrueFormUnlocked(save, unit);
              const ufUnlocked = hasUltraFormUnlocked(save, unit);
              const hasRecipe = Boolean(unit.trueFormEvolve && unit.forms.length >= 3);
              const hasUfRecipe = Boolean(unit.ultraFormEvolve && unit.forms.length >= 4);
              const unitTalents = talentsData[String(unit.assetId)] ?? [];
              const hasCatseye = Boolean(RARITY_CATSEYE_ID[unit.rarity]);
              const spentTalentLvs = Object.values(save.catTalents[unit.assetId] ?? {}).reduce((a, b) => a + b, 0);

              return (
                <div key={unit.id} className={`upgrade-card rarity-${unit.rarity}`}>
                  <div className="upgrade-art">
                    {form.icon || unit.icon ? (
                      <img src={(form.icon || unit.icon)!} alt="" draggable={false} />
                    ) : (
                      <span>{unit.id}</span>
                    )}
                  </div>
                  <div className="upgrade-info">
                    <div className="upgrade-name-row">
                      <b>{form.name}</b>
                      <span className="lv-tag">
                        Lv.{lv}
                        {plus > 0 ? `+${plus}` : ''} / {cap}
                      </span>
                      <div className="form-pills">
                        {unit.forms.slice(0, 3).map((_, idx) => (
                          <button
                            key={idx}
                            type="button"
                            disabled={idx > maxForm}
                            className={fi === idx ? 'active' : ''}
                            onClick={() =>
                              updateSave((prev) => ({
                                ...prev,
                                catForms: { ...prev.catForms, [unit.assetId]: idx },
                              }))
                            }
                          >
                            {FORM_LABELS[idx]}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="upgrade-stat-line">
                      HP {curStats.hp} · ATK {curStats.attacks[0]?.damage ?? 0} · 費用 {curStats.cost}¢
                      {spentTalentLvs > 0 ? ` · 本能已點 ${spentTalentLvs} 級` : ''}
                      {(() => {
                        const capHint = getNextLevelCapHint(save, unit, userRank);
                        return capHint ? ` · 🔓 ${capHint}` : '';
                      })()}
                    </div>
                  </div>

                  <div className="upgrade-card-actions">
                    {hasRecipe && !tfUnlocked ? (
                      <button
                        type="button"
                        className="bc-action-chip evolve"
                        onClick={() => setEvolveModalUnit(unit)}
                      >
                        貓薄荷進化
                      </button>
                    ) : null}

                    {hasUfRecipe && tfUnlocked && !ufUnlocked ? (
                      <button
                        type="button"
                        className="bc-action-chip ultra-evolve"
                        onClick={() => setUltraModalUnit(unit)}
                      >
                        四階終極進化
                      </button>
                    ) : null}

                    {unitTalents.length > 0 ? (
                      <button
                        type="button"
                        className={`bc-action-chip talent ${tfUnlocked ? 'unlocked' : ''}`}
                        onClick={() => setTalentModalUnit(unit)}
                      >
                        本能 ({unitTalents.length})
                      </button>
                    ) : null}

                    {hasCatseye && lv >= 30 ? (
                      <button
                        type="button"
                        className="bc-action-chip catseye"
                        onClick={() => {
                          const res = useCatseyeInSave(save, unit);
                          if (res.ok) {
                            updateSave(() => res.next);
                            flash(`${form.name} 等級上限提升至 Lv.${cap + 1}`);
                          } else {
                            flash(res.error ?? '無法使用貓眼石');
                          }
                        }}
                      >
                        貓眼石 +1上限
                      </button>
                    ) : null}

                    <button
                      type="button"
                      className={`upgrade-buy-btn ${canBuy ? 'ready' : ''}`}
                      disabled={!canBuy}
                      onClick={() => updateSave((prev) => upgradeCatInSave(prev, unit).next)}
                    >
                      {cost === null ? 'MAX' : save.sandboxMode ? '免費+1' : `${cost.toLocaleString()} XP`}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* SUBTAB 1.5: AUTHENTIC CAT SHOP (BASIC XP & 13 EX CATFOOD CATS) */}
      {subTab === 'shop' ? (
        <div className="bc-ponos-content bc-warehouse-wrap">
          <div className="bc-section-tag">
            🛒 原版貓咪商店：基本貓（牛/鳥/魚/蜥蜴/巨神）隨世界1進度以 XP 購買，13 隻 EX 特別貓以貓罐頭解鎖（目前世界1通關 {eoc1Cleared}/48 · 持有 🥫 {save.catfood}）
          </div>
          <div className="bc-shop-grid">
            {shopUnits.map((u) => {
              const owned = save.unlockedAssetIds.includes(u.assetId);
              const reqStage = u.unlockStage ?? 0;
              const stageOk = save.sandboxMode || eoc1Cleared >= reqStage;
              const isCf = u.unlockType === 1;
              const price = u.buyPrice ?? 0;
              const canAfford = save.sandboxMode || (isCf ? save.catfood >= price : save.xp >= price);
              const canBuy = !owned && stageOk && canAfford;

              return (
                <div key={u.assetId} className={`bc-shop-card ${owned ? 'owned' : ''} ${!stageOk ? 'locked' : ''}`}>
                  <div className="shop-art">
                    {u.icon ? <img src={u.icon} alt={u.name} draggable={false} /> : <span>#{u.id}</span>}
                  </div>
                  <div className="shop-info">
                    <div className="shop-head">
                      <b>{u.name}</b>
                      <span className={`shop-tag ${isCf ? 'ex' : 'basic'}`}>{isCf ? 'EX 特別貓' : '基本貓'}</span>
                    </div>
                    <div className="shop-req">
                      {stageOk ? `✔ 已達解鎖條件（世界1 第${reqStage}關）` : `🔒 需先通關世界1 第${reqStage}關（目前 ${eoc1Cleared}）`}
                    </div>
                  </div>
                  <button
                    type="button"
                    className={`upgrade-buy-btn compact ${canBuy ? 'ready' : ''}`}
                    disabled={!canBuy}
                    onClick={() => {
                      const res = buyCatFromShopInSave(save, u);
                      if (res.ok) {
                        updateSave(() => res.next);
                        flash(`🎉 購買成功！「${u.name}」已加入貓咪軍團！`);
                      } else {
                        flash(res.error ?? '無法購買');
                      }
                    }}
                  >
                    {owned ? '已持有' : save.sandboxMode ? '免費領取' : isCf ? `🥫 ${price}` : `${price.toLocaleString()} XP`}
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* SUBTAB 2: CATFRUIT & CATSEYE WAREHOUSE + SEED SYNTHESIS */}
      {subTab === 'catfruit' ? (
        <div className="bc-ponos-content bc-warehouse-wrap">
          <div className="bc-warehouse-head">
            <div className="bc-section-tag">貓薄荷倉庫（5 顆同色種子可合成 1 顆貓薄荷）與貓眼石庫存</div>
            <button type="button" className="bc-gold-btn primary" onClick={onOpenCatfruitStages}>
              前往貓薄荷關卡刷素材 →
            </button>
          </div>

          <div className="bc-items-grid">
            {itemsData.map((item) => {
              const count = save.items[item.id] ?? 0;
              const canSynth = Boolean(SEED_TO_FRUIT[item.id]) && (save.sandboxMode || count >= 5);
              return (
                <div key={item.id} className={`bc-item-card cat-${item.category}`}>
                  <div className="bc-item-art">
                    {item.icon ? <img src={item.icon} alt={item.name} draggable={false} /> : <span>#{item.id}</span>}
                  </div>
                  <div className="bc-item-body">
                    <div className="bc-item-name">{item.name}</div>
                    <div className="bc-item-count">持有 ×{count}</div>
                  </div>
                  {SEED_TO_FRUIT[item.id] ? (
                    <button
                      type="button"
                      className={`bc-synth-btn ${canSynth ? 'ready' : ''}`}
                      disabled={!canSynth}
                      onClick={() => {
                        const res = synthesizeCatfruitInSave(save, item.id);
                        if (res.ok) {
                          updateSave(() => res.next);
                          flash(`合成 1 顆 ${itemById.get(SEED_TO_FRUIT[item.id])?.name ?? '貓薄荷'}！`);
                        }
                      }}
                    >
                      5合1
                    </button>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      {/* SUBTAB 3: CAT STORAGE (USE / XP / NP) + NORMAL GACHA BLUE ORB EXCHANGE */}
      {subTab === 'storage' ? (
        <div className="bc-ponos-content bc-warehouse-wrap">
          <div className="bc-blueorb-panel">
            <div className="blueorb-head">
              <div>
                <b>🔵 普通轉蛋藍球倉庫（持有 {save.blueOrbStorage.length} 顆）</b>
                <p>藍球可強化對應基礎科技至 +10，或集滿 5 顆兌換 1 張稀有轉蛋券（金券）！</p>
              </div>
              <button
                type="button"
                className="bc-gold-btn primary"
                disabled={!save.sandboxMode && save.blueOrbStorage.length < 5}
                onClick={() => {
                  const res = exchangeBlueOrbsForRareTicketInSave(save);
                  if (res.ok) {
                    updateSave(() => res.next);
                    flash('🎟 成功以 5 顆藍球兌換 1 張稀有轉蛋券！');
                  } else {
                    flash(res.error ?? '藍球不足');
                  }
                }}
              >
                🎟 5 藍球 → 1 稀有券 ({save.blueOrbStorage.length}/5)
              </button>
            </div>
            {save.blueOrbStorage.length > 0 ? (
              <div className="blueorb-chips">
                {save.blueOrbStorage.map((key, idx) => {
                  const meta = TECH_META.find((t) => t.key === key);
                  const plus = save.techPlus[key] ?? 0;
                  return (
                    <button
                      key={`${key}-${idx}`}
                      type="button"
                      className="blueorb-chip"
                      onClick={() => {
                        const res = useBlueOrbInSave(save, idx);
                        if (res.ok) {
                          updateSave(() => res.next);
                          flash(`🔵 ${meta?.label ?? key} 強化至 +${plus + 1}！`);
                        } else {
                          flash(res.error ?? '已滿 +10');
                        }
                      }}
                    >
                      🔵 {meta?.label ?? key} ({plus >= MAX_TECH_PLUS ? '已滿+10' : `+${plus}→+${plus + 1}`})
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          <div className="bc-warehouse-head">
            <div className="bc-section-tag">
              貓咪儲藏庫（共 {save.storage.length} 隻 · 可選「使用 (+1)」、「換 XP」或「換 NP」）
            </div>
            {save.storage.length > 0 ? (
              <div className="bc-storage-batch">
                <button
                  type="button"
                  className="bc-gold-btn primary"
                  onClick={() => {
                    updateSave((prev) => {
                      let cur = prev;
                      while (cur.storage.length > 0) {
                        cur = resolveStorageItemInSave(cur, 0, 'use', unitByAsset).next;
                      }
                      return cur;
                    });
                    flash('已將儲藏庫全部貓咪使用完畢');
                  }}
                >
                  全部使用
                </button>
                <button
                  type="button"
                  className="bc-gold-btn"
                  onClick={() => {
                    let totalNp = 0;
                    updateSave((prev) => {
                      let cur = prev;
                      while (cur.storage.length > 0) {
                        const r = resolveStorageItemInSave(cur, 0, 'np', unitByAsset);
                        totalNp += r.gained ?? 0;
                        cur = r.next;
                      }
                      return cur;
                    });
                    flash(`已全部兌換為 +${totalNp} NP！`);
                  }}
                >
                  全部換 NP
                </button>
              </div>
            ) : null}
          </div>

          {save.storage.length === 0 ? (
            <div className="bc-empty-box">儲藏庫目前為空，前往「稀有轉蛋」抽卡後會進入這裡。</div>
          ) : (
            <div className="bc-storage-grid">
              {save.storage.map((aid, idx) => {
                const u = unitByAsset.get(aid);
                const rarity = u?.rarity ?? 'rare';
                const owned = save.unlockedAssetIds.includes(aid);
                const npVal = RARITY_NP_VALUE[rarity] ?? 5;
                const xpVal = RARITY_XP_VALUE[rarity] ?? 30000;
                return (
                  <div key={`${aid}-${idx}`} className={`bc-storage-card rarity-${rarity}`}>
                    <div className="bc-storage-top">
                      {u?.icon ? <img src={u.icon} alt="" draggable={false} /> : <span>#{aid + 1}</span>}
                      <div>
                        <b>{u?.name ?? `貓咪 #${aid + 1}`}</b>
                        <div className="bc-storage-sub">
                          {u?.rarityLabel ?? rarity} · {owned ? '已持有 (+1)' : 'NEW!'}
                        </div>
                      </div>
                    </div>
                    <div className="bc-storage-btns">
                      <button
                        type="button"
                        className="use"
                        onClick={() => {
                          updateSave((prev) => resolveStorageItemInSave(prev, idx, 'use', unitByAsset).next);
                          flash(`${u?.name ?? '貓咪'} 已${owned ? '+1' : '解鎖'}！`);
                        }}
                      >
                        {owned ? '使用(+1)' : '解鎖'}
                      </button>
                      <button
                        type="button"
                        className="xp"
                        onClick={() => {
                          updateSave((prev) => resolveStorageItemInSave(prev, idx, 'xp', unitByAsset).next);
                          flash(`兌換 +${xpVal.toLocaleString()} XP`);
                        }}
                      >
                        +{(xpVal / 1000).toFixed(0)}k XP
                      </button>
                      <button
                        type="button"
                        className="np"
                        onClick={() => {
                          updateSave((prev) => resolveStorageItemInSave(prev, idx, 'np', unitByAsset).next);
                          flash(`兌換 +${npVal} NP`);
                        }}
                      >
                        +{npVal} NP
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : null}

      {/* SUBTAB 4: BASE TECH & SAVE MANAGEMENT */}
      {subTab === 'tech' ? (
        <div className="bc-ponos-content upgrade-layout">
          <div className="upgrade-col">
            <div className="bc-section-tag">基礎科技設施</div>
            <div className="tech-list">
              {TECH_META.map((t) => {
                const lv = save.tech[t.key] ?? 1;
                const plus = save.techPlus?.[t.key] ?? 0;
                const cost = getTechUpgradeCost(t.key, lv);
                const canBuy = cost !== null && (save.sandboxMode || save.xp >= cost);
                return (
                  <div key={t.key} className="tech-card">
                    <div>
                      <div className="tech-name">
                        {t.label}{' '}
                        <span>
                          Lv.{lv}
                          {plus > 0 ? `+${plus}` : ''}/{MAX_TECH_LEVEL}
                        </span>
                      </div>
                      <div className="tech-desc">{t.desc}</div>
                    </div>
                    <button
                      type="button"
                      className={`upgrade-buy-btn compact ${canBuy ? 'ready' : ''}`}
                      disabled={!canBuy}
                      onClick={() => updateSave((prev) => upgradeTechInSave(prev, t.key).next)}
                    >
                      {cost === null ? 'MAX' : save.sandboxMode ? '+1' : `${cost} XP`}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          <aside className="tech-col">
            <div className="bc-section-tag">進度與存檔管理</div>
            <div className="save-box">
              <div className="save-stats">
                通關 <b>{clearedCount}</b> 關 · 寶物 金{treas.goldCount} 銀{treas.silverCount} 銅{treas.bronzeCount}（
                {treas.pct}%）<br />
                🥫 貓罐頭 {save.catfood} · NP {save.np} · 🎫 銀券 {save.normalTickets} · 🎟 金券 {save.rareTickets}
              </div>
              <div className="save-btn-row">
                <button type="button" onClick={() => void handleExport()}>
                  匯出存檔
                </button>
                <button type="button" onClick={handleImport} disabled={!importText.trim()}>
                  匯入存檔
                </button>
                <button
                  type="button"
                  className="danger"
                  onClick={() => {
                    updateSave(() => createDefaultSave());
                    flash('🌱 已重置為「原版零起步開荒檔」（僅 Lv.1 貓咪）');
                  }}
                >
                  🌱 零起步開荒
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateSave(() => createSandboxSave());
                    flash('🧪 已載入「沙盒滿配測試檔」');
                  }}
                >
                  🧪 沙盒滿配檔
                </button>
              </div>
              <textarea
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder="貼上存檔 JSON 點匯入…"
                rows={4}
              />
            </div>
          </aside>
        </div>
      ) : null}

      {/* MODAL: TRUE FORM CATFRUIT EVOLUTION */}
      {evolveModalUnit && evolveModalUnit.trueFormEvolve ? (
        <div className="bc-modal-backdrop" onClick={() => setEvolveModalUnit(null)}>
          <div className="bc-evolve-modal" onClick={(e) => e.stopPropagation()}>
            <h2>三階進化 · 貓薄荷配方</h2>
            <div className="bc-evolve-preview">
              <div className="evo-form-box">
                <img src={(evolveModalUnit.forms[1]?.icon || evolveModalUnit.icon)!} alt="" />
                <span>{evolveModalUnit.forms[1]?.name ?? evolveModalUnit.name}</span>
              </div>
              <span className="evo-arrow">➜</span>
              <div className="evo-form-box target">
                <img src={(evolveModalUnit.forms[2]?.icon || evolveModalUnit.icon)!} alt="" />
                <span>{evolveModalUnit.forms[2]?.name ?? '第三形態'}</span>
              </div>
            </div>

            <div className="bc-evolve-reqs">
              <div>
                需求等級：<b>Lv.{evolveModalUnit.trueFormEvolve.reqLevel}</b>（目前 Lv.
                {getEffectiveCatLevel(save, evolveModalUnit.assetId)}）
              </div>
              <div>
                需求 XP：<b>{evolveModalUnit.trueFormEvolve.xp.toLocaleString()}</b>（持有 {save.xp.toLocaleString()}）
              </div>
            </div>

            <div className="bc-evolve-mats">
              {evolveModalUnit.trueFormEvolve.materials.map((m) => {
                const it = itemById.get(m.itemId);
                const have = save.items[m.itemId] ?? 0;
                const ok = save.sandboxMode || have >= m.count;
                return (
                  <div key={m.itemId} className={`evo-mat-slot ${ok ? 'ok' : 'lack'}`}>
                    {it?.icon ? <img src={it.icon} alt="" /> : <span>#{m.itemId}</span>}
                    <div className="mat-name">{it?.name ?? `素材 #${m.itemId}`}</div>
                    <b>
                      {have} / {m.count}
                    </b>
                  </div>
                );
              })}
            </div>

            <div className="bc-result-btns">
              <button
                type="button"
                className="bc-gold-btn primary"
                onClick={() => {
                  const res = evolveTrueFormInSave(save, evolveModalUnit);
                  if (res.ok) {
                    updateSave(() => res.next);
                    flash(`${evolveModalUnit.forms[2]?.name ?? evolveModalUnit.name} 三階進化成功！`);
                    setEvolveModalUnit(null);
                  } else {
                    flash(res.error ?? '進化條件不足');
                  }
                }}
              >
                確認三階進化！
              </button>
              <button type="button" className="bc-gold-btn" onClick={() => setEvolveModalUnit(null)}>
                取消
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* MODAL: ULTRA FORM (4th Form, Lv.60) */}
      {ultraModalUnit && ultraModalUnit.ultraFormEvolve ? (
        <div className="bc-modal-backdrop" onClick={() => setUltraModalUnit(null)}>
          <div className="bc-evolve-modal" onClick={(e) => e.stopPropagation()}>
            <h2>四階終極進化 · {ultraModalUnit.forms[3]?.name ?? ultraModalUnit.name}</h2>
            <div className="bc-evolve-preview">
              <div className="bc-evolve-form">
                {ultraModalUnit.forms[2]?.icon ? <img src={ultraModalUnit.forms[2].icon} alt="" /> : null}
                <span>{ultraModalUnit.forms[2]?.name}</span>
              </div>
              <span className="bc-evolve-arrow">➔</span>
              <div className="bc-evolve-form target">
                {ultraModalUnit.forms[3]?.icon ? <img src={ultraModalUnit.forms[3].icon} alt="" /> : null}
                <b>{ultraModalUnit.forms[3]?.name}</b>
              </div>
            </div>

            <div className="bc-evolve-reqs">
              <div>
                需求等級：<b>Lv.{ultraModalUnit.ultraFormEvolve.reqLevel}</b>（目前 Lv.
                {getEffectiveCatLevel(save, ultraModalUnit.assetId)}）
              </div>
              <div>
                需求 XP：<b>{ultraModalUnit.ultraFormEvolve.xp.toLocaleString()}</b>（目前 {save.xp.toLocaleString()}）
              </div>
            </div>

            <div className="bc-evolve-mats">
              {ultraModalUnit.ultraFormEvolve.materials.map((m) => {
                const it = itemById.get(m.itemId);
                const have = save.items[m.itemId] ?? 0;
                const ok = save.sandboxMode || have >= m.count;
                return (
                  <div key={m.itemId} className={`bc-evolve-mat ${ok ? 'ok' : 'short'}`}>
                    {it?.icon ? <img src={it.icon} alt="" /> : null}
                    <span>{it?.name ?? `#${m.itemId}`}</span>
                    <b>
                      {have} / {m.count}
                    </b>
                  </div>
                );
              })}
            </div>

            <div className="bc-result-btns">
              <button
                type="button"
                className="bc-gold-btn primary"
                onClick={() => {
                  const res = evolveUltraFormInSave(save, ultraModalUnit);
                  if (res.ok) {
                    updateSave(() => res.next);
                    flash(`${ultraModalUnit.forms[3]?.name ?? ultraModalUnit.name} 四階終極進化成功！`);
                    setUltraModalUnit(null);
                  } else {
                    flash(res.error ?? '進化條件不足');
                  }
                }}
              >
                確認四階終極進化！
              </button>
              <button type="button" className="bc-gold-btn" onClick={() => setUltraModalUnit(null)}>
                取消
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* MODAL: TALENTS (NP) */}
      {talentModalUnit ? (
        <div className="bc-modal-backdrop" onClick={() => setTalentModalUnit(null)}>
          <div className="bc-talent-modal" onClick={(e) => e.stopPropagation()}>
            <h2>
              本能解放 · {talentModalUnit.forms[2]?.name ?? talentModalUnit.name}（持有 NP {save.np}）
            </h2>
            {!hasTrueFormUnlocked(save, talentModalUnit) ? (
              <div className="bc-talent-lock">※ 需先完成三階進化才能點亮本能（或開啟沙盒模式）。</div>
            ) : null}
            <div className="bc-talent-list">
              {(talentsData[String(talentModalUnit.assetId)] ?? []).map((t) => {
                const curLv = save.catTalents[talentModalUnit.assetId]?.[t.slotIndex] ?? 0;
                const maxed = curLv >= t.maxLv;
                const nextCost = maxed ? 0 : t.npCosts[curLv] ?? 25;
                const ultraLocked = t.isUltra && !save.sandboxMode && getEffectiveCatLevel(save, talentModalUnit.assetId) < 60;
                const canUpgrade =
                  hasTrueFormUnlocked(save, talentModalUnit) &&
                  !ultraLocked &&
                  !maxed &&
                  (save.sandboxMode || save.np >= nextCost);
                return (
                  <div key={t.slotIndex} className="bc-talent-row">
                    <div className="bc-talent-info">
                      <div className="bc-talent-title">
                        {t.isUltra ? <span className="ultra-tag">超本能 Lv.60</span> : null}
                        <b>{t.description}</b>
                      </div>
                      <div className="bc-talent-lv">
                        Lv.{curLv} / {t.maxLv}
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`upgrade-buy-btn compact ${canUpgrade ? 'ready' : ''}`}
                      disabled={!canUpgrade}
                      onClick={() => {
                        const res = upgradeTalentInSave(save, talentModalUnit, t);
                        if (res.ok) updateSave(() => res.next);
                        else flash(res.error ?? '無法升級本能');
                      }}
                    >
                      {maxed ? 'MAX' : save.sandboxMode ? '+1' : `${nextCost} NP`}
                    </button>
                  </div>
                );
              })}
            </div>
            <div className="bc-result-btns">
              <button type="button" className="bc-gold-btn" onClick={() => setTalentModalUnit(null)}>
                關閉
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {notice ? <div className="toast">{notice}</div> : null}
    </div>
  );
}

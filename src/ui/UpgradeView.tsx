import { useEffect, useMemo, useState } from 'react';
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
import { PonosBottomBar, PonosTopBar } from './ponos/PonosChrome';
import { SpriteCut } from './ponos/SpriteCut';
import { IMG006_EXT, IMG008, IMG022, IMG023, type CutRect } from './ponos/cuts';

interface Props {
  save: SaveData;
  updateSave: (updater: (prev: SaveData) => SaveData) => void;
  onBack: () => void;
  onOpenCatfruitStages: () => void;
  initialSubTab?: 'cats' | 'shop' | 'catfruit' | 'storage' | 'tech';
}

type DockView = 'upgrade' | 'storage' | 'catfruit' | 'save';
type FilterMode = 'all' | 'shop' | 'tech' | 'normal' | 'ex' | 'rare' | 'super_rare' | 'uber_rare' | 'legend_rare';

type CarouselItem =
  | { kind: 'cat'; key: string; unit: Unit; isShopOnly: boolean }
  | { kind: 'tech'; key: string; tech: (typeof TECH_META)[number] };

const FORM_LABELS = ['一階', '二階', '三階', '四階'];

const RARITY_FILTERS: { id: FilterMode; label: string; bannerCut?: CutRect }[] = [
  { id: 'all', label: '全角色', bannerCut: IMG023.rarityAll },
  { id: 'normal', label: '基本貓' },
  { id: 'ex', label: 'EX角色', bannerCut: IMG023.rarityEx },
  { id: 'rare', label: '稀有角色', bannerCut: IMG023.rarityRare },
  { id: 'super_rare', label: '激稀有', bannerCut: IMG023.raritySuper },
  { id: 'uber_rare', label: '超激稀有', bannerCut: IMG023.rarityUber },
  { id: 'legend_rare', label: '傳說稀有', bannerCut: IMG023.rarityLegend },
  { id: 'shop', label: '新角色商店', bannerCut: IMG023.newCharLabel },
  { id: 'tech', label: '貓咪城科技' },
];

/**
 * 1:1 PONOS Upgrade / 升級 Screen (libnative-lib.so 0x57aec0..0x57c200, img008_tw + img022_tw + img023_tw + img016):
 * - Japanese Kumiko Wooden Top & Bottom Bars
 * - Warm Cream-to-Gold Background with img016 White Grid Overlay
 * - Horizontal Scrolling Black Diagonal Cat Cards (owned + purchasable shop cats) & Teal Base Tech Cards (img023_tw)
 * - Notched Dark-Slate Detail Panel + Giant Golden 升級!! / 取得角色!! Button + Oval 進化 Button (img022_tw)
 * - Bottom Dock Switches to Storage (+ Blue Orb 5->1 Rare Ticket), Catfruit Warehouse, and Save Management
 */
export function UpgradeView({ save, updateSave, onBack, onOpenCatfruitStages, initialSubTab = 'cats' }: Props) {
  const unitsReq = useJson<Unit[]>('/data/units.json');
  const itemsReq = useJson<GameItemDef[]>('/data/items.json');
  const talentsReq = useJson<Record<string, TalentDef[]>>('/data/talents.json');

  const [dockView, setDockView] = useState<DockView>(() =>
    initialSubTab === 'storage' ? 'storage' : initialSubTab === 'catfruit' ? 'catfruit' : 'upgrade',
  );
  const [filter, setFilter] = useState<FilterMode>(() =>
    initialSubTab === 'shop' ? 'shop' : initialSubTab === 'tech' ? 'tech' : 'all',
  );
  const [selectedKey, setSelectedKey] = useState<string>('cat-0');
  const [evolveModalUnit, setEvolveModalUnit] = useState<Unit | null>(null);
  const [ultraModalUnit, setUltraModalUnit] = useState<Unit | null>(null);
  const [talentModalUnit, setTalentModalUnit] = useState<Unit | null>(null);
  const [importText, setImportText] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    if (initialSubTab === 'storage') setDockView('storage');
    else if (initialSubTab === 'catfruit') setDockView('catfruit');
    else {
      setDockView('upgrade');
      if (initialSubTab === 'shop') setFilter('shop');
      else if (initialSubTab === 'tech') setFilter('tech');
      else setFilter('all');
    }
  }, [initialSubTab]);

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 2300);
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

  const ownedSet = useMemo(() => new Set(save.unlockedAssetIds), [save.unlockedAssetIds]);

  const shopUnits = useMemo(() => {
    const all = unitsReq.data ?? [];
    const basicBuy = all.filter((u) => u.assetId >= 4 && u.assetId <= 8);
    const exBuy = all.filter((u) => u.unlockType === 1 && (u.buyPrice ?? 0) > 0);
    return [...basicBuy, ...exBuy].sort((a, b) => (a.unlockStage ?? 0) - (b.unlockStage ?? 0) || a.assetId - b.assetId);
  }, [unitsReq.data]);

  const carouselItems = useMemo<CarouselItem[]>(() => {
    const items: CarouselItem[] = [];
    const allUnits = unitsReq.data ?? [];

    if (filter === 'tech') {
      for (const t of TECH_META) items.push({ kind: 'tech', key: `tech-${t.key}`, tech: t });
      return items;
    }

    if (filter === 'shop') {
      for (const u of shopUnits) {
        items.push({ kind: 'cat', key: `cat-${u.assetId}`, unit: u, isShopOnly: !ownedSet.has(u.assetId) });
      }
      return items;
    }

    // Owned units first, sorted by assetId
    const ownedList = save.unlockedAssetIds
      .map((aid) => unitByAsset.get(aid))
      .filter((u): u is Unit => Boolean(u))
      .sort((a, b) => a.assetId - b.assetId);

    for (const u of ownedList) {
      if (filter !== 'all' && u.rarity !== filter) continue;
      items.push({ kind: 'cat', key: `cat-${u.assetId}`, unit: u, isShopOnly: false });
    }

    // Unowned shop units right inside the Upgrade carousel (just like real Battle Cats!)
    for (const u of shopUnits) {
      if (ownedSet.has(u.assetId)) continue;
      if (filter !== 'all' && u.rarity !== filter) continue;
      items.push({ kind: 'cat', key: `cat-${u.assetId}`, unit: u, isShopOnly: true });
    }

    // Include Base Tech cards inside "all" tab right after basic cats (like authentic PONOS Upgrade list!)
    if (filter === 'all') {
      for (const t of TECH_META) {
        items.push({ kind: 'tech', key: `tech-${t.key}`, tech: t });
      }
    }

    // Fallback if filtered rarity has 0 owned cats
    if (items.length === 0 && allUnits.length > 0 && filter === 'all') {
      items.push({ kind: 'tech', key: `tech-${TECH_META[0].key}`, tech: TECH_META[0] });
    }
    return items;
  }, [filter, unitsReq.data, save.unlockedAssetIds, unitByAsset, shopUnits, ownedSet]);

  const selectedItem = useMemo(() => {
    return carouselItems.find((it) => it.key === selectedKey) ?? carouselItems[0] ?? null;
  }, [carouselItems, selectedKey]);

  const treas = useMemo(() => getTreasureSummary(save), [save]);
  const userRank = useMemo(() => computeUserRank(save), [save]);
  const eoc1Cleared = useMemo(() => getEoc1ClearedCount(save), [save]);
  const clearedCount = Object.keys(save.clearedStages).length;
  const storageTotal = save.storage.length + save.blueOrbStorage.length;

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

  // Render detail + action bar for the currently selected cat or tech card
  const renderSelectedDetail = () => {
    if (!selectedItem) {
      return (
        <div className="ponos-upgrade-bottom-panel empty">
          此分類尚未持有角色，請透過關卡或轉蛋取得！
        </div>
      );
    }

    if (selectedItem.kind === 'tech') {
      const t = selectedItem.tech;
      const lv = save.tech[t.key] ?? 1;
      const plus = save.techPlus?.[t.key] ?? 0;
      const cost = getTechUpgradeCost(t.key, lv);
      const canBuy = cost !== null && (save.sandboxMode || save.xp >= cost);

      return (
        <div className="ponos-upgrade-bottom-panel">
          <div className="ponos-upgrade-detail-box">
            <div className="detail-head-row">
              <span className="detail-rarity-badge tech">基礎科技設施</span>
              <h3>{t.label}</h3>
              <span className="detail-lv-pill">
                Lv.{lv}
                {plus > 0 ? `+${plus}` : ''} / {MAX_TECH_LEVEL}
              </span>
            </div>
            <p className="detail-desc">{t.desc}</p>
            <div className="detail-stats-row">
              <span>藍球加成：+{plus} / +{MAX_TECH_PLUS}</span>
              <span>持有藍球：{save.blueOrbStorage.length} 顆</span>
              <span>提示：普通轉蛋抽到藍球可於「儲藏庫」強化或 5 換 1 金券</span>
            </div>
          </div>

          <div className="ponos-upgrade-action-col">
            <button
              type="button"
              className={`ponos-powerup-big-btn ${canBuy ? 'ready' : ''}`}
              disabled={!canBuy}
              onClick={() => {
                const res = upgradeTechInSave(save, t.key);
                if (res.ok) {
                  updateSave(() => res.next);
                  flash(`${t.label} 強化至 Lv.${lv + 1}！`);
                }
              }}
            >
              <SpriteCut cut={IMG022.powerUpBtn} scale={0.94} />
              <span className="powerup-btn-overlay">
                <SpriteCut cut={IMG022.powerUpText} scale={0.62} />
                <span className="powerup-cost-tag">
                  {cost === null ? 'MAX' : save.sandboxMode ? '免費 +1' : `${cost.toLocaleString()} XP`}
                </span>
              </span>
            </button>
          </div>
        </div>
      );
    }

    const unit = selectedItem.unit;
    const owned = ownedSet.has(unit.assetId);

    if (!owned) {
      const reqStage = unit.unlockStage ?? 0;
      const stageOk = save.sandboxMode || eoc1Cleared >= reqStage;
      const isCf = unit.unlockType === 1;
      const price = unit.buyPrice ?? 0;
      const canAfford = save.sandboxMode || (isCf ? save.catfood >= price : save.xp >= price);
      const canBuy = stageOk && canAfford;
      const form0 = unit.forms[0];

      return (
        <div className="ponos-upgrade-bottom-panel">
          <div className="ponos-upgrade-detail-box">
            <div className="detail-head-row">
              <span className={`detail-rarity-badge ${isCf ? 'ex' : 'normal'}`}>
                {isCf ? 'EX 特別貓商店' : '基本貓解鎖'}
              </span>
              <h3>{form0?.name ?? unit.name}</h3>
              <span className="detail-lv-pill new-tag">新角色!!</span>
            </div>
            <p className="detail-desc">
              {form0?.description || '通過指定世界篇關卡即可於此處直接購買加入貓咪軍團！'}
            </p>
            <div className="detail-stats-row">
              <span>
                {stageOk
                  ? `✔ 已達解鎖條件（世界1 第${reqStage}關）`
                  : `🔒 需先通關世界1 第${reqStage}關（目前 ${eoc1Cleared}/48）`}
              </span>
              <span>價格：{isCf ? `🥫 ${price} 貓罐頭` : `${price.toLocaleString()} XP`}</span>
            </div>
          </div>

          <div className="ponos-upgrade-action-col">
            <button
              type="button"
              className={`ponos-powerup-big-btn ${canBuy ? 'ready' : ''}`}
              disabled={!canBuy}
              onClick={() => {
                const res = buyCatFromShopInSave(save, unit);
                if (res.ok) {
                  updateSave(() => res.next);
                  flash(`🎉 成功取得「${unit.name}」！已加入隊伍可編組清單`);
                } else {
                  flash(res.error ?? '無法購買');
                }
              }}
            >
              <SpriteCut cut={IMG022.powerUpBtn} scale={0.94} />
              <span className="powerup-btn-overlay">
                <SpriteCut cut={IMG022.buyCharText} scale={0.62} />
                <span className="powerup-cost-tag">
                  {save.sandboxMode ? '免費取得' : isCf ? `🥫 ${price}` : `${price.toLocaleString()} XP`}
                </span>
              </span>
            </button>
          </div>
        </div>
      );
    }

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
    const capHint = getNextLevelCapHint(save, unit, userRank);

    return (
      <div className="ponos-upgrade-bottom-panel">
        <div className="ponos-upgrade-detail-box">
          <div className="detail-head-row">
            <span className={`detail-rarity-badge rarity-${unit.rarity}`}>{unit.rarityLabel}</span>
            <h3>{form.name}</h3>
            <span className="detail-lv-pill">
              Lv.{lv}
              {plus > 0 ? `+${plus}` : ''} / {cap}
            </span>
            <div className="detail-form-tabs">
              {unit.forms.slice(0, 4).map((_, idx) => (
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

          <p className="detail-desc">
            {form.description || '貓咪軍團主力成員。提升等級可大幅強化體力與攻擊力！'}
          </p>

          <div className="detail-stats-row">
            <span>HP <b>{curStats.hp.toLocaleString()}</b></span>
            <span>ATK <b>{(curStats.attacks[0]?.damage ?? 0).toLocaleString()}</b></span>
            <span>射程 <b>{form.range ?? 140}</b></span>
            <span>費用 <b>{curStats.cost}元</b></span>
            {spentTalentLvs > 0 ? <span className="gold">本能 +{spentTalentLvs}</span> : null}
            {capHint ? <span className="hint">🔓 {capHint}</span> : null}
          </div>
        </div>

        <div className="ponos-upgrade-action-col">
          <div className="ponos-upgrade-action-row">
            {/* Official Oval 進化 Button (img022_tw) */}
            {(hasRecipe && !tfUnlocked) || (hasUfRecipe && tfUnlocked && !ufUnlocked) ? (
              <button
                type="button"
                className="ponos-evolve-oval-btn"
                onClick={() => {
                  if (hasRecipe && !tfUnlocked) setEvolveModalUnit(unit);
                  else setUltraModalUnit(unit);
                }}
                title={hasRecipe && !tfUnlocked ? '貓薄荷三階進化' : '四階終極進化'}
              >
                <SpriteCut cut={IMG022.evolveBtn} scale={0.72} />
                <span className="evolve-oval-text">
                  <SpriteCut cut={IMG022.evolveText} scale={0.62} />
                </span>
              </button>
            ) : null}

            <div className="ponos-upgrade-btn-stack">
              {/* Official Giant Gold 升級!! Button (img022_tw) */}
              <button
                type="button"
                className={`ponos-powerup-big-btn ${canBuy ? 'ready' : ''}`}
                disabled={!canBuy}
                onClick={() => {
                  const res = upgradeCatInSave(save, unit);
                  if (res.ok) updateSave(() => res.next);
                }}
              >
                <SpriteCut cut={IMG022.powerUpBtn} scale={0.92} />
                <span className="powerup-btn-overlay">
                  <SpriteCut cut={IMG022.powerUpText} scale={0.6} />
                  <span className="powerup-cost-tag">
                    {cost === null ? 'MAX' : save.sandboxMode ? '免費 +1' : `${cost.toLocaleString()} XP`}
                  </span>
                </span>
              </button>

              <div className="ponos-upgrade-extra-btns">
                {unitTalents.length > 0 ? (
                  <button
                    type="button"
                    className={`ponos-sub-action-btn talent ${tfUnlocked ? 'unlocked' : ''}`}
                    onClick={() => setTalentModalUnit(unit)}
                  >
                    本能 ({unitTalents.length})
                  </button>
                ) : null}

                {hasCatseye && lv >= 30 ? (
                  <button
                    type="button"
                    className="ponos-sub-action-btn catseye"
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
              </div>
            </div>
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="ponos-cream-page ponos-upgrade-page">
      <PonosTopBar
        titleCut={IMG008.titleUpgrade}
        subtitle={
          dockView === 'upgrade'
            ? `持有 ${save.unlockedAssetIds.length} 隻 · RANK ${userRank}`
            : dockView === 'storage'
              ? `貓咪儲藏庫 (${storageTotal})`
              : dockView === 'catfruit'
                ? '貓薄荷 & 貓眼石倉庫'
                : '存檔與進度管理'
        }
        save={save}
        showEnergy={false}
        rightExtra={
          <div className="ponos-np-inline" title="本能點數 NP">
            <SpriteCut cut={IMG022.npHeldLabel} scale={0.66} />
            <span>{save.np}</span>
          </div>
        }
      />

      {/* VIEW 1: 1:1 PONOS HORIZONTAL CARD CAROUSEL UPGRADE SCREEN */}
      {dockView === 'upgrade' ? (
        <div className="ponos-upgrade-main">
          {/* Official PONOS Rarity Sprite Banner Switcher (img023_tw) */}
          <div className="ponos-upgrade-rarity-header">
            <div className="rarity-switcher-center">
              <button
                type="button"
                className="rarity-arrow-btn"
                onClick={() => {
                  const idx = RARITY_FILTERS.findIndex((r) => r.id === filter);
                  setFilter(RARITY_FILTERS[(idx - 1 + RARITY_FILTERS.length) % RARITY_FILTERS.length].id);
                }}
              >
                <SpriteCut cut={IMG006_EXT.arrowLeft} scale={0.42} />
              </button>

              <div className="rarity-banner-display">
                {(() => {
                  const cur = RARITY_FILTERS.find((r) => r.id === filter) ?? RARITY_FILTERS[0];
                  return cur.bannerCut ? (
                    <SpriteCut cut={cur.bannerCut} scale={0.78} />
                  ) : (
                    <span className="rarity-banner-fallback">{cur.label}</span>
                  );
                })()}
              </div>

              <button
                type="button"
                className="rarity-arrow-btn flip"
                onClick={() => {
                  const idx = RARITY_FILTERS.findIndex((r) => r.id === filter);
                  setFilter(RARITY_FILTERS[(idx + 1) % RARITY_FILTERS.length].id);
                }}
              >
                <SpriteCut cut={IMG006_EXT.arrowLeft} scale={0.42} />
              </button>
            </div>

            <div className="rarity-quick-dots">
              {RARITY_FILTERS.map((rf) => (
                <button
                  key={rf.id}
                  type="button"
                  className={`rarity-mini-chip ${filter === rf.id ? 'active' : ''}`}
                  onClick={() => setFilter(rf.id)}
                >
                  {rf.label.replace('角色', '').replace('商店', '')}
                </button>
              ))}
            </div>
          </div>

          {/* Horizontal Scrollable Official img023_tw Black Cat & Teal Tech Cards */}
          <div className="ponos-upgrade-carousel">
            {carouselItems.map((item) => {
              const isSelected = selectedItem?.key === item.key;

              if (item.kind === 'tech') {
                const t = item.tech;
                const lv = save.tech[t.key] ?? 1;
                const plus = save.techPlus?.[t.key] ?? 0;
                const cost = getTechUpgradeCost(t.key, lv);

                return (
                  <button
                    key={item.key}
                    type="button"
                    className={`ponos-img23-card tech ${isSelected ? 'selected' : ''}`}
                    onClick={() => setSelectedKey(item.key)}
                  >
                    <SpriteCut cut={IMG023.techCardFrame} scale={0.82} />
                    <div className="img23-window tech-win">
                      <span className="tech-glyph-title">{t.label}</span>
                      <span className="tech-glyph-sub">{t.desc}</span>
                    </div>
                    <div className="img23-level-val">
                      {lv}
                      {plus > 0 ? `+${plus}` : ''}
                    </div>
                    <div className="img23-cost-val">
                      {cost === null ? 'MAX' : `${cost.toLocaleString()} XP`}
                    </div>
                  </button>
                );
              }

              const u = item.unit;
              const owned = !item.isShopOnly;
              const fi = owned ? Math.min(save.catForms[u.assetId] ?? 0, u.forms.length - 1) : 0;
              const form = u.forms[fi];
              const lv = save.catLevels[u.assetId] ?? 1;
              const plus = save.catPlusLevels[u.assetId] ?? 0;
              const effLv = getEffectiveCatLevel(save, u.assetId);
              const maxForm = owned ? getUnlockedMaxForm(effLv, u.forms.length, save.sandboxMode, u, save) : 0;
              const isCf = u.unlockType === 1;

              return (
                <div
                  key={item.key}
                  role="button"
                  tabIndex={0}
                  className={`ponos-img23-card cat ${isSelected ? 'selected' : ''} ${!owned ? 'shop-locked' : ''}`}
                  onClick={() => setSelectedKey(item.key)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') setSelectedKey(item.key);
                  }}
                >
                  <SpriteCut cut={IMG023.catCardFrame} scale={0.82} />

                  {/* White diagonal-cut unit art window */}
                  <div className="img23-window">
                    <span className={`img23-name-tag ${!owned ? 'new' : ''}`}>{form.name}</span>
                    {form.icon || u.icon ? (
                      <img src={(form.icon || u.icon)!} alt={form.name} draggable={false} />
                    ) : (
                      <span>#{u.id}</span>
                    )}
                    {!owned ? (
                      <span className="img23-new-stamp">
                        <SpriteCut cut={IMG023.newCharLabel} scale={0.5} />
                      </span>
                    ) : null}
                  </div>

                  {/* Round Yellow Form-Switch Button (img023_tw cut) */}
                  {owned && maxForm > 0 ? (
                    <button
                      type="button"
                      className="img23-form-btn"
                      title="切換進化形態"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedKey(item.key);
                        updateSave((prev) => ({
                          ...prev,
                          catForms: { ...prev.catForms, [u.assetId]: (fi + 1) % (maxForm + 1) },
                        }));
                      }}
                    >
                      <SpriteCut cut={IMG023.formSwitchBtn} scale={0.54} />
                    </button>
                  ) : null}

                  {/* Level Display positioned right under 等級 on img023_tw */}
                  <div className="img23-level-val">
                    {owned ? `${lv}${plus > 0 ? `+${plus}` : ''}` : 'NEW'}
                  </div>

                  {/* Production Cost (or Shop Price) positioned on 生產成本 line */}
                  <div className="img23-cost-val">
                    {owned
                      ? `${form.cost ?? 0}`
                      : isCf
                        ? `🥫${u.buyPrice ?? 0}`
                        : `${(u.buyPrice ?? 0).toLocaleString()} XP`}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Bottom Notched Dark-Slate Detail Box + Giant Gold 升級!! / 取得角色!! Button */}
          {renderSelectedDetail()}
        </div>
      ) : null}

      {/* VIEW 2: CAT STORAGE + NORMAL GACHA BLUE ORB EXCHANGE */}
      {dockView === 'storage' ? (
        <div className="ponos-upgrade-subview">
          <div className="ponos-cream-card blueorb">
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

          <div className="ponos-subview-head">
            <b>貓咪儲藏庫（共 {save.storage.length} 隻 · 可選「使用 (+1)」、「換 XP」或「換 NP」）</b>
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
            <div className="ponos-empty-cream">儲藏庫目前為空，前往「稀有轉蛋」或「貓咪轉蛋」抽卡後會進入這裡。</div>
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

      {/* VIEW 3: CATFRUIT & CATSEYE WAREHOUSE */}
      {dockView === 'catfruit' ? (
        <div className="ponos-upgrade-subview">
          <div className="ponos-subview-head">
            <b>貓薄荷與貓眼石倉庫（5 顆同色種子可合成 1 顆貓薄荷）</b>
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

      {/* VIEW 4: SAVE MANAGEMENT */}
      {dockView === 'save' ? (
        <div className="ponos-upgrade-subview">
          <div className="ponos-cream-card">
            <h3 style={{ margin: '0 0 8px' }}>進度摘要與存檔管理</h3>
            <div className="save-stats" style={{ marginBottom: 10 }}>
              通關 <b>{clearedCount}</b> 關 · 寶物 金{treas.goldCount} 銀{treas.silverCount} 銅{treas.bronzeCount}（
              {treas.pct}%）<br />
              🥫 貓罐頭 {save.catfood} · NP {save.np} · 🎫 銀券 {save.normalTickets} · 🎟 金券 {save.rareTickets} · 模式：
              <b>{save.sandboxMode ? '沙盒測試' : '原版零起步養成'}</b>
            </div>
            <div className="save-btn-row" style={{ marginBottom: 10 }}>
              <button
                type="button"
                onClick={() => updateSave((prev) => ({ ...prev, sandboxMode: !prev.sandboxMode }))}
              >
                {save.sandboxMode ? '切換為原版模式' : '切換為沙盒模式'}
              </button>
              <button type="button" onClick={() => void handleExport()}>
                匯出存檔 JSON
              </button>
              <button type="button" onClick={handleImport} disabled={!importText.trim()}>
                匯入存檔 JSON
              </button>
              <button
                type="button"
                className="danger"
                onClick={() => {
                  updateSave(() => createDefaultSave());
                  flash('🌱 已重置為「原版零起步開荒檔」（僅 Lv.1 貓咪）');
                }}
              >
                🌱 重置零起步檔
              </button>
              <button
                type="button"
                onClick={() => {
                  updateSave(() => createSandboxSave());
                  flash('🧪 已載入「沙盒滿配測試檔」');
                }}
              >
                🧪 載入沙盒滿配檔
              </button>
            </div>
            <textarea
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="貼上存檔 JSON 後點擊「匯入存檔 JSON」…"
              rows={7}
              style={{ width: '100%', padding: 8, borderRadius: 8, border: '2px solid #2b2118', fontFamily: 'monospace' }}
            />
          </div>
        </div>
      ) : null}

      {/* Bottom Wooden Bar with Official Bottom-Left Yellow Back Button + Sub-View Switches + Bottom-Right Catfood */}
      <PonosBottomBar save={save} onBack={onBack} backTitle="返回">
        <div className="ponos-bottom-quick-links">
          <button
            type="button"
            className={`ponos-wood-pill-btn ${dockView === 'upgrade' ? 'active' : ''}`}
            onClick={() => setDockView('upgrade')}
          >
            升級角色 / 科技
          </button>
          <button
            type="button"
            className={`ponos-wood-pill-btn ${dockView === 'storage' ? 'active' : ''}`}
            onClick={() => setDockView('storage')}
          >
            儲藏庫 / 藍球 ({storageTotal})
          </button>
          <button
            type="button"
            className={`ponos-wood-pill-btn ${dockView === 'catfruit' ? 'active' : ''}`}
            onClick={() => setDockView('catfruit')}
          >
            貓薄荷 / 貓眼石
          </button>
          <button
            type="button"
            className={`ponos-wood-pill-btn ${dockView === 'save' ? 'active' : ''}`}
            onClick={() => setDockView('save')}
          >
            存檔與模式
          </button>
        </div>
      </PonosBottomBar>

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

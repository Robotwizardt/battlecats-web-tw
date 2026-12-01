import { useEffect, useMemo, useState } from 'react';
import { computeCatStats } from '../engine/battle';
import { getEoc1ClearedCount, getFeatureUnlocks, getNextLevelCapHint } from '../game/progression';
import {
  MAX_CATSEYE_CAP,
  MAX_DARK_CATSEYE_CAP,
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
  getTechLevelCap,
  getTechUpgradeCost,
  getTreasureSummary,
  getUnlockedMaxForm,
  hasTrueFormUnlocked,
  hasUltraFormUnlocked,
  normalizeSave,
  resolveStorageItemInSave,
  synthesizeCatfruitInSave,
  upgradeCatBulkInSave,
  upgradeCatInSave,
  upgradeTalentInSave,
  upgradeTechInSave,
  useBlueOrbInSave,
  useCatseyeInSave,
  type SaveData,
} from '../game/saveStore';
import { getCatOrbSlots } from '../game/talentOrbs';
import { applyTalentsToUnit } from '../game/talents';
import type { GameItemDef, TalentDef, TalentOrbsData, Unit } from '../game/types';
import { useJson } from '../game/useJson';
import { TalentOrbModal } from './TalentOrbModal';
import { PonosBottomBar, PonosTopBar } from './ponos/PonosChrome';
import { SpriteCut } from './ponos/SpriteCut';
import { SpriteNumber } from './ponos/SpriteNumber';
import { UnitIcon } from './ponos/UnitIcon';
import { ItemIcon } from './ponos/ItemIcon';
import { IMG006, IMG008, IMG010, IMG022, IMG023, type CutRect } from './ponos/cuts';

interface Props {
  save: SaveData;
  updateSave: (updater: (prev: SaveData) => SaveData) => void;
  onBack: () => void;
  onOpenCatfruitStages: () => void;
  initialSubTab?: 'cats' | 'shop' | 'catfruit' | 'storage' | 'tech';
  isAdmin?: boolean;
}

type DockView = 'upgrade' | 'storage' | 'catfruit' | 'save';
type FilterMode = 'all' | 'shop' | 'tech' | 'normal' | 'special' | 'rare' | 'super_rare' | 'uber_rare' | 'legend_rare';

type CarouselItem =
  | { kind: 'cat'; key: string; unit: Unit; isShopOnly: boolean }
  | { kind: 'tech'; key: string; tech: (typeof TECH_META)[number] };

const FORM_LABELS = ['一階', '二階', '三階', '四階'];

const RARITY_FILTERS: { id: FilterMode; label: string; bannerCut?: CutRect }[] = [
  { id: 'all', label: '全角色', bannerCut: IMG023.rarityAll },
  { id: 'normal', label: '基本貓' },
  { id: 'special', label: 'EX角色', bannerCut: IMG023.rarityEx },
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
export function UpgradeView({ save, updateSave, onBack, onOpenCatfruitStages, initialSubTab = 'cats', isAdmin = false }: Props) {
  const unitsReq = useJson<Unit[]>('/data/units.json');
  const itemsReq = useJson<GameItemDef[]>('/data/items.json');
  const talentsReq = useJson<Record<string, TalentDef[]>>('/data/talents.json');
  const orbsReq = useJson<TalentOrbsData>('/data/talent_orbs.json');

  const [dockView, setDockView] = useState<DockView>(() =>
    initialSubTab === 'storage' ? 'storage' : initialSubTab === 'catfruit' ? 'catfruit' : 'upgrade',
  );
  const [filter, setFilter] = useState<FilterMode>(() =>
    initialSubTab === 'shop' ? 'shop' : initialSubTab === 'tech' ? 'tech' : 'all',
  );
  const [selectedKey, setSelectedKey] = useState<string>('cat-0');
  const [filterMenuOpen, setFilterMenuOpen] = useState(false);
  const [evolveModalUnit, setEvolveModalUnit] = useState<Unit | null>(null);
  const [ultraModalUnit, setUltraModalUnit] = useState<Unit | null>(null);
  const [talentModalUnit, setTalentModalUnit] = useState<Unit | null>(null);
  const [orbModalUnit, setOrbModalUnit] = useState<Unit | null>(null);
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

  const selectedIndex = useMemo(() => {
    const idx = carouselItems.findIndex((it) => it.key === selectedKey);
    return idx >= 0 ? idx : 0;
  }, [carouselItems, selectedKey]);

  const selectedItem = carouselItems[selectedIndex] ?? null;

  const stepCarousel = (delta: number) => {
    if (carouselItems.length === 0) return;
    const nextIdx = Math.max(0, Math.min(carouselItems.length - 1, selectedIndex + delta));
    setSelectedKey(carouselItems[nextIdx].key);
  };

  const treas = useMemo(() => getTreasureSummary(save), [save]);
  const userRank = useMemo(() => computeUserRank(save), [save]);
  const eoc1Cleared = useMemo(() => getEoc1ClearedCount(save), [save]);
  const clearedCount = Object.keys(save.clearedStages).length;
  const storageTotal = save.storage.length + save.blueOrbStorage.length;
  const unlocks = getFeatureUnlocks(save);

  const handleExport = async () => {
    const json = JSON.stringify(save, null, 2);
    try {
      await navigator.clipboard.writeText(json);
      flash('已複製存檔 JSON 到剪貼簿');
    } catch {
      if (isAdmin) {
        setImportText(json);
        flash('已輸出存檔 JSON 至下方文本框');
        return;
      }
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `battlecats-save-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      flash('已下載存檔 JSON 備份');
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

  const handleResetSave = () => {
    if (!window.confirm('確定要重置為原版零起步存檔嗎？此操作將清除目前進度。')) return;
    updateSave(() => createDefaultSave());
    flash('已重置為「原版零起步開荒檔」（僅 Lv.1 貓咪）');
  };

  if (!unitsReq.data || !itemsReq.data || !talentsReq.data) {
    return <div className="bc-screen-center loading">載入強化、貓薄荷與本能資料中…</div>;
  }
  const itemsData = itemsReq.data;
  const talentsData = talentsReq.data;

  // Render 1:1 Android 13 diagonal-notched bottom shelf (black+brown for Cats, teal+dark-teal for Tech!)
  const renderSelectedDetail = () => {
    if (!selectedItem) {
      return (
        <div className="ponos-upg-shelf cat-theme">
          <div className="ponos-upg-desc-box">
            <p className="upg-desc-main">此分類尚未持有角色，請透過關卡或轉蛋取得！</p>
          </div>
        </div>
      );
    }

    if (selectedItem.kind === 'tech') {
      const t = selectedItem.tech;
      const lv = save.tech[t.key] ?? 1;
      const plus = t.maxPlus > 0 ? (save.techPlus?.[t.key] ?? 0) : 0;
      const cap = getTechLevelCap(save, t.key);
      const cost = getTechUpgradeCost(t.key, lv, cap);
      const canBuy = cost !== null && (save.sandboxMode || save.xp >= cost);
      const techCapHint =
        !save.sandboxMode && t.maxLv > 10 && cap < t.maxLv ? '通關世界篇第1章月球開放 Lv.20' : null;

      return (
        <div className="ponos-upg-shelf tech-theme">
          <div className="ponos-upg-notch-bar">
            <div className="ponos-upg-notch-left">
              <button
                type="button"
                className={`ponos-real-powerup-btn ${canBuy ? 'ready' : 'dim'}`}
                disabled={!canBuy}
                onClick={() => {
                  const res = upgradeTechInSave(save, t.key);
                  if (res.ok) {
                    updateSave(() => res.next);
                    flash(`${t.label} 強化至 Lv.${lv + 1}！`);
                  }
                }}
              >
                <SpriteCut cut={IMG022.powerUpBtn} scale={1.06} />
                <span className="real-powerup-lbl">
                  <SpriteCut cut={IMG022.powerUpText} scale={0.76} />
                </span>
              </button>
            </div>
            <div className="ponos-upg-notch-right-meta">
              <span>
                Lv.{lv}
                {plus > 0 ? `+${plus}` : ''} / {cap}
              </span>
              {t.maxPlus > 0 ? <span>藍球 +{plus}/{t.maxPlus}</span> : <span>上限 Lv.{t.maxLv}（無藍球）</span>}
              {techCapHint ? <span className="cap-hint">上限提示：{techCapHint}</span> : null}
            </div>
          </div>

          <div className="ponos-upg-desc-box tech-theme">
            <p className="upg-desc-main">{t.desc}</p>
            <div className="upg-desc-sub">
              持有藍球：{save.blueOrbStorage.length} 顆（可於下方「儲藏庫」強化或 5 換 1 金券）
            </div>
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
        <div className="ponos-upg-shelf cat-theme">
          <div className="ponos-upg-notch-bar">
            <div className="ponos-upg-notch-left">
              <button
                type="button"
                className={`ponos-real-powerup-btn ${canBuy ? 'ready' : 'dim'}`}
                disabled={!canBuy}
                onClick={() => {
                  const res = buyCatFromShopInSave(save, unit);
                  if (res.ok) {
                    updateSave(() => res.next);
                    flash(`成功取得「${unit.name}」！已加入隊伍可編組清單`);
                  } else {
                    flash(res.error ?? '無法購買');
                  }
                }}
              >
                <SpriteCut cut={IMG022.powerUpBtn} scale={1.06} />
                <span className="real-powerup-lbl">
                  <SpriteCut cut={IMG022.buyCharText} scale={0.74} />
                </span>
              </button>
            </div>
            <div className="ponos-upg-notch-right-meta">
              <span>
                {stageOk
                  ? `已達成：世界1 第${reqStage}關`
                  : `未解鎖：需通關世界1 第${reqStage}關（目前 ${eoc1Cleared}/48）`}
              </span>
            </div>
          </div>

          <div className="ponos-upg-desc-box cat-theme">
            <p className="upg-desc-main">
              {form0?.description || '通過指定世界篇關卡即可直接取得加入貓咪軍團！'}
            </p>
            <div className="upg-desc-sub">
              {isCf ? (
                <span className="upg-price-row">
                  EX 特別貓商店 · 價格
                  <SpriteCut cut={IMG006.catfoodCan} scale={0.55} />
                  {price} 貓罐頭
                </span>
              ) : (
                `基本角色解鎖 · 需要 ${price.toLocaleString()} XP`
              )}
            </div>
          </div>
        </div>
      );
    }

    const lv = save.catLevels[unit.assetId] ?? 1;
    const cap = getCatLevelCap(save, unit);
    const effLv = getEffectiveCatLevel(save, unit.assetId);
    const fi = Math.min(save.catForms[unit.assetId] ?? 0, unit.forms.length - 1);
    const form = unit.forms[fi];
    const maxForm = getUnlockedMaxForm(effLv, unit.forms.length, save.sandboxMode, unit, save);
    const cost = getCatUpgradeCost(unit, lv, cap);
    const unitTalents = talentsData[String(unit.assetId)] ?? [];
    const enhancedUnit = applyTalentsToUnit(unit, fi, unitTalents, save.catTalents[unit.assetId]);
    const enhancedForm = enhancedUnit.forms[fi] ?? form;
    const curStats = computeCatStats(enhancedUnit, enhancedForm, effLv, 1.0, 1.0);
    const totalAtk = curStats.attacks.reduce((sum, a) => sum + a.damage, 0);
    const canBuy = cost !== null && (save.sandboxMode || save.xp >= cost);
    const tfUnlocked = hasTrueFormUnlocked(save, unit);
    const ufUnlocked = hasUltraFormUnlocked(save, unit);
    const hasRecipe = Boolean(unit.trueFormEvolve && unit.forms.length >= 3);
    const hasUfRecipe = Boolean(unit.ultraFormEvolve && unit.forms.length >= 4);
    const hasCatseye = Boolean(RARITY_CATSEYE_ID[unit.rarity]);
    const orbSlots = getCatOrbSlots(unit.assetId, orbsReq.data);
    const equippedOrbs = (save.catEquippedOrbs?.[unit.assetId] ?? []).filter((id) => typeof id === 'number' && id >= 0);
    const spentTalentLvs = Object.values(save.catTalents[unit.assetId] ?? {}).reduce((a, b) => a + b, 0);
    const capHint = getNextLevelCapHint(save, unit, userRank);

    return (
      <div className="ponos-upg-shelf cat-theme">
        <div className="ponos-upg-notch-bar">
          <div className="ponos-upg-notch-left">
            <button
              type="button"
              className={`ponos-real-powerup-btn ${canBuy ? 'ready' : 'dim'}`}
              disabled={!canBuy}
              onClick={() => {
                const res = upgradeCatInSave(save, unit);
                if (res.ok) updateSave(() => res.next);
              }}
            >
              <SpriteCut cut={IMG022.powerUpBtn} scale={1.06} />
              <span className="real-powerup-lbl">
                <SpriteCut cut={IMG022.powerUpText} scale={0.76} />
              </span>
            </button>

            {canBuy && lv + 1 < cap ? (
              <button
                type="button"
                className="ponos-upg-mini-pill bulk10"
                title="最多連續升級 10 級（依持有 XP 與等級上限自動停止）"
                onClick={() => {
                  const res = upgradeCatBulkInSave(save, unit, 10);
                  if (res.ok) {
                    updateSave(() => res.next);
                    flash(`${form.name} 連續升級 +${res.levelsGained}（花費 ${res.xpSpent.toLocaleString()} XP）`);
                  }
                }}
              >
                +{Math.min(10, cap - lv)}
              </button>
            ) : null}

            {(hasRecipe && !tfUnlocked) || (hasUfRecipe && tfUnlocked && !ufUnlocked) ? (
              <button
                type="button"
                className="ponos-upg-mini-pill evolve"
                onClick={() => {
                  if (hasRecipe && !tfUnlocked) setEvolveModalUnit(unit);
                  else setUltraModalUnit(unit);
                }}
              >
                進化
              </button>
            ) : null}

            {!unlocks.talents && (unitTalents.length > 0 || orbSlots > 0) ? (
              <span
                className="ponos-upg-mini-pill talent locked"
                title="通關未來篇第3章月球後解鎖本能與本能玉"
                style={{ opacity: 0.65, cursor: 'not-allowed', filter: 'grayscale(0.45)' }}
              >
                本能（未來3月球解鎖）
              </span>
            ) : null}

            {unlocks.talents && unitTalents.length > 0 && (tfUnlocked || save.sandboxMode) ? (
              <button
                type="button"
                className="ponos-upg-mini-pill talent"
                onClick={() => setTalentModalUnit(unit)}
              >
                本能{spentTalentLvs > 0 ? ` +${spentTalentLvs}` : ''}
              </button>
            ) : null}

            {unlocks.talents && orbSlots > 0 ? (
              <button
                type="button"
                className="ponos-upg-mini-pill orb"
                onClick={() => setOrbModalUnit(unit)}
                title={
                  tfUnlocked || save.sandboxMode
                    ? '裝著 / 合成本能玉'
                    : '需先完成三階進化才能裝著本能玉（或開啟沙盒模式）'
                }
                style={{ background: 'linear-gradient(180deg, #5eead4 0%, #0f766e 100%)' }}
              >
                本能玉 {equippedOrbs.length}/{orbSlots}
              </button>
            ) : null}

            {hasCatseye && lv >= 30 && cap < (unit.rarity === 'uber_rare' ? MAX_DARK_CATSEYE_CAP : MAX_CATSEYE_CAP) ? (
              <button
                type="button"
                className="ponos-upg-mini-pill catseye"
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
                貓眼石 +1
              </button>
            ) : null}
          </div>

          <div className="ponos-upg-notch-right-meta">
            {maxForm > 0 ? (
              <div className="upg-form-pills">
                {unit.forms.slice(0, maxForm + 1).map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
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
            ) : null}
            <span>HP {curStats.hp.toLocaleString()}</span>
            <span
              title={
                curStats.attacks.length > 1
                  ? `多段攻擊：${curStats.attacks.map((a) => a.damage.toLocaleString()).join(' + ')}`
                  : undefined
              }
            >
              ATK {totalAtk.toLocaleString()}
              {curStats.attacks.length > 1 ? ` (${curStats.attacks.length}段)` : ''}
            </span>
            <span>射程 {enhancedForm.range ?? 140}</span>
            <span>成本 {curStats.cost}元</span>
            {capHint ? <span className="cap-hint">上限提示：{capHint}</span> : null}
          </div>
        </div>

        <div className="ponos-upg-desc-box cat-theme">
          <p className="upg-desc-main">
            {form.description || '可以低成本生產的基本角色'}
          </p>
        </div>
      </div>
    );
  };

  const isTechCentered = selectedItem?.kind === 'tech';
  const curFilterObj = RARITY_FILTERS.find((r) => r.id === filter) ?? RARITY_FILTERS[0];
  const leftPillLabel = isTechCentered ? '貓咪砲' : filter === 'all' ? '角色' : curFilterObj.label;

  // Pagination dots (12-dot window matching Android 13 21_upgrade.png!)
  const dotWindow = (() => {
    const maxDots = 12;
    const total = carouselItems.length;
    if (total <= maxDots) return { start: 0, count: total };
    const start = Math.max(0, Math.min(total - maxDots, selectedIndex - Math.floor(maxDots / 2)));
    return { start, count: maxDots };
  })();

  return (
    <div className="ponos-cream-page ponos-upgrade-page real-1to1">
      <PonosTopBar
        titleCut={IMG008.titleUpgrade}
        save={save}
        showEnergy={false}
        rightExtra={
          dockView === 'catfruit' ? (
            <div className="ponos-np-inline" title="本能點數 NP">
              <SpriteCut cut={IMG022.npHeldLabel} scale={0.66} />
              <span>{save.np}</span>
            </div>
          ) : undefined
        }
      />

      {/* VIEW 1: 1:1 ANDROID 13 UPGRADE SCREEN (21_upgrade.png & 36_upgrade_tank.png!) */}
      {dockView === 'upgrade' ? (
        <div className="ponos-upgrade-main real-1to1">
          {/* Top Stage: Pagination Dots + Left Black/Teal Rounded-Right Category Pill + Centered Big Card Carousel */}
          <div className="ponos-upg-upper-stage">
            <div className="ponos-upg-dots" aria-hidden="true">
              {Array.from({ length: dotWindow.count }, (_, i) => {
                const idx = dotWindow.start + i;
                return (
                  <button
                    key={idx}
                    type="button"
                    className={`upg-dot ${idx === selectedIndex ? 'active' : ''}`}
                    onClick={() => carouselItems[idx] && setSelectedKey(carouselItems[idx].key)}
                  />
                );
              })}
            </div>

            <button
              type="button"
              className={`ponos-upg-left-pill ${isTechCentered ? 'tech' : 'cat'}`}
              onClick={() => setFilterMenuOpen((o) => !o)}
              title="點擊展開分類清單（全角色 / 基本 / EX / 稀有 / 激稀有 / 超激 / 傳說 / 商店 / 貓咪城科技）"
            >
              <span>{leftPillLabel}</span>
              <span className="upg-pill-caret" aria-hidden="true">{filterMenuOpen ? '▴' : '▾'}</span>
            </button>

            {filterMenuOpen ? (
              <div className="ponos-upg-filter-menu" role="menu">
                {RARITY_FILTERS.map((rf) => (
                  <button
                    key={rf.id}
                    type="button"
                    role="menuitem"
                    className={filter === rf.id ? 'active' : ''}
                    onClick={() => {
                      setFilter(rf.id);
                      setFilterMenuOpen(false);
                    }}
                  >
                    {rf.label}
                  </button>
                ))}
              </div>
            ) : null}

            <div className="ponos-upg-quick-filters">
              <button
                type="button"
                className={filter === 'all' ? 'active' : ''}
                onClick={() => {
                  setFilter('all');
                  setFilterMenuOpen(false);
                }}
              >
                全角色
              </button>
              <button
                type="button"
                className={filter === 'shop' ? 'active' : ''}
                onClick={() => {
                  setFilter('shop');
                  setFilterMenuOpen(false);
                }}
              >
                商店
              </button>
              <button
                type="button"
                className={`tech-shortcut ${filter === 'tech' ? 'active' : ''}`}
                onClick={() => {
                  setFilter('tech');
                  setFilterMenuOpen(false);
                }}
              >
                貓咪城科技
              </button>
            </div>

            <div className="ponos-upg-carousel-viewport">
              {selectedIndex > 0 ? (
                <button
                  type="button"
                  className="ponos-upg-blue-arrow left"
                  onClick={() => stepCarousel(-1)}
                  title="上一個"
                >
                  ‹
                </button>
              ) : null}

              <div className="ponos-upg-carousel-track">
                {[-2, -1, 0, 1, 2].map((offset) => {
                  const idx = selectedIndex + offset;
                  const item = carouselItems[idx];
                  if (!item) {
                    return <div key={`empty-${offset}`} className={`ponos-real-upg-slot offset-${offset}`} />;
                  }
                  const isCenter = offset === 0;
                  const cardScale = isCenter ? 1.08 : 0.8;

                  if (item.kind === 'tech') {
                    const t = item.tech;
                    const lv = save.tech[t.key] ?? 1;
                    const plus = t.maxPlus > 0 ? (save.techPlus?.[t.key] ?? 0) : 0;
                    const cap = getTechLevelCap(save, t.key);
                    const cost = getTechUpgradeCost(t.key, lv, cap);

                    return (
                      <button
                        key={item.key}
                        type="button"
                        className={`ponos-native23-wrap ${isCenter ? 'center' : 'side'} offset-${offset}`}
                        onClick={() => setSelectedKey(item.key)}
                      >
                        <div
                          className="ponos-native23-inner tech"
                          style={{ transform: `scale(${cardScale})` }}
                        >
                          <SpriteCut cut={IMG023.techCardFrame} scale={1} />
                          <div className="n23-title">{t.label}</div>
                          <div className="n23-tech-art">
                            <span className="n23-tech-badge">{t.label.replace('貓咪砲', '').replace('工作狂貓的', '')}</span>
                          </div>
                          <div className={`n23-lv-num ${plus > 0 ? 'has-plus' : ''}`}>
                            {lv}
                            {plus > 0 ? `+${plus}` : ''}
                          </div>
                          <div className="n23-cost-bar tech">
                            <span className="need-zh">需要</span>
                            <SpriteCut cut={IMG006.xpIcon} scale={0.76} />
                            <span className="need-val">
                              {cost === null ? (
                                <SpriteCut cut={IMG023.maxLevel} scale={0.86} />
                              ) : (
                                <SpriteNumber value={String(cost)} font="moneyBig" scale={0.86} gap={-2} />
                              )}
                            </span>
                          </div>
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
                  const cap = getCatLevelCap(save, u);
                  const cost = owned ? getCatUpgradeCost(u, lv, cap) : (u.buyPrice ?? 0);
                  const isEquipped = save.lineup.includes(u.assetId);
                  const isCf = u.unlockType === 1;
                  const udiLetter = ['f', 'c', 's', 'u'][fi] ?? 'f';
                  const udiUrl = `/assets/units/udi${String(u.assetId).padStart(3, '0')}_${udiLetter}.png`;
                  const fallbackIcon = form.icon || u.icon || '';
                  const useUdi = form.hasUdi !== false;

                  return (
                    <button
                      key={item.key}
                      type="button"
                      className={`ponos-native23-wrap ${isCenter ? 'center' : 'side'} offset-${offset}`}
                      onClick={() => setSelectedKey(item.key)}
                    >
                      <div
                        className="ponos-native23-inner cat"
                        style={{ transform: `scale(${cardScale})` }}
                      >
                        {/* Exact 328x263 img023_tw frame: white window is (12,46)-(311,157) with exact PONOS diagonal notch! */}
                        <SpriteCut cut={IMG023.catCardFrame} scale={1} />
                        <div className="n23-title">{form.name}</div>

                        {/* Dark gray window backing for unowned silhouette cats matching 21_upgrade.png */}
                        {!owned ? <div className="n23-unowned-window-bg" /> : null}

                        {/* Official 512x128 udiXXX portrait locked at exact PONOS coordinates (x=0, y=45) -> 1:1 diagonal lock! */}
                        {useUdi ? (
                          <img
                            src={udiUrl}
                            alt={form.name}
                            draggable={false}
                            className={`n23-udi-img ${!owned ? 'silhouette' : ''}`}
                            onError={(e) => {
                              const el = e.currentTarget;
                              if (fallbackIcon && !el.dataset.fb) {
                                el.dataset.fb = '1';
                                el.classList.add('fallback-uni');
                                el.src = fallbackIcon;
                              }
                            }}
                          />
                        ) : (
                          <UnitIcon
                            src={fallbackIcon}
                            alt={form.name}
                            width={116}
                            height={90}
                            className={`n23-udi-fallback-unit ${!owned ? 'silhouette' : ''}`}
                          />
                        )}

                        {/* Official 64x64 img028_tw red 出陣 seal */}
                        {owned && isEquipped ? (
                          <img src="/assets/ui/img028_tw.png" alt="出陣" className="n23-equipped-seal" draggable={false} />
                        ) : null}

                        {!owned ? (
                          <span className="n23-new-stamp">
                            <SpriteCut cut={IMG023.newCharLabel} scale={0.58} />
                          </span>
                        ) : (
                          <div className={`n23-lv-num ${plus > 0 ? 'has-plus' : ''}`}>
                            {lv}
                            {plus > 0 ? `+${plus}` : ''}
                          </div>
                        )}

                        {/* Official bottom XP cost row masking img023's 生產成本 slot cleanly */}
                        <div className="n23-cost-bar cat">
                          <span className="need-zh">需要</span>
                          {!owned && isCf ? (
                            <SpriteCut cut={IMG006.catfoodCan} scale={0.64} />
                          ) : (
                            <SpriteCut cut={IMG006.xpIcon} scale={0.76} />
                          )}
                          <span className="need-val">
                            {cost === null ? (
                              <SpriteCut cut={IMG023.maxLevel} scale={0.86} />
                            ) : (
                              <SpriteNumber value={String(cost)} font="moneyBig" scale={0.86} gap={-2} />
                            )}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              {selectedIndex < carouselItems.length - 1 ? (
                <button
                  type="button"
                  className="ponos-upg-blue-arrow right"
                  onClick={() => stepCarousel(1)}
                  title="下一個"
                >
                  ›
                </button>
              ) : null}
            </div>
          </div>

          {/* Lower Diagonal-Notched Black/Teal Shelf + Giant 升級!! Button + Wide Brown/Teal Description Box */}
          {renderSelectedDetail()}
        </div>
      ) : null}

      {/* VIEW 2: CAT STORAGE + NORMAL GACHA BLUE ORB EXCHANGE */}
      {dockView === 'storage' ? (
        <div className="ponos-upgrade-subview">
          {/* PONOS Storage Header Card: img010_tw 儲藏庫 icon + text, live counts, NP badge, clean batch actions */}
          <div className="ponos-storage-hero">
            <div className="psh-brand">
              <SpriteCut cut={IMG010.storageIcon} scale={0.92} />
              <div className="psh-brand-text">
                <SpriteCut cut={IMG010.storageText} scale={0.9} />
                <small>貓咪儲藏庫・藍球倉庫</small>
              </div>
            </div>
            <div className="psh-stats">
              <span className="psh-count">
                儲藏庫 {save.storage.length} 隻 · 藍球 {save.blueOrbStorage.length} 顆
              </span>
              <span className="psh-np" title="本能點數 NP">
                <SpriteCut cut={IMG022.npHeldLabel} scale={0.62} />
                <b>{save.np}</b>
              </span>
            </div>
            <div className="psh-actions">
              <button
                type="button"
                className="primary"
                disabled={save.storage.length === 0}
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
                disabled={!unlocks.talents || save.storage.length === 0}
                title={!unlocks.talents ? '通關未來篇第3章月球後解鎖 NP 系統' : undefined}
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
          </div>

          <div className="ponos-cream-card blueorb">
            <div className="blueorb-head">
              <div>
                <b>普通轉蛋藍球倉庫（持有 {save.blueOrbStorage.length} 顆）</b>
                <p>藍球可強化對應基礎科技至 +10，或集滿 5 顆兌換 1 張稀有轉蛋券（金券）！</p>
              </div>
              <button
                type="button"
                className="bc-gold-btn primary blueorb-exchange-btn"
                disabled={!save.sandboxMode && save.blueOrbStorage.length < 5}
                onClick={() => {
                  const res = exchangeBlueOrbsForRareTicketInSave(save);
                  if (res.ok) {
                    updateSave(() => res.next);
                    flash('成功以 5 顆藍球兌換 1 張稀有轉蛋券！');
                  } else {
                    flash(res.error ?? '藍球不足');
                  }
                }}
              >
                <span className="exchange-lbl">5 藍球 → 1 稀有轉蛋券</span>
                <span className="exchange-count">{save.blueOrbStorage.length}/5</span>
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
                          flash(`${meta?.label ?? key} 強化至 +${plus + 1}！`);
                        } else {
                          flash(res.error ?? '已滿 +10');
                        }
                      }}
                    >
                      {meta?.label ?? key} ({plus >= MAX_TECH_PLUS ? '已滿+10' : `+${plus}→+${plus + 1}`})
                    </button>
                  );
                })}
              </div>
            ) : null}
          </div>

          <div className="ponos-subview-head">
            <b>貓咪儲藏庫（共 {save.storage.length} 隻 · 可選「使用 (+1)」、「換 XP」或「換 NP」）</b>
            <span className="storage-head-note">使用可對已持有貓咪 +1，或解鎖新貓咪</span>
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
                  <div key={`${aid}-${idx}`} className={`bc-storage-card ponos-real rarity-${rarity}`}>
                    <div className="bc-storage-top">
                      <div className="storage-art">
                        <UnitIcon
                          src={u?.icon}
                          alt={u?.name ?? ''}
                          width={78}
                          height={60}
                          className="storage-unit-icon"
                          fallback={<span>#{aid + 1}</span>}
                        />
                      </div>
                      <div className="bc-storage-meta">
                        <b>{u?.name ?? `貓咪 #${aid + 1}`}</b>
                        <span className="bc-storage-rarity">{u?.rarityLabel ?? rarity}</span>
                        <div className="bc-storage-sub">
                          <span className={owned ? 'storage-status-plus' : 'storage-status-new'}>
                            {owned ? '已持有 +1' : 'NEW!'}
                          </span>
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
                        disabled={!unlocks.talents}
                        title={!unlocks.talents ? '通關未來篇第3章月球後解鎖 NP 系統' : undefined}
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
                    <ItemIcon src={item.icon} alt={item.name} size={42} />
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
              <SpriteCut cut={IMG006.catfoodCan} scale={0.5} />
              貓罐頭 {save.catfood} ·
              <SpriteCut cut={IMG022.npHeldLabel} scale={0.5} />
              {save.np} · 銀券 {save.normalTickets} · 金券 {save.rareTickets} · 白金券 {save.platinumTickets ?? 0} · 模式：
              <b>{save.sandboxMode ? '沙盒テスト' : '原版零起步養成'}</b>
            </div>

            {isAdmin ? (
              <>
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
                    onClick={() => {
                      updateSave(() => createSandboxSave());
                      flash('已載入「沙盒滿配測試檔」');
                    }}
                  >
                    載入沙盒滿配檔
                  </button>
                  <button type="button" className="danger" onClick={handleResetSave}>
                    重置零起步檔
                  </button>
                </div>
                <textarea
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  placeholder="貼上存檔 JSON 後點擊「匯入存檔 JSON」…"
                  rows={7}
                  style={{ width: '100%', padding: 8, borderRadius: 8, border: '2px solid #2b2118', fontFamily: 'monospace' }}
                />
              </>
            ) : (
              <>
                <div className="save-btn-row" style={{ marginBottom: 10 }}>
                  <button type="button" onClick={() => void handleExport()}>
                    匯出存檔 JSON（備份）
                  </button>
                  <button type="button" className="danger" onClick={handleResetSave}>
                    重置零起步檔
                  </button>
                </div>
                <div style={{ fontSize: 13, color: '#6b5744', lineHeight: 1.5 }}>
                  沙盒模式與存檔匯入僅限管理員帳號使用
                </div>
              </>
            )}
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
              <span className="evo-arrow">→</span>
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
                    <ItemIcon src={it?.icon} alt={it?.name ?? ''} size={42} fallback={<span>#{m.itemId}</span>} />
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
              <div className="evo-form-box">
                {ultraModalUnit.forms[2]?.icon ? <img src={ultraModalUnit.forms[2].icon} alt="" /> : null}
                <span>{ultraModalUnit.forms[2]?.name}</span>
              </div>
              <span className="evo-arrow">→</span>
              <div className="evo-form-box target">
                {ultraModalUnit.forms[3]?.icon ? <img src={ultraModalUnit.forms[3].icon} alt="" /> : null}
                <span>{ultraModalUnit.forms[3]?.name}</span>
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
                  <div key={m.itemId} className={`evo-mat-slot ${ok ? 'ok' : 'lack'}`}>
                    <ItemIcon src={it?.icon} alt={it?.name ?? ''} size={42} fallback={<span>#{m.itemId}</span>} />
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
      {unlocks.talents && talentModalUnit ? (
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

      {/* MODAL: TALENT ORBS (本能玉装著 / 合成 / 換 NP) */}
      {unlocks.talents && orbModalUnit && orbsReq.data ? (
        <TalentOrbModal
          unit={orbModalUnit}
          save={save}
          orbsData={orbsReq.data}
          updateSave={updateSave}
          onClose={() => setOrbModalUnit(null)}
        />
      ) : null}

      {notice ? <div className="toast">{notice}</div> : null}
    </div>
  );
}

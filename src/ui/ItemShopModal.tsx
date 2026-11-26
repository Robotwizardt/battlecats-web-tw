import { useMemo, useState } from 'react';
import { buyShopItemInSave, type SaveData } from '../game/saveStore';
import type { ShopItemDef } from '../game/types';
import { useJson } from '../game/useJson';
import { ItemIcon } from './ponos/ItemIcon';
import { PonosBottomBar, PonosTopBar } from './ponos/PonosChrome';
import { SpriteCut } from './ponos/SpriteCut';
import { IMG006, IMG008 } from './ponos/cuts';

export type ShopCategoryFilter = 'all' | 'battle' | 'xp' | 'catamin';

export interface ItemShopProps {
  save: SaveData;
  updateSave: (updater: (prev: SaveData) => SaveData) => void;
  onBack: () => void;
}

const SHOP_TABS: { id: ShopCategoryFilter; label: string }[] = [
  { id: 'all', label: '全部' },
  { id: 'battle', label: '戰鬥道具' },
  { id: 'xp', label: '經驗值 XP' },
  { id: 'catamin', label: '喵力達' },
];

const CATEGORY_TAGS: Record<ShopItemDef['category'], string> = {
  battle: '戰鬥道具',
  xp: '經驗值',
  catamin: '喵力達',
};

/**
 * 1:1 PONOS 道具商店 (img008_tw `titleItemShop` / img006_tw catfood can)
 * Official 14-item catalogue from `public/data/item_shop.json`:
 * - 戰鬥道具 ×6 (battle), 經驗值 ×5 (xp, boosted by 學習力 tech), 喵力達 ×3 (catamin)
 * - Every price is paid with 貓罐頭 (Cat Food); sandbox mode is free of charge.
 */
export function ItemShopModal({ save, updateSave, onBack }: ItemShopProps) {
  const shopReq = useJson<ShopItemDef[]>('/data/item_shop.json');
  const [category, setCategory] = useState<ShopCategoryFilter>('all');
  const [toast, setToast] = useState<string | null>(null);

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2400);
  };

  const studyLevels = (save.tech.study ?? 1) + (save.techPlus?.study ?? 0);
  const studyBonusPct = Math.round(studyLevels * 5);

  const allItems = shopReq.data ?? [];
  const visibleItems = useMemo(
    () => (category === 'all' ? allItems : allItems.filter((it) => it.category === category)),
    [allItems, category],
  );

  const buy = (item: ShopItemDef) => {
    const res = buyShopItemInSave(save, item);
    if (!res.ok) {
      flash(res.error ?? '購買失敗');
      return;
    }
    updateSave(() => res.next);
    flash(res.gainedLabel ? `購買成功：${res.gainedLabel}` : `購買成功：${item.name}`);
  };

  if (!shopReq.data) {
    return <div className="bc-screen-center loading">載入道具商店資料中…</div>;
  }

  return (
    <div className="ponos-cream-page ponos-sub-real-page bc-item-shop-page">
      <PonosTopBar
        titleCut={IMG008.titleItemShop}
        save={save}
        centerSlot={
          <div className="ponos-sub-meta-pills">
            <span>
              學習力 Lv.{save.tech.study ?? 1}
              {(save.techPlus?.study ?? 0) > 0 ? `+${save.techPlus?.study ?? 0}` : ''}（經驗值 +{studyBonusPct}%）
            </span>
            {save.sandboxMode ? <span>沙盒模式：全部免費</span> : <span>共 {allItems.length} 項商品</span>}
          </div>
        }
      />

      <div className="ponos-sub-toolbar">
        <div className="ponos-sub-tabs">
          {SHOP_TABS.map((t) => {
            const count = t.id === 'all' ? allItems.length : allItems.filter((it) => it.category === t.id).length;
            return (
              <button
                key={t.id}
                type="button"
                className={category === t.id ? 'active' : ''}
                onClick={() => setCategory(t.id)}
              >
                {t.label} ({count})
              </button>
            );
          })}
        </div>
        <span className="ponos-sub-meta-pills">
          <span>貓罐頭 {save.catfood}</span>
        </span>
      </div>

      <div className="ponos-sub-scroll">
        <div className="bc-shop-grid">
          {visibleItems.map((item) => {
            const isXp = item.category === 'xp';
            const xpGain = Math.round((item.xpAmount ?? 10000) * (1 + studyLevels * 0.05));
            const owned = save.items[item.itemId] ?? 0;
            const price = save.sandboxMode ? 0 : item.priceCatfood;
            const affordable = save.sandboxMode || save.catfood >= item.priceCatfood;
            return (
              <div key={item.shopId} className={`bc-shop-card ${affordable ? '' : 'locked'}`}>
                <div className="shop-art">
                  {item.icon ? (
                    <ItemIcon src={item.icon} alt={item.name} size={46} />
                  ) : (
                    <SpriteCut cut={IMG006.itemShopBtn} scale={0.22} />
                  )}
                </div>

                <div className="shop-info">
                  <div className="shop-head">
                    <b>{item.name}</b>
                    <span className={`shop-tag ${isXp ? 'ex' : 'basic'}`}>{CATEGORY_TAGS[item.category]}</span>
                  </div>
                  <div style={{ marginTop: 2, fontSize: 11, lineHeight: 1.4, color: '#e9d8b4' }}>
                    {item.description}
                  </div>
                  {isXp ? (
                    <div className="shop-req">
                      獲得經驗值 +{xpGain.toLocaleString()} XP（含學習力加成 +{studyBonusPct}%）
                    </div>
                  ) : (
                    <div className="shop-req">
                      一次獲得 ×{item.bundleCount} · 持有 ×{owned}
                    </div>
                  )}
                </div>

                <button
                  type="button"
                  className={`bc-gold-btn ${affordable ? 'primary' : 'muted'}`}
                  disabled={!save.sandboxMode && save.catfood < item.priceCatfood}
                  onClick={() => buy(item)}
                  title={save.sandboxMode ? '沙盒模式：免費購買' : `價格 ${item.priceCatfood} 貓罐頭`}
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flex: 'none', minWidth: 92 }}
                >
                  <SpriteCut cut={IMG006.catfoodCan} scale={0.56} />
                  <span>{price}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>

      <PonosBottomBar save={save} onBack={onBack} backTitle="返回貓咪基地" />

      {toast ? <div className="toast">{toast}</div> : null}
    </div>
  );
}

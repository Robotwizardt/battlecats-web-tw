import { useMemo, useState } from 'react';
import {
  equipOtotoPartInSave,
  mixCastleMaterialInSave,
  OTOTO_ALL_REGULAR_IDS,
  OTOTO_Z_MATERIAL_IDS,
  upgradeOtotoPartInSave,
  type SaveData,
} from '../game/saveStore';
import type { CannonDef, CannonLevelRecipe, CastleMixRecipeDef, GameItemDef } from '../game/types';
import { useJson } from '../game/useJson';
import { ItemIcon } from './ponos/ItemIcon';
import { PonosBottomBar, PonosTopBar } from './ponos/PonosChrome';
import { IMG008 } from './ponos/cuts';

interface Props {
  save: SaveData;
  onUpdateSave: (updater: (prev: SaveData) => SaveData) => void;
  onOpenBaseTech?: () => void;
  onBack: () => void;
}

type OtotoTab = 'gun' | 'foundation' | 'style' | 'mix';
type OtotoPart = 'gun' | 'foundation' | 'style';

/** Enemy trait short code → Traditional Chinese label (TW 15.7.0 AbilityData / CastleData). */
const TRAIT_TW: Record<string, string> = {
  红: '紅色',
  浮: '飄浮',
  黑: '黑色',
  天: '天使',
  僵尸: '不死',
  异星: '異星',
  古代: '古代',
};

/** Castle style effect code → Traditional Chinese label. */
const STYLE_EFFECT_TW: Record<string, string> = {
  slow: '動作變慢',
  wave: '波動傷害',
  freeze: '動作停止',
  surge: '烈波傷害',
  weaken: '攻擊力下降',
  toxic: '毒擊傷害',
  curse: '古代詛咒',
};

const PART_TW: Record<OtotoPart, string> = {
  gun: '主砲',
  foundation: '基座',
  style: '裝飾',
};

interface PartView {
  title: string;
  shortDesc: string;
  desc: string;
  icon: string | null;
  color: string;
  curLv: number;
  maxLv: number;
  recipe: CannonLevelRecipe | null;
  passive: string[];
  equipped: boolean;
}

/**
 * 貓咪開發隊 (OTOTO BASE) — 1:1 PONOS TW 15.7.0 official 4-tab layout:
 * 主砲 (8 Cat Cannons) / 基座 (8 Foundations) / 裝飾 (8 Styles) / 城寶混和 (8 Z-material recipes).
 * Wrapped in the authentic smooth-wood PONOS Top & Bottom bars over the warm cream page.
 */
export function OtotoScreen({ save, onUpdateSave, onOpenBaseTech, onBack }: Props) {
  const cannonsReq = useJson<CannonDef[]>('/data/cannons.json');
  const itemsReq = useJson<GameItemDef[]>('/data/items.json');
  const mixReq = useJson<CastleMixRecipeDef[]>('/data/castle_mix.json');

  const [tab, setTab] = useState<OtotoTab>('gun');
  const [showZ, setShowZ] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const itemById = useMemo(() => {
    const m = new Map<number, GameItemDef>();
    for (const it of itemsReq.data ?? []) m.set(it.id, it);
    return m;
  }, [itemsReq.data]);

  const cannons = cannonsReq.data ?? [];

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2600);
  };

  const partView = (c: CannonDef, part: OtotoPart): PartView => {
    if (part === 'gun') {
      const curLv = save.cannonLevels[c.id] ?? 0;
      const isBaseGun = c.id === 0;
      return {
        title: c.name,
        shortDesc: c.shortDesc,
        desc: c.description,
        icon: c.icon,
        color: c.color,
        curLv,
        maxLv: isBaseGun ? curLv : (c.maxLevel ?? c.levels?.length ?? 0),
        recipe: isBaseGun ? null : (c.levels?.[curLv] ?? null),
        passive: isBaseGun ? ['請至「升級 → 貓咪城科技」強化'] : [],
        equipped: save.equippedCannon === c.id,
      };
    }
    if (part === 'foundation') {
      const curLv = save.foundationLevels[c.id] ?? 0;
      const hpBonus = curLv > 0 && (c.id > 0 || curLv > 1) ? curLv * 2000 : 0;
      const passive = [`城堡體力 +${hpBonus.toLocaleString()}`];
      if (c.foundationTrait) {
        passive.push(
          `對「${TRAIT_TW[c.foundationTrait] ?? c.foundationTrait}」城堡減傷 -${Math.min(20, curLv)}%`,
        );
      }
      return {
        title: c.foundationName ?? c.name,
        shortDesc: c.foundationShortDesc ?? c.shortDesc,
        desc: c.foundationDesc ?? c.description,
        icon: c.icon,
        color: c.color,
        curLv,
        maxLv: c.foundationMaxLevel ?? c.foundationLevels?.length ?? 0,
        recipe: c.foundationLevels?.[curLv] ?? null,
        passive,
        equipped: save.equippedFoundation === c.id,
      };
    }
    const curLv = save.styleLevels[c.id] ?? 0;
    const hpBonus = curLv > 0 && (c.id > 0 || curLv > 1) ? curLv * 1000 : 0;
    const passive = [`城堡體力 +${hpBonus.toLocaleString()}`];
    if (c.styleEffect) {
      passive.push(`${STYLE_EFFECT_TW[c.styleEffect] ?? c.styleEffect}抗性 -${Math.min(20, curLv)}%`);
    }
    return {
      title: c.styleName ?? c.name,
      shortDesc: c.styleShortDesc ?? c.shortDesc,
      desc: c.styleDesc ?? c.description,
      icon: c.icon,
      color: c.color,
      curLv,
      maxLv: c.styleMaxLevel ?? c.styleLevels?.length ?? 0,
      recipe: c.styleLevels?.[curLv] ?? null,
      passive,
      equipped: save.equippedStyle === c.id,
    };
  };

  const canAfford = (recipe: CannonLevelRecipe | null): boolean => {
    if (save.sandboxMode || !recipe) return true;
    return recipe.materials.every((m) => (save.items[m.itemId] ?? 0) >= m.count);
  };

  const renderMatPills = (materials: { itemId: number; count: number }[]) => {
    if (materials.length === 0) return <span className="bc-ototo-ok">無需素材</span>;
    return materials.map((m) => {
      const it = itemById.get(m.itemId);
      const have = save.items[m.itemId] ?? 0;
      const enough = save.sandboxMode || have >= m.count;
      return (
        <span
          key={m.itemId}
          className={`bc-ototo-mat-pill ${enough ? 'ok' : 'lack'}`}
          title={`${it?.name ?? `#${m.itemId}`}（持有 ${have}）`}
        >
          {it?.icon ? <ItemIcon src={it.icon} alt={it?.name ?? ''} size={26} /> : null}
          <em>{it?.name ?? `#${m.itemId}`}</em>
          <b>
            {have}/{m.count}
          </b>
        </span>
      );
    });
  };

  const doUpgrade = (c: CannonDef, part: OtotoPart) => {
    const view = partView(c, part);
    const res = upgradeOtotoPartInSave(save, c, part);
    if (!res.ok) {
      flash(res.error ?? '素材不足');
      return;
    }
    onUpdateSave(() => res.next);
    flash(`${PART_TW[part]}｜${view.title} 升至 Lv.${res.newLevel ?? view.curLv + 1}`);
  };

  const doEquip = (c: CannonDef, part: OtotoPart) => {
    const view = partView(c, part);
    const res = equipOtotoPartInSave(save, c.id, part);
    if (!res.ok) {
      flash(res.error ?? '無法裝備');
      return;
    }
    onUpdateSave(() => res.next);
    flash(`已裝備 ${PART_TW[part]}｜${view.title}`);
  };

  const doMix = (recipe: CastleMixRecipeDef, times: number) => {
    const res = mixCastleMaterialInSave(save, recipe, times);
    if (!res.ok) {
      flash(res.error ?? '素材不足');
      return;
    }
    onUpdateSave(() => res.next);
    flash(`城寶混和：${recipe.resultName} ×${recipe.resultCount * times}`);
  };

  const renderPartCards = (part: OtotoPart) => (
    <div className="bc-ototo-grid">
      {cannons.map((c) => {
        const v = partView(c, part);
        const isBaseGun = part === 'gun' && c.id === 0;
        const recipe = v.recipe;
        const affordable = !isBaseGun && canAfford(recipe);
        const isMax = !isBaseGun && v.maxLv > 0 && v.curLv >= v.maxLv;
        return (
          <div
            key={`${part}-${c.id}`}
            className={`bc-ototo-card ${v.equipped ? 'equipped' : ''} ${v.curLv === 0 ? 'unbuilt' : ''}`}
            style={{ borderColor: v.equipped ? v.color : undefined }}
          >
            <div className="bc-ototo-head">
              <div className="bc-ototo-preview" style={{ borderColor: v.color }}>
                {v.icon ? <img src={v.icon} alt={v.title} /> : <span>#{c.id}</span>}
              </div>
              <div className="bc-ototo-title">
                <div className="bc-ototo-name-row">
                  <b style={{ color: v.color }}>{v.title}</b>
                  <span className="bc-ototo-lv-tag">
                    {isBaseGun ? '基本裝備' : v.curLv > 0 ? `Lv.${v.curLv} / ${v.maxLv}` : '未開發'}
                  </span>
                  {v.equipped ? <span className="bc-ototo-equipped-pill">裝備中</span> : null}
                </div>
                <p className="bc-ototo-short">{v.shortDesc}</p>
                <p className="bc-ototo-desc">{v.desc}</p>
                {v.passive.length > 0 ? (
                  <div className="bc-ototo-passive-row">
                    {v.passive.map((p, i) => (
                      <span key={`${p}-${i}`} className="bc-ototo-passive">
                        {p}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            </div>

            <div className="bc-ototo-recipe">
              <span className="bc-ototo-recipe-label">
                {isBaseGun ? '強化方式：' : isMax ? '已達最高等級' : v.curLv === 0 ? '開發素材：' : `升至 Lv.${v.curLv + 1}：`}
              </span>
              <div className="bc-ototo-recipe-mats">
                {isBaseGun ? (
                  <span className="bc-ototo-ok">於「升級 → 貓咪城科技」強化</span>
                ) : isMax ? (
                  <span className="bc-ototo-ok">MAX！</span>
                ) : recipe ? (
                  renderMatPills(recipe.materials)
                ) : (
                  <span className="bc-ototo-ok">—</span>
                )}
              </div>
            </div>

            <div className="bc-ototo-actions">
              <button
                type="button"
                className="bc-gold-btn"
                disabled={v.equipped || (!save.sandboxMode && v.curLv < 1)}
                onClick={() => doEquip(c, part)}
              >
                {v.equipped ? '已裝備' : '裝備出擊'}
              </button>
              <button
                type="button"
                className="bc-gold-btn primary"
                disabled={isBaseGun ? !onOpenBaseTech : isMax || !recipe || !affordable}
                onClick={() => {
                  if (isBaseGun) {
                    onOpenBaseTech?.();
                  } else {
                    doUpgrade(c, part);
                  }
                }}
              >
                {isBaseGun ? (onOpenBaseTech ? '前往科技強化 →' : '科技強化') : isMax ? 'MAX' : v.curLv === 0 ? '開始開發' : `升級 → Lv.${v.curLv + 1}`}
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );

  const equippedGun = cannons.find((c) => c.id === save.equippedCannon);
  const equippedFoundation = cannons.find((c) => c.id === save.equippedFoundation);
  const equippedStyle = cannons.find((c) => c.id === save.equippedStyle);

  if (!cannonsReq.data || !itemsReq.data || !mixReq.data) {
    return <div className="bc-screen-center loading">載入貓咪開發隊資料…</div>;
  }

  return (
    <div className="ponos-cream-page ponos-sub-real-page bc-ototo-page">
      <style>{OTOTO_CSS}</style>

      <PonosTopBar
        titleCut={IMG008.titleBase}
        subtitle="貓咪開發隊"
        save={save}
        centerSlot={
          <div className="ponos-sub-tabs top">
            {(
              [
                ['gun', '主砲', 8],
                ['foundation', '基座', 8],
                ['style', '裝飾', 8],
                ['mix', '城寶混和', mixReq.data?.length ?? 0],
              ] as const
            ).map(([key, label, count]) => (
              <button
                key={key}
                type="button"
                className={tab === key ? 'active' : ''}
                onClick={() => setTab(key)}
              >
                {label} ({count})
              </button>
            ))}
          </div>
        }
      />

      {toast ? <div className="bc-toast">{toast}</div> : null}

      {/* ===== Materials Inventory Strip (8 regular + toggle for 8 Z-materials) ===== */}
      <div className="bc-ototo-strips">
        <div className="bc-ototo-mats-bar">
          <span className="bc-ototo-mats-label">素材</span>
          {OTOTO_ALL_REGULAR_IDS.map((mid) => {
            const item = itemById.get(mid);
            return (
              <div key={mid} className="bc-ototo-mat-chip" title={item?.description ?? ''}>
                {item?.icon ? <ItemIcon src={item.icon} alt={item?.name ?? ''} size={22} /> : null}
                <span>{item?.name ?? `#${mid}`}</span>
                <b>×{save.items[mid] ?? 0}</b>
              </div>
            );
          })}
          <button
            type="button"
            className={`bc-ototo-z-toggle ${showZ ? 'active' : ''}`}
            onClick={() => setShowZ((cur) => !cur)}
          >
            Z 材 ({OTOTO_Z_MATERIAL_IDS.length}) {showZ ? '▲' : '▼'}
          </button>
        </div>

        {showZ ? (
          <div className="bc-ototo-mats-bar z-row">
            <span className="bc-ototo-mats-label">Z 材</span>
            {OTOTO_Z_MATERIAL_IDS.map((mid) => {
              const item = itemById.get(mid);
              return (
                <div key={mid} className="bc-ototo-mat-chip z" title={item?.description ?? ''}>
                  {item?.icon ? <ItemIcon src={item.icon} alt={item?.name ?? ''} size={22} /> : null}
                  <span>{item?.name ?? `#${mid}`}</span>
                  <b>×{save.items[mid] ?? 0}</b>
                </div>
              );
            })}
          </div>
        ) : null}

        {/* Current equipped summary: 主砲 / 基座 / 裝飾 */}
        <div className="bc-ototo-equip-strip">
          <div className="bc-ototo-equip-item">
            <span className="bc-ototo-equip-lbl">主砲</span>
            <b style={{ color: equippedGun?.color ?? '#2b1608' }}>
              {equippedGun?.name ?? '貓咪砲'} Lv.{save.cannonLevels[save.equippedCannon] ?? 0}
            </b>
          </div>
          <div className="bc-ototo-equip-item">
            <span className="bc-ototo-equip-lbl">基座</span>
            <b style={{ color: equippedFoundation?.color ?? '#2b1608' }}>
              {equippedFoundation?.foundationName ?? equippedFoundation?.name ?? '普通基座'} Lv.
              {save.foundationLevels[save.equippedFoundation] ?? 0}
            </b>
          </div>
          <div className="bc-ototo-equip-item">
            <span className="bc-ototo-equip-lbl">裝飾</span>
            <b style={{ color: equippedStyle?.color ?? '#2b1608' }}>
              {equippedStyle?.styleName ?? equippedStyle?.name ?? '普通裝飾'} Lv.
              {save.styleLevels[save.equippedStyle] ?? 0}
            </b>
          </div>
        </div>
      </div>

      <div className="ponos-sub-scroll bc-ototo-scroll">
        {tab === 'gun' ? (
          <>
            <p className="bc-ototo-tab-hint">
              主砲：改造貓咪砲本體。共 8 種官方砲型，開發後可隨時裝備出擊（同時只能裝備 1 種）。
            </p>
            {renderPartCards('gun')}
          </>
        ) : null}

        {tab === 'foundation' ? (
          <>
            <p className="bc-ototo-tab-hint">
              基座：強化貓咪城城堡體力，並依基座屬性對特定敵人屬性獲得城堡減傷。
            </p>
            {renderPartCards('foundation')}
          </>
        ) : null}

        {tab === 'style' ? (
          <>
            <p className="bc-ototo-tab-hint">
              裝飾：追加城堡體力，並對特定敵方能力（動作變慢 / 波動 / 烈波 …）獲得抗性。
            </p>
            {renderPartCards('style')}
          </>
        ) : null}

        {tab === 'mix' ? (
          <>
            <p className="bc-ototo-tab-hint">
              城寶混和：以 5 個同種素材混和成 1 個 Z 材（Z 材為 Lv.11 以上改造所需的高階素材）。
            </p>
            <div className="bc-ototo-mix-grid">
              {(mixReq.data ?? []).map((recipe) => {
                const src = itemById.get(recipe.sourceItemId);
                const dst = itemById.get(recipe.resultItemId);
                const have = save.items[recipe.sourceItemId] ?? 0;
                const stock = save.items[recipe.resultItemId] ?? 0;
                const can1 = save.sandboxMode || have >= recipe.sourceCount;
                const can5 = save.sandboxMode || have >= recipe.sourceCount * 5;
                return (
                  <div key={recipe.resultItemId} className="bc-ototo-mix-card">
                    <div className="bc-ototo-mix-title">{recipe.resultName}</div>
                    <div className="bc-ototo-mix-flow">
                      <div className="bc-ototo-mix-side">
                        <div className="bc-ototo-mix-icon">
                          {src?.icon ? <ItemIcon src={src.icon} alt={src?.name ?? ''} size={46} /> : null}
                        </div>
                        <span className="bc-ototo-mix-name">{src?.name ?? recipe.sourceName}</span>
                        <span className={`bc-ototo-mix-stock ${can1 ? 'ok' : 'lack'}`}>
                          {have} / {recipe.sourceCount}
                        </span>
                      </div>
                      <span className="bc-ototo-mix-arrow">→</span>
                      <div className="bc-ototo-mix-side">
                        <div className="bc-ototo-mix-icon z">
                          {dst?.icon ? <ItemIcon src={dst.icon} alt={dst?.name ?? ''} size={46} /> : null}
                        </div>
                        <span className="bc-ototo-mix-name">{dst?.name ?? recipe.resultName}</span>
                        <span className="bc-ototo-mix-stock have">持有 {stock}</span>
                      </div>
                    </div>
                    <div className="bc-ototo-mix-actions">
                      <button
                        type="button"
                        className="bc-gold-btn"
                        disabled={!can1}
                        onClick={() => doMix(recipe, 1)}
                      >
                        合成 ×1
                      </button>
                      <button
                        type="button"
                        className="bc-gold-btn primary"
                        disabled={!can5}
                        onClick={() => doMix(recipe, 5)}
                      >
                        合成 ×5
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        ) : null}
      </div>

      <PonosBottomBar save={save} onBack={onBack} backTitle="返回貓咪基地" />
    </div>
  );
}

/** Scoped cream-theme overrides so the OTOTO cards read cleanly on the official PONOS page. */
const OTOTO_CSS = `
.bc-ototo-page .bc-ototo-strips { flex: none; position: relative; z-index: 2; }
.bc-ototo-page .bc-ototo-mats-bar {
  background: rgba(155, 96, 48, 0.16);
  border-bottom: 2px solid rgba(92, 49, 17, 0.22);
  padding: 8px 18px;
  gap: 7px;
}
.bc-ototo-page .bc-ototo-mats-bar.z-row { background: rgba(124, 45, 18, 0.16); }
.bc-ototo-page .bc-ototo-mats-label {
  font-size: 13px; font-weight: 900; color: #7c2d12; letter-spacing: 1px; padding-right: 4px;
}
.bc-ototo-page .bc-ototo-mat-chip {
  background: #fffdf4; border: 2px solid #2b1608; color: #2b1608;
  font-size: 12px; font-weight: 800; padding: 3px 9px;
}
.bc-ototo-page .bc-ototo-mat-chip b { color: #b45309; }
.bc-ototo-page .bc-ototo-mat-chip.z { background: #fff3d6; border-color: #7c2d12; }
.bc-ototo-page .bc-ototo-z-toggle {
  padding: 4px 12px; border-radius: 999px; border: 2px solid #2b1608;
  background: #f2e0b4; color: #2b1608; font-size: 12px; font-weight: 900; cursor: pointer;
}
.bc-ototo-page .bc-ototo-z-toggle.active {
  background: linear-gradient(180deg, #ffe347 0%, #e8a400 100%);
}
.bc-ototo-page .bc-ototo-equip-strip {
  display: flex; align-items: center; gap: 10px; padding: 8px 18px;
  background: rgba(255, 253, 244, 0.72);
  border-bottom: 2px solid rgba(92, 49, 17, 0.28);
}
.bc-ototo-page .bc-ototo-equip-item {
  display: inline-flex; align-items: center; gap: 7px;
  padding: 4px 12px; border-radius: 14px;
  background: #fffdf4; border: 2px solid #2b1608;
  font-size: 13px; color: #2b1608; font-weight: 900;
}
.bc-ototo-page .bc-ototo-equip-lbl {
  padding: 1px 7px; border-radius: 8px;
  background: #7c2d12; color: #ffe347; font-size: 11px;
}
.bc-ototo-page .bc-ototo-scroll { position: relative; z-index: 2; }
.bc-ototo-page .bc-toast {
  position: absolute; left: 50%; bottom: 82px; transform: translateX(-50%);
  z-index: 60; padding: 8px 20px; border-radius: 14px;
  background: linear-gradient(180deg, #ffe347 0%, #e8a400 100%);
  border: 3px solid #2b1608; color: #2b1608;
  font-size: 14px; font-weight: 900; box-shadow: 0 4px 14px rgba(0, 0, 0, 0.32);
  pointer-events: none; white-space: nowrap;
}
.bc-ototo-page .bc-ototo-tab-hint {
  margin: 0 0 10px; font-size: 13px; font-weight: 800; color: #6b3c12;
}
.bc-ototo-page .bc-ototo-grid { padding: 0 0 16px; gap: 12px; }
.bc-ototo-page .bc-ototo-card {
  background: #fffdf4; border: 3px solid #2b1608; border-radius: 12px; color: #2b1608;
}
.bc-ototo-page .bc-ototo-card.equipped { box-shadow: 0 0 0 3px #ffe347, 0 4px 12px rgba(0,0,0,0.18); }
.bc-ototo-page .bc-ototo-card.unbuilt { opacity: 1; }
.bc-ototo-page .bc-ototo-preview { border: 2px solid #2b1608; background: #fff6dd; }
.bc-ototo-page .bc-ototo-short { color: #2b1608; }
.bc-ototo-page .bc-ototo-desc { color: #7a5a34; font-weight: 700; }
.bc-ototo-page .bc-ototo-lv-tag {
  padding: 1px 8px; border-radius: 999px; background: #2b1608; color: #ffe347;
  font-size: 11px; font-weight: 900;
}
.bc-ototo-page .bc-ototo-equipped-pill {
  padding: 1px 8px; border-radius: 999px;
  background: linear-gradient(180deg, #ffe347, #e8a400); color: #000; font-size: 11px;
}
.bc-ototo-page .bc-ototo-passive-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.bc-ototo-page .bc-ototo-passive {
  padding: 2px 9px; border-radius: 10px;
  background: rgba(22, 163, 74, 0.14); border: 1px solid #16a34a;
  color: #14532d; font-size: 11px; font-weight: 900;
}
.bc-ototo-page .bc-ototo-recipe {
  background: rgba(155, 96, 48, 0.12); border: 2px solid rgba(92, 49, 17, 0.22);
}
.bc-ototo-page .bc-ototo-recipe-label { color: #7c2d12; }
.bc-ototo-page .bc-ototo-mat-pill {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 2px 8px; border-radius: 999px;
  border: 2px solid #2b1608; background: #f2e0b4; color: #2b1608;
  font-size: 11px; font-weight: 900;
}
.bc-ototo-page .bc-ototo-mat-pill img { width: 20px; height: 20px; object-fit: contain; }
.bc-ototo-page .bc-ototo-mat-pill em { font-style: normal; }
.bc-ototo-page .bc-ototo-mat-pill b { color: #b45309; }
.bc-ototo-page .bc-ototo-mat-pill.lack { border-color: #b91c1c; background: #fee2e2; }
.bc-ototo-page .bc-ototo-mat-pill.lack b { color: #b91c1c; }
.bc-ototo-page .bc-ototo-ok { color: #15803d; font-weight: 900; font-size: 12px; }
.bc-ototo-page .bc-ototo-mix-grid {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 12px; padding-bottom: 16px;
}
.bc-ototo-page .bc-ototo-mix-card {
  display: flex; flex-direction: column; gap: 8px;
  padding: 10px; border-radius: 12px;
  background: #fffdf4; border: 3px solid #2b1608; color: #2b1608;
}
.bc-ototo-page .bc-ototo-mix-title {
  font-size: 14px; font-weight: 900; text-align: center;
  padding: 2px 0; border-bottom: 2px solid rgba(92, 49, 17, 0.25);
}
.bc-ototo-page .bc-ototo-mix-flow {
  display: flex; align-items: center; justify-content: center; gap: 8px;
}
.bc-ototo-page .bc-ototo-mix-side {
  display: flex; flex-direction: column; align-items: center; gap: 3px; min-width: 0;
}
.bc-ototo-page .bc-ototo-mix-icon {
  width: 54px; height: 54px; border-radius: 10px;
  border: 2px solid #2b1608; background: #fff6dd;
  display: flex; align-items: center; justify-content: center;
}
.bc-ototo-page .bc-ototo-mix-icon.z { background: #ffe9b8; border-color: #7c2d12; }
.bc-ototo-page .bc-ototo-mix-icon img { width: 46px; height: 46px; object-fit: contain; }
.bc-ototo-page .bc-ototo-mix-name { font-size: 11px; font-weight: 900; }
.bc-ototo-page .bc-ototo-mix-stock { font-size: 11px; font-weight: 900; color: #b45309; }
.bc-ototo-page .bc-ototo-mix-stock.lack { color: #b91c1c; }
.bc-ototo-page .bc-ototo-mix-stock.have { color: #15803d; }
.bc-ototo-page .bc-ototo-mix-arrow { font-size: 20px; font-weight: 900; color: #7c2d12; }
.bc-ototo-page .bc-ototo-mix-actions { display: flex; gap: 6px; justify-content: center; }
.bc-ototo-page .bc-ototo-actions { display: flex; justify-content: flex-end; gap: 10px; }
.bc-ototo-page .bc-gold-btn:disabled {
  opacity: 0.42;
  filter: grayscale(0.55);
  cursor: not-allowed;
  box-shadow: 0 2px 0 #000;
}
`;

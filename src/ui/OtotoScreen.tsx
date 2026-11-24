import { useMemo, useState } from 'react';
import {
  equipCannonInSave,
  OTOTO_MATERIAL_IDS,
  upgradeCannonInSave,
  type SaveData,
} from '../game/saveStore';
import type { CannonDef, GameItemDef } from '../game/types';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { IMG006 } from './ponos/cuts';

interface Props {
  save: SaveData;
  onUpdateSave: (updater: (prev: SaveData) => SaveData) => void;
  onBack: () => void;
}

export function OtotoScreen({ save, onUpdateSave, onBack }: Props) {
  const cannonsReq = useJson<CannonDef[]>('/data/cannons.json');
  const itemsReq = useJson<GameItemDef[]>('/data/items.json');
  const [toast, setToast] = useState<string | null>(null);

  const itemById = useMemo(() => {
    const m = new Map<number, GameItemDef>();
    for (const it of itemsReq.data ?? []) m.set(it.id, it);
    return m;
  }, [itemsReq.data]);

  const flash = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast((cur) => (cur === msg ? null : cur)), 2400);
  };

  if (!cannonsReq.data || !itemsReq.data) {
    return <div className="bc-screen-center loading">載入開發隊（貓咪砲改造）資料…</div>;
  }

  return (
    <div className="bc-ponos-page bc-ototo-page">
      <div className="bc-ponos-topbar">
        <button type="button" className="bc-back-circle" onClick={onBack} title="返回">
          <SpriteCut cut={IMG006.backCircle} scale={0.62} />
          <span className="bc-back-arrow">
            <SpriteCut cut={IMG006.backArrow} scale={0.58} />
          </span>
        </button>

        <div className="bc-base-banner-title">🔧 開發隊（OTOTO CORPS）· 8 種官方貓咪砲改造</div>

        <div className="bc-resource-pills">
          <span className="pill-gold">
            裝備中：{cannonsReq.data[save.equippedCannon]?.name ?? '貓咪砲'} Lv.
            {save.cannonLevels[save.equippedCannon] ?? 1}
          </span>
        </div>
      </div>

      {toast ? <div className="bc-toast">{toast}</div> : null}

      {/* 7 Ototo Materials Inventory Bar */}
      <div className="bc-ototo-mats-bar">
        {OTOTO_MATERIAL_IDS.map((mid) => {
          const item = itemById.get(mid);
          return (
            <div key={mid} className="bc-ototo-mat-chip" title={item?.description ?? ''}>
              {item?.icon ? <img src={item.icon} alt="" /> : null}
              <span>{item?.name ?? `#${mid}`}</span>
              <b>×{save.items[mid] ?? 0}</b>
            </div>
          );
        })}
      </div>

      <div className="bc-ponos-content">
        <div className="bc-ototo-grid">
          {cannonsReq.data.map((c) => {
            const curLv = save.cannonLevels[c.id] ?? 0;
            const isEquipped = save.equippedCannon === c.id;
            const nextRecipe = curLv < c.maxLevel ? c.levels[curLv] : null;
            const canAfford =
              save.sandboxMode ||
              !nextRecipe ||
              nextRecipe.materials.every((m) => (save.items[m.itemId] ?? 0) >= m.count);

            return (
              <div
                key={c.id}
                className={`bc-ototo-card ${isEquipped ? 'equipped' : ''} ${curLv === 0 ? 'unbuilt' : ''}`}
                style={{ borderColor: isEquipped ? c.color : undefined }}
              >
                <div className="bc-ototo-head">
                  <div className="bc-ototo-preview" style={{ borderColor: c.color }}>
                    {c.icon ? <img src={c.icon} alt={c.name} /> : <span>#{c.id}</span>}
                  </div>
                  <div className="bc-ototo-title">
                    <div className="bc-ototo-name-row">
                      <b style={{ color: c.color }}>{c.name}</b>
                      <span className="lv-tag">
                        {curLv > 0 ? `Lv.${curLv} / ${c.maxLevel}` : '未開發'}
                      </span>
                      {isEquipped ? <span className="bc-equipped-pill">裝備中</span> : null}
                    </div>
                    <p className="bc-ototo-short">{c.shortDesc}</p>
                    <p className="bc-ototo-desc">{c.description}</p>
                  </div>
                </div>

                {nextRecipe ? (
                  <div className="bc-ototo-recipe">
                    <span className="bc-ototo-recipe-label">
                      {curLv === 0 ? '開發素材：' : `升至 Lv.${curLv + 1}：`}
                    </span>
                    <div className="bc-ototo-recipe-mats">
                      {nextRecipe.materials.length === 0 ? (
                        <span className="ok">無需素材</span>
                      ) : (
                        nextRecipe.materials.map((m) => {
                          const it = itemById.get(m.itemId);
                          const have = save.items[m.itemId] ?? 0;
                          const enough = save.sandboxMode || have >= m.count;
                          return (
                            <span key={m.itemId} className={`mat-pill ${enough ? 'ok' : 'lack'}`}>
                              {it?.icon ? <img src={it.icon} alt="" /> : null}
                              {have}/{m.count}
                            </span>
                          );
                        })
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="bc-ototo-recipe">
                    <span className="ok">已達最高等級 MAX！</span>
                  </div>
                )}

                <div className="bc-ototo-actions">
                  <button
                    type="button"
                    className="bc-gold-btn"
                    disabled={isEquipped || (!save.sandboxMode && curLv < 1)}
                    onClick={() => {
                      const res = equipCannonInSave(save, c.id);
                      if (!res.ok) {
                        flash(res.error ?? '無法裝備');
                        return;
                      }
                      onUpdateSave((prev) => equipCannonInSave(prev, c.id).next);
                      flash(`🎯 已裝備 ${c.name}`);
                    }}
                  >
                    {isEquipped ? '已裝備' : '裝備出擊'}
                  </button>

                  <button
                    type="button"
                    className="bc-mini-dev cf"
                    disabled={!nextRecipe || !canAfford}
                    onClick={() => {
                      const res = upgradeCannonInSave(save, c);
                      if (!res.ok) {
                        flash(res.error ?? '素材不足');
                        return;
                      }
                      onUpdateSave((prev) => upgradeCannonInSave(prev, c).next);
                      flash(`🔧 ${c.name} 升至 Lv.${curLv + 1}！`);
                    }}
                  >
                    {curLv === 0 ? '開發完成' : nextRecipe ? `升級 → Lv.${curLv + 1}` : 'MAX'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

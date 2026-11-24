import { useMemo, useState } from 'react';
import { computeCatStats } from '../engine/battle';
import {
  MAX_CAT_LEVEL,
  MAX_TECH_LEVEL,
  TECH_META,
  createDefaultSave,
  getCatUpgradeCost,
  getEffectiveCatLevel,
  getTechUpgradeCost,
  getTreasureSummary,
  getUnlockedMaxForm,
  normalizeSave,
  upgradeCatInSave,
  upgradeTechInSave,
  type SaveData,
} from '../game/saveStore';
import type { Unit } from '../game/types';
import { useJson } from '../game/useJson';
import { SpriteCut } from './ponos/SpriteCut';
import { SpriteNumber } from './ponos/SpriteNumber';
import { IMG006, IMG022 } from './ponos/cuts';

interface Props {
  save: SaveData;
  updateSave: (updater: (prev: SaveData) => SaveData) => void;
  onBack: () => void;
}

const FORM_LABELS = ['一階', '二階', '三階'];

export function UpgradeView({ save, updateSave, onBack }: Props) {
  const unitsReq = useJson<Unit[]>('/data/units.json');
  const [importText, setImportText] = useState('');
  const [notice, setNotice] = useState('');

  const flash = (msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice(''), 2200);
  };

  const unlockedUnits = useMemo(() => {
    if (!unitsReq.data) return [];
    const set = new Set(save.unlockedAssetIds);
    return unitsReq.data.filter((u) => set.has(u.assetId)).sort((a, b) => a.assetId - b.assetId);
  }, [unitsReq.data, save.unlockedAssetIds]);

  const treas = useMemo(() => getTreasureSummary(save), [save]);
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

  if (!unitsReq.data) {
    return <div className="bc-screen-center loading">載入強化資料中…</div>;
  }

  return (
    <div className="bc-ponos-page bc-upgrade-page">
      <div className="bc-ponos-topbar">
        <button type="button" className="bc-back-circle" onClick={onBack} title="返回">
          <SpriteCut cut={IMG006.backCircle} scale={0.62} />
          <span className="bc-back-arrow">
            <SpriteCut cut={IMG006.backArrow} scale={0.58} />
          </span>
        </button>

        <SpriteCut cut={IMG022.powerUpText} scale={0.76} />

        <label className="bc-sandbox-pill">
          <input
            type="checkbox"
            checked={save.sandboxMode}
            onChange={(e) => updateSave((prev) => ({ ...prev, sandboxMode: e.target.checked }))}
          />
          <span>沙盒模式（免XP/罐頭/全解鎖）</span>
        </label>

        <div className="bc-base-xp-box">
          <SpriteCut cut={IMG006.xpIcon} scale={0.85} />
          <SpriteNumber value={String(save.xp)} font="xp" scale={0.65} gap={-2} />
        </div>
      </div>

      <div className="bc-ponos-content upgrade-layout">
        <section className="upgrade-col">
          <div className="bc-section-tag">貓咪強化（共持有 {unlockedUnits.length} 隻 · Lv10 解鎖二階 / Lv20 解鎖三階）</div>
          <div className="upgrade-list">
            {unlockedUnits.map((unit) => {
              const lv = save.catLevels[unit.assetId] ?? 1;
              const plus = save.catPlusLevels[unit.assetId] ?? 0;
              const effLv = getEffectiveCatLevel(save, unit.assetId);
              const fi = Math.min(save.catForms[unit.assetId] ?? 0, unit.forms.length - 1);
              const form = unit.forms[fi];
              const maxForm = getUnlockedMaxForm(effLv, unit.forms.length, save.sandboxMode);
              const cost = getCatUpgradeCost(unit, lv);
              const curStats = computeCatStats(unit, form, effLv, 1.0, 1.0);
              const nextStats = cost !== null ? computeCatStats(unit, form, effLv + 1, 1.0, 1.0) : null;
              const canBuy = cost !== null && (save.sandboxMode || save.xp >= cost);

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
                        {plus > 0 ? `+${plus}` : ''} / {MAX_CAT_LEVEL}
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
                      HP {curStats.hp}
                      {nextStats ? ` → ${nextStats.hp}` : ''} · ATK {curStats.attacks[0]?.damage ?? 0}
                      {nextStats ? ` → ${nextStats.attacks[0]?.damage ?? 0}` : ''} · 費用 {curStats.cost}¢
                    </div>
                  </div>
                  <button
                    type="button"
                    className={`upgrade-buy-btn ${canBuy ? 'ready' : ''}`}
                    disabled={!canBuy}
                    onClick={() => updateSave((prev) => upgradeCatInSave(prev, unit).next)}
                  >
                    {cost === null ? 'MAX' : save.sandboxMode ? '免費升級' : `${cost.toLocaleString()} XP`}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        <aside className="tech-col">
          <div className="bc-section-tag">基礎科技設施</div>
          <div className="tech-list">
            {TECH_META.map((t) => {
              const lv = save.tech[t.key] ?? 1;
              const cost = getTechUpgradeCost(t.key, lv);
              const canBuy = cost !== null && (save.sandboxMode || save.xp >= cost);
              return (
                <div key={t.key} className="tech-card">
                  <div>
                    <div className="tech-name">
                      {t.label} <span>Lv.{lv}/{MAX_TECH_LEVEL}</span>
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

          <div className="save-box">
            <div className="save-stats">
              通關 <b>{clearedCount}</b> 關 · 寶物 金{treas.goldCount} 銀{treas.silverCount} 銅{treas.bronzeCount}（
              {treas.pct}%）· 🥫 {save.catfood}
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
                  flash('已重置為初始存檔');
                }}
              >
                重置
              </button>
            </div>
            <textarea
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="貼上存檔 JSON 點匯入…"
              rows={2}
            />
          </div>
        </aside>
      </div>

      {notice ? <div className="toast">{notice}</div> : null}
    </div>
  );
}

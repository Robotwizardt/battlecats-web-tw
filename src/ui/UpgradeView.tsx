import { useMemo, useState } from 'react';
import { computeCatStats } from '../engine/battle';
import {
  MAX_CAT_LEVEL,
  MAX_TECH_LEVEL,
  TECH_META,
  createDefaultSave,
  getCatUpgradeCost,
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

interface Props {
  save: SaveData;
  updateSave: (updater: (prev: SaveData) => SaveData) => void;
}

const FORM_LABELS = ['一阶', '二阶', '三阶'];

export function UpgradeView({ save, updateSave }: Props) {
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
      flash('已复制存档 JSON 到剪贴板');
    } catch {
      setImportText(json);
      flash('已输出存档 JSON 至下方文本框');
    }
  };

  const handleImport = () => {
    try {
      const parsed = normalizeSave(JSON.parse(importText));
      updateSave(() => parsed);
      setImportText('');
      flash('存档导入成功');
    } catch {
      flash('存档 JSON 格式无效');
    }
  };

  if (!unitsReq.data) {
    return <div className="view loading">正在加载养成数据…</div>;
  }

  return (
    <div className="view upgrade-view">
      <header className="view-head">
        <div>
          <div className="eyebrow">POWER UP / TECH & SAVE</div>
          <h1>升级与进化</h1>
        </div>
        <div className="upgrade-head-right">
          <div className="xp-pill">XP {save.xp.toLocaleString('zh-TW')}</div>
          <label className="sandbox-toggle">
            <input
              type="checkbox"
              checked={save.sandboxMode}
              onChange={(e) =>
                updateSave((prev) => ({
                  ...prev,
                  sandboxMode: e.target.checked,
                }))
              }
            />
            <span>沙盒模式（免XP/全关全形态解锁）</span>
          </label>
        </div>
      </header>

      <div className="upgrade-layout">
        <section className="upgrade-col">
          <div className="section-label">猫咪强化（Lv10 解锁二阶 · Lv20 解锁三阶）</div>
          <div className="upgrade-list">
            {unlockedUnits.map((unit) => {
              const lv = save.catLevels[unit.assetId] ?? 1;
              const fi = Math.min(save.catForms[unit.assetId] ?? 0, unit.forms.length - 1);
              const form = unit.forms[fi];
              const maxForm = getUnlockedMaxForm(lv, unit.forms.length, save.sandboxMode);
              const cost = getCatUpgradeCost(unit, lv);
              const curStats = computeCatStats(unit, form, lv, 1.0, 1.0);
              const nextStats = cost !== null ? computeCatStats(unit, form, lv + 1, 1.0, 1.0) : null;
              const canBuy = cost !== null && (save.sandboxMode || save.xp >= cost);

              return (
                <div key={unit.id} className="upgrade-card">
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
                        Lv.{lv} / {MAX_CAT_LEVEL}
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
                      {nextStats ? ` → ${nextStats.attacks[0]?.damage ?? 0}` : ''} · 费用 {curStats.cost}¢
                    </div>
                  </div>
                  <button
                    type="button"
                    className={`upgrade-buy-btn ${canBuy ? 'ready' : ''}`}
                    disabled={!canBuy}
                    onClick={() => {
                      updateSave((prev) => upgradeCatInSave(prev, unit).next);
                    }}
                  >
                    {cost === null ? 'MAX' : save.sandboxMode ? '免费升级' : `${cost.toLocaleString()} XP`}
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        <aside className="tech-col">
          <div className="section-label">基础科技设施</div>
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
              已通关 <b>{clearedCount}</b> 关 · 宝物 金{treas.goldCount} 银{treas.silverCount} 铜{treas.bronzeCount}（
              {treas.pct}%）
            </div>
            <div className="save-btn-row">
              <button type="button" onClick={() => void handleExport()}>
                导出存档
              </button>
              <button type="button" onClick={handleImport} disabled={!importText.trim()}>
                导入存档
              </button>
              <button
                type="button"
                className="danger"
                onClick={() => {
                  updateSave(() => createDefaultSave());
                  flash('已重置为初始存档');
                }}
              >
                重置
              </button>
            </div>
            <textarea
              value={importText}
              onChange={(e) => setImportText(e.target.value)}
              placeholder="粘贴存档 JSON 点导入…"
              rows={2}
            />
          </div>
        </aside>
      </div>

      {notice ? <div className="toast">{notice}</div> : null}
    </div>
  );
}

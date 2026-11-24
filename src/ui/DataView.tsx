import { useMemo, useState } from 'react';
import type { Summary, Unit, UnitForm } from '../game/types';
import { useJson } from '../game/useJson';

function num(value: number | null, suffix = ''): string {
  if (value === null || value === undefined) return '—';
  return `${value.toLocaleString('zh-TW')}${suffix}`;
}

function UnitCard({ unit }: { unit: Unit }) {
  const form: UnitForm = unit.forms[0];
  const tags = [...new Set([...form.targets, ...form.abilities])].slice(0, 5);

  return (
    <article className={`unit-card rarity-${unit.rarity}`}>
      <div className="unit-avatar">
        {unit.icon ? (
          <img src={unit.icon} alt="" draggable={false} />
        ) : (
          <span>{String(unit.id).padStart(3, '0')}</span>
        )}
      </div>
      <div className="unit-body">
        <div className="unit-title-row">
          <div>
            <div className="unit-name">{unit.name}</div>
            <div className="unit-sub">
              #{String(unit.id).padStart(3, '0')} · {unit.rarityLabel}
              {unit.forms.length > 1 ? ` · ${unit.forms.length} 形态` : ''}
            </div>
          </div>
          <div className="unit-cost">{num(form.cost)}<small>COST</small></div>
        </div>
        <div className="unit-stats">
          <div><span>HP</span><b>{num(form.hp)}</b></div>
          <div><span>ATK</span><b>{num(form.damage)}</b></div>
          <div><span>RANGE</span><b>{num(form.range)}</b></div>
          <div><span>CD</span><b>{form.cooldownSeconds === null ? '—' : `${form.cooldownSeconds}s`}</b></div>
        </div>
        <div className="unit-tags">
          {tags.length ? tags.map((tag) => <span key={tag}>{tag}</span>) : <span className="muted">无属性标记</span>}
        </div>
      </div>
    </article>
  );
}

export function DataView() {
  const summary = useJson<Summary>('/data/summary.json');
  const units = useJson<Unit[]>('/data/units.json');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    if (!units.data) return [];
    const q = query.trim().toLowerCase();
    if (!q) return units.data;
    return units.data.filter((unit) => {
      const id = String(unit.id).padStart(3, '0');
      return (
        unit.name.toLowerCase().includes(q) ||
        id.includes(q) ||
        unit.forms.some((form) => form.name.toLowerCase().includes(q))
      );
    });
  }, [units.data, query]);

  if (summary.error || units.error) {
    return (
      <div className="view">
        <div className="error-box">
          <b>数据没有加载出来</b>
          <p>{summary.error ?? units.error}</p>
          <code>npm run data:extract && npm run data:build</code>
        </div>
      </div>
    );
  }

  if (!summary.data || !units.data) {
    return <div className="view loading">正在加载 15.7.0 数据…</div>;
  }

  const counts = summary.data.counts;

  return (
    <div className="view data-view">
      <header className="view-head">
        <div>
          <div className="eyebrow">DATA LAB / TW {summary.data.version}</div>
          <h1>猫咪数据库</h1>
        </div>
        <div className="head-badge">
          {counts.units} 只猫 · {counts.forms} 形态
        </div>
      </header>

      <section className="stat-grid">
        <div className="stat-card"><b>{counts.units}</b><span>猫咪</span><small>CATS</small></div>
        <div className="stat-card"><b>{counts.forms}</b><span>形态</span><small>FORMS</small></div>
        <div className="stat-card"><b>{counts.enemies}</b><span>敌人</span><small>ENEMIES</small></div>
        <div className="stat-card"><b>{counts.combos}</b><span>联组</span><small>COMBOS</small></div>
      </section>

      <div className="search-row">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="搜索猫名 / 编号 / 形态…"
          aria-label="搜索猫"
        />
        <span className="result-count">{filtered.length} 个结果</span>
      </div>

      <div className="unit-grid">
        {filtered.slice(0, 40).map((unit) => (
          <UnitCard key={unit.id} unit={unit} />
        ))}
        {filtered.length === 0 ? <div className="empty">没有匹配的猫。</div> : null}
      </div>

      {filtered.length > 40 ? (
        <div className="grid-note">只显示前 40 个；输入关键词缩小范围。</div>
      ) : null}
    </div>
  );
}

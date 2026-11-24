import { useMemo, useState } from 'react';
import type { Atlas } from '../game/types';
import { useJson } from '../game/useJson';

export function AtlasView() {
  const { data, error } = useJson<Atlas[]>('/data/atlases.json');
  const [selected, setSelected] = useState('img015');
  const [zoom, setZoom] = useState(0.5);
  const [copied, setCopied] = useState('');

  const atlas = useMemo(() => {
    if (!data || data.length === 0) return null;
    return data.find((item) => item.name === selected) ?? data[0];
  }, [data, selected]);

  if (error) {
    return (
      <div className="view">
        <div className="error-box">
          <b>图集没有加载出来</b>
          <p>{error}</p>
          <code>npm run data:build</code>
        </div>
      </div>
    );
  }

  if (!data || !atlas) {
    return <div className="view loading">正在加载 UI 图集…</div>;
  }

  const visible = atlas.cuts.slice(0, 240);

  const copyRect = async (x: number, y: number, w: number, h: number) => {
    const text = `${x},${y},${w},${h}`;
    try {
      await navigator.clipboard.writeText(text);
      setCopied(text);
      window.setTimeout(() => setCopied(''), 1400);
    } catch {
      setCopied(text);
    }
  };

  return (
    <div className="view atlas-view">
      <header className="view-head">
        <div>
          <div className="eyebrow">ATLAS LAB / UI CUTS</div>
          <h1>图集切片</h1>
        </div>
        <div className="head-badge">{data.length} 个图集</div>
      </header>

      <div className="atlas-toolbar">
        <select value={atlas.name} onChange={(event) => setSelected(event.target.value)} aria-label="选择图集">
          {data.map((item) => (
            <option key={item.name} value={item.name}>
              {item.name} ({item.cuts.length})
            </option>
          ))}
        </select>
        <label className="zoom-control">
          缩放
          <input
            type="range"
            min="0.2"
            max="1"
            step="0.05"
            value={zoom}
            onChange={(event) => setZoom(Number(event.target.value))}
          />
          <b>{Math.round(zoom * 100)}%</b>
        </label>
        <div className="atlas-meta">
          {atlas.width}×{atlas.height} · {atlas.cuts.length} cuts
        </div>
      </div>

      <div className="atlas-grid">
        {visible.map((cut) => {
          const z = Math.min(zoom, 320 / cut.w, 320 / cut.h);
          return (
            <button
              type="button"
              key={cut.id}
              className="cut"
              onClick={() => void copyRect(cut.x, cut.y, cut.w, cut.h)}
              title={`${cut.label || `#${cut.id}`}\n点击复制 x,y,w,h`}
            >
              <span className="cut-canvas">
                <span
                  className="cut-image"
                  style={{
                    width: cut.w * z,
                    height: cut.h * z,
                    backgroundImage: `url(${atlas.image})`,
                    backgroundSize: `${atlas.width * z}px ${atlas.height * z}px`,
                    backgroundPosition: `-${cut.x * z}px -${cut.y * z}px`,
                  }}
                />
              </span>
              <span className="cut-label">{cut.label || `#${cut.id}`}</span>
            </button>
          );
        })}
      </div>

      {atlas.cuts.length > visible.length ? (
        <div className="grid-note">只显示前 {visible.length} 个切片，共 {atlas.cuts.length} 个。</div>
      ) : null}
      {copied ? <div className="toast">已复制：{copied}</div> : null}
    </div>
  );
}

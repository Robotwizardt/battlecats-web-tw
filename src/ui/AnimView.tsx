import { useEffect, useMemo, useRef, useState } from 'react';
import {
  drawAnimFrame,
  loadAnimBundle,
  type AnimCatalogEntry,
  type LoadedAnimBundle,
} from '../engine/anim';
import { useJson } from '../game/useJson';

const FPS = 30;

export function AnimView() {
  const catalog = useJson<AnimCatalogEntry[]>('/data/anims.json');
  const [kindFilter, setKindFilter] = useState<'all' | 'cat' | 'enemy'>('all');
  const [selectedKey, setSelectedKey] = useState('cat_000_f');
  const [animId, setAnimId] = useState('00');
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [zoom, setZoom] = useState(0.8);
  const [flipX, setFlipX] = useState(false);
  const [debugBones, setDebugBones] = useState(false);
  const [frameDisplay, setFrameDisplay] = useState(0);

  const [loaded, setLoaded] = useState<LoadedAnimBundle | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef(0);

  const filteredCatalog = useMemo(() => {
    if (!catalog.data) return [];
    if (kindFilter === 'all') return catalog.data;
    return catalog.data.filter((item) => item.kind === kindFilter);
  }, [catalog.data, kindFilter]);

  const currentEntry = useMemo(() => {
    if (!filteredCatalog.length) return null;
    return filteredCatalog.find((e) => e.key === selectedKey) ?? filteredCatalog[0];
  }, [filteredCatalog, selectedKey]);

  useEffect(() => {
    if (!currentEntry) return;
    let alive = true;
    setLoadError(null);
    loadAnimBundle(currentEntry.bundleUrl)
      .then((res) => {
        if (!alive) return;
        setLoaded(res);
        frameRef.current = 0;
        setFrameDisplay(0);
        if (!res.bundle.anims[animId]) {
          const firstKey = Object.keys(res.bundle.anims)[0] ?? '00';
          setAnimId(firstKey);
        }
      })
      .catch((err: unknown) => {
        if (!alive) return;
        setLoaded(null);
        setLoadError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      alive = false;
    };
  }, [currentEntry]);

  const currentAnim = loaded?.bundle.anims[animId] ?? null;
  const maxFrames = currentAnim ? Math.max(1, currentAnim.duration) : 1;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !loaded) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let rafId = 0;
    let lastTime = performance.now();

    const renderFrame = (f: number) => {
      const w = canvas.width;
      const h = canvas.height;
      ctx.clearRect(0, 0, w, h);

      // Ground line & subtle grid
      const groundY = Math.round(h * 0.76);
      ctx.save();
      ctx.strokeStyle = 'rgba(43, 33, 24, 0.12)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx < w; gx += 40) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = 0; gy < h; gy += 40) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(43, 33, 24, 0.45)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(24, groundY);
      ctx.lineTo(w - 24, groundY);
      ctx.stroke();
      ctx.restore();

      drawAnimFrame(ctx, loaded, currentAnim, f, {
        x: Math.round(w * 0.5),
        y: groundY,
        scale: zoom,
        flipX,
        debugBones,
      });
    };

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;
      if (playing && currentAnim) {
        frameRef.current = (frameRef.current + dt * FPS * speed) % (maxFrames + 1);
        setFrameDisplay(Math.floor(frameRef.current));
      }
      renderFrame(frameRef.current);
      rafId = requestAnimationFrame(tick);
    };

    renderFrame(frameRef.current);
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [loaded, currentAnim, playing, speed, zoom, flipX, debugBones, maxFrames]);

  if (catalog.error) {
    return (
      <div className="view">
        <div className="error-box">
          <b>动画索引加载失败</b>
          <p>{catalog.error}</p>
          <code>npm run data:build</code>
        </div>
      </div>
    );
  }

  if (!catalog.data) {
    return <div className="view loading">正在加载骨骼动画目录…</div>;
  }

  const animEntries = loaded ? Object.values(loaded.bundle.anims) : [];

  const stepFrame = (delta: number) => {
    setPlaying(false);
    const next = (Math.floor(frameRef.current) + delta + maxFrames + 1) % (maxFrames + 1);
    frameRef.current = next;
    setFrameDisplay(next);
  };

  return (
    <div className="view anim-view">
      <header className="view-head">
        <div>
          <div className="eyebrow">ANIMATION LAB / PONOS 30HZ SKELETON</div>
          <h1>骨骼动画预览</h1>
        </div>
        <div className="head-badge">
          {catalog.data.length} 组动画 · 30 FPS
        </div>
      </header>

      <div className="anim-layout">
        <aside className="anim-sidebar">
          <div className="anim-filter-row">
            {(['all', 'cat', 'enemy'] as const).map((k) => (
              <button
                key={k}
                type="button"
                className={kindFilter === k ? 'active' : ''}
                onClick={() => setKindFilter(k)}
              >
                {k === 'all' ? '全部' : k === 'cat' ? '猫咪' : '敌人'}
              </button>
            ))}
          </div>
          <div className="anim-list">
            {filteredCatalog.map((item) => (
              <button
                key={item.key}
                type="button"
                className={currentEntry?.key === item.key ? 'active' : ''}
                onClick={() => setSelectedKey(item.key)}
              >
                <span className={`kind-dot ${item.kind}`} />
                <span className="anim-item-name">{item.name}</span>
              </button>
            ))}
          </div>
        </aside>

        <section className="anim-stage-col">
          <div className="anim-toolbar">
            <div className="anim-motion-tabs">
              {animEntries.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className={animId === a.id ? 'active' : ''}
                  onClick={() => {
                    setAnimId(a.id);
                    frameRef.current = 0;
                    setFrameDisplay(0);
                  }}
                >
                  {a.label} ({a.duration}f)
                </button>
              ))}
            </div>

            <div className="anim-actions">
              <button type="button" onClick={() => setPlaying((p) => !p)}>
                {playing ? '暂停' : '播放'}
              </button>
              <button type="button" onClick={() => stepFrame(-1)}>
                -1f
              </button>
              <button type="button" onClick={() => stepFrame(1)}>
                +1f
              </button>
              <button type="button" className={flipX ? 'active' : ''} onClick={() => setFlipX((v) => !v)}>
                镜像
              </button>
              <button type="button" className={debugBones ? 'active' : ''} onClick={() => setDebugBones((v) => !v)}>
                骨骼线
              </button>
            </div>
          </div>

          <div className="anim-canvas-wrap">
            {loadError ? (
              <div className="error-box">{loadError}</div>
            ) : (
              <canvas ref={canvasRef} width={860} height={370} className="anim-canvas" />
            )}
          </div>

          <div className="anim-footer-controls">
            <label className="zoom-control">
              帧
              <input
                type="range"
                min={0}
                max={maxFrames}
                step={1}
                value={Math.min(frameDisplay, maxFrames)}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setPlaying(false);
                  frameRef.current = val;
                  setFrameDisplay(val);
                }}
              />
              <b>{frameDisplay}/{maxFrames}</b>
            </label>

            <label className="zoom-control">
              倍速
              <input
                type="range"
                min={0.25}
                max={2}
                step={0.25}
                value={speed}
                onChange={(e) => setSpeed(Number(e.target.value))}
              />
              <b>{speed}x</b>
            </label>

            <label className="zoom-control">
              缩放
              <input
                type="range"
                min={0.3}
                max={1.8}
                step={0.1}
                value={zoom}
                onChange={(e) => setZoom(Number(e.target.value))}
              />
              <b>{Math.round(zoom * 100)}%</b>
            </label>

            {loaded ? (
              <span className="atlas-meta">
                {loaded.bundle.model.parts.length} bones · {loaded.bundle.cuts.length} cuts
              </span>
            ) : null}
          </div>
        </section>
      </div>
    </div>
  );
}

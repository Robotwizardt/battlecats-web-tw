import { useEffect, useRef } from 'react';
import { drawAnimFrame, loadAnimByKey, type LoadedAnimBundle } from '../engine/anim';
import { SpriteCut } from './ponos/SpriteCut';
import { IMG006_EXT, IMG011 } from './ponos/cuts';

interface Props {
  onStart: () => void;
  onOpenDev: () => void;
}

const MARCH_CATS = ['cat_000_f', 'cat_001_f', 'cat_002_f', 'cat_003_f', 'cat_004_f'];

export function TitleScreen({ onStart, onOpenDev }: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Authentic marching cats silhouette parade across the bottom of the Title Screen
  useEffect(() => {
    let alive = true;
    const loaded: LoadedAnimBundle[] = [];
    void Promise.all(MARCH_CATS.map((k) => loadAnimByKey(k).catch(() => null))).then((arr) => {
      if (!alive) return;
      for (const item of arr) {
        if (item) loaded.push(item);
      }
    });

    let rafId = 0;
    let frame = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(100, now - last);
      last = now;
      frame += (dt / 1000) * 30;

      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          loaded.forEach((item, idx) => {
            const anim = item.bundle.anims['00'] ?? null;
            const dur = anim ? Math.max(1, anim.duration) : 16;
            const x = 1360 - ((frame * 2.6 + idx * 240) % 1560);
            drawAnimFrame(ctx, item, anim, (frame + idx * 5) % (dur + 1), {
              x,
              y: 122,
              scale: 0.65,
              flipX: false,
            });
          });
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      alive = false;
      cancelAnimationFrame(rafId);
    };
  }, []);

  return (
    <div className="bc-title-root" onClick={onStart}>
      <img src="/assets/ui/img012_tw.png" alt="" className="bc-title-bg" draggable={false} />

      <div className="bc-title-logo-wrap">
        <SpriteCut cut={IMG011.logo} scale={1.06} />
      </div>

      <div className="bc-title-actions" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="bc-ponos-cta" onClick={onStart}>
          <SpriteCut cut={IMG006_EXT.proceedBtnFrame} scale={1.38} />
          <span className="bc-ponos-cta-label">
            <SpriteCut cut={IMG006_EXT.proceedBtnText} scale={1.1} />
          </span>
        </button>

        <button type="button" className="bc-title-dev-link" onClick={onOpenDev}>
          TW 15.7.0 · 開發檢查器
        </button>
      </div>

      <canvas ref={canvasRef} width={1280} height={150} className="bc-title-parade" />
    </div>
  );
}

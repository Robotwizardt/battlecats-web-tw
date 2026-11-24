import { evaluatePose } from './player';
import type { LoadedAnimBundle, MaAnim } from './types';

export interface DrawAnimOptions {
  x: number;
  y: number;
  scale?: number;
  flipX?: boolean;
  alpha?: number;
  debugBones?: boolean;
}

/**
 * Draw a single frame of a PONOS skeletal animation onto a Canvas 2D context.
 * (x, y) is the unit's ground anchor point.
 */
export function drawAnimFrame(
  ctx: CanvasRenderingContext2D,
  loaded: LoadedAnimBundle,
  anim: MaAnim | null,
  frame: number,
  options: DrawAnimOptions,
): void {
  const { bundle, image } = loaded;
  const { x, y, scale = 0.5, flipX = false, alpha = 1, debugBones = false } = options;

  const parts = evaluatePose(bundle, anim, frame);

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(flipX ? -scale : scale, scale);

  for (const part of parts) {
    const cut = bundle.cuts[part.imgcut];
    if (!cut || cut.w <= 0 || cut.h <= 0) continue;

    ctx.save();
    const [a, b, c, d, tx, ty] = part.matrix;
    ctx.transform(a, b, c, d, tx, ty);
    ctx.globalAlpha = Math.max(0, Math.min(1, part.worldOpacity * alpha));
    if (part.glow === 1) {
      ctx.globalCompositeOperation = 'lighter';
    } else if (part.glow === 2) {
      ctx.globalCompositeOperation = 'multiply';
    } else if (part.glow === 3) {
      ctx.globalCompositeOperation = 'screen';
    }

    ctx.drawImage(
      image,
      cut.x,
      cut.y,
      cut.w,
      cut.h,
      -part.pivX,
      -part.pivY,
      cut.w,
      cut.h,
    );

    if (debugBones) {
      ctx.globalAlpha = 0.9;
      ctx.globalCompositeOperation = 'source-over';
      ctx.strokeStyle = 'rgba(217, 99, 31, 0.75)';
      ctx.lineWidth = 2;
      ctx.strokeRect(-part.pivX, -part.pivY, cut.w, cut.h);
      ctx.fillStyle = '#0ea5e9';
      ctx.beginPath();
      ctx.arc(0, 0, 4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  if (debugBones) {
    ctx.strokeStyle = '#ef4444';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-24, 0);
    ctx.lineTo(24, 0);
    ctx.moveTo(0, -24);
    ctx.lineTo(0, 24);
    ctx.stroke();
  }

  ctx.restore();
}

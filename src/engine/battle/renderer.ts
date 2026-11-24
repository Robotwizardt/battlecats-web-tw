import { drawAnimFrame, type LoadedAnimBundle } from '../anim';
import type { BattleEngine } from './battleEngine';
import type { BgGradient } from './types';

export interface BattleRenderAssets {
  bgGradient: BgGradient | null;
  bgImage: HTMLImageElement | null;
  enemyCastle: HTMLImageElement | null;
  catCastle: HTMLImageElement | null;
  anims: Map<string, LoadedAnimBundle>;
}

export interface BattleCamera {
  /** World X coordinate at the left edge of the viewport. */
  offsetX: number;
  /** Pixels per world unit (default ~0.55 so ~2300 world units fit 1280px). */
  scale: number;
}

function rgb(c: [number, number, number]): string {
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

export function renderBattleCanvas(
  ctx: CanvasRenderingContext2D,
  engine: BattleEngine,
  assets: BattleRenderAssets,
  camera: BattleCamera,
): void {
  const w = ctx.canvas.width;
  const h = ctx.canvas.height;
  const groundY = Math.round(h * 0.78);
  const scale = camera.scale;
  const worldToScreenX = (wx: number) => (wx - camera.offsetX) * scale;

  // 1. Sky & ground gradients from DataLocal/bg.csv
  const g = assets.bgGradient;
  const skyGrad = ctx.createLinearGradient(0, 0, 0, groundY);
  if (g) {
    skyGrad.addColorStop(0, rgb(g.skyTop));
    skyGrad.addColorStop(1, rgb(g.skyBottom));
  } else {
    skyGrad.addColorStop(0, '#2d25a0');
    skyGrad.addColorStop(1, '#88dafe');
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, groundY);

  const gndGrad = ctx.createLinearGradient(0, groundY, 0, h);
  if (g) {
    gndGrad.addColorStop(0, rgb(g.groundTop));
    gndGrad.addColorStop(1, rgb(g.groundBottom));
  } else {
    gndGrad.addColorStop(0, '#87623b');
    gndGrad.addColorStop(1, '#412406');
  }
  ctx.fillStyle = gndGrad;
  ctx.fillRect(0, groundY, w, h - groundY);

  // 2. Parallax tiled background scenery (bgXXX.png, 1024x512)
  if (assets.bgImage && assets.bgImage.complete && assets.bgImage.naturalWidth > 1) {
    const img = assets.bgImage;
    // Upper horizon strip (~768x266 in standard PONOS bgXXX.png)
    const srcHorizonW = Math.min(768, img.naturalWidth);
    const srcHorizonH = Math.min(266, Math.floor(img.naturalHeight * 0.52));
    const dstHorizonW = srcHorizonW * scale * 1.35;
    const dstHorizonH = srcHorizonH * scale * 1.35;
    const parallaxX = (-(camera.offsetX * 0.55) * scale) % dstHorizonW;
    for (let x = parallaxX - dstHorizonW; x < w + dstHorizonW; x += dstHorizonW) {
      ctx.drawImage(
        img,
        0,
        0,
        srcHorizonW,
        srcHorizonH,
        x,
        groundY - dstHorizonH + 14,
        dstHorizonW,
        dstHorizonH,
      );
    }

    // Ground strip (lower half of bgXXX.png)
    const srcGndY = srcHorizonH;
    const srcGndH = Math.min(130, img.naturalHeight - srcGndY);
    if (srcGndH > 8) {
      const dstGndW = srcHorizonW * scale * 1.35;
      const dstGndH = srcGndH * scale * 1.35;
      const groundShift = (-(camera.offsetX) * scale) % dstGndW;
      for (let x = groundShift - dstGndW; x < w + dstGndW; x += dstGndW) {
        ctx.drawImage(img, 0, srcGndY, srcHorizonW, srcGndH, x, groundY - 8, dstGndW, dstGndH);
      }
    }
  }

  // Subtle horizon line
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.28)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(0, groundY);
  ctx.lineTo(w, groundY);
  ctx.stroke();

  // 3. Draw Enemy Base (left) & Cat Base (right)
  const drawBase = (
    worldX: number,
    img: HTMLImageElement | null,
    hp: number,
    maxHp: number,
    side: 'enemy' | 'cat',
  ) => {
    const sx = worldToScreenX(worldX);
    const baseW = 128 * scale * 1.35;
    const baseH = 256 * scale * 1.35;
    if (img && img.complete && img.naturalWidth > 1) {
      ctx.save();
      if (side === 'cat') {
        ctx.drawImage(img, sx - baseW * 0.2, groundY - baseH + 18, baseW, baseH);
      } else {
        ctx.drawImage(img, sx - baseW * 0.8, groundY - baseH + 18, baseW, baseH);
      }
      ctx.restore();
    } else {
      ctx.fillStyle = side === 'cat' ? '#f59e0b' : '#b91c1c';
      ctx.fillRect(sx - 44, groundY - 140, 88, 140);
      ctx.strokeStyle = '#1f160f';
      ctx.lineWidth = 3;
      ctx.strokeRect(sx - 44, groundY - 140, 88, 140);
    }

    // Base HP bar
    const barW = 116;
    const barH = 12;
    const barX = sx - barW / 2;
    const barY = groundY - baseH - 4;
    const pct = Math.max(0, Math.min(1, hp / Math.max(1, maxHp)));
    ctx.fillStyle = 'rgba(20, 14, 10, 0.82)';
    ctx.fillRect(barX - 2, barY - 2, barW + 4, barH + 4);
    ctx.fillStyle = side === 'cat' ? '#22c55e' : '#ef4444';
    ctx.fillRect(barX, barY, barW * pct, barH);
    ctx.fillStyle = '#fff8e6';
    ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(`${Math.ceil(hp)} / ${maxHp}`, sx, barY - 5);
  };

  drawBase(engine.enemyBaseX, assets.enemyCastle, engine.enemyBaseHp, engine.enemyBaseMaxHp, 'enemy');
  drawBase(engine.catBaseX, assets.catCastle, engine.catBaseHp, engine.catBaseMaxHp, 'cat');

  // 4. Draw entities sorted by zLayer (back to front)
  const sorted = [...engine.entities].sort((a, b) =>
    a.zLayer !== b.zLayer ? a.zLayer - b.zLayer : a.uid - b.uid,
  );

  for (const ent of sorted) {
    const sx = worldToScreenX(ent.x);
    if (sx < -220 || sx > w + 220) continue;
    const laneOffset = (ent.zLayer - 4.5) * 4.5;
    const sy = groundY + laneOffset - ent.kbJumpY * scale;

    if (ent.state === 'dead') {
      // Rising soul spirit
      const t = ent.deadTimer / 24;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - t);
      ctx.fillStyle = ent.side === 'cat' ? '#fef08a' : '#fca5a5';
      ctx.beginPath();
      ctx.arc(sx, sy - 28 - t * 65, 11 * (1 - t * 0.3), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      continue;
    }

    const loaded = assets.anims.get(ent.animKey);
    if (loaded) {
      const anim = loaded.bundle.anims[ent.animId] ?? loaded.bundle.anims['00'] ?? null;
      const dur = anim ? Math.max(1, anim.duration) : 1;
      const frame =
        ent.state === 'attack' || ent.state === 'kb'
          ? Math.min(ent.animFrame, dur)
          : ent.animFrame % (dur + 1);
      // PONOS native sprites: cats face LEFT by default, enemies face RIGHT by default!
      drawAnimFrame(ctx, loaded, anim, frame, {
        x: sx,
        y: sy,
        scale: scale * 0.56,
        flipX: false,
        alpha: ent.hitFlashTimer > 0 ? 0.65 : 1,
      });
    } else {
      ctx.fillStyle = ent.side === 'cat' ? '#fef3c7' : '#ef4444';
      ctx.beginPath();
      ctx.arc(sx, sy - 22, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#2b2118';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  }

  // 5. Cat Cannon beam sweep
  if (engine.cannonBeam.active) {
    const frontX = worldToScreenX(engine.cannonBeam.x);
    const baseX = worldToScreenX(engine.catBaseX);
    const beamTop = groundY - 125;
    const beamH = 125;
    const grad = ctx.createLinearGradient(frontX, 0, baseX, 0);
    grad.addColorStop(0, 'rgba(56, 189, 248, 0.95)');
    grad.addColorStop(0.25, 'rgba(224, 242, 254, 0.85)');
    grad.addColorStop(1, 'rgba(56, 189, 248, 0.15)');
    ctx.save();
    ctx.fillStyle = grad;
    ctx.fillRect(frontX, beamTop, Math.max(24, baseX - frontX), beamH);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(frontX - 6, beamTop - 16, 12, beamH + 24);
    ctx.restore();
  }

  // 6. Hit & Boss shockwave effects
  for (const fx of engine.effects) {
    const sx = worldToScreenX(fx.x);
    const t = 1 - fx.life / fx.maxLife;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - t);
    if (fx.kind === 'boss') {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 6 * (1 - t);
      ctx.beginPath();
      ctx.arc(sx, groundY - 60, 40 + t * 480, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      ctx.fillStyle = fx.kind === 'base' ? '#fb923c' : '#fef08a';
      ctx.beginPath();
      ctx.arc(sx, groundY + fx.yOffset, 10 + t * 18, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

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
  offsetX: number;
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

  // 2. Parallax tiled background scenery
  if (assets.bgImage && assets.bgImage.complete && assets.bgImage.naturalWidth > 1) {
    const img = assets.bgImage;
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
      if (side === 'cat') {
        ctx.drawImage(img, sx - baseW * 0.2, groundY - baseH + 18, baseW, baseH);
      } else {
        ctx.drawImage(img, sx - baseW * 0.8, groundY - baseH + 18, baseW, baseH);
      }
    } else {
      ctx.fillStyle = side === 'cat' ? '#f59e0b' : '#b91c1c';
      ctx.fillRect(sx - 44, groundY - 140, 88, 140);
      ctx.strokeStyle = '#1f160f';
      ctx.lineWidth = 3;
      ctx.strokeRect(sx - 44, groundY - 140, 88, 140);
    }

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

  // 4. Draw Surge fields (behind/around units)
  for (const surge of engine.surges) {
    const sx = worldToScreenX(surge.x);
    const halfW = 110 * scale;
    const pulse = 0.65 + 0.35 * Math.sin(engine.frame * 0.6);
    ctx.save();
    ctx.fillStyle = surge.side === 'cat' ? `rgba(56, 189, 248, ${0.42 * pulse})` : `rgba(244, 63, 94, ${0.42 * pulse})`;
    ctx.fillRect(sx - halfW, groundY - 150, halfW * 2, 160);
    ctx.strokeStyle = surge.side === 'cat' ? '#e0f2fe' : '#fecdd3';
    ctx.lineWidth = 3;
    ctx.strokeRect(sx - halfW, groundY - 150, halfW * 2, 160);
    ctx.restore();
  }

  // 5. Draw entities sorted by zLayer
  const sorted = [...engine.entities].sort((a, b) =>
    a.zLayer !== b.zLayer ? a.zLayer - b.zLayer : a.uid - b.uid,
  );

  for (const ent of sorted) {
    const sx = worldToScreenX(ent.x);
    if (sx < -220 || sx > w + 220) continue;
    const laneOffset = (ent.zLayer - 4.5) * 4.5;
    const sy = groundY + laneOffset - ent.kbJumpY * scale;

    if (ent.state === 'dead') {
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

    // Status visual indicators (Freeze / Slow / Weaken / Curse / Strengthen)
    const badges: { color: string; label: string }[] = [];
    if (ent.freezeTimer > 0) badges.push({ color: '#38bdf8', label: '冻' });
    if (ent.slowTimer > 0) badges.push({ color: '#a855f7', label: '缓' });
    if (ent.weakenTimer > 0) badges.push({ color: '#f97316', label: '弱' });
    if (ent.curseTimer > 0) badges.push({ color: '#10b981', label: '咒' });
    if (ent.strengthenActive) badges.push({ color: '#ef4444', label: '怒' });

    if (badges.length > 0) {
      ctx.save();
      const startX = sx - ((badges.length - 1) * 16) / 2;
      badges.forEach((b, idx) => {
        const bx = startX + idx * 16;
        const by = sy - 66;
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.arc(bx, by, 7, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 9px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.label, bx, by + 0.5);
      });
      ctx.restore();
    }
  }

  // 6. Draw active Wave projectiles
  for (const wave of engine.waves) {
    const segX = wave.originX + wave.dir * (wave.currentLevel * 200);
    const sx = worldToScreenX(segX);
    const colW = (wave.isMini ? 70 : 110) * scale;
    const colH = wave.isMini ? 88 : 135;
    ctx.save();
    const grad = ctx.createLinearGradient(0, groundY - colH, 0, groundY + 10);
    if (wave.side === 'cat') {
      grad.addColorStop(0, 'rgba(125, 211, 252, 0.92)');
      grad.addColorStop(1, 'rgba(37, 99, 235, 0.55)');
    } else {
      grad.addColorStop(0, 'rgba(253, 164, 175, 0.92)');
      grad.addColorStop(1, 'rgba(190, 18, 60, 0.55)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(sx - colW / 2, groundY - colH, colW, colH + 10);
    ctx.restore();
  }

  // 7. Cat Cannon beam sweep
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

  // 8. Hit / Crit / Savage / WaveBlock / Survive / Boss effects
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
    } else if (fx.kind === 'crit' || fx.kind === 'savage') {
      ctx.fillStyle = fx.kind === 'crit' ? '#facc15' : '#f43f5e';
      ctx.font = '900 16px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = '#1f160f';
      ctx.lineWidth = 3;
      const label = fx.kind === 'crit' ? `CRIT! ${fx.damage ?? ''}` : `浑身! ${fx.damage ?? ''}`;
      ctx.strokeText(label, sx, groundY + fx.yOffset - t * 28);
      ctx.fillText(label, sx, groundY + fx.yOffset - t * 28);
    } else if (fx.kind === 'waveBlock') {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(sx, groundY - 55, 22 + t * 30, 0, Math.PI * 2);
      ctx.stroke();
    } else if (fx.kind === 'survive') {
      ctx.fillStyle = '#fef08a';
      ctx.font = '900 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('SURVIVE!', sx, groundY + fx.yOffset - t * 22);
    } else {
      ctx.fillStyle = fx.kind === 'base' ? '#fb923c' : '#fef08a';
      ctx.beginPath();
      ctx.arc(sx, groundY + fx.yOffset, 10 + t * 18, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

import { drawAnimFrame, type LoadedAnimBundle } from '../anim';
import { IMG001, IMG002, IMG015_STATUS } from '../../ui/ponos/cuts';
import type { BattleEngine } from './battleEngine';
import type { BgGradient } from './types';

export interface BattleRenderAssets {
  bgGradient: BgGradient | null;
  bgImage: HTMLImageElement | null;
  enemyCastle: HTMLImageElement | null;
  catCastle: HTMLImageElement | null;
  img001: HTMLImageElement | null;
  img002: HTMLImageElement | null;
  img015: HTMLImageElement | null;
  soulAnim: LoadedAnimBundle | null;
  cannonCastleAnim: LoadedAnimBundle | null;
  anims: Map<string, LoadedAnimBundle>;
}

export interface BattleCamera {
  offsetX: number;
  scale: number;
}

function rgb(c: [number, number, number]): string {
  return `rgb(${c[0]}, ${c[1]}, ${c[2]})`;
}

/** Draw authentic PONOS castle HP digits directly from img001_tw.png. */
function drawCastleHpSprites(
  ctx: CanvasRenderingContext2D,
  img001: HTMLImageElement | null,
  text: string,
  centerX: number,
  y: number,
  scale = 1.0,
): void {
  if (!img001 || !img001.complete || img001.naturalWidth <= 1) {
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 14px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.strokeStyle = '#000000';
    ctx.lineWidth = 3;
    ctx.strokeText(text, centerX, y + 14);
    ctx.fillText(text, centerX, y + 14);
    return;
  }

  const cuts = [...text]
    .map((ch) => {
      if (ch >= '0' && ch <= '9') return IMG001.castleHp[Number(ch)];
      if (ch === '/') return IMG001.castleHpSlash;
      return null;
    })
    .filter((c): c is NonNullable<typeof c> => c !== null);

  const overlap = 2 * scale;
  const totalW = cuts.reduce((sum, c, idx) => sum + c.w * scale - (idx > 0 ? overlap : 0), 0);
  let curX = centerX - totalW / 2;

  for (let i = 0; i < cuts.length; i++) {
    const c = cuts[i];
    ctx.drawImage(img001, c.x, c.y, c.w, c.h, curX, y, c.w * scale, c.h * scale);
    curX += c.w * scale - overlap;
  }
}

export function renderBattleCanvas(
  ctx: CanvasRenderingContext2D,
  engine: BattleEngine,
  assets: BattleRenderAssets,
  camera: BattleCamera,
  useTwoRows = false,
  logicalW = 1280,
  logicalH = 720,
): void {
  const w = logicalW;
  const h = logicalH;
  const dprX = ctx.canvas.width / w;
  const dprY = ctx.canvas.height / h;
  ctx.setTransform(dprX, 0, 0, dprY, 0, 0);
  // 1:1 Android 13 ground line: keep castles & all walking units cleanly ABOVE both 1-row & 2-row docks,
  // and keep castle HP digits cleanly BELOW the top-right SPEED UP / Cat God buttons!
  const groundY = Math.round(h * (useTwoRows ? 0.675 : 0.715));
  const scale = camera.scale;

  // Screen shake during boss shockwave
  let shakeX = 0;
  let shakeY = 0;
  if (engine.bossShockwaveTimer > 0) {
    const mag = (engine.bossShockwaveTimer / 24) * 10;
    shakeX = Math.sin(engine.frame * 2.7) * mag;
    shakeY = Math.cos(engine.frame * 3.1) * mag * 0.6;
  }

  ctx.save();
  ctx.translate(shakeX, shakeY);

  const worldToScreenX = (wx: number) => (wx - camera.offsetX) * scale;

  // 1. 1:1 Android 13 Sky & Clouds + Ground (matches 11_battle_clean.png: bright pastel sky-blue + tall soft clouds!)
  const img = assets.bgImage && assets.bgImage.complete && assets.bgImage.naturalWidth > 1 ? assets.bgImage : null;
  const srcHorizonW = img ? Math.min(768, img.naturalWidth) : 768;
  const srcHorizonH = img ? Math.min(318, Math.floor(img.naturalHeight * 0.62)) : 318;
  const dstHorizonW = srcHorizonW * scale * 2.1;
  const dstHorizonH = srcHorizonH * scale * 2.1;
  const horizonTopY = Math.round(groundY - dstHorizonH + 22);

  const g = assets.bgGradient;
  const skyGrad = ctx.createLinearGradient(0, 0, 0, Math.max(120, horizonTopY + 120));
  if (g && g.id !== 0) {
    skyGrad.addColorStop(0, rgb(g.skyTop));
    skyGrad.addColorStop(1, rgb(g.skyBottom));
  } else {
    // Exact RGB match to bg000.png top edge (#7cd9ff) for zero sky seam
    skyGrad.addColorStop(0, '#6fd2ff');
    skyGrad.addColorStop(1, '#7cd9ff');
  }
  ctx.fillStyle = skyGrad;
  ctx.fillRect(-20, -20, w + 40, groundY + 20);

  const gndGrad = ctx.createLinearGradient(0, groundY, 0, h + 20);
  if (g) {
    gndGrad.addColorStop(0, rgb(g.groundTop));
    gndGrad.addColorStop(1, rgb(g.groundBottom));
  } else {
    gndGrad.addColorStop(0, '#87623b');
    gndGrad.addColorStop(1, '#412406');
  }
  ctx.fillStyle = gndGrad;
  ctx.fillRect(-20, groundY, w + 40, h - groundY + 40);

  // 2. Parallax tiled background scenery (bgXXX.png 1024x512)
  if (img) {
    const parallaxX = (-(camera.offsetX * 0.52) * scale) % dstHorizonW;
    for (let x = parallaxX - dstHorizonW; x < w + dstHorizonW; x += dstHorizonW) {
      ctx.drawImage(
        img,
        0,
        0,
        srcHorizonW,
        srcHorizonH,
        x,
        horizonTopY,
        dstHorizonW,
        dstHorizonH,
      );
    }

    // Soft sky-color feather at top of bgXXX.png if zoomed out
    if (horizonTopY > 0) {
      const topCol = g && g.id !== 0 ? g.skyBottom : [124, 217, 255];
      const seamGrad = ctx.createLinearGradient(0, horizonTopY - 4, 0, horizonTopY + 84);
      seamGrad.addColorStop(0, `rgba(${topCol[0]}, ${topCol[1]}, ${topCol[2]}, 1)`);
      seamGrad.addColorStop(0.35, `rgba(${topCol[0]}, ${topCol[1]}, ${topCol[2]}, 0.85)`);
      seamGrad.addColorStop(1, `rgba(${topCol[0]}, ${topCol[1]}, ${topCol[2]}, 0)`);
      ctx.fillStyle = seamGrad;
      ctx.fillRect(-20, horizonTopY - 4, w + 40, 90);
    }

    // Full ground slice (y=318..512) including bright green grass + iconic brown zig-zag sawtooth edge!
    const srcGndY = srcHorizonH;
    const srcGndH = img.naturalHeight - srcGndY;
    if (srcGndH > 8) {
      const dstGndW = srcHorizonW * scale * 1.95;
      const dstGndH = Math.max(h - groundY + 140, srcGndH * scale * 1.95);
      const groundShift = (-camera.offsetX * scale) % dstGndW;
      for (let x = groundShift - dstGndW; x < w + dstGndW; x += dstGndW) {
        ctx.drawImage(img, 0, srcGndY, srcHorizonW, srcGndH, x, groundY - 72, dstGndW, dstGndH);
      }
    }
  }

  // 3. Cat Cannon range indicator on ground when cannon is unlocked & ready (authentic img002_tw cuts 0 & 1)
  if (
    engine.cannonUnlocked &&
    engine.cannonCharge >= engine.cannonMaxCharge &&
    !engine.cannonBeam.active &&
    assets.img002 &&
    assets.img002.complete &&
    assets.img002.naturalWidth > 1
  ) {
    const rangeWorldX = Math.max(engine.enemyBaseX, engine.catBaseX - engine.cannonRange);
    const rx = worldToScreenX(rangeWorldX);
    if (rx >= -40 && rx <= w + 40) {
      const lineCut = { x: 441, y: 260, w: 9, h: 98 };
      const iconCut = { x: 442, y: 421, w: 69, h: 85 };
      ctx.save();
      ctx.globalAlpha = 0.72 + 0.2 * Math.sin(engine.frame * 0.25);
      ctx.drawImage(assets.img002, lineCut.x, lineCut.y, lineCut.w, lineCut.h, rx - 4, groundY - 72, 9, 98);
      ctx.drawImage(assets.img002, iconCut.x, iconCut.y, iconCut.w, iconCut.h, rx - 30, groundY - 140, 58, 72);
      ctx.restore();
    }
  }

  // 4. Enemy Base (left) & Cat Base (right) + 1:1 Android 13 Castle Scale & Clean HP Digits (ZERO HP bars underneath!)
  const drawBase = (
    worldX: number,
    img: HTMLImageElement | null,
    hp: number,
    maxHp: number,
    side: 'enemy' | 'cat',
  ) => {
    const sx = worldToScreenX(worldX);
    const baseW = 128 * scale * 2.15;
    const baseH = 256 * scale * 2.15;

    if (img && img.complete && img.naturalWidth > 1) {
      if (side === 'cat') {
        ctx.drawImage(img, sx - baseW * 0.16, groundY - baseH - 18, baseW, baseH);
      } else {
        ctx.drawImage(img, sx - baseW * 0.84, groundY - baseH - 18, baseW, baseH);
      }
    }
    if (side === 'cat' && engine.cannonBeam.active && assets.cannonCastleAnim) {
      const cAnim = assets.cannonCastleAnim.bundle.anims['00'] ?? null;
      const dur = cAnim ? Math.max(1, cAnim.duration) : 24;
      const f = Math.min(dur, Math.floor((engine.cannonBeam.elapsed / engine.cannonBeam.duration) * dur));
      drawAnimFrame(ctx, assets.cannonCastleAnim, cAnim, f, {
        x: sx + baseW * 0.02,
        y: groundY - 20,
        scale: scale * 1.35,
        flipX: false,
      });
    }

    // 1:1 Android 13: ONLY crisp img001_tw castle HP digits floating cleanly above castle (never colliding with top-right buttons!)
    const labelCenter = side === 'cat' ? sx + baseW * 0.34 : sx - baseW * 0.34;
    const hpY = Math.max(134, groundY - baseH - 42);
    drawCastleHpSprites(ctx, assets.img001, `${Math.ceil(hp)}/${maxHp}`, labelCenter, hpY, 1.24);
  };

  drawBase(engine.enemyBaseX, assets.enemyCastle, engine.enemyBaseHp, engine.enemyBaseMaxHp, 'enemy');
  drawBase(engine.catBaseX, assets.catCastle, engine.catBaseHp, engine.catBaseMaxHp, 'cat');

  // 5. Surge fields & Multi-stage Explosion blasts
  for (const surge of engine.surges) {
    const sx = worldToScreenX(surge.x);
    const halfW = (surge.isMini ? 76 : 110) * scale;
    const colH = surge.isMini ? 120 : 170;
    const pulse = 0.65 + 0.35 * Math.sin(engine.frame * 0.6);
    ctx.save();
    ctx.fillStyle =
      surge.side === 'cat' ? `rgba(56, 189, 248, ${0.42 * pulse})` : `rgba(244, 63, 94, ${0.42 * pulse})`;
    ctx.fillRect(sx - halfW, groundY - colH, halfW * 2, colH + 10);
    ctx.restore();
  }

  for (const exp of engine.explosions) {
    const sx = worldToScreenX(exp.centerX);
    const outerR = (75 + exp.stage * 100 + exp.stageTimer * 8) * scale;
    const innerR = Math.max(0, (exp.stage * 90) * scale);
    const alpha = Math.max(0.12, 0.72 - exp.stage * 0.2);
    ctx.save();
    const grad = ctx.createRadialGradient(sx, groundY - 36, innerR * 0.3, sx, groundY - 36, outerR);
    if (exp.side === 'cat') {
      grad.addColorStop(0, `rgba(254, 249, 195, ${alpha})`);
      grad.addColorStop(0.6, `rgba(56, 189, 248, ${alpha * 0.75})`);
      grad.addColorStop(1, 'rgba(56, 189, 248, 0)');
    } else {
      grad.addColorStop(0, `rgba(254, 226, 226, ${alpha})`);
      grad.addColorStop(0.6, `rgba(249, 115, 22, ${alpha * 0.75})`);
      grad.addColorStop(1, 'rgba(249, 115, 22, 0)');
    }
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(sx, groundY - 36, outerR, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = exp.side === 'cat' ? `rgba(186, 230, 253, ${alpha})` : `rgba(253, 186, 116, ${alpha})`;
    ctx.lineWidth = Math.max(2, 5 - exp.stage);
    ctx.beginPath();
    ctx.arc(sx, groundY - 36, outerR * 0.92, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  // 6. Entities sorted by zLayer (back to front)
  const sorted = [...engine.entities].sort((a, b) =>
    a.zLayer !== b.zLayer ? a.zLayer - b.zLayer : a.uid - b.uid,
  );

  for (const ent of sorted) {
    const sx = worldToScreenX(ent.x);
    if (sx < -240 || sx > w + 240) continue;
    const laneOffset = (ent.zLayer - 4.5) * 3.6;
    // With authentic mamodel confs[0] foot anchoring, (0, 0) is the unit's feet/shadow.
    // groundY + 6 places walking lanes at y≈508..534 (1-row) right in front of the 497px castle doors, matching Android 13 (496..544).
    const sy = groundY + 6 + laneOffset - ent.kbJumpY * scale;

    if (ent.state === 'warped') continue;

    const loaded = assets.anims.get(ent.animKey);

    if (ent.state === 'burrow') {
      const anim04 = loaded?.bundle.anims['04'] ?? null;
      if (loaded && anim04) {
        const dur = Math.max(1, anim04.duration);
        drawAnimFrame(ctx, loaded, anim04, Math.min(ent.animFrame, dur), {
          x: sx,
          y: sy,
          scale: scale * 1.12,
          flipX: false,
          alpha: 0.92,
        });
      } else {
        // Subtle ground dirt ripple while burrowing underground
        ctx.save();
        ctx.fillStyle = 'rgba(110, 82, 54, 0.72)';
        ctx.beginPath();
        ctx.ellipse(sx, groundY + laneOffset + 4, 24, 8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(196, 154, 108, 0.65)';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.restore();
      }
      continue;
    }

    if (ent.state === 'reviving') {
      const anim05 = loaded?.bundle.anims['05'] ?? null;
      if (loaded && anim05) {
        const dur = Math.max(1, anim05.duration);
        drawAnimFrame(ctx, loaded, anim05, Math.min(ent.animFrame, dur), {
          x: sx,
          y: sy,
          scale: scale * 1.12,
          flipX: false,
          alpha: 0.85,
        });
      } else {
        // Authentic dark-violet burial mound glow (no invented 'Z' text)
        const pulse = 0.65 + 0.35 * Math.sin(engine.frame * 0.35);
        ctx.save();
        ctx.fillStyle = `rgba(88, 28, 135, ${0.58 * pulse})`;
        ctx.beginPath();
        ctx.ellipse(sx, groundY + laneOffset + 2, 22, 8, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = `rgba(192, 132, 252, ${0.85 * pulse})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.ellipse(sx, groundY + laneOffset + 2, 14 + pulse * 6, 5 + pulse * 2, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      continue;
    }

    if (ent.state === 'dead') {
      if (assets.soulAnim) {
        const sAnim = assets.soulAnim.bundle.anims['00'] ?? null;
        const dur = sAnim ? Math.max(1, sAnim.duration) : 24;
        const f = Math.min(dur, ent.deadTimer);
        drawAnimFrame(ctx, assets.soulAnim, sAnim, f, {
          x: sx,
          y: sy - ent.deadTimer * 2.4,
          scale: scale * 0.72,
          flipX: ent.side === 'enemy',
          alpha: Math.max(0, 1 - ent.deadTimer / 26),
        });
      }
      continue;
    }

    if (ent.animKey === 'fx_iron_wall') {
      const pct = Math.max(0, Math.min(1, ent.hp / Math.max(1, ent.maxHp)));
      ctx.save();
      const grad = ctx.createLinearGradient(sx - 20, sy - 92, sx + 20, sy);
      grad.addColorStop(0, '#94a3b8');
      grad.addColorStop(0.5, '#475569');
      grad.addColorStop(1, '#334155');
      ctx.fillStyle = grad;
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 3;
      ctx.fillRect(sx - 20, sy - 92, 40, 92);
      ctx.strokeRect(sx - 20, sy - 92, 40, 92);
      ctx.fillStyle = 'rgba(0,0,0,0.65)';
      ctx.fillRect(sx - 24, sy - 104, 48, 6);
      ctx.fillStyle = '#38bdf8';
      ctx.fillRect(sx - 24, sy - 104, 48 * pct, 6);
      ctx.restore();
      continue;
    }

    if (loaded) {
      const anim = loaded.bundle.anims[ent.animId] ?? loaded.bundle.anims['00'] ?? Object.values(loaded.bundle.anims)[0] ?? null;
      const dur = anim ? Math.max(1, anim.duration) : 1;
      const frame =
        ent.state === 'attack' || ent.state === 'kb'
          ? Math.min(ent.animFrame, dur)
          : ent.animFrame % (dur + 1);
      drawAnimFrame(ctx, loaded, anim, frame, {
        x: sx,
        y: sy,
        scale: scale * 1.12,
        flipX: false,
        alpha: ent.isSpirit ? 0.88 : ent.hitFlashTimer > 0 ? 0.62 : 1,
      });
    } else if (ent.isSpirit) {
      // Luminous spirit silhouette when anim bundle isn't pre-exported
      ctx.save();
      ctx.fillStyle = 'rgba(250, 204, 21, 0.35)';
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(sx, sy - 46, 30, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Alien Barrier aura & Aku Shield bar
    if (ent.barrierHp > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.88)';
      ctx.fillStyle = 'rgba(56, 189, 248, 0.16)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(sx, sy - 34, 34, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    if (ent.shieldHp > 0 && ent.shieldMaxHp > 0) {
      const sw = 44;
      const pct = Math.max(0, Math.min(1, ent.shieldHp / ent.shieldMaxHp));
      ctx.save();
      ctx.fillStyle = 'rgba(20, 10, 30, 0.85)';
      ctx.fillRect(sx - sw / 2, sy - 86, sw, 6);
      ctx.fillStyle = '#c084fc';
      ctx.fillRect(sx - sw / 2, sy - 86, sw * pct, 6);
      ctx.restore();
    }

    // Authentic PONOS img015.png status icons above unit when afflicted (zero hand-drawn Chinese circles!)
    const statusCuts: { cut: typeof IMG015_STATUS.freeze; fallbackColor: string }[] = [];
    if (ent.freezeTimer > 0) statusCuts.push({ cut: IMG015_STATUS.freeze, fallbackColor: '#38bdf8' });
    if (ent.slowTimer > 0) statusCuts.push({ cut: IMG015_STATUS.slow, fallbackColor: '#a855f7' });
    if (ent.weakenTimer > 0) statusCuts.push({ cut: IMG015_STATUS.weaken, fallbackColor: '#f97316' });
    if (ent.curseTimer > 0) statusCuts.push({ cut: IMG015_STATUS.curse, fallbackColor: '#10b981' });
    if (ent.strengthenActive) statusCuts.push({ cut: IMG015_STATUS.strengthen, fallbackColor: '#ef4444' });
    if (statusCuts.length > 0) {
      const iconSize = 20;
      const step = 22;
      const startX = sx - ((statusCuts.length - 1) * step) / 2;
      const hasImg15 = Boolean(assets.img015 && assets.img015.complete && assets.img015.naturalWidth > 1);
      ctx.save();
      statusCuts.forEach((item, idx) => {
        const bx = startX + idx * step;
        const by = sy - 82;
        if (hasImg15 && assets.img015) {
          ctx.drawImage(
            assets.img015,
            item.cut.x,
            item.cut.y,
            item.cut.w,
            item.cut.h,
            bx - iconSize / 2,
            by - iconSize / 2,
            iconSize,
            iconSize,
          );
        } else {
          ctx.fillStyle = item.fallbackColor;
          ctx.beginPath();
          ctx.arc(bx, by, 6, 0, Math.PI * 2);
          ctx.fill();
        }
      });
      ctx.restore();
    }
  }

  // 7. Wave columns
  for (const wave of engine.waves) {
    const segX = wave.originX + wave.dir * (wave.currentLevel * 200);
    const sx = worldToScreenX(segX);
    const colW = (wave.isMini ? 74 : 118) * scale;
    const colH = wave.isMini ? 96 : 155;
    ctx.save();
    const grad = ctx.createLinearGradient(0, groundY - colH, 0, groundY + 12);
    if (wave.side === 'cat') {
      grad.addColorStop(0, 'rgba(186, 230, 253, 0.95)');
      grad.addColorStop(1, 'rgba(37, 99, 235, 0.55)');
    } else {
      grad.addColorStop(0, 'rgba(254, 205, 211, 0.95)');
      grad.addColorStop(1, 'rgba(190, 18, 60, 0.55)');
    }
    ctx.fillStyle = grad;
    ctx.fillRect(sx - colW / 2, groundY - colH, colW, colH + 12);
    ctx.restore();
  }

  // 8. Cat Cannon beam / strike (color-coded for all 8 Ototo Cat Cannons)
  if (engine.cannonBeam.active) {
    const cType = engine.cannonBeam.cannonType;
    const palette: [string, string][] = [
      ['rgba(224, 242, 254, 0.98)', 'rgba(56, 189, 248, 0.90)'],   // 0 Normal
      ['rgba(254, 243, 199, 0.95)', 'rgba(245, 158, 11, 0.85)'],   // 1 Slow Beam
      ['rgba(226, 232, 240, 0.92)', 'rgba(100, 116, 139, 0.72)'],  // 2 Iron Wall
      ['rgba(254, 249, 195, 0.98)', 'rgba(250, 204, 21, 0.92)'],   // 3 Thunderbolt
      ['rgba(207, 250, 254, 0.98)', 'rgba(6, 182, 212, 0.92)'],    // 4 Waterblast
      ['rgba(254, 252, 232, 0.98)', 'rgba(253, 224, 71, 0.90)'],   // 5 Holy Blast
      ['rgba(255, 237, 213, 0.98)', 'rgba(249, 115, 22, 0.92)'],   // 6 Breakerblast
      ['rgba(243, 232, 255, 0.98)', 'rgba(168, 85, 247, 0.90)'],   // 7 Curseblast
    ];
    const [cHead, cBody] = palette[cType] ?? palette[0];
    const isSpot = cType === 2 || cType === 3 || cType === 4;
    ctx.save();
    if (isSpot) {
      const sx = worldToScreenX(engine.cannonBeam.targetX ?? engine.cannonBeam.x);
      const colW = cType === 3 ? 130 : 100;
      const grad = ctx.createLinearGradient(0, groundY - 260, 0, groundY + 12);
      grad.addColorStop(0, cHead);
      grad.addColorStop(1, cBody);
      ctx.fillStyle = grad;
      ctx.fillRect(sx - colW / 2, groundY - 260, colW, 272);
    } else {
      const frontX = worldToScreenX(engine.cannonBeam.x);
      const baseX = worldToScreenX(engine.catBaseX);
      const beamTop = groundY - 148;
      const beamH = 148;
      const grad = ctx.createLinearGradient(frontX, 0, baseX, 0);
      grad.addColorStop(0, cHead);
      grad.addColorStop(0.2, cBody);
      grad.addColorStop(1, 'rgba(255,255,255,0.08)');
      ctx.fillStyle = grad;
      ctx.fillRect(frontX, beamTop, Math.max(28, baseX - frontX), beamH);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(frontX - 7, beamTop - 20, 14, beamH + 30);
    }
    ctx.restore();
  }

  // 8.5 Cat God Miracle golden flash
  if (engine.godFlashTimer > 0) {
    ctx.save();
    ctx.fillStyle = `rgba(254, 240, 138, ${(engine.godFlashTimer / 26) * 0.45})`;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  // 9. Crisp impact flashes, crits & boss shockwave
  for (const fx of engine.effects) {
    const sx = worldToScreenX(fx.x);
    const t = 1 - fx.life / fx.maxLife;
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - t);
    if (fx.kind === 'boss') {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 10 * (1 - t);
      ctx.beginPath();
      ctx.arc(sx, groundY - 70, 50 + t * 560, 0, Math.PI * 2);
      ctx.stroke();
    } else if (fx.kind === 'crit' || fx.kind === 'savage') {
      ctx.strokeStyle = fx.kind === 'crit' ? '#facc15' : '#fb7185';
      ctx.lineWidth = 4;
      for (let ray = 0; ray < 8; ray++) {
        const ang = (ray / 8) * Math.PI * 2 + t * 0.4;
        const r1 = 10 + t * 14;
        const r2 = 28 + t * 42;
        ctx.beginPath();
        ctx.moveTo(sx + Math.cos(ang) * r1, groundY + fx.yOffset + Math.sin(ang) * r1);
        ctx.lineTo(sx + Math.cos(ang) * r2, groundY + fx.yOffset + Math.sin(ang) * r2);
        ctx.stroke();
      }
    } else if (fx.kind === 'waveBlock') {
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(sx, groundY - 60, 26 + t * 36, 0, Math.PI * 2);
      ctx.stroke();
    } else if (fx.kind === 'survive') {
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(sx, groundY - 40, 18 + t * 32, 0, Math.PI * 2);
      ctx.stroke();
    } else if (fx.kind === 'zombieKill' || fx.kind === 'warp' || fx.kind === 'toxic') {
      // Violet soul / portal / toxic ring flash (zero invented English text!)
      ctx.strokeStyle = fx.kind === 'zombieKill' ? '#e879f9' : fx.kind === 'warp' ? '#a855f7' : '#c084fc';
      ctx.lineWidth = 4 * (1 - t * 0.5);
      ctx.beginPath();
      ctx.arc(sx, groundY + fx.yOffset, 16 + t * 44, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(sx, groundY + fx.yOffset, 8 + t * 24, 0, Math.PI * 2);
      ctx.stroke();
    } else if (fx.kind === 'barrierBreak' || fx.kind === 'shieldBreak') {
      // Expanding shatter shards (cyan for Alien Barrier, magenta for Aku Shield)
      ctx.strokeStyle = fx.kind === 'barrierBreak' ? '#38bdf8' : '#e879f9';
      ctx.lineWidth = 3.5;
      for (let ray = 0; ray < 6; ray++) {
        const ang = (ray / 6) * Math.PI * 2 + 0.25;
        const r1 = 12 + t * 28;
        const r2 = 24 + t * 48;
        ctx.beginPath();
        ctx.moveTo(sx + Math.cos(ang) * r1, groundY + fx.yOffset + Math.sin(ang) * r1);
        ctx.lineTo(sx + Math.cos(ang) * r2, groundY + fx.yOffset + Math.sin(ang) * r2);
        ctx.stroke();
      }
    } else if (fx.kind === 'barrierBlock' || fx.kind === 'dodge' || fx.kind === 'ironWall') {
      // Clean defensive ripple ring
      ctx.strokeStyle = fx.kind === 'dodge' ? '#fef08a' : fx.kind === 'ironWall' ? '#cbd5e1' : '#7dd3fc';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(sx, groundY + fx.yOffset, 18 + t * 24, 0, Math.PI * 2);
      ctx.stroke();
    } else if (fx.kind === 'sniper' || fx.kind === 'metalKiller') {
      // Sharp target impact flare
      ctx.strokeStyle = fx.kind === 'sniper' ? '#ef4444' : '#38bdf8';
      ctx.lineWidth = 3.5;
      const r = 20 + t * 22;
      ctx.beginPath();
      ctx.arc(sx, groundY + fx.yOffset, r * 0.6, 0, Math.PI * 2);
      ctx.moveTo(sx - r, groundY + fx.yOffset);
      ctx.lineTo(sx + r, groundY + fx.yOffset);
      ctx.moveTo(sx, groundY + fx.yOffset - r);
      ctx.lineTo(sx, groundY + fx.yOffset + r);
      ctx.stroke();
    } else if (fx.kind === 'god' || fx.kind === 'conjure' || fx.kind === 'explosion') {
      // Radiant golden/burst halo ring
      ctx.strokeStyle = fx.kind === 'explosion' ? '#fb923c' : '#fde047';
      ctx.lineWidth = 5 * (1 - t * 0.5);
      ctx.beginPath();
      ctx.arc(sx, groundY + fx.yOffset, 22 + t * 56, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      // Starburst impact flash
      ctx.fillStyle = fx.kind === 'base' ? '#fb923c' : '#fffbeb';
      const r = 12 + t * 20;
      ctx.beginPath();
      ctx.arc(sx, groundY + fx.yOffset, r * 0.65, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Keep reference to IMG002 so bundlers retain atlas constants cleanly
  void IMG002.optionsBtn;

  ctx.restore();
}

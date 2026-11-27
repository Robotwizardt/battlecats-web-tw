import type { AnimBundle, EvaluatedPart, MaAnim, MaKeyframe, MaTrack, Mat2D } from './types';

function mulMat(p: Mat2D, l: Mat2D): Mat2D {
  return [
    p[0] * l[0] + p[2] * l[1],
    p[1] * l[0] + p[3] * l[1],
    p[0] * l[2] + p[2] * l[3],
    p[1] * l[2] + p[3] * l[3],
    p[0] * l[4] + p[2] * l[5] + p[4],
    p[1] * l[4] + p[3] * l[5] + p[5],
  ];
}

function makeLocalMat(tx: number, ty: number, rad: number, sx: number, sy: number): Mat2D {
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return [cos * sx, sin * sx, -sin * sy, cos * sy, tx, ty];
}

/**
 * Evaluate easing between keyframes k0 and k1, matching BCU common/util/anim/Part.java.
 */
function interpolateSegment(
  keyframes: MaKeyframe[],
  idx: number,
  tFrame: number,
): number {
  const [f0, v0, ease, power] = keyframes[idx];
  const [f1, v1] = keyframes[idx + 1];
  if (f1 <= f0) return v0;
  const t = Math.max(0, Math.min(1, (tFrame - f0) / (f1 - f0)));

  if (ease === 1) {
    // Instant step
    return v0;
  }
  if (ease === 2) {
    // Exponential ease (BCU Part.java formula)
    if (power >= 0) {
      const p = power === 0 ? 1 : power;
      const ratio = 1 - Math.sqrt(Math.max(0, 1 - Math.pow(t, p)));
      return v0 + (v1 - v0) * ratio;
    } else {
      const p = -power;
      const ratio = Math.sqrt(Math.max(0, 1 - Math.pow(1 - t, p)));
      return v0 + (v1 - v0) * ratio;
    }
  }
  if (ease === 3) {
    // Polynomial / Lagrange interpolation over contiguous ease===3 run
    let start = idx;
    while (start > 0 && keyframes[start - 1][2] === 3) start--;
    let end = idx + 1;
    while (end < keyframes.length - 1 && keyframes[end][2] === 3) end++;
    let sum = 0;
    for (let i = start; i <= end; i++) {
      let term = keyframes[i][1];
      for (let j = start; j <= end; j++) {
        if (i === j) continue;
        const denom = keyframes[i][0] - keyframes[j][0];
        if (denom !== 0) {
          term *= (tFrame - keyframes[j][0]) / denom;
        }
      }
      sum += term;
    }
    return sum;
  }
  if (ease === 4) {
    // Sine ease
    let ratio: number;
    if (power > 0) {
      ratio = 1 - Math.cos((Math.PI / 2) * t);
    } else if (power < 0) {
      ratio = Math.sin((Math.PI / 2) * t);
    } else {
      ratio = (1 - Math.cos(Math.PI * t)) / 2;
    }
    return v0 + (v1 - v0) * ratio;
  }
  // ease === 0: linear
  return v0 + (v1 - v0) * t;
}

export function evaluateTrack(track: MaTrack, frame: number): number | null {
  const kfs = track.keyframes;
  if (kfs.length === 0) return null;

  const firstFrame = kfs[0][0];
  const lastFrame = kfs[kfs.length - 1][0];
  const span = lastFrame - firstFrame;

  if (frame < firstFrame) {
    return null;
  }
  if (kfs.length === 1 || span <= 0) {
    return kfs[kfs.length - 1][1];
  }

  let tf = frame;
  if (track.loop === -1) {
    tf = firstFrame + (((frame - firstFrame) % span) + span) % span;
  } else if (track.loop > 1) {
    const total = span * track.loop;
    if (frame - firstFrame >= total) {
      return kfs[kfs.length - 1][1];
    }
    tf = firstFrame + (((frame - firstFrame) % span) + span) % span;
  } else {
    if (frame >= lastFrame) {
      return kfs[kfs.length - 1][1];
    }
  }

  // Binary search for the rightmost segment containing tf (matches duplicate-frame semantics)
  let lo = 0;
  let hi = kfs.length - 2;
  let seg = kfs.length - 2;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (tf < kfs[mid][0]) {
      hi = mid - 1;
    } else if (tf > kfs[mid + 1][0] || (tf === kfs[mid + 1][0] && mid + 1 < kfs.length - 1)) {
      lo = mid + 1;
    } else {
      seg = mid;
      break;
    }
  }
  return interpolateSegment(kfs, seg, tf);
}

interface WorkingPart {
  parent: number;
  unitId: number;
  imgcut: number;
  zDepth: number;
  posX: number;
  posY: number;
  pivX: number;
  pivY: number;
  scaleX: number;
  scaleY: number;
  angle: number;
  opacity: number;
  glow: number;
  flipH: boolean;
  flipV: boolean;
}

/**
 * Evaluate all bones of a PONOS model at a given 30Hz animation frame.
 * Returns parts sorted by draw order (zDepth ascending, tie-break by bone index).
 */
// WeakMap pose cache keyed by (bundle -> anim|null -> quantized 0.5-frame index).
// Multiple identical cats/enemies on screen reuse the same evaluated bone pose with zero GC churn.
const MAX_CACHED_FRAMES_PER_ANIM = 96;
const NULL_ANIM_KEY = {} as MaAnim;
const poseCache = new WeakMap<AnimBundle, WeakMap<MaAnim, Map<number, EvaluatedPart[]>>>();

export function evaluatePose(bundle: AnimBundle, anim: MaAnim | null, frame: number): EvaluatedPart[] {
  const qFrame = Math.round(frame * 2);
  const animKey = anim ?? NULL_ANIM_KEY;
  let byAnim = poseCache.get(bundle);
  if (!byAnim) {
    byAnim = new WeakMap();
    poseCache.set(bundle, byAnim);
  }
  let byFrame = byAnim.get(animKey);
  if (!byFrame) {
    byFrame = new Map();
    byAnim.set(animKey, byFrame);
  }
  const cached = byFrame.get(qFrame);
  if (cached) return cached;

  const { parts, scaleUnit, angleUnit, opacityUnit, baseX = 0, baseY = 0 } = bundle.model;
  const n = parts.length;
  const su = scaleUnit || 1000;
  const au = angleUnit || 3600;
  const ou = opacityUnit || 255;

  const working: WorkingPart[] = parts.map((p, idx) => ({
    parent: p.parent,
    unitId: p.unitId,
    imgcut: p.imgcut,
    zDepth: p.zDepth,
    // Root bone's mamodel posX/posY is editor canvas offset, not runtime world translation
    posX: idx === 0 ? 0 : p.posX,
    posY: idx === 0 ? 0 : p.posY,
    pivX: p.pivX,
    pivY: p.pivY,
    scaleX: p.scaleX,
    scaleY: p.scaleY,
    angle: p.angle,
    opacity: p.opacity,
    glow: p.glow,
    flipH: false,
    flipV: false,
  }));

  if (anim) {
    for (const track of anim.tracks) {
      if (track.partId < 0 || track.partId >= n) continue;
      const val = evaluateTrack(track, frame);
      if (val === null) continue;
      const wp = working[track.partId];
      switch (track.modId) {
        case 0:
          wp.parent = Math.trunc(val);
          break;
        case 2:
          wp.imgcut = Math.trunc(val);
          break;
        case 3:
          wp.zDepth = Math.trunc(val);
          break;
        case 4:
          wp.posX += val;
          break;
        case 5:
          wp.posY += val;
          break;
        case 6:
          wp.pivX += val;
          break;
        case 7:
          wp.pivY += val;
          break;
        case 8:
          wp.scaleX = (wp.scaleX * val) / su;
          wp.scaleY = (wp.scaleY * val) / su;
          break;
        case 9:
          wp.scaleX = (wp.scaleX * val) / su;
          break;
        case 10:
          wp.scaleY = (wp.scaleY * val) / su;
          break;
        case 11:
          wp.angle += val;
          break;
        case 12:
          wp.opacity = (wp.opacity * val) / ou;
          break;
        case 13:
          wp.flipH = Math.trunc(val) !== 0;
          break;
        case 14:
          wp.flipV = Math.trunc(val) !== 0;
          break;
        default:
          break;
      }
    }
  }

  const worldMat: (Mat2D | null)[] = new Array(n).fill(null);
  const worldOp: (number | null)[] = new Array(n).fill(null);
  const visiting = new Uint8Array(n);

  const resolve = (idx: number): { mat: Mat2D; op: number } => {
    if (worldMat[idx] !== null && worldOp[idx] !== null) {
      return { mat: worldMat[idx]!, op: worldOp[idx]! };
    }
    const wp = working[idx];
    const sx = (wp.scaleX / su) * (wp.flipH ? -1 : 1);
    const sy = (wp.scaleY / su) * (wp.flipV ? -1 : 1);
    const rad = (wp.angle / au) * Math.PI * 2;
    let localMat = makeLocalMat(wp.posX, wp.posY, rad, sx, sy);
    // Apply PONOS mamodel confs[0] ground/collision anchor in root bone local space so (0, 0) sits at unit feet.
    if (idx === 0 && (baseX !== 0 || baseY !== 0)) {
      localMat = mulMat(localMat, [1, 0, 0, 1, -baseX, -baseY]);
    }
    const localOp = Math.max(0, Math.min(1, wp.opacity / ou));

    const parentIdx = wp.parent;
    if (parentIdx < 0 || parentIdx >= n || parentIdx === idx || visiting[parentIdx]) {
      worldMat[idx] = localMat;
      worldOp[idx] = localOp;
      return { mat: localMat, op: localOp };
    }
    visiting[idx] = 1;
    const parent = resolve(parentIdx);
    visiting[idx] = 0;

    const mat = mulMat(parent.mat, localMat);
    const op = parent.op * localOp;
    worldMat[idx] = mat;
    worldOp[idx] = op;
    return { mat, op };
  };

  const out: EvaluatedPart[] = [];
  for (let i = 0; i < n; i++) {
    const { mat, op } = resolve(i);
    const wp = working[i];
    // Dummy container bones (unitId === -1, e.g. ダミー親) never render a sprite in PONOS/BCU.
    if (wp.unitId < 0 || wp.imgcut < 0 || wp.imgcut >= bundle.cuts.length || op <= 0.001) continue;
    out.push({
      index: i,
      imgcut: wp.imgcut,
      zDepth: wp.zDepth,
      pivX: wp.pivX,
      pivY: wp.pivY,
      worldOpacity: op,
      glow: wp.glow,
      matrix: mat,
    });
  }

  out.sort((a, b) => (a.zDepth !== b.zDepth ? a.zDepth - b.zDepth : a.index - b.index));
  if (byFrame.size >= MAX_CACHED_FRAMES_PER_ANIM) {
    const oldest = byFrame.keys().next().value;
    if (oldest !== undefined) byFrame.delete(oldest);
  }
  byFrame.set(qFrame, out);
  return out;
}

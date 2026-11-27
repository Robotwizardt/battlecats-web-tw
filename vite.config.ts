import fs from 'node:fs';
import path from 'node:path';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

const RAW_DIR = path.resolve(process.cwd(), 'data/tw-15.7.0/raw');
const ANIM_DIRS = [
  path.join(RAW_DIR, 'ImageDataLocal'),
  path.join(RAW_DIR, 'Server/ImageDataServer'),
];
const IMG_DIRS = [
  path.join(RAW_DIR, 'NumberLocal'),
  path.join(RAW_DIR, 'Server/NumberServer'),
  path.join(RAW_DIR, 'ImageLocal'),
  path.join(RAW_DIR, 'Server/ImageServer'),
];

const ANIM_LABELS: Record<string, string> = {
  '00': '移动 (walk)',
  '01': '待机 (idle)',
  '02': '攻击 (attack)',
  '03': '击退 (kb)',
  '04': '进场 (entry)',
  '05': '钻出 (emerge)',
};

function findFirst(dirs: string[], names: string[]): string | null {
  for (const name of names) {
    for (const dir of dirs) {
      const p = path.join(dir, name);
      if (fs.existsSync(p)) return p;
    }
  }
  return null;
}

function cellInt(s: string | undefined): number {
  if (!s) return 0;
  const clean = s.split('//')[0].trim();
  const n = Number.parseInt(clean, 10);
  return Number.isFinite(n) ? n : 0;
}

function parseAnimBundleOnDemand(key: string): Record<string, unknown> | null {
  // key formats: cat_000_f, enemy_021_e, fx_soul
  let stem = key;
  if (key.startsWith('cat_')) stem = key.slice(4);
  else if (key.startsWith('enemy_')) stem = key.slice(6);

  const cutPath = findFirst(ANIM_DIRS, [`i${stem}_tw.imgcut`, `${stem}.imgcut`]);
  const modelPath = findFirst(ANIM_DIRS, [`${stem}.mamodel`]);
  if (!cutPath || !modelPath) return null;

  const cutLines = fs.readFileSync(cutPath, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
  if (cutLines.length < 4 || cutLines[0].trim() !== '[imgcut]') return null;
  const imgName = cutLines[2].trim();
  const cutCount = cellInt(cutLines[3]);
  const cuts = [];
  for (let i = 0; i < cutCount && 4 + i < cutLines.length; i++) {
    const parts = cutLines[4 + i].split(',');
    if (parts.length < 4) continue;
    cuts.push({
      x: cellInt(parts[0]),
      y: cellInt(parts[1]),
      w: cellInt(parts[2]),
      h: cellInt(parts[3]),
    });
  }

  const imgPath = findFirst(IMG_DIRS, [imgName, `i${stem}_tw.png`, `${stem}.png`]);
  if (!imgPath) return null;

  const modLines = fs.readFileSync(modelPath, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
  if (modLines.length < 4 || !modLines[0].trim().startsWith('[modelanim:model')) return null;
  const partCount = cellInt(modLines[2]);
  const parts = [];
  for (let i = 0; i < partCount && 3 + i < modLines.length; i++) {
    const cols = modLines[3 + i].split(',');
    parts.push({
      parent: cellInt(cols[0]),
      unitId: cellInt(cols[1]),
      imgcut: cellInt(cols[2]),
      zDepth: cellInt(cols[3]),
      posX: cellInt(cols[4]),
      posY: cellInt(cols[5]),
      pivX: cellInt(cols[6]),
      pivY: cellInt(cols[7]),
      scaleX: cellInt(cols[8]),
      scaleY: cellInt(cols[9]),
      angle: cellInt(cols[10]),
      opacity: cellInt(cols[11]),
      glow: cellInt(cols[12]),
      name: (cols[13] ?? '').trim(),
    });
  }
  const unitLine = (modLines[3 + partCount] ?? '1000,3600,255').split(',');
  const confCount = cellInt((modLines[4 + partCount] ?? '0').split(',')[0]);
  const confCols = confCount > 0 ? (modLines[5 + partCount] ?? '').split(',') : [];
  const model = {
    parts,
    scaleUnit: cellInt(unitLine[0]) || 1000,
    angleUnit: cellInt(unitLine[1]) || 3600,
    opacityUnit: cellInt(unitLine[2]) || 255,
    baseX: confCols.length >= 4 ? cellInt(confCols[2]) : 0,
    baseY: confCols.length >= 4 ? cellInt(confCols[3]) : 0,
  };

  const anims: Record<string, unknown> = {};
  for (const aid of ['00', '01', '02', '03', '04', '05']) {
    const maPath = findFirst(ANIM_DIRS, [`${stem}${aid}.maanim`]);
    if (!maPath) continue;
    const lines = fs.readFileSync(maPath, 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
    if (lines.length < 3 || !lines[0].trim().startsWith('[modelanim:animation')) continue;
    const trackCount = cellInt(lines[2]);
    const tracks = [];
    let duration = 1;
    let idx = 3;
    for (let t = 0; t < trackCount && idx < lines.length; t++) {
      const hdr = lines[idx++].split(',');
      if (hdr.length < 3 || idx >= lines.length) break;
      const kfCount = cellInt(lines[idx++]);
      const keyframes = [];
      for (let k = 0; k < kfCount && idx < lines.length; k++) {
        const c = lines[idx++].split(',');
        const f = cellInt(c[0]);
        if (f > duration) duration = f;
        keyframes.push([f, cellInt(c[1]), cellInt(c[2]), cellInt(c[3])]);
      }
      if (keyframes.length) {
        tracks.push({
          partId: cellInt(hdr[0]),
          modId: cellInt(hdr[1]),
          loop: hdr[2] !== undefined ? cellInt(hdr[2]) : 1,
          minVal: cellInt(hdr[3]),
          maxVal: cellInt(hdr[4]),
          keyframes,
        });
      }
    }
    anims[aid] = {
      id: aid,
      label: ANIM_LABELS[aid] ?? `动作 ${aid}`,
      duration: Math.max(1, duration),
      tracks,
    };
  }

  return {
    key,
    image: `/api/anim-img/${path.basename(imgPath)}`,
    cuts,
    model,
    anims,
  };
}

function rawAnimPlugin(): Plugin {
  return {
    name: 'ponos-raw-anim-server',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const url = req.url ?? '';
        if (url.startsWith('/api/anim/')) {
          const key = decodeURIComponent(url.slice('/api/anim/'.length).replace(/\.json$/, ''));
          if (!/^[a-zA-Z0-9_-]+$/.test(key)) {
            res.statusCode = 400;
            res.end('invalid key');
            return;
          }
          const bundle = parseAnimBundleOnDemand(key);
          if (!bundle) {
            res.statusCode = 404;
            res.end('not found');
            return;
          }
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify(bundle));
          return;
        }
        if (url.startsWith('/api/anim-img/')) {
          const fname = path.basename(decodeURIComponent(url.slice('/api/anim-img/'.length)));
          const found = findFirst(IMG_DIRS, [fname]);
          if (!found) {
            res.statusCode = 404;
            res.end('not found');
            return;
          }
          res.setHeader('Content-Type', 'image/png');
          fs.createReadStream(found).pipe(res);
          return;
        }
        next();
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), rawAnimPlugin()],
  server: {
    host: '0.0.0.0',
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:30142',
    },
    watch: { ignored: ['**/data/**', '**/public/assets/**', '**/dist/**'] },
  },
  build: { target: 'es2022', copyPublicDir: false },
});

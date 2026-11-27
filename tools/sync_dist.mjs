#!/usr/bin/env node
/**
 * Zero-downtime, zero-duplicate-disk static build sync for Battle Cats Web.
 *
 * - Hardlinks immutable public/ assets & data into dist/ (same inode => 0 extra disk,
 *   100% real files inside Docker bind-mounts like /srv/cat).
 * - Syncs fresh Vite build output from dist_stage/ (index.html + hashed assets/*)
 *   and prunes stale Vite hashed JS/CSS chunks after the new index.html is live.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const STAGE_DIR = path.join(ROOT, 'dist_stage');
const DIST_DIR = path.join(ROOT, 'dist');

const HASHED_BUNDLE_RE = /^[^/]+-[A-Za-z0-9_-]{8}\.(js|css|map)$/;

if (!fs.existsSync(STAGE_DIR)) {
  console.error(`[sync_dist] Missing ${STAGE_DIR}; run vite build --outDir dist_stage first.`);
  process.exit(1);
}

fs.mkdirSync(DIST_DIR, { recursive: true });

let linkedCount = 0;
let skippedSameInode = 0;
let copiedCount = 0;
let prunedCount = 0;

function ensureHardlink(srcFile, dstFile) {
  const srcStat = fs.statSync(srcFile);
  if (fs.existsSync(dstFile)) {
    const dstStat = fs.lstatSync(dstFile);
    if (dstStat.isFile() && dstStat.dev === srcStat.dev && dstStat.ino === srcStat.ino) {
      skippedSameInode++;
      return;
    }
    fs.rmSync(dstFile, { recursive: true, force: true });
  }
  try {
    fs.linkSync(srcFile, dstFile);
    linkedCount++;
  } catch {
    fs.copyFileSync(srcFile, dstFile);
    copiedCount++;
  }
}

/** Recursively hardlink srcDir -> dstDir and prune files deleted from srcDir (preserving ignored top-level assets). */
function syncPublicTree(srcDir, dstDir, isDistAssetsRoot = false) {
  fs.mkdirSync(dstDir, { recursive: true });
  const srcEntries = new Map();
  for (const ent of fs.readdirSync(srcDir, { withFileTypes: true })) {
    srcEntries.set(ent.name, ent);
  }

  // Link/create everything present in public/
  for (const [name, ent] of srcEntries) {
    const srcPath = path.join(srcDir, name);
    const dstPath = path.join(dstDir, name);
    if (ent.isDirectory()) {
      syncPublicTree(srcPath, dstPath, isDistAssetsRoot === false && dstPath === path.join(DIST_DIR, 'assets'));
    } else if (ent.isFile()) {
      ensureHardlink(srcPath, dstPath);
    }
  }

  // Prune stale files/dirs that no longer exist in public/ (except Vite-generated files in dist/ & dist/assets/)
  const isDistRoot = dstDir === DIST_DIR;
  for (const ent of fs.readdirSync(dstDir, { withFileTypes: true })) {
    if (srcEntries.has(ent.name)) continue;
    if (isDistRoot && (ent.name === 'index.html' || ent.name === 'assets' || ent.name === 'manifest.webmanifest')) {
      continue;
    }
    if (isDistAssetsRoot && ent.isFile() && HASHED_BUNDLE_RE.test(ent.name)) {
      continue;
    }
    fs.rmSync(path.join(dstDir, ent.name), { recursive: true, force: true });
    prunedCount++;
  }
}

// 1. Sync public/ via zero-copy hardlinks
if (fs.existsSync(PUBLIC_DIR)) {
  syncPublicTree(PUBLIC_DIR, DIST_DIR, false);
}

// 2. Copy new Vite hashed assets BEFORE replacing index.html (zero-downtime for live clients)
const stageAssetsDir = path.join(STAGE_DIR, 'assets');
const distAssetsDir = path.join(DIST_DIR, 'assets');
const liveStageAssetFiles = new Set();
if (fs.existsSync(stageAssetsDir)) {
  fs.mkdirSync(distAssetsDir, { recursive: true });
  for (const ent of fs.readdirSync(stageAssetsDir, { withFileTypes: true })) {
    if (!ent.isFile()) continue;
    liveStageAssetFiles.add(ent.name);
    const src = path.join(stageAssetsDir, ent.name);
    const dst = path.join(distAssetsDir, ent.name);
    const tmp = `${dst}.tmp-${process.pid}`;
    fs.copyFileSync(src, tmp);
    fs.renameSync(tmp, dst);
    copiedCount++;
  }
}

// 3. Atomically replace root files produced by Vite (index.html, etc.)
for (const ent of fs.readdirSync(STAGE_DIR, { withFileTypes: true })) {
  if (ent.name === 'assets') continue;
  if (ent.isFile()) {
    const src = path.join(STAGE_DIR, ent.name);
    const dst = path.join(DIST_DIR, ent.name);
    const tmp = `${dst}.tmp-${process.pid}`;
    fs.copyFileSync(src, tmp);
    fs.renameSync(tmp, dst);
    copiedCount++;
  }
}

// 4. Prune old Vite hashed JS/CSS chunks no longer in this build
if (fs.existsSync(distAssetsDir)) {
  for (const ent of fs.readdirSync(distAssetsDir, { withFileTypes: true })) {
    if (!ent.isFile()) continue;
    if (HASHED_BUNDLE_RE.test(ent.name) && !liveStageAssetFiles.has(ent.name)) {
      fs.rmSync(path.join(distAssetsDir, ent.name), { force: true });
      prunedCount++;
    }
  }
}

// 5. Remove staging directory
fs.rmSync(STAGE_DIR, { recursive: true, force: true });

console.log(
  `[sync_dist] Done: linked=${linkedCount}, reused_inodes=${skippedSameInode}, copied=${copiedCount}, pruned=${prunedCount}`,
);

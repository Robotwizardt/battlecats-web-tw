import type { AnimBundle, LoadedAnimBundle } from './types';

const DEFAULT_MAX_CACHE_ENTRIES = 140;

interface CacheEntry {
  promise: Promise<LoadedAnimBundle>;
  resolved?: LoadedAnimBundle;
}

let maxCacheEntries = DEFAULT_MAX_CACHE_ENTRIES;
// Map preserves insertion order; we delete+reinsert on access for O(1) LRU.
const cache = new Map<string, CacheEntry>();
const pinnedCounts = new Map<string, number>();

function touchEntry(key: string, entry: CacheEntry): void {
  cache.delete(key);
  cache.set(key, entry);
}

function isPinned(key: string): boolean {
  return (pinnedCounts.get(key) ?? 0) > 0;
}

function evictIfNeeded(): void {
  if (cache.size <= maxCacheEntries) return;
  for (const [k, entry] of cache.entries()) {
    if (cache.size <= maxCacheEntries) break;
    if (isPinned(k)) continue;
    cache.delete(k);
    // Help GC release GPU-backed image references when unreferenced elsewhere
    if (entry.resolved) {
      entry.resolved = undefined;
    }
  }
}

export function setAnimCacheLimit(limit: number): void {
  maxCacheEntries = Math.max(16, Math.floor(limit));
  evictIfNeeded();
}

export function getAnimCacheStats(): { size: number; limit: number; pinned: number } {
  return { size: cache.size, limit: maxCacheEntries, pinned: pinnedCounts.size };
}

export function clearAnimCache(): void {
  cache.clear();
  pinnedCounts.clear();
}

/** Pin animation keys (e.g. active battle lineup/waves) so LRU eviction never drops them mid-battle. */
export function pinAnimKeys(keys: Iterable<string>): void {
  for (const key of keys) {
    const k = `key:${key}`;
    pinnedCounts.set(k, (pinnedCounts.get(k) ?? 0) + 1);
    const existing = cache.get(k);
    if (existing) touchEntry(k, existing);
  }
}

export function unpinAnimKeys(keys: Iterable<string>): void {
  for (const key of keys) {
    const k = `key:${key}`;
    const next = (pinnedCounts.get(k) ?? 0) - 1;
    if (next <= 0) pinnedCounts.delete(k);
    else pinnedCounts.set(k, next);
  }
  evictIfNeeded();
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Failed to load sprite image: ${src}`));
    img.src = src;
  });
}

export function loadAnimBundle(bundleUrl: string): Promise<LoadedAnimBundle> {
  const existing = cache.get(bundleUrl);
  if (existing) {
    touchEntry(bundleUrl, existing);
    return existing.promise;
  }

  const entry: CacheEntry = { promise: Promise.resolve(null as unknown as LoadedAnimBundle) };
  entry.promise = (async () => {
    const res = await fetch(bundleUrl);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} loading anim bundle ${bundleUrl}`);
    }
    const bundle = (await res.json()) as AnimBundle;
    const image = await loadImage(bundle.image);
    const loaded: LoadedAnimBundle = { bundle, image };
    entry.resolved = loaded;
    return loaded;
  })();

  cache.set(bundleUrl, entry);
  evictIfNeeded();
  entry.promise.catch(() => {
    if (cache.get(bundleUrl) === entry) cache.delete(bundleUrl);
  });
  return entry.promise;
}

/**
 * Load an animation bundle by key (e.g. 'cat_000_f', 'enemy_021_e', 'fx_soul').
 * Tries static /assets/anims/<key>.json first. The dev-only on-demand
 * /api/anim/<key>.json fallback is never contacted in production, so missing
 * animations cannot spam the production account API server.
 */
export function loadAnimByKey(key: string): Promise<LoadedAnimBundle> {
  const cacheKey = `key:${key}`;
  const existing = cache.get(cacheKey);
  if (existing) {
    touchEntry(cacheKey, existing);
    return existing.promise;
  }

  const isDev = Boolean((import.meta as unknown as { env?: { DEV?: boolean } }).env?.DEV);
  const entry: CacheEntry = { promise: Promise.resolve(null as unknown as LoadedAnimBundle) };
  entry.promise = loadAnimBundle(`/assets/anims/${key}.json`)
    .catch((err: unknown) => {
      if (isDev) {
        return loadAnimBundle(`/api/anim/${key}.json`);
      }
      throw err;
    })
    .then((loaded) => {
      entry.resolved = loaded;
      return loaded;
    });

  cache.set(cacheKey, entry);
  evictIfNeeded();
  entry.promise.catch(() => {
    if (cache.get(cacheKey) === entry) cache.delete(cacheKey);
  });
  return entry.promise;
}

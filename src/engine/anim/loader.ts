/// <reference types="vite/client" />
import type { AnimBundle, LoadedAnimBundle } from './types';

const cache = new Map<string, Promise<LoadedAnimBundle>>();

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
  if (existing) return existing;

  const promise = (async () => {
    const res = await fetch(bundleUrl);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status} loading anim bundle ${bundleUrl}`);
    }
    const bundle = (await res.json()) as AnimBundle;
    const image = await loadImage(bundle.image);
    return { bundle, image };
  })();

  cache.set(bundleUrl, promise);
  promise.catch(() => cache.delete(bundleUrl));
  return promise;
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
  if (existing) return existing;

  const promise = loadAnimBundle(`/assets/anims/${key}.json`).catch((err: unknown) => {
    if (import.meta.env.DEV) {
      return loadAnimBundle(`/api/anim/${key}.json`);
    }
    throw err;
  });

  cache.set(cacheKey, promise);
  promise.catch(() => cache.delete(cacheKey));
  return promise;
}

export const NEEDLE3_MODEL_URL =
  'https://huggingface.co/Cactus-Compute/needle3/resolve/c95d25b4efa1e9601e785d92438e4ade0dbddbf8/needle3.cact';
export const NEEDLE3_CACHE_NAME = 'stacklab-needle3-v1';

/** True when the Needle 3 weights are already in the Cache API, so loading needs no download. */
export async function isNeedleModelCached(): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    if (!(await caches.has(NEEDLE3_CACHE_NAME))) return false;
    const cache = await caches.open(NEEDLE3_CACHE_NAME);
    return Boolean(await cache.match(NEEDLE3_MODEL_URL));
  } catch {
    return false;
  }
}

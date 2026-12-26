/**
 * Bounded LRU decoded-image cache for instant, flash-free reader page flips.
 *
 * ReaderPreloadArea already fetches upcoming pages into the HTTP cache (bytes only)
 * to avoid decoding dozens of giant bitmaps into RAM at once.
 * This cache complements that by keeping ONLY a small sliding window of immediately
 * adjacent pages (max 6) pre-decoded in Blink's MemoryCache so the next/previous
 * page paints synchronously on frame 1 without flashing the background.
 */

const MAX_DECODED_IMAGES = 6;

type DecodedEntry = {
  url: string;
  img: HTMLImageElement;
  w: number;
  h: number;
};

const decodedCache = new Map<string, DecodedEntry>();
const inFlightDecodes = new Map<string, Promise<DecodedEntry | null>>();

function touchEntry(url: string, entry: DecodedEntry) {
  if (decodedCache.has(url)) {
    decodedCache.delete(url);
  }
  decodedCache.set(url, entry);
  while (decodedCache.size > MAX_DECODED_IMAGES) {
    const oldestKey = decodedCache.keys().next().value;
    if (oldestKey === undefined) break;
    decodedCache.delete(oldestKey);
  }
}

export function isImagePredecoded(url: string | null | undefined): boolean {
  if (!url) return false;
  const entry = decodedCache.get(url);
  if (!entry) return false;
  if (entry.w > 0 && entry.h > 0 && entry.img.complete && entry.img.naturalWidth > 0) {
    return true;
  }
  decodedCache.delete(url);
  return false;
}

export function getPredecodedDimensions(url: string | null | undefined): { w: number; h: number } | null {
  if (!url) return null;
  const entry = decodedCache.get(url);
  if (!entry || entry.w <= 0 || entry.h <= 0) return null;
  return { w: entry.w, h: entry.h };
}

export function markImageDecoded(url: string | null | undefined, img: HTMLImageElement | null): void {
  if (!url || !img) return;
  const w = img.naturalWidth || img.width;
  const h = img.naturalHeight || img.height;
  if (w <= 0 || h <= 0) return;
  touchEntry(url, { url, img, w, h });
}

export function predecodeImageUrl(url: string | null | undefined): Promise<DecodedEntry | null> {
  if (!url || typeof window === 'undefined' || typeof Image === 'undefined') {
    return Promise.resolve(null);
  }

  const existing = decodedCache.get(url);
  if (existing && existing.w > 0 && existing.h > 0 && existing.img.complete && existing.img.naturalWidth > 0) {
    touchEntry(url, existing);
    return Promise.resolve(existing);
  }

  const inflight = inFlightDecodes.get(url);
  if (inflight) return inflight;

  const promise = new Promise<DecodedEntry | null>((resolve) => {
    const img = new Image();
    img.decoding = 'async';

    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      inFlightDecodes.delete(url);
      const w = img.naturalWidth || img.width;
      const h = img.naturalHeight || img.height;
      if (w > 0 && h > 0) {
        const entry: DecodedEntry = { url, img, w, h };
        touchEntry(url, entry);
        resolve(entry);
      } else {
        resolve(null);
      }
    };

    const fail = () => {
      if (settled) return;
      settled = true;
      inFlightDecodes.delete(url);
      resolve(null);
    };

    img.onload = () => {
      if (typeof img.decode === 'function') {
        img.decode().then(finish, finish);
      } else {
        finish();
      }
    };
    img.onerror = fail;
    img.src = url;

    if (img.complete && img.naturalWidth > 0) {
      if (typeof img.decode === 'function') {
        img.decode().then(finish, finish);
      } else {
        finish();
      }
    }
  });

  inFlightDecodes.set(url, promise);
  return promise;
}

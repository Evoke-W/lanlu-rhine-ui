import type { AuthUser } from '@/types/auth';
import { getAuthBearerHeaders, syncSessionCookieFromStorage } from '@/lib/auth/session-token';

export const LOGIN_AVATAR_CACHE_KEY = 'lanlu.rhine-login.avatars';
const MAX_CACHED_AVATARS = 8;
const MAX_AVATAR_DATA_URL_BYTES = 300 * 1024;

interface AvatarCacheEntry {
  assetId: number;
  dataUrl: string;
  updatedAt: number;
}

type AvatarCacheMap = Record<string, AvatarCacheEntry>;

function normalizeUsername(username: string): string {
  return username.trim().toLowerCase();
}

function readCache(): AvatarCacheMap {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LOGIN_AVATAR_CACHE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed as AvatarCacheMap;
  } catch {
    return {};
  }
}

function writeCache(map: AvatarCacheMap): void {
  if (typeof window === 'undefined') return;
  try {
    const entries = Object.entries(map)
      .filter(([, v]) => v && typeof v.dataUrl === 'string' && v.dataUrl.startsWith('data:image/'))
      .sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0))
      .slice(0, MAX_CACHED_AVATARS);
    window.localStorage.setItem(LOGIN_AVATAR_CACHE_KEY, JSON.stringify(Object.fromEntries(entries)));
  } catch {
    // Ignore storage quota or private-mode access errors.
  }
}

function blobToDataUrl(blob: Blob): Promise<string | null> {
  if (typeof FileReader === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(typeof reader.result === 'string' ? reader.result : null);
    };
    reader.onerror = () => resolve(null);
    reader.readAsDataURL(blob);
  });
}

async function downsampleToWebpDataUrl(blob: Blob): Promise<string | null> {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof Image === 'undefined') {
    return null;
  }
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image decode failed'));
      el.src = objectUrl;
    });
    const maxDim = 256;
    const scale = Math.min(1, maxDim / Math.max(img.naturalWidth || maxDim, img.naturalHeight || maxDim));
    const width = Math.max(1, Math.round((img.naturalWidth || maxDim) * scale));
    const height = Math.max(1, Math.round((img.naturalHeight || maxDim) * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    ctx.drawImage(img, 0, 0, width, height);
    const webp = canvas.toDataURL('image/webp', 0.84);
    return webp.length <= MAX_AVATAR_DATA_URL_BYTES ? webp : null;
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export function getCachedAvatar(username: string): string | null {
  const key = normalizeUsername(username);
  if (!key) return null;
  const entry = readCache()[key];
  if (!entry || typeof entry.dataUrl !== 'string' || !entry.dataUrl.startsWith('data:image/')) {
    return null;
  }
  return entry.dataUrl;
}

export async function fetchLiveLoginAvatar(
  identifier: string,
  signal?: AbortSignal
): Promise<string | null> {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return null;
  const trimmed = identifier.trim();
  if (!trimmed) return null;
  const key = normalizeUsername(trimmed);

  try {
    const resp = await fetch(`/api/auth/avatar/${encodeURIComponent(trimmed)}`, {
      method: 'GET',
      credentials: 'same-origin',
      signal,
    });
    if (!resp.ok) {
      if (resp.status === 404) {
        const map = readCache();
        if (key in map) {
          delete map[key];
          writeCache(map);
        }
      }
      return null;
    }
    const contentType = resp.headers.get('content-type') || '';
    if (contentType && !contentType.toLowerCase().startsWith('image/')) {
      return null;
    }

    const blob = await resp.blob();
    if (!blob || blob.size <= 0) return null;

    let dataUrl = blob.size <= MAX_AVATAR_DATA_URL_BYTES ? await blobToDataUrl(blob) : null;
    if (!dataUrl || dataUrl.length > MAX_AVATAR_DATA_URL_BYTES) {
      dataUrl = await downsampleToWebpDataUrl(blob);
    }
    if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;

    const latest = readCache();
    latest[key] = {
      assetId: latest[key]?.assetId ?? 1,
      dataUrl,
      updatedAt: Date.now(),
    };
    writeCache(latest);
    return dataUrl;
  } catch {
    return null;
  }
}

export async function syncLoginAvatarCache(
  user: Pick<AuthUser, 'username' | 'avatarAssetId'> | null | undefined
): Promise<string | null> {
  if (typeof window === 'undefined' || !user?.username) return null;
  const key = normalizeUsername(user.username);
  if (!key) return null;

  const assetId = typeof user.avatarAssetId === 'number' ? Math.trunc(user.avatarAssetId) : 0;
  const map = readCache();

  if (assetId <= 0) {
    if (key in map) {
      delete map[key];
      writeCache(map);
    }
    return null;
  }

  const existing = map[key];
  if (existing && existing.assetId === assetId && existing.dataUrl.startsWith('data:image/')) {
    return existing.dataUrl;
  }

  if (typeof fetch !== 'function') return null;

  try {
    syncSessionCookieFromStorage();
    const resp = await fetch(`/api/assets/${assetId}`, {
      credentials: 'include',
      headers: getAuthBearerHeaders(),
    });
    if (!resp.ok) {
      if (resp.status === 404 && key in map) {
        delete map[key];
        writeCache(map);
      }
      return null;
    }
    const blob = await resp.blob();
    let dataUrl = blob.size <= MAX_AVATAR_DATA_URL_BYTES ? await blobToDataUrl(blob) : null;
    if (!dataUrl || dataUrl.length > MAX_AVATAR_DATA_URL_BYTES) {
      dataUrl = await downsampleToWebpDataUrl(blob);
    }
    if (!dataUrl || !dataUrl.startsWith('data:image/')) return null;

    const latest = readCache();
    latest[key] = { assetId, dataUrl, updatedAt: Date.now() };
    writeCache(latest);
    return dataUrl;
  } catch {
    return null;
  }
}

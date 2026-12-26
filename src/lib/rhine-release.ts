export const RHINE_UI_VERSION = '1.0.0';
export const RHINE_UI_REPO = 'Evoke-W/lanlu-rhine-ui';
export const RHINE_UI_REPO_URL = `https://github.com/${RHINE_UI_REPO}`;
export const RHINE_UI_RELEASES_URL = `${RHINE_UI_REPO_URL}/releases`;
export const RHINE_UI_LATEST_RELEASE_API = `https://api.github.com/repos/${RHINE_UI_REPO}/releases/latest`;

export interface GitHubReleaseAsset {
  name?: string;
  size?: number;
  browser_download_url?: string;
}

export interface GitHubLatestReleaseResponse {
  tag_name?: string;
  name?: string;
  html_url?: string;
  body?: string;
  published_at?: string;
  assets?: GitHubReleaseAsset[];
}

export interface RhineReleaseCheckResult {
  latestTag: string;
  latestVersion: string;
  releaseTitle: string;
  releaseUrl: string;
  downloadUrl: string | null;
  downloadAssetName: string | null;
  downloadAssetSize: number | null;
  publishedAt: string | null;
  notes: string;
  hasUpdate: boolean;
}

export function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^[vV]/, '');
}

/**
 * Compares two semantic version strings (e.g. "v1.2.10" vs "1.2.2").
 * Returns 1 if a > b, -1 if a < b, 0 if equal.
 */
export function compareSemver(a: string, b: string): -1 | 0 | 1 {
  const cleanA = normalizeVersion(a).split('-')[0];
  const cleanB = normalizeVersion(b).split('-')[0];
  const partsA = cleanA.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const partsB = cleanB.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const len = Math.max(partsA.length, partsB.length, 3);

  for (let i = 0; i < len; i++) {
    const numA = partsA[i] ?? 0;
    const numB = partsB[i] ?? 0;
    if (numA > numB) return 1;
    if (numA < numB) return -1;
  }
  return 0;
}

export function pickWebUiZipAsset(
  assets?: GitHubReleaseAsset[]
): GitHubReleaseAsset | null {
  if (!Array.isArray(assets) || assets.length === 0) return null;
  const preferred = assets.find(
    (asset) =>
      typeof asset.name === 'string' &&
      /lanlu-rhine-webui.*\.zip$/i.test(asset.name) &&
      typeof asset.browser_download_url === 'string'
  );
  if (preferred) return preferred;

  const fallbackZip = assets.find(
    (asset) =>
      typeof asset.name === 'string' &&
      /\.zip$/i.test(asset.name) &&
      typeof asset.browser_download_url === 'string'
  );
  return fallbackZip ?? null;
}

export function formatAssetSize(bytes: number | null): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }
  if (bytes >= 1024) {
    return `${Math.round(bytes / 1024)} KB`;
  }
  return `${bytes} B`;
}

export async function checkLatestRhineRelease(
  currentVersion: string = RHINE_UI_VERSION,
  timeoutMs = 10000
): Promise<RhineReleaseCheckResult> {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(RHINE_UI_LATEST_RELEASE_API, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
      },
      cache: 'no-store',
      signal: controller.signal,
    });

    if (response.status === 403 || response.status === 429) {
      throw new Error('RATE_LIMITED');
    }
    if (response.status === 404) {
      throw new Error('NO_RELEASE');
    }
    if (!response.ok) {
      throw new Error(`HTTP_${response.status}`);
    }

    const data = (await response.json()) as GitHubLatestReleaseResponse;
    const latestTag = (data.tag_name || '').trim();
    if (!latestTag) {
      throw new Error('INVALID_PAYLOAD');
    }

    const latestVersion = normalizeVersion(latestTag);
    const asset = pickWebUiZipAsset(data.assets);

    return {
      latestTag,
      latestVersion,
      releaseTitle: (data.name || latestTag).trim(),
      releaseUrl: data.html_url || RHINE_UI_RELEASES_URL,
      downloadUrl: asset?.browser_download_url ?? null,
      downloadAssetName: asset?.name ?? null,
      downloadAssetSize: typeof asset?.size === 'number' ? asset.size : null,
      publishedAt: data.published_at ?? null,
      notes: (data.body || '').trim(),
      hasUpdate: compareSemver(latestVersion, currentVersion) > 0,
    };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('TIMEOUT');
    }
    throw error;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

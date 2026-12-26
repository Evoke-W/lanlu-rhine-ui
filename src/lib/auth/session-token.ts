export const AUTH_SESSION_TOKEN_STORAGE_KEY = 'lanlu.auth.session_token';
export const AUTH_COOKIE_NAME = 'auth_token';
export const AUTH_COOKIE_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

const COOKIE_SENTINEL = 'cookie-session';

export function normalizeSessionToken(token?: string | null): string | null {
  if (typeof token !== 'string') return null;
  const trimmed = token.trim();
  if (!trimmed || trimmed === COOKIE_SENTINEL) return null;
  return trimmed;
}

export function getStoredSessionToken(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    return normalizeSessionToken(window.localStorage.getItem(AUTH_SESSION_TOKEN_STORAGE_KEY));
  } catch {
    return null;
  }
}

function getSecureCookieSuffix(): string {
  if (typeof window === 'undefined') return '';
  return window.location?.protocol === 'https:' ? '; Secure' : '';
}

/**
 * Best-effort cookie mirror for same-host multi-port environments (e.g. NAS web portals
 * sharing the same IP/hostname on another port whose redirect/logout flows expire cookies
 * via Set-Cookie: auth_token=; Max-Age=0).
 *
 * Per RFC 6265 §5.3, when the server-issued HttpOnly auth_token cookie is still present,
 * browsers silently ignore non-HTTP document.cookie writes for the same cookie name.
 * Once another port wipes the HttpOnly cookie, this immediately restores auth_token so
 * <img>, <video>, <audio>, downloads, and raw fetch() requests continue working.
 */
export function syncSessionCookieFromStorage(explicitToken?: string | null): void {
  if (typeof document === 'undefined') return;
  const token = normalizeSessionToken(explicitToken) ?? getStoredSessionToken();
  if (!token) return;
  try {
    document.cookie = `${AUTH_COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; Max-Age=${AUTH_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${getSecureCookieSuffix()}`;
  } catch {
    // Ignore cookie write errors.
  }
}

export function clearClientAuthCookie(): void {
  if (typeof document === 'undefined') return;
  try {
    document.cookie = `${AUTH_COOKIE_NAME}=; Path=/; Max-Age=0; SameSite=Lax${getSecureCookieSuffix()}`;
  } catch {
    // Ignore cookie clear errors.
  }
}

export function saveSessionToken(token?: string | null): void {
  if (typeof window === 'undefined') return;
  const normalized = normalizeSessionToken(token);
  if (!normalized) return;
  try {
    window.localStorage.setItem(AUTH_SESSION_TOKEN_STORAGE_KEY, normalized);
  } catch {
    // Ignore storage access errors.
  }
  syncSessionCookieFromStorage(normalized);
}

export function clearSessionToken(): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(AUTH_SESSION_TOKEN_STORAGE_KEY);
    } catch {
      // Ignore storage access errors.
    }
  }
  clearClientAuthCookie();
}

export function getAuthBearerHeaders(): Record<string, string> {
  const token = getStoredSessionToken();
  return token ? { Authorization: `Bearer ${token}` } : {};
}

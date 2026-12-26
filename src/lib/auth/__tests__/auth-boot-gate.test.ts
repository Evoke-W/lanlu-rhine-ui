import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AUTH_GATE_CLEARED_EVENT,
  AUTH_HINT_STORAGE_KEY,
  AUTH_SESSION_TOKEN_STORAGE_KEY,
  LOGIN_PALETTE_STORAGE_KEY,
  UI_THEME_STORAGE_KEY,
  buildAuthBootGateScript,
  buildLoginRedirectUrl,
  isLoginPathname,
  resetBootAuthState,
} from '../auth-boot-gate';
import { AUTH_COOKIE_NAME, clearClientAuthCookie } from '../session-token';

function mockLocation(pathname: string, search: string = '') {
  const replace = vi.fn();
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: {
      pathname,
      search,
      href: `http://localhost:8080${pathname}${search}`,
      replace,
    },
  });
  return { replace };
}

function runBootScript(apiBase: string = '') {
  const code = buildAuthBootGateScript(apiBase);
  window.eval(code);
}

describe('auth-boot-gate', () => {
  const originalLocation = window.location;

  beforeEach(() => {
    window.localStorage.clear();
    clearClientAuthCookie();
    resetBootAuthState();
    delete document.documentElement.dataset.rhineAuthGate;
    delete document.documentElement.dataset.rhineLoginPalette;
    delete document.documentElement.dataset.rhineTheme;
    document.documentElement.className = '';
    document.documentElement.style.backgroundColor = '';
    document.documentElement.style.color = '';
    document.documentElement.style.colorScheme = '';
  });

  afterEach(() => {
    Object.defineProperty(window, 'location', {
      configurable: true,
      value: originalLocation,
    });
    vi.unstubAllGlobals();
    vi.useRealTimers();
    resetBootAuthState();
    delete document.documentElement.dataset.rhineAuthGate;
  });

  it('identifies login routes and builds clean redirect URLs', () => {
    expect(isLoginPathname('/login')).toBe(true);
    expect(isLoginPathname('/login/')).toBe(true);
    expect(isLoginPathname('/')).toBe(false);
    expect(isLoginPathname('/archive')).toBe(false);

    expect(buildLoginRedirectUrl('/')).toBe('/login');
    expect(buildLoginRedirectUrl('/index.html')).toBe('/login');
    expect(buildLoginRedirectUrl('/archive/', '?id=abc')).toBe('/login?redirect=%2Farchive%2F%3Fid%3Dabc');
  });

  it('skips auth gate on /login and syncs saved Rhine login palette pre-paint', () => {
    window.localStorage.setItem(LOGIN_PALETTE_STORAGE_KEY, 'night');
    mockLocation('/login/');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);

    runBootScript();

    expect(fetchMock).not.toHaveBeenCalled();
    expect(document.documentElement.dataset.rhineAuthGate).toBeUndefined();
    expect(document.documentElement.dataset.rhineLoginPalette).toBe('night');
    expect(document.documentElement.style.colorScheme).toBe('only dark');
  });

  it('gates root / immediately and redirects to /login on 401 without ever lifting the gate', async () => {
    const { replace } = mockLocation('/');
    window.localStorage.setItem(AUTH_HINT_STORAGE_KEY, '1');
    const fetchMock = vi.fn().mockResolvedValue({
      status: 401,
      ok: false,
    });
    vi.stubGlobal('fetch', fetchMock);

    runBootScript();

    expect(document.documentElement.dataset.rhineAuthGate).toBe('pending');
    expect(window.__RHINE_BOOT_AUTH__?.status).toBe('pending');

    const result = await window.__RHINE_BOOT_AUTH__?.promise;
    expect(result).toEqual({ status: 'unauthenticated', user: null });
    expect(document.documentElement.dataset.rhineAuthGate).toBe('redirecting');
    expect(window.localStorage.getItem(AUTH_HINT_STORAGE_KEY)).toBeNull();
    expect(replace).toHaveBeenCalledWith('/login');
  });

  it('preserves deep-link path and query when redirecting unauthenticated protected routes', async () => {
    const { replace } = mockLocation('/archive/', '?id=arc123');
    const fetchMock = vi.fn().mockResolvedValue({
      status: 401,
      ok: false,
    });
    vi.stubGlobal('fetch', fetchMock);

    runBootScript();
    await window.__RHINE_BOOT_AUTH__?.promise;

    expect(document.documentElement.dataset.rhineAuthGate).toBe('redirecting');
    expect(replace).toHaveBeenCalledWith('/login?redirect=%2Farchive%2F%3Fid%3Darc123');
  });

  it('clears the gate, stores the user, and dispatches cleared event on 200 OK', async () => {
    const { replace } = mockLocation('/');
    window.localStorage.setItem(AUTH_HINT_STORAGE_KEY, '1');
    window.localStorage.setItem(UI_THEME_STORAGE_KEY, 'dark');
    const clearedSpy = vi.fn();
    window.addEventListener(AUTH_GATE_CLEARED_EVENT, clearedSpy);

    const mockUser = { id: 1, username: '缪尔赛思', isAdmin: true };
    const fetchMock = vi.fn().mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({ code: 200, data: { user: mockUser } }),
    });
    vi.stubGlobal('fetch', fetchMock);

    runBootScript();

    expect(document.documentElement.dataset.rhineAuthGate).toBe('pending');
    expect(document.documentElement.classList.contains('dark')).toBe(true);

    const result = await window.__RHINE_BOOT_AUTH__?.promise;
    expect(result).toEqual({ status: 'authenticated', user: mockUser });
    expect(window.__RHINE_BOOT_AUTH__?.status).toBe('authenticated');
    expect(window.__RHINE_BOOT_AUTH__?.user).toEqual(mockUser);
    expect(document.documentElement.dataset.rhineAuthGate).toBeUndefined();
    expect(clearedSpy).toHaveBeenCalledTimes(1);
    expect(replace).not.toHaveBeenCalled();

    window.removeEventListener(AUTH_GATE_CLEARED_EVENT, clearedSpy);
  });

  it('heals auth_token cookie and sends Bearer Authorization header from origin-scoped storage pre-paint', async () => {
    const { replace } = mockLocation('/');
    window.localStorage.setItem(AUTH_SESSION_TOKEN_STORAGE_KEY, 'persisted-tok-123');
    const mockUser = { id: 2, username: '沐白', isAdmin: true };
    const fetchMock = vi.fn().mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({ code: 200, data: { user: mockUser } }),
    });
    vi.stubGlobal('fetch', fetchMock);

    runBootScript();

    expect(document.cookie).toContain(`${AUTH_COOKIE_NAME}=persisted-tok-123`);
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/auth/me',
      expect.objectContaining({
        headers: expect.objectContaining({
          Accept: 'application/json',
          Authorization: 'Bearer persisted-tok-123',
        }),
      })
    );

    const result = await window.__RHINE_BOOT_AUTH__?.promise;
    expect(result).toEqual({ status: 'authenticated', user: mockUser });
    expect(replace).not.toHaveBeenCalled();
  });

  it('clears persisted session token and auth_token cookie when /api/auth/me returns 401', async () => {
    const { replace } = mockLocation('/');
    window.localStorage.setItem(AUTH_HINT_STORAGE_KEY, '1');
    window.localStorage.setItem(AUTH_SESSION_TOKEN_STORAGE_KEY, 'revoked-tok-999');
    const fetchMock = vi.fn().mockResolvedValue({
      status: 401,
      ok: false,
    });
    vi.stubGlobal('fetch', fetchMock);

    runBootScript();
    await window.__RHINE_BOOT_AUTH__?.promise;

    expect(window.localStorage.getItem(AUTH_SESSION_TOKEN_STORAGE_KEY)).toBeNull();
    expect(window.localStorage.getItem(AUTH_HINT_STORAGE_KEY)).toBeNull();
    expect(document.cookie).not.toContain('revoked-tok-999');
    expect(replace).toHaveBeenCalledWith('/login');
  });

  it('fails open on network error so the UI never stays permanently hidden', async () => {
    const { replace } = mockLocation('/');
    const fetchMock = vi.fn().mockRejectedValue(new Error('Network down'));
    vi.stubGlobal('fetch', fetchMock);

    runBootScript();
    expect(document.documentElement.dataset.rhineAuthGate).toBe('pending');

    const result = await window.__RHINE_BOOT_AUTH__?.promise;
    expect(result).toEqual({ status: 'error', user: null });
    expect(document.documentElement.dataset.rhineAuthGate).toBeUndefined();
    expect(replace).not.toHaveBeenCalled();
  });
});

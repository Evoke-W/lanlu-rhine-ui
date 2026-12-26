import { beforeEach, describe, expect, it } from 'vitest';
import {
  AUTH_COOKIE_NAME,
  AUTH_SESSION_TOKEN_STORAGE_KEY,
  clearClientAuthCookie,
  clearSessionToken,
  getAuthBearerHeaders,
  getStoredSessionToken,
  normalizeSessionToken,
  saveSessionToken,
  syncSessionCookieFromStorage,
} from '../session-token';

describe('session-token', () => {
  beforeEach(() => {
    window.localStorage.clear();
    clearClientAuthCookie();
  });

  it('normalizes valid tokens and rejects empty or sentinel values', () => {
    expect(normalizeSessionToken('  abc123  ')).toBe('abc123');
    expect(normalizeSessionToken('')).toBeNull();
    expect(normalizeSessionToken('   ')).toBeNull();
    expect(normalizeSessionToken('cookie-session')).toBeNull();
    expect(normalizeSessionToken(null)).toBeNull();
    expect(normalizeSessionToken(undefined)).toBeNull();
  });

  it('persists token in origin-scoped localStorage, restores auth_token cookie, and clears cleanly', () => {
    saveSessionToken('session-secret-xyz');

    expect(window.localStorage.getItem(AUTH_SESSION_TOKEN_STORAGE_KEY)).toBe('session-secret-xyz');
    expect(getStoredSessionToken()).toBe('session-secret-xyz');
    expect(getAuthBearerHeaders()).toEqual({ Authorization: 'Bearer session-secret-xyz' });
    expect(document.cookie).toContain(`${AUTH_COOKIE_NAME}=session-secret-xyz`);

    // Simulate another port on the same host (e.g. NAS portal redirect) expiring auth_token cookie
    clearClientAuthCookie();
    expect(document.cookie).not.toContain('session-secret-xyz');

    // Healing restores auth_token cookie from origin-scoped localStorage
    syncSessionCookieFromStorage();
    expect(document.cookie).toContain(`${AUTH_COOKIE_NAME}=session-secret-xyz`);

    // Explicit clear removes both storage and client cookie
    clearSessionToken();
    expect(getStoredSessionToken()).toBeNull();
    expect(getAuthBearerHeaders()).toEqual({});
    expect(document.cookie).not.toContain('session-secret-xyz');
  });
});

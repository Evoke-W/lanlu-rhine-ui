'use client';

import React, { createContext, useContext, useState, useEffect, ReactNode, useCallback, useRef } from 'react';
import type { AuthUser } from '@/types/auth';
import { AuthService } from '@/lib/services/auth-service';
import { extractApiError } from '@/lib/utils/api-utils';
import { syncLoginAvatarCache } from '@/components/rhine-login/avatar-cache';
import {
  buildLoginRedirectUrl,
  clearAuthHint,
  clearBootAuthGate,
  engageAuthRedirectGate,
  getBootAuthState,
  isLoginPathname,
  markAuthHint,
  resetBootAuthState,
} from '@/lib/auth/auth-boot-gate';
import {
  clearSessionToken,
  getStoredSessionToken,
  normalizeSessionToken,
  saveSessionToken,
  syncSessionCookieFromStorage,
} from '@/lib/auth/session-token';

type AuthUserStatus = 'anonymous' | 'loading' | 'resolved' | 'error';

interface AuthContextType {
  token: string | null;
  user: AuthUser | null;
  isAuthenticated: boolean;
  userStatus: AuthUserStatus;
  login: (token?: string | null, user?: AuthUser | null) => void;
  logout: (options?: unknown) => Promise<void>;
  refreshMe: () => Promise<void>;
  ensureMe: () => Promise<AuthUser | null>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [token, setToken] = useState<string | null>(null);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [userStatus, setUserStatus] = useState<AuthUserStatus>('anonymous');
  const meRequestRef = useRef<Promise<AuthUser | null> | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const boot = getBootAuthState();
    if (boot?.status === 'authenticated' && boot.user) {
      markAuthHint();
      syncSessionCookieFromStorage();
      clearBootAuthGate();
      setToken(getStoredSessionToken() || 'cookie-session');
      setUser(boot.user);
      setUserStatus('resolved');
      return;
    }
    if (boot?.status === 'unauthenticated') {
      clearAuthHint();
      clearSessionToken();
      setToken(null);
      setUser(null);
      setUserStatus('anonymous');
      return;
    }
    syncSessionCookieFromStorage();
    setToken(null);
    setUser(null);
    setUserStatus('loading');
  }, []);

  const clearAuthState = useCallback(() => {
    meRequestRef.current = null;
    clearAuthHint();
    clearSessionToken();
    resetBootAuthState();
    setToken(null);
    setUser(null);
    setUserStatus('anonymous');
  }, []);

  const fetchMe = useCallback(async (force: boolean): Promise<AuthUser | null> => {
    if (!token && userStatus !== 'loading') {
      setUser(null);
      setUserStatus('anonymous');
      return null;
    }

    if (!force && user) {
      return user;
    }

    if (meRequestRef.current) {
      return meRequestRef.current;
    }

    setUserStatus('loading');
    const request = (async () => {
      try {
        if (!force) {
          const boot = getBootAuthState();
          if (boot?.status === 'authenticated' && boot.user) {
            markAuthHint();
            syncSessionCookieFromStorage();
            clearBootAuthGate();
            setToken(getStoredSessionToken() || 'cookie-session');
            setUser(boot.user);
            setUserStatus('resolved');
            return boot.user;
          }
          if (boot?.status === 'unauthenticated') {
            clearAuthState();
            return null;
          }
          if (boot?.status === 'pending' && boot.promise) {
            const resolved = await boot.promise;
            if (resolved.status === 'authenticated' && resolved.user) {
              markAuthHint();
              syncSessionCookieFromStorage();
              clearBootAuthGate();
              setToken(getStoredSessionToken() || 'cookie-session');
              setUser(resolved.user);
              setUserStatus('resolved');
              return resolved.user;
            }
            if (resolved.status === 'unauthenticated') {
              clearAuthState();
              return null;
            }
          }
        }

        const me = await AuthService.me();
        const currentUser = me.data.user;
        markAuthHint();
        syncSessionCookieFromStorage();
        clearBootAuthGate();
        setToken(getStoredSessionToken() || 'cookie-session');
        setUser(currentUser);
        setUserStatus('resolved');
        return currentUser;
      } catch (e) {
        const status =
          typeof e === 'object' && e !== null && 'response' in e
            ? Number((e as { response?: { status?: unknown } }).response?.status)
            : Number((e as { status?: unknown })?.status);
        if (status === 401) {
          clearAuthState();
          return null;
        }
        clearBootAuthGate();
        setUserStatus('error');
        throw new Error(extractApiError(e, 'Failed to fetch current user'));
      } finally {
        meRequestRef.current = null;
      }
    })();

    meRequestRef.current = request;
    return request;
  }, [clearAuthState, token, user, userStatus]);

  // 监听 API 401 错误事件
  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const handleUnauthorized = () => {
      clearAuthState();
      if (isLoginPathname(window.location.pathname)) {
        return;
      }
      engageAuthRedirectGate();
      // 重定向到登录页，保留当前路径和查询参数用于登录后跳转
      const target = buildLoginRedirectUrl(window.location.pathname, window.location.search);
      window.location.replace(target);
    };

    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => {
      window.removeEventListener('auth:unauthorized', handleUnauthorized);
    };
  }, [clearAuthState]);

  const login = (newToken?: string | null, newUser?: AuthUser | null) => {
    meRequestRef.current = null;
    resetBootAuthState();
    const normalized = normalizeSessionToken(newToken);
    if (normalized) {
      saveSessionToken(normalized);
    } else {
      syncSessionCookieFromStorage();
    }
    markAuthHint();
    clearBootAuthGate();
    setToken(normalized || getStoredSessionToken() || 'cookie-session');
    if (newUser) {
      setUser(newUser);
      setUserStatus('resolved');
    } else {
      setUser(null);
      setUserStatus('loading');
      void fetchMe(true).catch(() => {});
    }
  };

  const logout = async (options?: unknown) => {
    const skipRedirect =
      typeof options === 'object' &&
      options !== null &&
      'skipRedirect' in options &&
      (options as { skipRedirect?: boolean }).skipRedirect === true;
    try {
      await AuthService.logout();
    } catch {
      // Ignore logout API errors and clear local state anyway.
    }
    clearAuthState();
    if (!skipRedirect && typeof window !== 'undefined') {
      engageAuthRedirectGate();
      window.location.replace('/login');
    }
  };

  const refreshMe = useCallback(async () => {
    await fetchMe(true);
  }, [fetchMe]);

  const ensureMe = useCallback(async () => {
    return fetchMe(false);
  }, [fetchMe]);

  // 当标签页重新获得焦点/恢复可见时，如遇同主机其他端口（如 NAS 桌面跳转）误清 Cookie，立即自愈恢复 auth_token Cookie
  useEffect(() => {
    if (typeof window === 'undefined' || !token) {
      return;
    }
    const healCookie = () => {
      syncSessionCookieFromStorage();
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        healCookie();
      }
    };
    healCookie();
    window.addEventListener('focus', healCookie);
    window.addEventListener('pageshow', healCookie);
    document.addEventListener('visibilitychange', onVisibilityChange);
    return () => {
      window.removeEventListener('focus', healCookie);
      window.removeEventListener('pageshow', healCookie);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [token]);

  // 自动补全用户信息：当有 cookie 会话但 user 为空时，自动调用 ensureMe 拉取用户信息（含 isAdmin）
  useEffect(() => {
    if (!user && userStatus === 'loading') {
      void ensureMe();
    }
  }, [token, user, userStatus, ensureMe]);

  // 登录态解析后同步缓存用户头像，供未登录状态下在 Rhine 登录档案卡展示
  useEffect(() => {
    if (user?.username) {
      void syncLoginAvatarCache(user);
    }
  }, [user]);

  const value = {
    token,
    user,
    isAuthenticated: !!token,
    userStatus,
    login,
    logout,
    refreshMe,
    ensureMe,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  // 使用 useContext 必须在组件的顶层调用，不能有条件判断
  const context = useContext(AuthContext);
  
  // 只在服务端静态生成期间返回回退值，避免调用useContext
  // 客户端环境下正常使用 Context，即使是在静态导出模式下
  if (typeof window === 'undefined' && process.env.NEXT_PUBLIC_STATIC_EXPORT === 'true') {
    return {
      token: null,
      user: null,
      isAuthenticated: false,
      userStatus: 'anonymous' as const,
      login: () => {},
      logout: async () => {},
      refreshMe: async () => {},
      ensureMe: async () => null,
    };
  }

  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}

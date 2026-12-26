import type { AuthUser } from '@/types/auth';
import {
  AUTH_COOKIE_MAX_AGE_SECONDS,
  AUTH_COOKIE_NAME,
  AUTH_SESSION_TOKEN_STORAGE_KEY,
} from '@/lib/auth/session-token';

export const AUTH_HINT_STORAGE_KEY = 'lanlu.auth.hint';
export { AUTH_SESSION_TOKEN_STORAGE_KEY };
export const LOGIN_PALETTE_STORAGE_KEY = 'lanlu.rhine-login.palette';
export const UI_THEME_STORAGE_KEY = 'lanlu-ui-theme';
export const AUTH_GATE_CLEARED_EVENT = 'rhine:auth-gate-cleared';

export type RhineAuthGateState = 'pending' | 'redirecting';

export interface RhineBootAuthResult {
  status: 'authenticated' | 'unauthenticated' | 'error';
  user: AuthUser | null;
}

export interface RhineBootAuthHandle {
  status: 'pending' | 'authenticated' | 'unauthenticated' | 'error';
  user: AuthUser | null;
  promise: Promise<RhineBootAuthResult>;
}

declare global {
  interface Window {
    __RHINE_BOOT_AUTH__?: RhineBootAuthHandle;
  }
}

export const AUTH_BOOT_GATE_CSS = [
  'html[data-rhine-auth-gate="pending"] body,',
  'html[data-rhine-auth-gate="redirecting"] body{',
  'visibility:hidden!important;',
  'opacity:0!important;',
  'pointer-events:none!important;',
  '}',
].join('');

export function isLoginPathname(pathname: string | null | undefined): boolean {
  const p = pathname || '/';
  return p === '/login' || p.startsWith('/login/');
}

export function buildLoginRedirectUrl(pathname: string, search: string = ''): string {
  const rawPath = pathname || '/';
  const currentPath = rawPath + (search || '');
  if (!currentPath || currentPath === '/' || currentPath === '/index.html') {
    return '/login';
  }
  return `/login?redirect=${encodeURIComponent(currentPath)}`;
}

export function markAuthHint(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(AUTH_HINT_STORAGE_KEY, '1');
  } catch {
    // Ignore storage access errors.
  }
}

export function clearAuthHint(): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.removeItem(AUTH_HINT_STORAGE_KEY);
  } catch {
    // Ignore storage access errors.
  }
}

export function getBootAuthState(): RhineBootAuthHandle | null {
  if (typeof window === 'undefined') return null;
  return window.__RHINE_BOOT_AUTH__ ?? null;
}

export function resetBootAuthState(): void {
  if (typeof window === 'undefined') return;
  delete window.__RHINE_BOOT_AUTH__;
}

export function clearBootAuthGate(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  if (root.dataset.rhineAuthGate) {
    delete root.dataset.rhineAuthGate;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event(AUTH_GATE_CLEARED_EVENT));
    }
  }
}

export function engageAuthRedirectGate(): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  let isNight = false;
  try {
    isNight = window.localStorage.getItem(LOGIN_PALETTE_STORAGE_KEY) === 'night';
  } catch {
    isNight = false;
  }
  const bg = isNight ? '#0b0b0c' : '#f6f5f2';
  const fg = isNight ? '#f2f0eb' : '#111214';
  root.dataset.rhineAuthGate = 'redirecting';
  root.dataset.rhineLoginPalette = isNight ? 'night' : 'lab';
  root.style.backgroundColor = bg;
  root.style.color = fg;
  root.style.colorScheme = isNight ? 'only dark' : 'only light';
}

/**
 * Generates a minimal, synchronous pre-paint <head> script that:
 * 1. On /login: syncs the saved Rhine login palette background immediately (zero flash).
 * 2. On protected routes (/, /archive, /settings, ...):
 *    - Immediately sets data-rhine-auth-gate="pending" so <body> never paints before auth resolves.
 *    - Fires GET /api/auth/me immediately in parallel with JS bundle loading.
 *    - On 401: switches backdrop to login palette and location.replace('/login...') before 1st frame.
 *    - On 200: stores resolved user in window.__RHINE_BOOT_AUTH__ and reveals <body> immediately.
 *    - On network/5xx/timeout: fails open so the app remains usable instead of stuck hidden.
 */
export function buildAuthBootGateScript(apiBase: string = ''): string {
  const normalizedBase = apiBase.trim().replace(/\/+$/, '');
  return `(function(){try{var d=document,r=d.documentElement,l=window.location,p=l.pathname||'/';var isLogin=p==='/login'||p.indexOf('/login/')===0;var is404=p==='/404'||p.indexOf('/404/')===0;var ls=null;try{ls=window.localStorage;}catch(_){}var tok='';try{var rawTok=ls?ls.getItem(${JSON.stringify(AUTH_SESSION_TOKEN_STORAGE_KEY)}):'';tok=rawTok?rawTok.trim():'';if(tok==='cookie-session')tok='';}catch(_){}var sec=l.protocol==='https:'?'; Secure':'';if(tok&&!isLogin){try{d.cookie=${JSON.stringify(AUTH_COOKIE_NAME + '=')}+encodeURIComponent(tok)+'; Path=/; Max-Age=${AUTH_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax'+sec;}catch(_){}}var lp=ls&&ls.getItem(${JSON.stringify(LOGIN_PALETTE_STORAGE_KEY)})==='night'?'night':'lab';r.dataset.rhineLoginPalette=lp;var applyLoginBg=function(){var dark=lp==='night';r.style.backgroundColor=dark?'#0b0b0c':'#f6f5f2';r.style.color=dark?'#f2f0eb':'#111214';r.style.colorScheme=dark?'only dark':'only light';};if(isLogin){applyLoginBg();return;}if(is404){return;}var hint=(ls&&ls.getItem(${JSON.stringify(AUTH_HINT_STORAGE_KEY)})==='1')||!!tok;if(hint){var ui=ls?ls.getItem(${JSON.stringify(UI_THEME_STORAGE_KEY)}):null;var dark=ui==='dark'||((!ui||ui==='system')&&typeof window.matchMedia==='function'&&window.matchMedia('(prefers-color-scheme: dark)').matches);r.classList.remove('light','dark');r.classList.add(dark?'dark':'light');r.dataset.rhineTheme=dark?'dark':'light';r.style.backgroundColor=dark?'#0e0f11':'#e9e7e2';r.style.color=dark?'#f2f0eb':'#111214';r.style.colorScheme=dark?'only dark':'only light';}else{applyLoginBg();}r.dataset.rhineAuthGate='pending';var clearGate=function(){if(r.dataset.rhineAuthGate){delete r.dataset.rhineAuthGate;window.dispatchEvent(new Event(${JSON.stringify(AUTH_GATE_CLEARED_EVENT)}));}};var settled=false;var timer=window.setTimeout(function(){if(!settled){clearGate();}},4000);var handle={status:'pending',user:null,promise:null};var apiBase=${JSON.stringify(normalizedBase)};var reqHeaders={Accept:'application/json'};if(tok){reqHeaders.Authorization='Bearer '+tok;}handle.promise=fetch(apiBase+'/api/auth/me',{method:'GET',credentials:'include',cache:'no-store',headers:reqHeaders}).then(function(res){if(res.status===401){settled=true;window.clearTimeout(timer);handle.status='unauthenticated';handle.user=null;if(ls){try{ls.removeItem(${JSON.stringify(AUTH_HINT_STORAGE_KEY)});ls.removeItem(${JSON.stringify(AUTH_SESSION_TOKEN_STORAGE_KEY)});}catch(_){}}try{d.cookie=${JSON.stringify(AUTH_COOKIE_NAME + '=; Path=/; Max-Age=0; SameSite=Lax')}+sec;}catch(_){}applyLoginBg();r.dataset.rhineAuthGate='redirecting';var cur=p+(l.search||'');var dest=(!cur||cur==='/'||cur==='/index.html')?'/login':'/login?redirect='+encodeURIComponent(cur);l.replace(dest);return {status:'unauthenticated',user:null};}if(!res.ok){settled=true;window.clearTimeout(timer);handle.status='error';handle.user=null;clearGate();return {status:'error',user:null};}return res.json().then(function(body){settled=true;window.clearTimeout(timer);var u=body&&body.data&&body.data.user?body.data.user:null;if(u){handle.status='authenticated';handle.user=u;if(ls){try{ls.setItem(${JSON.stringify(AUTH_HINT_STORAGE_KEY)},'1');}catch(_){}}clearGate();return {status:'authenticated',user:u};}handle.status='error';handle.user=null;clearGate();return {status:'error',user:null};});}).catch(function(){settled=true;window.clearTimeout(timer);handle.status='error';handle.user=null;clearGate();return {status:'error',user:null};});window.__RHINE_BOOT_AUTH__=handle;}catch(_){try{delete document.documentElement.dataset.rhineAuthGate;}catch(__){}}})();`;
}

'use client';

import React, { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { useServerInfo } from '@/contexts/ServerInfoContext';
import { useUnlockTransition } from '@/contexts/UnlockTransitionContext';
import { AuthService } from '@/lib/services/auth-service';
import { TotpAuthService } from '@/lib/services/totp-auth-service';
import { WebauthnAuthService } from '@/lib/services/webauthn-auth-service';
import { saveSessionToken } from '@/lib/auth/session-token';
import type { AuthLoginPendingTotp, AuthUser } from '@/types/auth';
import { extractApiError } from '@/lib/utils/api-utils';
import '@/components/rhine-login/rhine-login.css';
import { RhineLogo } from '@/components/rhine-login/RhineLogo';
import { playRhineSfx } from '@/lib/audio/rhine-sfx';
import { DecodeText } from '@/components/rhine-login/DecodeText';
import { RhineSculptureStage } from '@/components/rhine-login/RhineSculptureStage';
import { RhineAuthRing } from '@/components/rhine-login/RhineAuthRing';
import { RhineWarningPlate } from '@/components/rhine-login/RhineWarningPlate';
import { RhineCallouts, type RhineCalloutsHandle } from '@/components/rhine-login/RhineCallouts';
import { RhineSubtitle } from '@/components/rhine-login/RhineSubtitle';
import {
  RhineClock,
  RhineFooter,
  RhineHeader,
  RhineLeftRail,
  RhineSectionTile,
} from '@/components/rhine-login/RhineHudChrome';
import {
  RhinePersonnelPanel,
  type LoginMode,
  type TotpMethod,
} from '@/components/rhine-login/RhinePersonnelPanel';
import { fetchLiveLoginAvatar, getCachedAvatar, syncLoginAvatarCache } from '@/components/rhine-login/avatar-cache';
import type {
  CommandLogEntry,
  ProjectedAnchors,
  RhineExitStage,
  RhineLoginPhase,
  RhineSculptureHandle,
  WebglMode,
} from '@/components/rhine-login/types';

const LOGIN_USERNAME_STORAGE_KEY = 'lanlu.login.username';
const LOGIN_PALETTE_STORAGE_KEY = 'lanlu.rhine-login.palette';

type LoginPalette = 'lab' | 'night';
type LoginIntroStage = 'blank' | 'fadein' | 'logo' | 'logo-exit' | 'ring' | 'sculpture' | 'reveal' | 'done' | 'logout-wait' | 'logout-relay';

function isPendingTotp(data: unknown): data is AuthLoginPendingTotp {
  if (!data || typeof data !== 'object') return false;
  return (data as AuthLoginPendingTotp).requiresTotp === true;
}

function LoginForm() {
  const { t, language, setLanguage } = useLanguage();
  const { serverName, serverInfo } = useServerInfo();
  const { isAuthenticated, login } = useAuth();
  const { startUnlockVeil, isActive: isUnlockVeilActive, logoutStage, isLogoutActive } = useUnlockTransition();
  const router = useRouter();
  const searchParams = useSearchParams();
  const redirectTo = searchParams?.get('redirect') || '/';

  const [loginPalette, setLoginPalette] = useState<LoginPalette>('lab');
  const [introStage, setIntroStage] = useState<LoginIntroStage>(() => (isLogoutActive ? 'logout-wait' : 'blank'));
  const [decodeTrigger, setDecodeTrigger] = useState(0);
  const [mode, setMode] = useState<LoginMode>('account');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [totpChallengeId, setTotpChallengeId] = useState('');
  const [totpCode, setTotpCode] = useState('');
  const [recoveryCode, setRecoveryCode] = useState('');
  const [totpMethod, setTotpMethod] = useState<TotpMethod>('totp');
  const [passkeySupported, setPasskeySupported] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);

  const [phase, setPhase] = useState<RhineLoginPhase>('ready');
  const [exitStage, setExitStage] = useState<RhineExitStage>('idle');
  const [grantedUsername, setGrantedUsername] = useState<string>('');
  const [attempts, setAttempts] = useState(0);
  const [denials, setDenials] = useState(0);
  const [capsLock, setCapsLock] = useState(false);
  const [numLock, setNumLock] = useState(false);
  const [webglMode, setWebglMode] = useState<WebglMode>('pending');
  const [showGlitch, setShowGlitch] = useState(false);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null);
  const [avatarGlitchKey, setAvatarGlitchKey] = useState(0);
  const [pointer, setPointer] = useState({ x: 0.5, y: 0.5 });
  const [viewport, setViewport] = useState({ vw: 1920, vh: 1080 });
  const [mobileRingReady, setMobileRingReady] = useState(false);
  const [mobileWarningOpen, setMobileWarningOpen] = useState(false);
  const [commandLog, setCommandLog] = useState<CommandLogEntry[]>([
    { id: 1, text: 'RHINE-OS TERMINAL STANDBY' },
    { id: 2, text: 'AWAITING OPERATOR CREDENTIALS' },
  ]);

  const sculptureRef = useRef<RhineSculptureHandle | null>(null);
  const calloutsRef = useRef<RhineCalloutsHandle | null>(null);
  const centerAnchorRef = useRef<HTMLDivElement | null>(null);
  const ringAnchorLockedRef = useRef(false);
  const scaleKRef = useRef(1);
  const cwRef = useRef(1920);
  const chRef = useRef(1080);
  const logSeqRef = useRef(3);
  const glitchTimerRef = useRef<number | null>(null);
  const mobileWarnTimerRef = useRef<number | null>(null);
  const exitTimersRef = useRef<number[]>([]);
  const lastAvatarRef = useRef<string | null>(null);

  const isDesktop = viewport.vw >= 1024;
  const isPhone = viewport.vw < 640;
  const k = Math.min(viewport.vw / 1920, viewport.vh / 1080);
  const cw = viewport.vw / k;
  const ch = viewport.vh / k;

  useEffect(() => {
    scaleKRef.current = k;
    cwRef.current = cw;
    chRef.current = ch;
  }, [k, cw, ch]);

  useEffect(() => {
    if (phase !== 'granted') {
      ringAnchorLockedRef.current = false;
    }
  }, [phase]);

  // Mobile submit choreography: panel sweeps right first on nonlinear bezier (~260ms), then centered auth ring reveals
  useEffect(() => {
    if (isDesktop) {
      setMobileRingReady(false);
      return;
    }
    if (phase === 'verifying' || phase === 'granted') {
      const timerId = window.setTimeout(() => {
        setMobileRingReady(true);
      }, 260);
      return () => window.clearTimeout(timerId);
    }
    setMobileRingReady(false);
  }, [isDesktop, phase]);

  useLayoutEffect(() => {
    if (typeof window === 'undefined') return;
    const syncViewport = () => {
      const nextVw = Math.max(320, window.innerWidth);
      const nextVh = Math.max(480, window.innerHeight);
      setViewport((prev) => {
        // Ignore mobile URL-bar show/hide height changes on vertical scroll
        if (nextVw < 1024 && nextVw === prev.vw && Math.abs(nextVh - prev.vh) < 150) {
          return prev;
        }
        return { vw: nextVw, vh: nextVh };
      });
    };
    syncViewport();
    try {
      const savedPalette = window.localStorage.getItem(LOGIN_PALETTE_STORAGE_KEY);
      if (savedPalette === 'lab' || savedPalette === 'night') {
        setLoginPalette(savedPalette);
      }
    } catch {
      // Ignore storage access errors.
    }
    setPasskeySupported(WebauthnAuthService.isSupported());
    window.addEventListener('resize', syncViewport);
    return () => window.removeEventListener('resize', syncViewport);
  }, []);

  // Synchronize with Logout Morph Transition OR play the 4-stage cold-load Login Intro Choreography
  useEffect(() => {
    if (typeof window === 'undefined') return;

    if (logoutStage === 'loading' || logoutStage === 'rings-exit' || logoutStage === 'align-logo') {
      const rafWait = window.requestAnimationFrame(() => setIntroStage('logout-wait'));
      return () => window.cancelAnimationFrame(rafWait);
    }

    if (logoutStage === 'morph') {
      const rafRelay = window.requestAnimationFrame(() => {
        setIntroStage('logout-relay');
        setDecodeTrigger((prev) => prev + 1);
      });
      const tDone = window.setTimeout(() => setIntroStage('done'), 920);
      return () => {
        window.cancelAnimationFrame(rafRelay);
        window.clearTimeout(tDone);
      };
    }

    if (introStage === 'logout-wait' && logoutStage === 'idle') {
      const rafDone = window.requestAnimationFrame(() => setIntroStage('done'));
      return () => window.cancelAnimationFrame(rafDone);
    }
  }, [introStage, logoutStage]);

  useEffect(() => {
    if (typeof window === 'undefined' || isLogoutActive) return;

    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      const rafSkip = window.requestAnimationFrame(() => setIntroStage('done'));
      return () => window.cancelAnimationFrame(rafSkip);
    }

    // Cold-load sequence:
    // 1) blank grid (140ms) -> 2) fadein: dual split-half CW vernier + CCW outer dots + timed outward rays (780ms)
    // 3) logo: dial bell-curve rotation + RhineLogo draw + SESSION LOCKED L->R bar wipe (1300ms)
    // 4) ring (2220ms): ambient AuthRing contracts in from outside viewport:
    //    - Outer calibrated lock dial dissolves right as AuthRing sweeps inward (0..280ms)
    //    - Center RhineLogo + SESSION LOCKED dissolves independently (+130ms..350ms), finishing RIGHT BEFORE AuthRing's innermost ring touches it
    // 5) sculpture (2720ms) -> 6) reveal HUD & cards (2960ms) -> 7) done (4060ms)
    const tFadeIn = window.setTimeout(() => setIntroStage('fadein'), 140);
    const tLogoPlay = window.setTimeout(() => setIntroStage('logo'), 920);
    const tRing = window.setTimeout(() => setIntroStage('ring'), 2220);
    const tSculpture = window.setTimeout(() => setIntroStage('sculpture'), 2720);
    const tReveal = window.setTimeout(() => {
      setIntroStage('reveal');
      setDecodeTrigger((prev) => prev + 1);
    }, 2960);
    const tDone = window.setTimeout(() => setIntroStage('done'), 4060);

    return () => {
      window.clearTimeout(tFadeIn);
      window.clearTimeout(tLogoPlay);
      window.clearTimeout(tRing);
      window.clearTimeout(tSculpture);
      window.clearTimeout(tReveal);
      window.clearTimeout(tDone);
    };
    // Run cold-load intro sequence once on mount unless entering via logout morph
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleAnchorsFrame = useCallback((anchors: ProjectedAnchors) => {
    const scaleK = scaleKRef.current;
    calloutsRef.current?.updateAnchors(anchors, scaleK);
    if (centerAnchorRef.current && scaleK > 0) {
      // Lock concentric ring + warning anchor to exact viewport center (matches 3D ∞ & RhineLogo)
      centerAnchorRef.current.style.left = `${(cwRef.current / 2).toFixed(1)}px`;
      centerAnchorRef.current.style.top = `${(chRef.current / 2).toFixed(1)}px`;
    }
  }, []);

  const pushLog = useCallback((text: string) => {
    const id = logSeqRef.current;
    logSeqRef.current += 1;
    setCommandLog((prev) => [...prev.slice(-3), { id, text }]);
  }, []);

  const triggerGlitch = useCallback(() => {
    if (glitchTimerRef.current !== null) {
      window.clearTimeout(glitchTimerRef.current);
    }
    setShowGlitch(true);
    glitchTimerRef.current = window.setTimeout(() => {
      setShowGlitch(false);
      glitchTimerRef.current = null;
    }, 480);
  }, []);

  const clearExitTimers = useCallback(() => {
    for (const id of exitTimersRef.current) {
      window.clearTimeout(id);
    }
    exitTimersRef.current = [];
  }, []);

  useEffect(() => {
    return () => {
      if (glitchTimerRef.current !== null) {
        window.clearTimeout(glitchTimerRef.current);
      }
      if (mobileWarnTimerRef.current !== null) {
        window.clearTimeout(mobileWarnTimerRef.current);
      }
      clearExitTimers();
    };
  }, [clearExitTimers]);

  const applyAvatarIfChanged = useCallback((nextAvatar: string | null) => {
    if (lastAvatarRef.current !== nextAvatar) {
      lastAvatarRef.current = nextAvatar;
      setAvatarUrl(nextAvatar);
      setAvatarGlitchKey((prev) => prev + 1);
    }
  }, []);

  // Restore independent login palette + last attempted username on client mount
  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const savedPalette = window.localStorage.getItem(LOGIN_PALETTE_STORAGE_KEY);
      if (savedPalette === 'lab' || savedPalette === 'night') {
        setLoginPalette(savedPalette);
      }
      const savedUser = window.localStorage.getItem(LOGIN_USERNAME_STORAGE_KEY);
      if (savedUser) {
        setUsername(savedUser);
        const cached = getCachedAvatar(savedUser);
        if (cached) {
          applyAvatarIfChanged(cached);
        }
      }
    } catch {
      // Ignore storage access errors.
    }
  }, [applyAvatarIfChanged]);

  // Debounced username -> cached + live /api/auth/avatar/{id} lookup with RGB-tear transition
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const trimmed = username.trim();
    if (!trimmed) {
      applyAvatarIfChanged(null);
      return;
    }

    const cached = getCachedAvatar(trimmed);
    if (cached && lastAvatarRef.current !== cached) {
      applyAvatarIfChanged(cached);
      pushLog(`BIO-IMG RESOLVED // ${trimmed.toUpperCase()}`);
    }

    const controller = new AbortController();
    const timerId = window.setTimeout(() => {
      void fetchLiveLoginAvatar(trimmed, controller.signal).then((liveAvatar) => {
        if (controller.signal.aborted) return;
        if (lastAvatarRef.current !== liveAvatar) {
          applyAvatarIfChanged(liveAvatar);
          if (liveAvatar) {
            pushLog(`BIO-IMG SYNCED // ${trimmed.toUpperCase()}`);
          }
        }
      });
    }, 220);

    return () => {
      controller.abort();
      window.clearTimeout(timerId);
    };
  }, [username, applyAvatarIfChanged, pushLog]);

  // Redirect once authenticated (and not mid-choreography)
  useEffect(() => {
    if (isAuthenticated && exitStage === 'idle' && !isUnlockVeilActive) {
      router.replace(redirectTo);
    }
  }, [isAuthenticated, exitStage, isUnlockVeilActive, router, redirectTo]);

  const recoverFromDenied = useCallback(() => {
    setError(null);
    setMobileWarningOpen(false);
    if (mobileWarnTimerRef.current !== null) {
      window.clearTimeout(mobileWarnTimerRef.current);
      mobileWarnTimerRef.current = null;
    }
    setPhase((prev) => (prev === 'denied' ? 'ready' : prev));
  }, []);

  // Escape key resets warning state / clears password field
  useEffect(() => {
    const onWindowKeyDown = (e: KeyboardEvent) => {
      if (typeof e.getModifierState === 'function') {
        setCapsLock(e.getModifierState('CapsLock'));
        setNumLock(e.getModifierState('NumLock'));
      }
      if (e.key === 'Escape' && !isLoading && phase !== 'granted') {
        setError(null);
        setMobileWarningOpen(false);
        setPhase((prev) => {
          if (prev === 'denied') {
            pushLog('LOCKDOWN ACKNOWLEDGED · RETRY');
            return 'ready';
          }
          return prev;
        });
        if (totpChallengeId) {
          setTotpCode('');
          setRecoveryCode('');
        } else {
          setPassword('');
        }
      }
    };
    window.addEventListener('keydown', onWindowKeyDown);
    return () => window.removeEventListener('keydown', onWindowKeyDown);
  }, [isLoading, phase, pushLog, totpChallengeId]);

  const handleInputKeyEvent = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (typeof e.getModifierState === 'function') {
      setCapsLock(e.getModifierState('CapsLock'));
      setNumLock(e.getModifierState('NumLock'));
    }
  };

  const enterDeniedState = (message: string) => {
    setError(message);
    setPhase('denied');
    playRhineSfx('denied');
    setAttempts((n) => n + 1);
    setDenials((n) => n + 1);
    triggerGlitch();
    pushLog('ACCESS DENIED · ILLICIT ATTEMPT');
    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
      setMobileWarningOpen(true);
      if (mobileWarnTimerRef.current !== null) {
        window.clearTimeout(mobileWarnTimerRef.current);
      }
      mobileWarnTimerRef.current = window.setTimeout(() => {
        setMobileWarningOpen(false);
        mobileWarnTimerRef.current = null;
      }, 2600);
    }
  };

  const beginGrantTransition = useCallback(
    (user: AuthUser, sessionToken?: string | null) => {
      clearExitTimers();
      ringAnchorLockedRef.current = true;
      if (sessionToken) {
        saveSessionToken(sessionToken);
      }
      setPhase('granted');
      playRhineSfx('unlock');
      setGrantedUsername((user.username || username.trim() || 'OPERATOR').toUpperCase());
      pushLog('PERMISSION AUTHORIZED');

      void syncLoginAvatarCache(user).then((freshUrl) => {
        if (freshUrl) {
          applyAvatarIfChanged(freshUrl);
        }
      });

      const reducedMotion =
        typeof window !== 'undefined' &&
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      if (reducedMotion) {
        login(sessionToken ?? null, user);
        router.replace(redirectTo);
        return;
      }

      if (typeof router.prefetch === 'function') {
        router.prefetch(redirectTo);
      }

      const resolvedOperator = (user.username || username.trim() || 'OPERATOR').toUpperCase();

      setExitStage('ring');

      const t1 = window.setTimeout(() => {
        setExitStage('shockwave');
        sculptureRef.current?.playDissolve(1650);
      }, 600);

      const t2 = window.setTimeout(() => {
        setExitStage('welcome');
      }, 860);

      const t3 = window.setTimeout(() => {
        startUnlockVeil({
          operatorName: resolvedOperator,
          darkPalette: loginPalette === 'night',
          skipIntro: true,
        });
      }, 2280);

      const t4 = window.setTimeout(() => {
        login(sessionToken ?? null, user);
        router.replace(redirectTo);
      }, 2340);

      exitTimersRef.current = [t1, t2, t3, t4];
    },
    [applyAvatarIfChanged, clearExitTimers, login, loginPalette, pushLog, redirectTo, router, startUnlockVeil, username]
  );

  const handleAccountLogin = async () => {
    if (!username.trim() || !password || isLoading || phase === 'granted') return;
    setIsLoading(true);
    setError(null);
    setPhase('verifying');
    pushLog(`VERIFYING ID // ${username.trim().toUpperCase()}`);
    try {
      const resp = await AuthService.login({
        username: username.trim(),
        password,
        tokenName: 'web',
      });
      if (isPendingTotp(resp.data)) {
        setTotpChallengeId(resp.data.challengeId);
        setTotpCode('');
        setRecoveryCode('');
        setTotpMethod('totp');
        setPassword('');
        setPhase('ready');
        pushLog('2FA CHALLENGE REQUIRED');
        return;
      }
      try {
        window.localStorage.removeItem(LOGIN_USERNAME_STORAGE_KEY);
      } catch {
        // Ignore.
      }
      beginGrantTransition(resp.data.user, resp.data.token?.token);
    } catch (e) {
      try {
        window.localStorage.setItem(LOGIN_USERNAME_STORAGE_KEY, username.trim());
      } catch {
        // Ignore.
      }
      enterDeniedState(extractApiError(e, 'Login failed'));
    } finally {
      setIsLoading(false);
    }
  };

  const handleTotpVerify = async () => {
    if (!totpChallengeId.trim() || isLoading || phase === 'granted') return;
    if (totpMethod === 'totp' && !totpCode.trim()) return;
    if (totpMethod === 'recovery_code' && !recoveryCode.trim()) return;

    setIsLoading(true);
    setError(null);
    setPhase('verifying');
    pushLog(totpMethod === 'totp' ? 'VERIFYING TOTP TOKEN' : 'VERIFYING RECOVERY CODE');
    try {
      const resp = await TotpAuthService.verifyLogin({
        challengeId: totpChallengeId.trim(),
        code: totpMethod === 'totp' ? totpCode.trim() : '',
        recoveryCode: totpMethod === 'recovery_code' ? recoveryCode.trim() : '',
      });
      try {
        window.localStorage.removeItem(LOGIN_USERNAME_STORAGE_KEY);
      } catch {
        // Ignore.
      }
      setTotpChallengeId('');
      setTotpCode('');
      setRecoveryCode('');
      beginGrantTransition(resp.data.user, resp.data.token?.token);
    } catch (e) {
      enterDeniedState(extractApiError(e, t('auth.totpVerifyFailed')));
    } finally {
      setIsLoading(false);
    }
  };

  const handlePasskeyLogin = async () => {
    if (isLoading || phase === 'granted') return;
    setIsLoading(true);
    setError(null);
    setPhase('verifying');
    pushLog('PASSKEY HANDSHAKE INITIATED');
    try {
      const resp = await WebauthnAuthService.loginWithPasskey();
      try {
        window.localStorage.removeItem(LOGIN_USERNAME_STORAGE_KEY);
      } catch {
        // Ignore.
      }
      beginGrantTransition(resp.data.user, resp.data.token?.token);
    } catch (e) {
      try {
        if (username.trim()) {
          window.localStorage.setItem(LOGIN_USERNAME_STORAGE_KEY, username.trim());
        }
      } catch {
        // Ignore.
      }
      enterDeniedState(extractApiError(e, t('auth.passkeyLoginFailed')));
    } finally {
      setIsLoading(false);
    }
  };

  const toggleLoginPalette = () => {
    const next: LoginPalette = loginPalette === 'lab' ? 'night' : 'lab';
    setLoginPalette(next);
    try {
      window.localStorage.setItem(LOGIN_PALETTE_STORAGE_KEY, next);
    } catch {
      // Ignore storage errors.
    }
  };

  const darkPalette = loginPalette === 'night';

  // Ensure document root + body + meta match independent login palette with explicit `only light`/`only dark`
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const isDark = phase === 'denied' || darkPalette;
    const scheme = isDark ? 'only dark' : 'only light';
    const bg = isDark ? '#0b0b0c' : '#f6f5f2';
    const fg = isDark ? '#f2f0eb' : '#111214';

    const root = document.documentElement;
    const prevBodyBg = document.body.style.backgroundColor;
    const prevBodyFg = document.body.style.color;
    const prevRootBg = root.style.backgroundColor;
    const prevRootFg = root.style.color;
    const prevRootScheme = root.style.colorScheme;

    const syncMeta = (name: string, content: string) => {
      let meta = document.querySelector(`meta[name="${name}"]`) as HTMLMetaElement | null;
      if (!meta) {
        meta = document.createElement('meta');
        meta.name = name;
        document.head.appendChild(meta);
      }
      meta.content = content;
    };

    root.classList.remove('light', 'dark');
    root.classList.add(isDark ? 'dark' : 'light');
    root.dataset.rhineTheme = isDark ? 'dark' : 'light';
    root.dataset.rhineLoginPalette = darkPalette ? 'night' : 'lab';
    root.style.colorScheme = scheme;
    root.style.backgroundColor = bg;
    root.style.color = fg;
    document.body.style.backgroundColor = bg;
    document.body.style.color = fg;
    syncMeta('color-scheme', scheme);
    syncMeta('theme-color', bg);

    return () => {
      document.body.style.backgroundColor = prevBodyBg;
      document.body.style.color = prevBodyFg;
      root.style.backgroundColor = prevRootBg;
      root.style.color = prevRootFg;
      root.style.colorScheme = prevRootScheme;
    };
  }, [darkPalette, phase]);
  const retracting = exitStage === 'shockwave' || exitStage === 'welcome' || exitStage === 'fadeout';
  const hasKeyInput = totpChallengeId
    ? (totpMethod === 'totp' ? totpCode.length : recoveryCode.length) > 0
    : password.length > 0;

  const displayOperator = grantedUsername || (username.trim() || 'OPERATOR').toUpperCase();
  const subtitlePair: [string, string] = (() => {
    if (phase === 'verifying') {
      return ['正在比对授权口令……', 'CROSS-CHECKING AUTHORIZATION KEY.'];
    }
    if (phase === 'granted') {
      return [`权限已授予。欢迎回来，${displayOperator}。`, `PERMISSION AUTHORIZED. WELCOME BACK, ${displayOperator}.`];
    }
    if (phase === 'denied') {
      return ['检测到非法访问，权限已被拒绝。', 'ILLICIT ACCESS DETECTED. PERMISSION DENIED.'];
    }
    if (totpChallengeId) {
      return ['请出示两步动态口令或恢复码。', 'PRESENT TWO-FACTOR TOKEN OR RECOVERY CODE.'];
    }
    if (capsLock) {
      return ['注意：大写锁定已开启。', 'NOTE: CAPS LOCK IS ENGAGED.'];
    }
    return [
      `${displayOperator}，您的会话已锁定。请出示授权口令。`,
      `${displayOperator}, YOUR SESSION IS LOCKED. PRESENT YOUR AUTHORIZATION KEY.`,
    ];
  })();

  const panelProps = {
    phase,
    mode,
    onModeChange: (nextMode: LoginMode) => {
      setMode(nextMode);
      recoverFromDenied();
      pushLog(`CHANNEL SWITCH // ${nextMode.toUpperCase()}`);
    },
    passkeySupported,
    username,
    onUsernameChange: (val: string) => {
      setUsername(val);
      recoverFromDenied();
      playRhineSfx('click', { volume: 0.46 });
      sculptureRef.current?.triggerPulse();
    },
    password,
    onPasswordChange: (val: string) => {
      setPassword(val);
      recoverFromDenied();
      playRhineSfx('click', { volume: 0.46 });
      sculptureRef.current?.triggerPulse();
    },
    totpChallengeId,
    totpMethod,
    onTotpMethodChange: (m: TotpMethod) => {
      setTotpMethod(m);
      recoverFromDenied();
    },
    totpCode,
    onTotpCodeChange: (val: string) => {
      setTotpCode(val);
      recoverFromDenied();
      playRhineSfx('click', { volume: 0.46 });
      sculptureRef.current?.triggerPulse();
    },
    recoveryCode,
    onRecoveryCodeChange: (val: string) => {
      setRecoveryCode(val);
      recoverFromDenied();
      playRhineSfx('click', { volume: 0.46 });
      sculptureRef.current?.triggerPulse();
    },
    onBackFromTotp: () => {
      setTotpChallengeId('');
      setTotpCode('');
      setRecoveryCode('');
      recoverFromDenied();
      pushLog('2FA CHALLENGE ABORTED');
    },
    onSubmitAccount: () => {
      void handleAccountLogin();
    },
    onSubmitTotp: () => {
      void handleTotpVerify();
    },
    onSubmitPasskey: () => {
      void handlePasskeyLogin();
    },
    onInputKeyEvent: handleInputKeyEvent,
    isLoading,
    error,
    attempts,
    denials,
    capsLock,
    numLock,
    serverName,
    totalArchives: serverInfo?.total_archives,
    avatarUrl,
    avatarGlitchKey,
    decodeKey: decodeTrigger,
    pointer,
    t,
  };

  const sculptureAssembleActive =
    introStage === 'sculpture' ||
    introStage === 'reveal' ||
    introStage === 'done' ||
    introStage === 'logout-relay';
  const showIntroCenterLogo =
    phase === 'ready' &&
    (introStage === 'blank' || introStage === 'fadein' || introStage === 'logo' || introStage === 'ring');
  const introSweepActive =
    introStage === 'fadein' || introStage === 'logo' || introStage === 'ring';
  const introMotionActive =
    introStage === 'logo' || introStage === 'ring';
  // Decoupled exits during 'ring': outer calibrated lock dial exits immediately as AuthRing contracts in;
  // center RhineLogo + SESSION LOCKED exits independently 130ms later, vanishing right before tier-3 (innermost ring) reaches center.
  const introRingActive = introStage === 'ring';
  const showAmbientRing =
    introStage === 'ring' ||
    introStage === 'sculpture' ||
    introStage === 'reveal' ||
    introStage === 'done' ||
    introStage === 'logout-relay';
  const introRingContracting =
    phase === 'ready' && (introStage === 'ring' || introStage === 'sculpture' || introStage === 'logout-relay');

  if (isAuthenticated && exitStage === 'idle' && !isUnlockVeilActive) {
    return (
      <div
        className="rhine-login-root flex min-h-dvh flex-col items-center justify-center gap-5 px-6 text-center"
        data-phase="granted"
        data-dark-palette={darkPalette ? 'true' : 'false'}
      >
        <div className="rl-cyclorama-grid" aria-hidden="true" />
        <div className="rl-welcome-enter relative z-10 flex flex-col items-center gap-5">
          <RhineLogo width={150} color="var(--rl-ink)" caption />
          <div className="text-[22px] font-semibold tracking-[0.22em] sm:text-[26px]">
            <DecodeText text={`WELCOME BACK, ${displayOperator}`} />
          </div>
          <div
            className="text-[11px] font-medium tracking-[0.2em]"
            style={{ color: 'var(--rl-mute)', fontFamily: 'var(--rl-mono)' }}
          >
            <DecodeText text="PERMISSION AUTHORIZED · SESSION RESTORED" />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div
      className="rhine-login-root relative min-h-dvh w-full overflow-x-hidden"
      data-phase={phase}
      data-exit-stage={exitStage}
      data-intro-stage={introStage}
      data-dark-palette={darkPalette ? 'true' : 'false'}
      onMouseMove={(e) => {
        if (typeof window === 'undefined' || window.innerWidth < 1024) return;
        setPointer({
          x: e.clientX / Math.max(1, window.innerWidth),
          y: e.clientY / Math.max(1, window.innerHeight),
        });
      }}
    >
      <div className="rl-cyclorama-grid" aria-hidden="true" />
      {showGlitch ? <div className="rl-glitch-overlay" aria-hidden="true" /> : null}

      {/* Under-sculpture Rhine Lab Welcome Logo (rises behind parting 3D ∞ fins) */}
      {phase === 'granted' && exitStage === 'welcome' ? (
        <div
          data-testid="rhine-under-logo"
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[5] flex flex-col items-center justify-center px-6 text-center select-none"
        >
          <div className="rl-bell-logo flex flex-col items-center gap-5">
            <RhineLogo width={150} color="var(--rl-ink)" caption durationMs={1180} />
            <div className="relative flex w-[180px] items-center justify-center">
              <span
                className="rl-bell-rule block h-[1.5px] w-full"
                style={{
                  background: darkPalette ? 'rgba(242, 240, 235, 0.26)' : 'rgba(17, 18, 20, 0.26)',
                }}
              />
              <span
                className="rl-bell-accent absolute h-1.5 w-3"
                style={{ background: darkPalette ? 'var(--rl-orange)' : 'var(--rl-lime)' }}
              />
            </div>
            <div className="rl-bell-text flex flex-col items-center gap-5">
              <div className="text-[22px] font-semibold tracking-[4px] sm:text-[26px] sm:tracking-[6px]">
                {`WELCOME BACK, ${displayOperator}`}
              </div>
              <div
                className="text-[11px] font-medium tracking-[2.5px] sm:tracking-[3px]"
                style={{ color: 'var(--rl-mute)', fontFamily: 'var(--rl-mono)' }}
              >
                PERMISSION AUTHORIZED · SESSION RESTORED
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Initial-Load "SESSION LOCKED" Dual Split-Half Dial Sweep + Rhine Lab Logo + Vertical-Bar Badge Wipe:
          1) Blank grid -> 2) Vertical-split dual CW vernier sweep + horizontal-split dual CCW outer dot ring + timed outward rays
          -> 3) Together: dial bell-curve rotation + RhineLogo draw + SESSION LOCKED L->R bar wipe
          -> 4) Decoupled handoff on 'ring': outer lock dial dissolves as AuthRing contracts in;
                center RhineLogo + badge dissolves independently just before AuthRing's innermost ring reaches center */}
      {showIntroCenterLogo ? (
        <div
          data-testid="rhine-intro-logo"
          aria-hidden="true"
          className="pointer-events-none fixed inset-0 z-[8] flex flex-col items-center justify-center select-none"
          style={{
            opacity: introStage === 'blank' ? 0 : 1,
            transition: 'opacity 180ms ease-out',
          }}
        >
          {/* Outer calibrated lock dial: dissolves smoothly right as AuthRing contracts inward */}
          <div
            className="absolute flex h-[350px] w-[350px] items-center justify-center sm:h-[468px] sm:w-[468px]"
            style={{
              opacity: introRingActive ? 0 : 1,
              transform: introRingActive ? 'scale(1.08)' : 'scale(1)',
              transition:
                'opacity 280ms cubic-bezier(0.32, 0.72, 0, 1), transform 300ms cubic-bezier(0.32, 0.72, 0, 1)',
            }}
          >
            {introSweepActive ? (
              <svg viewBox="-200 -200 400 400" className="h-full w-full overflow-visible" fill="none" stroke="var(--rl-ink)">
                <defs>
                  {/* Vertical-split dual clockwise sweep mask: 12:00->6:00 & 6:00->12:00 simultaneously */}
                  <mask id="rl-intro-cw-split-mask" maskUnits="userSpaceOnUse" x="-210" y="-210" width="420" height="420">
                    <circle
                      r="152"
                      pathLength={1}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="56"
                      transform="rotate(-90)"
                      className="rl-half-sweep-cw"
                    />
                    <circle
                      r="152"
                      pathLength={1}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="56"
                      transform="rotate(90)"
                      className="rl-half-sweep-cw"
                    />
                  </mask>
                  {/* Horizontal-split dual counter-clockwise sweep mask for outer dotted ring: 3:00->9:00 & 9:00->3:00 CCW */}
                  <mask id="rl-intro-ccw-outer-mask" maskUnits="userSpaceOnUse" x="-210" y="-210" width="420" height="420">
                    <circle
                      r="184"
                      pathLength={1}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="18"
                      transform="scale(1, -1)"
                      className="rl-half-sweep-ccw"
                    />
                    <circle
                      r="184"
                      pathLength={1}
                      fill="none"
                      stroke="#ffffff"
                      strokeWidth="18"
                      transform="rotate(180) scale(1, -1)"
                      className="rl-half-sweep-ccw"
                    />
                  </mask>
                </defs>

                {/* Outer fine dotted ring: horizontally split, counter-clockwise reveal */}
                <g mask="url(#rl-intro-ccw-outer-mask)">
                  <circle r="184" opacity="0.26" strokeDasharray="1 5" strokeWidth="1.2" />
                </g>

                {/* Inner vernier & concentric arc strokes: vertically split, dual clockwise reveal */}
                <g mask="url(#rl-intro-cw-split-mask)">
                  <circle r="158" opacity="0.34" strokeWidth="1" />
                  <circle r="158" pathLength={240} strokeWidth="7" strokeDasharray="0.22 0.78" opacity="0.56" />
                  <g className={introMotionActive ? 'rl-lock-dial-outer' : 'rl-lock-dial-outer-rest'}>
                    <circle r="170" strokeDasharray="402 34 209 392" strokeWidth="1.5" opacity="0.82" />
                  </g>
                  <g className={introMotionActive ? 'rl-lock-dial-inner' : 'rl-lock-dial-inner-rest'}>
                    <circle r="130" strokeDasharray="280 42 128 360" strokeWidth="1.4" opacity="0.52" />
                  </g>
                </g>

                {/* Dual leading vernier sweep ticks (12:00->6:00 and 6:00->12:00 clockwise) */}
                <g className="rl-vernier-head-top">
                  <line x1="0" y1="-151" x2="0" y2="-165" stroke="var(--rl-ink)" strokeWidth="2.2" />
                </g>
                <g className="rl-vernier-head-bottom">
                  <line x1="0" y1="-151" x2="0" y2="-165" stroke="var(--rl-ink)" strokeWidth="2.2" />
                </g>

                {/* Outward radial lines timed to the dual clockwise vernier sweep heads */}
                {/* 12:00 Top & 6:00 Bottom (both heads launch here) */}
                <path
                  d="M0 -174 L0 -194"
                  pathLength={1}
                  strokeWidth="1.2"
                  opacity="0.52"
                  className="rl-ray-out"
                  style={{ ['--rl-ray-delay' as string]: '35ms' }}
                />
                <path
                  d="M0 174 L0 194"
                  pathLength={1}
                  strokeWidth="1.2"
                  opacity="0.52"
                  className="rl-ray-out"
                  style={{ ['--rl-ray-delay' as string]: '35ms' }}
                />
                {/* 1:30 (-45deg) Tactical Datum & Orange Lock Ray (25% of top-half sweep) */}
                <g transform="rotate(-45)">
                  <path
                    d="M132 0 L190 0"
                    pathLength={1}
                    strokeWidth="1.2"
                    opacity="0.4"
                    className="rl-ray-out"
                    style={{ ['--rl-ray-delay' as string]: '125ms' }}
                  />
                  <path
                    d="M136 0 L168 0"
                    pathLength={1}
                    stroke="var(--rl-orange)"
                    strokeWidth="1.8"
                    opacity="0.94"
                    className="rl-ray-out"
                    style={{ ['--rl-ray-delay' as string]: '140ms' }}
                  />
                  <path
                    d="M136 -3v6M175 -4v8M182 -4v8"
                    pathLength={1}
                    stroke="var(--rl-orange)"
                    strokeWidth="1.6"
                    opacity="0.92"
                    className="rl-ray-out"
                    style={{ ['--rl-ray-delay' as string]: '200ms' }}
                  />
                </g>
                {/* 3:00 Right & 9:00 Left (50% of top-half and bottom-half sweeps simultaneously) */}
                <path
                  d="M174 0 L194 0"
                  pathLength={1}
                  strokeWidth="1.2"
                  opacity="0.52"
                  className="rl-ray-out"
                  style={{ ['--rl-ray-delay' as string]: '225ms' }}
                />
                <path
                  d="M-174 0 L-194 0"
                  pathLength={1}
                  strokeWidth="1.2"
                  opacity="0.52"
                  className="rl-ray-out"
                  style={{ ['--rl-ray-delay' as string]: '225ms' }}
                />

                {/* Marker dots painted LAST (strictly above all black & orange lines so nothing slices through them) */}
                <g className={introMotionActive ? 'rl-lock-dial-outer' : 'rl-lock-dial-outer-rest'}>
                  <circle
                    cx="170"
                    cy="0"
                    r="4.6"
                    fill="var(--rl-orange)"
                    stroke="none"
                    className="rl-dot-pop"
                    style={{ ['--rl-dot-delay' as string]: '180ms' }}
                  />
                </g>
                <g className={introMotionActive ? 'rl-lock-dial-inner' : 'rl-lock-dial-inner-rest'}>
                  <circle
                    cx="130"
                    cy="0"
                    r="4.1"
                    fill="var(--rl-accent)"
                    stroke="none"
                    className="rl-dot-pop"
                    style={{ ['--rl-dot-delay' as string]: '260ms' }}
                  />
                </g>
              </svg>
            ) : null}
          </div>

          {/* Center RhineLogo + SESSION LOCKED badge: decoupled exit (+130ms delay, 220ms fade) finishing right before AuthRing's innermost ring reaches center */}
          <div
            className="relative z-10 flex flex-col items-center"
            style={{
              opacity: introRingActive ? 0 : 1,
              transform: introRingActive ? 'scale(0.94)' : 'scale(1)',
              transition: introRingActive
                ? 'opacity 220ms cubic-bezier(0.32, 0.72, 0, 1) 130ms, transform 240ms cubic-bezier(0.32, 0.72, 0, 1) 130ms'
                : 'none',
            }}
          >
            <RhineLogo
              width={148}
              color="var(--rl-ink)"
              caption
              paused={!introMotionActive}
              easing="bell"
              durationMs={1320}
            />
            {/* SESSION LOCKED badge: hidden until RhineLogo begins drawing, then revealed L->R by a fast-to-slow sweeping vertical bar */}
            <div
              className="relative mt-5 inline-flex overflow-hidden"
              style={{
                opacity: introMotionActive ? 1 : 0,
                transition: 'opacity 180ms ease-out',
              }}
            >
              <div
                className={`flex items-center gap-2 px-2.5 py-1 text-[10px] font-bold tracking-[0.22em] ${
                  introMotionActive ? 'rl-badge-wipe-reveal' : 'opacity-0'
                }`}
                style={{
                  background: 'var(--rl-ink)',
                  color: 'var(--rl-ink-inverse)',
                  fontFamily: 'var(--rl-mono)',
                }}
              >
                <span className="h-1.5 w-1.5" style={{ background: 'var(--rl-orange)' }} />
                <span>SESSION LOCKED</span>
              </div>
              {introStage === 'logo' ? (
                <span
                  aria-hidden="true"
                  className="rl-badge-wipe-bar pointer-events-none absolute top-0 bottom-0 z-10 w-[3px]"
                  style={{ background: 'var(--rl-orange)' }}
                />
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {/* Fullscreen 3D ∞ Fin Sculpture + No-WebGL Fallback */}
      <RhineSculptureStage
        ref={sculptureRef}
        phase={phase}
        darkPalette={darkPalette}
        dissolving={retracting}
        assembleActive={sculptureAssembleActive}
        pointer={pointer}
        onModeChange={setWebglMode}
        onAnchorsFrame={isDesktop ? handleAnchorsFrame : undefined}
      />

      {isDesktop ? (
        /* 1:1 1920x1080 Design Canvas matching rhine-lock proportions */
        <div
          className="rl-design-stage"
          style={{
            width: `${cw.toFixed(2)}px`,
            height: `${ch.toFixed(2)}px`,
            transform: `scale(${k})`,
          }}
        >
          <RhineLeftRail
            phase={phase}
            serverName={serverName}
            totalArchives={serverInfo?.total_archives}
            commandLog={commandLog}
            retracting={retracting}
            decodeKey={decodeTrigger}
            className="rl-intro-rise"
          />

          <header
            className="rl-hud-track absolute left-[60px] top-[112px]"
          >
            <RhineHeader serverName={serverName} desktop decodeKey={decodeTrigger} exiting={retracting} />
          </header>

          {phase !== 'denied' ? (
            <div
              data-rhine-logout-target="lnlu-card"
              className={`rl-hud-track rl-intro-rise absolute left-[300px] top-[337px] ${
                retracting ? 'rl-spine-wipe-lnlu' : ''
              }`}
              style={{ ['--rl-intro-delay' as string]: '90ms' }}
            >
              <RhineSectionTile
                code="LNLU"
                caption={`${(serverName || 'LANLU').toUpperCase()} · SEALED SECTION`}
                tab="LOCKED"
                width={376}
                height={263}
                showTab
                retracting={retracting}
              />
            </div>
          ) : null}

          <RhineCallouts
            ref={calloutsRef}
            visible={phase !== 'denied'}
            exiting={retracting}
            decodeKey={decodeTrigger}
            detailA={`${(serverName || 'LANLU').toUpperCase()} · WEB ACCESS · LANLU AUTHORITY`}
            detailB={
              typeof serverInfo?.total_archives === 'number'
                ? `${serverInfo.total_archives.toLocaleString()} ARCHIVES · SESSION SEALED`
                : 'ARCHIVE DATABASE · SESSION SEALED'
            }
          />

          {/* Center 3D Crossing Anchor (locked to exact 50%/50% screen center) */}
          <div
            ref={centerAnchorRef}
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2"
            style={{ left: `${(cw / 2).toFixed(1)}px`, top: `${(ch / 2).toFixed(1)}px` }}
          >
            {phase === 'denied' ? (
              <RhineWarningPlate
                visible
                attempts={attempts}
                replay={denials}
                reason={error || 'AUTHENTICATION FAILED'}
              />
            ) : phase === 'verifying' ? (
              <RhineAuthRing
                visible
                variant="verifying"
                progress={0.68}
                label="VERIFYING IDENTITY"
              />
            ) : phase === 'granted' && (exitStage === 'ring' || exitStage === 'shockwave' || exitStage === 'welcome') ? (
              <RhineAuthRing
                visible
                variant="granted"
                expanding={exitStage !== 'ring'}
                progress={1}
                label="PERMISSION AUTHORIZED"
              />
            ) : phase === 'ready' && showAmbientRing ? (
              <RhineAuthRing
                visible
                variant="ambient"
                contracting={introRingContracting}
                progress={0}
                label=""
              />
            ) : null}
          </div>

          <main
            data-rhine-logout-target="login-card"
            className={`rl-hud-track rl-intro-rise absolute top-[204px] ${
              retracting ? 'rl-retract-right' : ''
            }`}
            style={{
              left: `${Math.max(760, Math.round(cw - 680 - 64))}px`,
              ['--rl-intro-delay' as string]: '110ms',
            }}
          >
            <RhinePersonnelPanel {...panelProps} desktop />
          </main>

          <div
            className="rl-hud-track rl-intro-rise absolute right-[64px] top-[54px]"
            style={{ ['--rl-intro-delay' as string]: '70ms' }}
          >
            <RhineClock
              phase={phase}
              hasKeyInput={hasKeyInput}
              serverName={serverName}
              desktop
              decodeKey={decodeTrigger}
              exiting={retracting}
            />
          </div>

          <div
            className="rl-hud-track rl-intro-rise absolute right-[64px]"
            style={{
              top: `${Math.round(ch - 144)}px`,
              ['--rl-intro-delay' as string]: '160ms',
            }}
          >
            <RhineFooter
              language={language}
              onToggleLanguage={() => setLanguage(language === 'zh' ? 'en' : 'zh')}
              darkPalette={darkPalette}
              onTogglePalette={toggleLoginPalette}
              webglMode={webglMode}
              serverName={serverName}
              exiting={retracting}
            />
          </div>

          <div
            className="rl-hud-track rl-intro-rise pointer-events-none absolute inset-x-0 flex justify-center"
            style={{
              top: `${Math.round(ch - 82)}px`,
              ['--rl-intro-delay' as string]: '190ms',
            }}
          >
            <RhineSubtitle zh={subtitlePair[0]} en={subtitlePair[1]} exiting={retracting} />
          </div>
        </div>
      ) : (
        /* Responsive Mobile & Tablet Layout (< 1024px) */
        <>
          {/* Mobile centered ring sits strictly at z-[12] BELOW the z-[24] login card and appears only at stage 'ring'+ */}
          {phase === 'ready' && showAmbientRing ? (
            <div className="pointer-events-none fixed inset-0 z-[12] flex items-center justify-center">
              <RhineAuthRing
                visible
                variant="ambient"
                contracting={introRingContracting}
                progress={0}
                label=""
              />
            </div>
          ) : null}

          <div className="relative z-[24] flex min-h-svh flex-col justify-between gap-2 px-3 py-2 sm:gap-5 sm:px-8 sm:py-6">
          <header
            className="rl-hud-track rl-intro-rise flex min-h-[78px] shrink-0 items-start justify-between gap-2 sm:min-h-[108px] sm:gap-3"
            style={{ ['--rl-intro-delay' as string]: '40ms' }}
          >
            <RhineHeader serverName={serverName} decodeKey={decodeTrigger} exiting={retracting} />
            <RhineClock
              phase={phase}
              hasKeyInput={hasKeyInput}
              serverName={serverName}
              decodeKey={decodeTrigger}
              exiting={retracting}
            />
          </header>

          <main className="relative flex flex-1 flex-col items-center justify-center gap-2 sm:gap-5">
            {/* Mobile centered ring reveals ONLY after the login card finishes sliding right */}
            {mobileRingReady &&
            (phase === 'verifying' ||
              (phase === 'granted' && (exitStage === 'ring' || exitStage === 'shockwave' || exitStage === 'welcome'))) ? (
              <div className="rl-mobile-ring-enter pointer-events-none fixed inset-0 z-[12] flex items-center justify-center">
                <RhineAuthRing
                  visible
                  variant={phase === 'granted' ? 'granted' : 'verifying'}
                  expanding={phase === 'granted' && exitStage !== 'ring'}
                  progress={phase === 'granted' ? 1 : 0.68}
                  label={phase === 'granted' ? 'PERMISSION AUTHORIZED' : 'VERIFYING IDENTITY'}
                />
              </div>
            ) : null}

            {/* Mobile wrong-password warning appears as auto-dismissing floating popup with zero downward jump */}
            {phase === 'denied' && mobileWarningOpen ? (
              <div
                data-testid="mobile-warning-popup"
                onClick={() => setMobileWarningOpen(false)}
                className="rl-warn-popup-in fixed inset-0 z-[50] flex items-center justify-center bg-black/45 px-4 backdrop-blur-[2px]"
              >
                <RhineWarningPlate
                  visible
                  attempts={attempts}
                  replay={denials}
                  reason={error || 'AUTHENTICATION FAILED'}
                />
              </div>
            ) : null}

            <div
              data-testid="mobile-panel-wrapper"
              data-rhine-logout-target="login-card"
              className={`rl-mobile-panel-track rl-intro-rise flex w-full justify-center ${
                phase === 'verifying' || phase === 'granted' ? 'rl-mobile-panel-exit' : ''
              }`}
              style={{ ['--rl-intro-delay' as string]: '100ms' }}
            >
              <RhinePersonnelPanel {...panelProps} isPhone={isPhone} />
            </div>
          </main>

          <div
            className="rl-hud-track rl-intro-rise flex min-h-[64px] shrink-0 flex-col items-center justify-end gap-1.5 sm:min-h-[82px] sm:gap-4"
            style={{ ['--rl-intro-delay' as string]: '170ms' }}
          >
            <RhineSubtitle zh={subtitlePair[0]} en={subtitlePair[1]} exiting={retracting} />
            <RhineFooter
              language={language}
              onToggleLanguage={() => setLanguage(language === 'zh' ? 'en' : 'zh')}
              darkPalette={darkPalette}
              onTogglePalette={toggleLoginPalette}
              webglMode={webglMode}
              serverName={serverName}
              exiting={retracting}
            />
          </div>
          </div>
        </>
      )}
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={<div className="rhine-login-root min-h-dvh w-full" aria-hidden="true" />}
    >
      <LoginForm />
    </Suspense>
  );
}

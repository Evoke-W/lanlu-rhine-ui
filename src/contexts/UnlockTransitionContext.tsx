'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { DecodeText } from '@/components/rhine-login/DecodeText';
import { RhineLogo } from '@/components/rhine-login/RhineLogo';
import { RhineDecodeTitle } from '@/components/rhine-ui/RhineDecodeTitle';
import { useLanguage } from '@/contexts/LanguageContext';
import { playRhineSfx } from '@/lib/audio/rhine-sfx';

export type UnlockVeilStage = 'idle' | 'holding' | 'revealing';
export type LogoutTransitionStage = 'idle' | 'loading' | 'rings-exit' | 'align-logo' | 'morph';

export interface UnlockVeilOptions {
  operatorName: string;
  darkPalette: boolean;
  skipIntro?: boolean;
}

interface MorphRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface UnlockTransitionContextValue {
  stage: UnlockVeilStage;
  isActive: boolean;
  logoutStage: LogoutTransitionStage;
  isLogoutActive: boolean;
  startUnlockVeil: (options: UnlockVeilOptions) => void;
  dismissUnlockVeil: () => void;
  startLogoutTransition: (executeLogout: () => Promise<void>) => void;
}

const NOOP_CONTEXT: UnlockTransitionContextValue = {
  stage: 'idle',
  isActive: false,
  logoutStage: 'idle',
  isLogoutActive: false,
  startUnlockVeil: () => {},
  dismissUnlockVeil: () => {},
  startLogoutTransition: (executeLogout) => {
    void executeLogout();
  },
};

const UnlockTransitionContext = createContext<UnlockTransitionContextValue>(NOOP_CONTEXT);

const HOLD_DURATION_MS = 1280;
const TOTAL_DURATION_MS = 2180;
const SKIP_INTRO_HOLD_MS = 560;
const SKIP_INTRO_TOTAL_MS = 1540;
const LOGIN_PALETTE_STORAGE_KEY = 'lanlu.rhine-login.palette';

function readTargetLoginDark(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.localStorage.getItem(LOGIN_PALETTE_STORAGE_KEY) === 'night';
  } catch {
    return false;
  }
}

export function UnlockTransitionProvider({ children }: { children: React.ReactNode }) {
  const { language } = useLanguage();
  const isZh = language === 'zh';
  const [stage, setStage] = useState<UnlockVeilStage>('idle');
  const [payload, setPayload] = useState<UnlockVeilOptions | null>(null);
  const [logoutStage, setLogoutStage] = useState<LogoutTransitionStage>('idle');
  const [logoutDark, setLogoutDark] = useState(false);
  const [logoutScan, setLogoutScan] = useState(false);
  const [morphFromRect, setMorphFromRect] = useState<MorphRect | null>(null);
  const [morphLnluRect, setMorphLnluRect] = useState<MorphRect | null>(null);
  const [morphLoginRect, setMorphLoginRect] = useState<MorphRect | null>(null);
  const [morphFlying, setMorphFlying] = useState(false);

  const timersRef = useRef<number[]>([]);
  const logoutTimersRef = useRef<number[]>([]);
  const logoutCardBoxRef = useRef<HTMLDivElement | null>(null);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const clearLogoutTimers = useCallback(() => {
    for (const id of logoutTimersRef.current) {
      window.clearTimeout(id);
    }
    logoutTimersRef.current = [];
  }, []);

  const setHeaderPhase = useCallback((next?: 'collapsing' | 'hidden' | 'expanding') => {
    if (typeof document === 'undefined') return;
    if (!next) {
      delete document.documentElement.dataset.rhineHeaderPhase;
    } else {
      document.documentElement.dataset.rhineHeaderPhase = next;
    }
  }, []);

  const dismissUnlockVeil = useCallback(() => {
    clearTimers();
    setStage('idle');
    setPayload(null);
  }, [clearTimers]);

  const startUnlockVeil = useCallback(
    ({ operatorName, darkPalette, skipIntro = false }: UnlockVeilOptions) => {
      if (typeof window === 'undefined') return;
      clearTimers();

      const reducedMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reducedMotion) {
        setStage('idle');
        setPayload(null);
        return;
      }

      setPayload({
        operatorName: (operatorName || 'OPERATOR').toUpperCase(),
        darkPalette,
        skipIntro,
      });
      setStage('holding');

      const holdMs = skipIntro ? SKIP_INTRO_HOLD_MS : HOLD_DURATION_MS;
      const totalMs = skipIntro ? SKIP_INTRO_TOTAL_MS : TOTAL_DURATION_MS;

      const tReveal = window.setTimeout(() => {
        setStage('revealing');
      }, holdMs);

      const tDone = window.setTimeout(() => {
        setStage('idle');
        setPayload(null);
        timersRef.current = [];
      }, totalMs);

      timersRef.current = [tReveal, tDone];
    },
    [clearTimers]
  );

  const startLogoutTransition = useCallback(
    (executeLogout: () => Promise<void>) => {
      if (typeof window === 'undefined') {
        void executeLogout();
        return;
      }

      const reducedMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reducedMotion) {
        void executeLogout();
        return;
      }

      clearLogoutTimers();
      playRhineSfx('logout');
      setLogoutDark(readTargetLoginDark());
      setLogoutScan(false);
      setMorphFromRect(null);
      setMorphLnluRect(null);
      setMorphLoginRect(null);
      setMorphFlying(false);
      setLogoutStage('loading');
      setHeaderPhase('collapsing');

      const tScan = window.setTimeout(() => {
        setLogoutScan(true);
      }, 90);

      // Step 1 AFTER the outer/mid/inner rings and both dots have 100% locked onto the -45deg orange datum line:
      // Dismiss the outer calibrated dial rings FIRST and only THEN execute logout & mount /login (Three.js WebGL)
      // behind the opaque backdrop so route/WebGL initialization NEVER stalls the final dot-alignment frames.
      const tRingsExit = window.setTimeout(() => {
        if (logoutCardBoxRef.current) {
          const r = logoutCardBoxRef.current.getBoundingClientRect();
          setMorphFromRect({ left: r.left, top: r.top, width: r.width, height: r.height });
        }
        setHeaderPhase('hidden');
        setLogoutStage('rings-exit');
        void executeLogout();
      }, 1280);

      // Step 2: after outer rings vanish, drop completed Rhine Lab logo cleanly to exact center to align with /login logo
      const tAlignLogo = window.setTimeout(() => {
        setLogoutStage('align-logo');
      }, 1680);

      const tMorph = window.setTimeout(() => {
        let attempts = 0;
        const measureAndLaunchMorph = () => {
          const lnluEl = document.querySelector('[data-rhine-logout-target="lnlu-card"]') as HTMLElement | null;
          const loginEl = document.querySelector('[data-rhine-logout-target="login-card"]') as HTMLElement | null;

          if (!lnluEl && !loginEl && attempts < 14) {
            attempts += 1;
            window.requestAnimationFrame(measureAndLaunchMorph);
            return;
          }

          if (lnluEl) {
            const r = lnluEl.getBoundingClientRect();
            if (r.width > 10 && r.height > 10) {
              setMorphLnluRect({ left: r.left, top: r.top, width: r.width, height: r.height });
            }
          }
          if (loginEl) {
            const r = loginEl.getBoundingClientRect();
            if (r.width > 10 && r.height > 10) {
              setMorphLoginRect({ left: r.left, top: r.top, width: r.width, height: r.height });
            }
          }

          setLogoutStage('morph');
          window.requestAnimationFrame(() => {
            window.requestAnimationFrame(() => {
              setMorphFlying(true);
            });
          });
        };
        measureAndLaunchMorph();
      }, 2160);

      const tDone = window.setTimeout(() => {
        setLogoutStage('idle');
        setMorphFlying(false);
        setMorphFromRect(null);
        setMorphLnluRect(null);
        setMorphLoginRect(null);
        setHeaderPhase(undefined);
        logoutTimersRef.current = [];
      }, 2960);

      logoutTimersRef.current = [tScan, tRingsExit, tAlignLogo, tMorph, tDone];
    },
    [clearLogoutTimers, setHeaderPhase]
  );

  useEffect(() => {
    return () => {
      clearTimers();
      clearLogoutTimers();
      setHeaderPhase(undefined);
    };
  }, [clearLogoutTimers, clearTimers, setHeaderPhase]);

  const contextValue = useMemo<UnlockTransitionContextValue>(
    () => ({
      stage,
      isActive: stage !== 'idle',
      logoutStage,
      isLogoutActive: logoutStage !== 'idle',
      startUnlockVeil,
      dismissUnlockVeil,
      startLogoutTransition,
    }),
    [dismissUnlockVeil, logoutStage, stage, startLogoutTransition, startUnlockVeil]
  );

  const ink = payload?.darkPalette ? '#f2f0eb' : '#111214';
  const mute = payload?.darkPalette ? '#8f8d88' : '#5a5853';
  const accent = payload?.darkPalette ? '#ff7b00' : '#b9e432';
  const gridColor = payload?.darkPalette ? 'rgba(242, 240, 235, 0.05)' : 'rgba(17, 18, 20, 0.05)';
  const backdrop = payload?.darkPalette
    ? 'radial-gradient(circle at 50% 44%, #121316 0%, #0b0b0c 58%, #050506 100%)'
    : 'radial-gradient(circle at 50% 44%, #ffffff 0%, #f6f5f2 58%, #eeede8 100%)';
  const skipIntro = Boolean(payload?.skipIntro);

  // Logout overlay theme tokens (match target /login palette smoothly)
  const loInk = logoutDark ? '#f2f0eb' : '#111214';
  const loMute = logoutDark ? '#8c8983' : '#524f49';
  const loAccent = logoutDark ? '#ff7b00' : '#b9e432';
  const loGrid = logoutDark ? 'rgba(242, 240, 235, 0.05)' : 'rgba(17, 18, 20, 0.05)';
  const loBackdrop = logoutDark
    ? 'radial-gradient(circle at 50% 44%, #121316 0%, #0b0b0c 58%, #050506 100%)'
    : 'radial-gradient(circle at 50% 44%, #ffffff 0%, #f6f5f2 58%, #eeede8 100%)';

  const fallbackFrom: MorphRect = morphFromRect ?? {
    left: typeof window !== 'undefined' ? window.innerWidth / 2 - 210 : 300,
    top: typeof window !== 'undefined' ? window.innerHeight / 2 + 64 : 420,
    width: 420,
    height: 168,
  };

  const renderLogoutOverlay = () => {
    if (logoutStage === 'idle' || typeof document === 'undefined') return null;

    const isMorphing = logoutStage === 'morph';
    const isRingsExiting = logoutStage === 'rings-exit' || logoutStage === 'align-logo' || isMorphing;
    const isAligning = logoutStage === 'align-logo' || isMorphing;

    const buildMorphStyle = (target: MorphRect | null, delayMs: number): React.CSSProperties => {
      if (!target) {
        return {
          left: `${fallbackFrom.left}px`,
          top: `${fallbackFrom.top}px`,
          width: `${fallbackFrom.width}px`,
          height: `${fallbackFrom.height}px`,
          opacity: 0,
        };
      }
      return {
        left: `${morphFlying ? target.left : fallbackFrom.left}px`,
        top: `${morphFlying ? target.top : fallbackFrom.top}px`,
        width: `${morphFlying ? target.width : fallbackFrom.width}px`,
        height: `${morphFlying ? target.height : fallbackFrom.height}px`,
        transform: morphFlying ? 'scale(1)' : 'scale(0.96)',
        ['--rl-morph-delay' as string]: `${delayMs}ms`,
        transition: `left 680ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms, top 680ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms, width 680ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms, height 680ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms, transform 680ms cubic-bezier(0.22, 1, 0.36, 1) ${delayMs}ms`,
      };
    };

    return createPortal(
      <div
        data-testid="rhine-logout-overlay"
        data-logout-stage={logoutStage}
        aria-hidden="true"
        className="fixed inset-0 z-[90] overflow-hidden select-none"
        style={{
          color: loInk,
          pointerEvents: isMorphing ? 'none' : 'auto',
          ['--rl-ink' as string]: loInk,
          ['--rl-orange' as string]: '#ff7b00',
          ['--rl-lime' as string]: '#b9e432',
          ['--rl-paper' as string]: logoutDark ? '#0b0b0c' : '#f6f5f2',
        }}
      >
        {/* Solid-to-transparent backdrop so the mounted /login single AuthRing & 3D ∞ shine through seamlessly */}
        <div
          className="absolute inset-0"
          style={{
            background: loBackdrop,
            opacity: isMorphing && morphFlying ? 0 : 1,
            transition: 'opacity 520ms cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <div
            className="rhine-unlock-veil-grid pointer-events-none absolute inset-0"
            style={{
              ['--rv-grid' as string]: loGrid,
              maskImage: 'radial-gradient(circle at 42% 48%, rgba(0, 0, 0, 0.65) 0%, transparent 82%)',
              WebkitMaskImage: 'radial-gradient(circle at 42% 48%, rgba(0, 0, 0, 0.65) 0%, transparent 82%)',
            }}
          />
        </div>

        {/* Center Calibrated Dial (Dashboard Boot Dial x Login Notched Multi-Ring) + Logo */}
        <div className="pointer-events-none fixed inset-0 flex items-center justify-center">
          {/* Outer Calibration Rings: rotate to align notches + ticks + datum rail, then dismiss FIRST before logo descends */}
          <div
            className="absolute flex h-[288px] w-[288px] items-center justify-center sm:h-[336px] sm:w-[336px]"
            style={{
              transform: isRingsExiting
                ? 'translate3d(0, -112px, 0) scale(1.09)'
                : logoutScan
                  ? 'translate3d(0, -112px, 0) scale(1)'
                  : 'translate3d(0, -112px, 0) scale(0.92)',
              opacity: isRingsExiting ? 0 : 1,
              transition:
                'transform 340ms cubic-bezier(0.23, 1, 0.32, 1), opacity 260ms cubic-bezier(0.23, 1, 0.32, 1)',
            }}
          >
            <svg viewBox="-200 -200 400 400" className="h-full w-full overflow-visible" fill="none" stroke={loInk} aria-hidden="true">
              {/* Outer fine dotted perimeter */}
              <circle r="184" opacity="0.24" strokeDasharray="1 5" strokeWidth="1.2" />
              {/* Reference calibration ring */}
              <circle r="154" opacity="0.34" strokeWidth="1" />
              {/* Precision 240-tick vernier dial appearing as rings calibrate */}
              <circle
                r="154"
                pathLength={240}
                strokeWidth="7.5"
                strokeDasharray="0.22 0.78"
                style={{
                  opacity: logoutScan ? 0.62 : 0,
                  transition: 'opacity 320ms cubic-bezier(0.23, 1, 0.32, 1) 180ms',
                }}
              />
              {/* -45° datum alignment line & tactical orange contact lock (pure CSS keyframes — zero mid-spin React re-render) */}
              <g transform="rotate(-45)">
                <path
                  d="M86 0H192M184 -4v8M92 -3v6"
                  strokeWidth="1.2"
                  className="rhine-logout-datum-base"
                />
                <path
                  d="M98 0H168M175 -4v8M182 -4v8"
                  stroke="#ff7800"
                  strokeWidth="1.8"
                  className="rhine-logout-datum-lock"
                />
              </g>
              {/* Concentric dial arcs on pure compositor CSS keyframes (same smooth architecture as cold-load /login) */}
              <g className="rhine-logout-dial-outer">
                <circle r="168" strokeDasharray="402 34 209 392" strokeWidth="1.5" opacity="0.88" />
              </g>
              <g className="rhine-logout-dial-mid">
                <circle r="128" strokeDasharray="195 28 96 485" strokeWidth="2.1" opacity="0.68" />
                <circle r="128" strokeDasharray="44 760" strokeDashoffset="-240" stroke={loAccent} strokeWidth="2.1" />
              </g>
              <g className="rhine-logout-dial-inner">
                <circle r="98" strokeDasharray="221 40 97 252" strokeWidth="1.4" opacity="0.46" />
              </g>
              {/* Cardinal alignment crosshairs */}
              <path d="M-194 0h22M172 0h22M0-194v22M0 172v22" strokeWidth="1.2" opacity="0.52" />
              {/* Orbiting marker dots painted LAST (strictly above all black & orange datum lines) */}
              <g className="rhine-logout-dial-outer">
                <circle cx="168" cy="0" r="4.5" fill="#ff7800" stroke="none" />
              </g>
              <g className="rhine-logout-dial-inner">
                <circle cx="98" cy="0" r="4" fill={loAccent} stroke="none" />
              </g>
            </svg>
          </div>

          {/* Centered Rhine Lab Logo: holds steady while rings vanish first, then drops cleanly to (50%, 50%) center & aligns with /login */}
          <div
            className="relative z-10 flex flex-col items-center"
            style={{
              transform: isAligning
                ? isMorphing && morphFlying
                  ? 'translate3d(0, 0, 0) scale(0.96)'
                  : 'translate3d(0, 0, 0) scale(1.04)'
                : 'translate3d(0, -112px, 0) scale(0.86)',
              opacity: isMorphing && morphFlying ? 0 : 1,
              transition:
                'transform 420ms cubic-bezier(0.23, 1, 0.32, 1), opacity 320ms cubic-bezier(0.23, 1, 0.32, 1) 80ms',
            }}
          >
            <RhineLogo width={142} color={loInk} caption={isAligning} durationMs={1120} />
          </div>
        </div>

        {/* Loading Text / Telemetry Block spaced generously lower so descending logo never clips into it */}
        {!isMorphing ? (
          <div className="pointer-events-none fixed inset-0 flex items-center justify-center px-6">
            <div
              ref={logoutCardBoxRef}
              className="mt-[284px] w-full max-w-md space-y-3.5 text-center sm:mt-[308px]"
              style={{
                opacity: logoutStage === 'align-logo' ? 0.65 : 1,
                transform: logoutStage === 'align-logo' ? 'translate3d(0, 38px, 0) scale(0.96)' : 'translate3d(0, 0, 0) scale(1)',
                transition: 'opacity 360ms ease, transform 460ms cubic-bezier(0.22, 1, 0.36, 1)',
              }}
            >
              <div className="mx-auto w-72 space-y-1.5 sm:w-96">
                <div
                  className="flex items-center justify-between text-[11px] font-bold tracking-[0.22em]"
                  style={{ color: loMute, fontFamily: 'var(--font-mono)' }}
                >
                  <span>RHINE LAB</span>
                  <span>SESSION LOCKDOWN</span>
                </div>
                <div className="relative h-1.5 w-full overflow-hidden" style={{ background: 'rgba(128,128,128,0.28)' }}>
                  <div
                    className="h-full transition-all duration-900 ease-out"
                    style={{ width: logoutScan ? '100%' : '18%', background: loAccent }}
                  />
                </div>
              </div>

              <div className="space-y-1 text-center">
                <div
                  className="text-xs font-bold tracking-[0.24em]"
                  style={{ color: loMute, fontFamily: 'var(--font-mono)' }}
                >
                  {'// SYNTHESIZE INFORMATION // LOGOUT'}
                </div>
                <div className="font-sans text-2xl font-black leading-tight tracking-[0.06em] sm:text-3xl text-center space-y-0.5">
                  {(isZh ? ['莱茵生命 · 正在锁定终端'] : ['RHINE LAB', 'LOCKING CONSOLE']).map((line, idx) => (
                    <div key={`logout-${idx}-${line}`} className="w-full text-center">
                      <RhineDecodeTitle
                        text={line}
                        duration={480}
                        scrambleAll
                        className="block w-full text-center"
                      />
                    </div>
                  ))}
                </div>
              </div>

              <div
                className="divide-y px-4 py-1 text-left font-sans text-xs font-semibold sm:text-sm"
                style={{
                  borderTop: `1px solid ${logoutDark ? 'rgba(255,255,255,0.16)' : 'rgba(17,18,20,0.16)'}`,
                  borderBottom: `1px solid ${logoutDark ? 'rgba(255,255,255,0.16)' : 'rgba(17,18,20,0.16)'}`,
                  background: logoutDark ? 'rgba(21,22,24,0.72)' : 'rgba(255,255,255,0.72)',
                }}
              >
                {(isZh
                  ? [
                      { label: '正在注销操作员会话令牌', tag: 'OK' },
                      { label: '正在清空本地安全凭证', tag: 'OK' },
                      { label: '正在切换至认证网关', tag: 'READY' },
                    ]
                  : [
                      { label: 'REVOKING OPERATOR SESSION TOKEN', tag: 'OK' },
                      { label: 'CLEARING LOCAL SECURITY CREDENTIALS', tag: 'OK' },
                      { label: 'SWITCHING TO AUTHENTICATION GATEWAY', tag: 'READY' },
                    ]
                ).map((row, idx) => (
                  <div
                    key={row.label}
                    className="flex items-center justify-between gap-3 py-2 transition-opacity duration-300"
                    style={{
                      opacity: !logoutScan && idx > 0 ? 0.32 : 1,
                      borderColor: logoutDark ? 'rgba(255,255,255,0.1)' : 'rgba(17,18,20,0.1)',
                    }}
                  >
                    <span className="truncate">{row.label}</span>
                    <span className="shrink-0 font-mono text-xs font-bold tracking-wider">[{row.tag}]</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          /* Morphing Proxy Cards flying nonlinearly to the exact target LNLU & Login Card rects */
          <>
            {morphLnluRect ? (
              <div
                data-testid="logout-morph-lnlu"
                className="rl-logout-morph-bell pointer-events-none fixed flex flex-col items-center justify-center overflow-hidden"
                style={{
                  ...buildMorphStyle(morphLnluRect, 0),
                  background: '#101112',
                  color: '#ffffff',
                  boxShadow: 'inset 0 0 0 1px rgba(255,255,255,0.16), 0 18px 40px rgba(0,0,0,0.28)',
                }}
              >
                <div className="font-mono text-[10px] tracking-[0.24em] opacity-65">SEALED SECTION</div>
                <div className="mt-1 text-3xl font-bold tracking-tight">LNLU</div>
              </div>
            ) : null}

            {morphLoginRect ? (
              <div
                data-testid="logout-morph-login"
                className="rl-logout-morph-bell pointer-events-none fixed overflow-hidden backdrop-blur-xl"
                style={{
                  ...buildMorphStyle(morphLoginRect, 40),
                  background: logoutDark
                    ? 'linear-gradient(180deg, rgba(21,22,24,0.88), rgba(15,16,18,0.74))'
                    : 'linear-gradient(180deg, rgba(255,255,255,0.92), rgba(248,247,244,0.78))',
                  borderTop: `2px solid ${loAccent}`,
                  boxShadow: '0 22px 48px rgba(0,0,0,0.2)',
                }}
              >
                <div className="flex h-full flex-col justify-between p-5 opacity-75">
                  <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.18em]">
                    <span>SECTION PROFILE</span>
                    <span>RHINE LAB.LLC.</span>
                  </div>
                  <div className="space-y-2">
                    <div className="h-2.5 w-2/5 opacity-30" style={{ background: loInk }} />
                    <div className="h-2 w-4/5 opacity-18" style={{ background: loInk }} />
                    <div className="h-9 w-full opacity-20" style={{ background: loInk }} />
                  </div>
                  <div className="font-mono text-[10px] tracking-[0.14em] opacity-60">
                    AWAITING OPERATOR CREDENTIALS
                  </div>
                </div>
              </div>
            ) : null}
          </>
        )}
      </div>,
      document.body
    );
  };

  return (
    <UnlockTransitionContext.Provider value={contextValue}>
      {children}
      {renderLogoutOverlay()}
      {stage !== 'idle' && payload ? (
        <div
          data-testid="rhine-unlock-veil"
          data-veil-stage={stage}
          data-dark-palette={payload.darkPalette ? 'true' : 'false'}
          data-skip-intro={skipIntro ? 'true' : 'false'}
          aria-hidden="true"
          className="fixed inset-0 z-[9999] flex flex-col items-center justify-center px-6 text-center select-none"
          style={{
            background: backdrop,
            color: ink,
            fontFamily:
              "var(--rl-display, 'Bender Digits', 'Novecento Wide', 'SimplifiedChineseHW', 'Frutiger', sans-serif)",
            opacity: stage === 'revealing' ? 0 : 1,
            pointerEvents: stage === 'revealing' ? 'none' : 'auto',
            transition: skipIntro
              ? 'opacity 860ms cubic-bezier(0.65, 0, 0.35, 1) 100ms'
              : 'opacity 760ms cubic-bezier(0.22, 1, 0.36, 1) 120ms',
          }}
        >
          <div
            className="rhine-unlock-veil-grid pointer-events-none absolute inset-0"
            style={{
              ['--rv-grid' as string]: gridColor,
              maskImage: 'radial-gradient(circle at 42% 48%, rgba(0, 0, 0, 0.65) 0%, transparent 82%)',
              WebkitMaskImage: 'radial-gradient(circle at 42% 48%, rgba(0, 0, 0, 0.65) 0%, transparent 82%)',
            }}
          />
          <div
            className={`${skipIntro ? '' : 'rhine-unlock-veil-enter '}relative z-10 flex flex-col items-center gap-5`}
            style={
              stage === 'revealing'
                ? {
                    opacity: 0,
                    transform: 'scale(0.985) translateY(-10px)',
                    transition:
                      'opacity 460ms cubic-bezier(0.65, 0, 0.35, 1), transform 520ms cubic-bezier(0.65, 0, 0.35, 1)',
                  }
                : undefined
            }
          >
            {/* When skipIntro=true (handoff from login welcome), keep logo static so it NEVER replays a second time */}
            <RhineLogo width={150} color={ink} caption animate={!skipIntro} durationMs={1150} />
            <div className="relative flex w-[180px] items-center justify-center">
              <span
                className={`${skipIntro ? '' : 'rhine-unlock-veil-rule '}block h-[1.5px] w-full`}
                style={{
                  background: payload.darkPalette
                    ? 'rgba(242, 240, 235, 0.26)'
                    : 'rgba(17, 18, 20, 0.26)',
                }}
              />
              <span
                className="absolute h-1.5 w-3"
                style={{ background: accent }}
              />
            </div>
            <div className="text-[22px] font-semibold tracking-[4px] sm:text-[26px] sm:tracking-[6px]">
              {skipIntro ? (
                `WELCOME BACK, ${payload.operatorName}`
              ) : (
                <DecodeText text={`WELCOME BACK, ${payload.operatorName}`} duration={520} />
              )}
            </div>
            <div
              className="text-[11px] font-medium tracking-[2.5px] sm:tracking-[3px]"
              style={{
                color: mute,
                fontFamily:
                  "var(--rl-mono, 'Bender Digits', 'Bender', 'SimplifiedChineseHW', ui-monospace, SFMono-Regular, Menlo, monospace)",
              }}
            >
              {skipIntro ? (
                'PERMISSION AUTHORIZED · SESSION RESTORED'
              ) : (
                <DecodeText text="PERMISSION AUTHORIZED · SESSION RESTORED" duration={520} />
              )}
            </div>
          </div>
        </div>
      ) : null}
    </UnlockTransitionContext.Provider>
  );
}

export function useUnlockTransition() {
  return useContext(UnlockTransitionContext);
}

'use client';

import React, { Suspense, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useUnlockTransition } from '@/contexts/UnlockTransitionContext';
import { RhineDecodeTitle } from '@/components/rhine-ui/RhineDecodeTitle';
import {
  RhineVaultBootOverlay,
  type RhineBootMode,
} from '@/components/rhine-vault/RhineVaultBootOverlay';
import { hasActiveRouteCoverFlight } from '@/lib/utils/cover-flight';
import {
  disposeRhineRidgeCurtain,
  launchRhineDiagonalWipeBand,
  prefersReducedMotion,
  prepareRhineRidgeCurtain,
  type NativeViewTransition,
} from '@/lib/utils/view-transition';
import { cn } from '@/lib/utils/utils';

export type RhineRouteSlideDirection = 'forward' | 'backward';

export function dispatchRhineVaultBootNavigation(href: string, mode: RhineBootMode): boolean {
  if (typeof window === 'undefined' || prefersReducedMotion()) return false;
  window.dispatchEvent(
    new CustomEvent('rhine:vault-boot-navigate', {
      detail: { href, mode },
    })
  );
  return true;
}

export function dispatchRhineDirectionalNavigation(
  href: string,
  direction: RhineRouteSlideDirection
): boolean {
  if (typeof window === 'undefined' || prefersReducedMotion()) return false;
  window.dispatchEvent(
    new CustomEvent('rhine:directional-navigate', {
      detail: { href, direction },
    })
  );
  return true;
}

function normalizePath(path: string): string {
  if (!path) return '/';
  return path.length > 1 ? path.replace(/\/+$/, '') : path;
}

function resolveRouteTelemetry(pathname: string): string {
  if (pathname === '/') return 'INDEX // SPECIMEN MATRIX';
  if (pathname.startsWith('/archive')) return 'DOSSIER // ARCHIVE INSPECTOR';
  if (pathname.startsWith('/tankoubon')) return 'COLLECTION // TANKOUBON';
  if (pathname.startsWith('/library')) return 'LIBRARY // REPOSITORY';
  if (pathname.startsWith('/source')) return 'SOURCE // EXTERNAL FEED';
  if (pathname.startsWith('/settings')) return 'VAULT // CONTROL ARCHIVE';
  return 'RHINE-OS // MODULE';
}

function hasSidebarPane(pathname: string): boolean {
  return pathname === '/' || pathname.startsWith('/library');
}

function RouteTransitionEngine({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const rawPathname = usePathname() || '/';
  const pathname = normalizePath(rawPathname);
  const searchParams = useSearchParams();
  const { isActive: isUnlockVeilActive } = useUnlockTransition();

  const idParam = searchParams?.get('id') || '';
  const namespaceParam = searchParams?.get('namespace') || '';
  const tabParam = searchParams?.get('tab') || '';

  const routeKey = `${pathname}|id=${idParam}|ns=${namespaceParam}|tab=${tabParam}`;
  const pageStageKey =
    pathname === '/'
      ? '/'
      : pathname.startsWith('/settings')
        ? '/settings'
        : `${pathname}|${idParam}`;

  const [hudState, setHudState] = useState<{
    seq: number;
    active: boolean;
    label: string;
    sidebarScoped: boolean;
    direction: RhineRouteSlideDirection | 'default';
    skipStageEnter: boolean;
  }>({
    seq: 0,
    active: false,
    label: '',
    sidebarScoped: false,
    direction: 'default',
    skipStageEnter: false,
  });

  const [bootState, setBootState] = useState<{
    open: boolean;
    mode: RhineBootMode;
    seq: number;
  }>({
    open: false,
    mode: 'to-settings',
    seq: 0,
  });

  const prevPathnameRef = useRef<string | null>(null);
  const prevRouteKeyRef = useRef<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const preCoveredNavRef = useRef<string | null>(null);
  const preNavTimerRef = useRef<number | null>(null);
  const activeRouteVtRef = useRef<NativeViewTransition | null>(null);
  const pendingVtResolveRef = useRef<(() => void) | null>(null);
  const pendingVtTimerRef = useRef<number | null>(null);
  const vtHandledNavRef = useRef<{ target: string; direction: RhineRouteSlideDirection } | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onReplay = () => {
      if (prefersReducedMotion()) return;
      setBootState((prev) => ({
        open: true,
        mode: pathname.startsWith('/settings') ? 'to-settings' : 'to-home',
        seq: prev.seq + 1,
      }));
    };
    const onVaultBootNavigate = (event: Event) => {
      const detail = (event as CustomEvent<{ href?: string; mode?: RhineBootMode }>).detail;
      if (!detail?.href || !detail?.mode) return;
      const targetNorm = normalizePath(detail.href.split('?')[0] || '/');
      if (prefersReducedMotion() || isUnlockVeilActive) {
        router.push(detail.href);
        return;
      }
      if (preNavTimerRef.current !== null) {
        window.clearTimeout(preNavTimerRef.current);
        preNavTimerRef.current = null;
      }
      preCoveredNavRef.current = targetNorm;
      // Paint opaque boot overlay synchronously FIRST so destination UI NEVER flashes 1 frame early
      flushSync(() => {
        setHudState((prev) => (prev.active ? { ...prev, active: false } : prev));
        setBootState((prev) => ({
          open: true,
          mode: detail.mode!,
          seq: prev.seq + 1,
        }));
      });
      preNavTimerRef.current = window.setTimeout(() => {
        preNavTimerRef.current = null;
        router.push(detail.href!);
      }, 95);
    };
    const onDirectionalNavigate = (event: Event) => {
      const detail = (
        event as CustomEvent<{ href?: string; direction?: RhineRouteSlideDirection }>
      ).detail;
      if (!detail?.href || !detail?.direction) return;
      const targetNorm = normalizePath(detail.href.split('?')[0] || '/');
      const doc = document as Document & {
        startViewTransition?: (cb: () => Promise<void> | void) => NativeViewTransition;
      };

      if (prefersReducedMotion() || isUnlockVeilActive || typeof doc.startViewTransition !== 'function') {
        vtHandledNavRef.current = null;
        router.push(detail.href);
        return;
      }

      if (pendingVtTimerRef.current !== null) {
        window.clearTimeout(pendingVtTimerRef.current);
        pendingVtTimerRef.current = null;
      }
      if (pendingVtResolveRef.current) {
        pendingVtResolveRef.current();
        pendingVtResolveRef.current = null;
      }
      if (activeRouteVtRef.current) {
        try {
          activeRouteVtRef.current.skipTransition();
        } catch {
          // Ignore settled VT
        }
        activeRouteVtRef.current = null;
      }

      const root = document.documentElement;
      const scope = detail.direction === 'forward' ? 'route-forward' : 'route-backward';
      root.dataset.rhineVtScope = scope;
      vtHandledNavRef.current = { target: targetNorm, direction: detail.direction };

      let vt: NativeViewTransition;
      try {
        vt = doc.startViewTransition(
          () =>
            new Promise<void>((resolve) => {
              const finishWithCurtain = () => {
                prepareRhineRidgeCurtain({
                  scope,
                  direction: detail.direction,
                  label: detail.direction === 'forward' ? '02 / SOURCE' : '01 / INDEX',
                });
                resolve();
              };
              pendingVtResolveRef.current = finishWithCurtain;
              pendingVtTimerRef.current = window.setTimeout(() => {
                pendingVtTimerRef.current = null;
                if (pendingVtResolveRef.current === finishWithCurtain) {
                  pendingVtResolveRef.current = null;
                  finishWithCurtain();
                }
              }, 900);
              router.push(detail.href!);
            })
        );
      } catch {
        disposeRhineRidgeCurtain();
        delete root.dataset.rhineVtScope;
        vtHandledNavRef.current = null;
        router.push(detail.href);
        return;
      }

      activeRouteVtRef.current = vt;
      vt.ready
        .then(() => {
          if (activeRouteVtRef.current !== vt) return;
          launchRhineDiagonalWipeBand({
            scope,
            direction: detail.direction,
            label: detail.direction === 'forward' ? '02 / SOURCE' : '01 / INDEX',
            durationMs: 420,
          });
        })
        .catch(() => {});
      vt.updateCallbackDone.catch(() => {});
      vt.finished
        .catch(() => {})
        .finally(() => {
          if (activeRouteVtRef.current === vt) {
            disposeRhineRidgeCurtain();
            activeRouteVtRef.current = null;
            if (
              root.dataset.rhineVtScope === 'route-forward' ||
              root.dataset.rhineVtScope === 'route-backward'
            ) {
              delete root.dataset.rhineVtScope;
            }
          }
        });
    };
    window.addEventListener('rhine:replay-vault-boot', onReplay);
    window.addEventListener('rhine:vault-boot-navigate', onVaultBootNavigate);
    window.addEventListener('rhine:directional-navigate', onDirectionalNavigate);
    return () => {
      window.removeEventListener('rhine:replay-vault-boot', onReplay);
      window.removeEventListener('rhine:vault-boot-navigate', onVaultBootNavigate);
      window.removeEventListener('rhine:directional-navigate', onDirectionalNavigate);
    };
  }, [isUnlockVeilActive, pathname, router]);

  useLayoutEffect(() => {
    if (!pendingVtResolveRef.current) return;
    const expectedTarget = vtHandledNavRef.current?.target;
    if (expectedTarget && pathname !== expectedTarget) return;
    const resolveNow = pendingVtResolveRef.current;
    // Blink suppresses rAF during startViewTransition, so use a short macrotask timer
    // to let the newly mounted route settle layout before Chrome captures and wipes.
    const settleId = window.setTimeout(() => {
      if (pendingVtResolveRef.current !== resolveNow) return;
      if (pendingVtTimerRef.current !== null) {
        window.clearTimeout(pendingVtTimerRef.current);
        pendingVtTimerRef.current = null;
      }
      pendingVtResolveRef.current = null;
      resolveNow();
    }, 36);
    return () => {
      window.clearTimeout(settleId);
    };
  }, [pathname, routeKey]);

  useEffect(() => {
    const prevKey = prevRouteKeyRef.current;
    const prevPath = prevPathnameRef.current;
    prevRouteKeyRef.current = routeKey;
    prevPathnameRef.current = pathname;

    // Initial cold mount directly onto /settings*
    if (prevPath === null) {
      if (pathname.startsWith('/settings') && !isUnlockVeilActive && !prefersReducedMotion()) {
        const rafBoot = window.requestAnimationFrame(() => {
          setBootState((prev) => ({
            open: true,
            mode: 'to-settings',
            seq: prev.seq + 1,
          }));
        });
        return () => window.cancelAnimationFrame(rafBoot);
      }
      return;
    }

    if (prevKey === routeKey) {
      return;
    }

    if (pathname.startsWith('/login') || pathname.startsWith('/reader')) {
      return;
    }

    // Internal /settings/* switches remain seamless without boot reload
    if (prevPath.startsWith('/settings') && pathname.startsWith('/settings')) {
      return;
    }

    // Bidirectional Settings <-> Home boot overlay with Endfield slanted-strip header collapse/expand
    const enteringSettings = !prevPath.startsWith('/settings') && pathname.startsWith('/settings');
    const returningHomeFromSettings = prevPath.startsWith('/settings') && pathname === '/';

    if (enteringSettings || returningHomeFromSettings) {
      if (preCoveredNavRef.current) {
        const expected = preCoveredNavRef.current;
        preCoveredNavRef.current = null;
        if (
          (expected.startsWith('/settings') && pathname.startsWith('/settings')) ||
          (expected === '/' && pathname === '/')
        ) {
          return;
        }
      }
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (!isUnlockVeilActive && !prefersReducedMotion()) {
        const rafBoot = window.requestAnimationFrame(() => {
          setHudState((prev) => (prev.active ? { ...prev, active: false } : prev));
          setBootState((prev) => ({
            open: true,
            mode: enteringSettings ? 'to-settings' : 'to-home',
            seq: prev.seq + 1,
          }));
        });
        return () => window.cancelAnimationFrame(rafBoot);
      }
      return;
    }

    if (prevPath === '/' && pathname === '/') {
      return;
    }

    if (isUnlockVeilActive || prefersReducedMotion() || hasActiveRouteCoverFlight()) {
      return;
    }

    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }

    const nextLabel = resolveRouteTelemetry(pathname);
    const scoped = hasSidebarPane(prevPath || '') && hasSidebarPane(pathname);
    const vtMatch = vtHandledNavRef.current;
    const isVtHandled = Boolean(vtMatch && vtMatch.target === pathname);
    vtHandledNavRef.current = null;

    const inferredDirection: RhineRouteSlideDirection | 'default' = isVtHandled
      ? vtMatch!.direction
      : prevPath === '/' && pathname.startsWith('/source')
        ? 'forward'
        : prevPath?.startsWith('/source') && pathname === '/'
          ? 'backward'
          : 'default';

    const rafId = window.requestAnimationFrame(() => {
      setHudState((prev) => ({
        seq: prev.seq + 1,
        active: true,
        label: nextLabel,
        sidebarScoped: scoped,
        direction: inferredDirection,
        skipStageEnter: isVtHandled,
      }));
    });

    timerRef.current = window.setTimeout(() => {
      setHudState((prev) => ({ ...prev, active: false, skipStageEnter: false }));
      timerRef.current = null;
    }, 480);

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [isUnlockVeilActive, pathname, routeKey]);

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
      }
      if (preNavTimerRef.current !== null) {
        window.clearTimeout(preNavTimerRef.current);
      }
      if (pendingVtTimerRef.current !== null) {
        window.clearTimeout(pendingVtTimerRef.current);
      }
      if (pendingVtResolveRef.current) {
        pendingVtResolveRef.current();
        pendingVtResolveRef.current = null;
      }
    };
  }, []);

  return (
    <>
      <RhineVaultBootOverlay
        key={bootState.seq}
        open={bootState.open}
        mode={bootState.mode}
        onComplete={() => setBootState((prev) => ({ ...prev, open: false }))}
      />

      {hudState.active ? (
        <div
          key={`rhine-route-curtain-${hudState.seq}`}
          data-testid="rhine-route-transition"
          aria-hidden="true"
          className={cn(
            'pointer-events-none fixed top-[var(--app-header-height,4rem)] right-0 bottom-0 z-[46] overflow-hidden select-none',
            hudState.sidebarScoped ? 'left-0 lg:left-72' : 'left-0'
          )}
        >
          {/* Header edge registration laser */}
          <div className="rhine-header-laser absolute inset-x-0 top-0 h-[2px] bg-rhine-accent" />

          {/* Floating telemetry route indicator */}
          <div className="rhine-route-tag-flash rhine-chamfer-sm absolute right-4 top-3 flex items-center gap-2 border border-border/90 bg-card/92 px-3 py-1 font-mono text-[10px] font-semibold tracking-[0.16em] uppercase text-foreground shadow-md backdrop-blur-md">
            <span className="h-1.5 w-1.5 bg-rhine-accent" />
            <span>
              NAV // <RhineDecodeTitle text={hudState.label} duration={260} lockLayout={false} />
            </span>
          </div>
        </div>
      ) : null}

      <div
        key={pageStageKey}
        data-rhine-vt="route-stage"
        className={cn(
          'flex min-h-0 flex-1 flex-col',
          hudState.active &&
            !hudState.skipStageEnter &&
            (hudState.direction === 'forward'
              ? 'rhine-route-enter-forward'
              : hudState.direction === 'backward'
                ? 'rhine-route-enter-backward'
                : 'rhine-ef-come')
        )}
      >
        {children}
      </div>
    </>
  );
}

/**
 * Global Rhine Lab inter-page transition wrapper mounted inside (header)/layout.
 * Uses Suspense around useSearchParams() so static export prerenders cleanly.
 */
export function RhineRouteTransition({ children }: { children: React.ReactNode }) {
  return (
    <Suspense fallback={<>{children}</>}>
      <RouteTransitionEngine>{children}</RouteTransitionEngine>
    </Suspense>
  );
}

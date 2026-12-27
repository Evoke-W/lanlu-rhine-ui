'use client';

import React, { Suspense, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useUnlockTransition } from '@/contexts/UnlockTransitionContext';
import { RhineDecodeTitle } from '@/components/rhine-ui/RhineDecodeTitle';
import {
  RhineVaultBootOverlay,
  type RhineBootMode,
} from '@/components/rhine-vault/RhineVaultBootOverlay';
import { hasActiveRouteCoverFlight } from '@/lib/utils/cover-flight';
import { prefersReducedMotion } from '@/lib/utils/view-transition';
import { cn } from '@/lib/utils/utils';

export function dispatchRhineVaultBootNavigation(href: string, mode: RhineBootMode): boolean {
  if (typeof window === 'undefined' || prefersReducedMotion()) return false;
  window.dispatchEvent(
    new CustomEvent('rhine:vault-boot-navigate', {
      detail: { href, mode },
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
    showRouteTag: boolean;
  }>({
    seq: 0,
    active: false,
    label: '',
    sidebarScoped: false,
    showRouteTag: false,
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
    window.addEventListener('rhine:replay-vault-boot', onReplay);
    window.addEventListener('rhine:vault-boot-navigate', onVaultBootNavigate);
    return () => {
      window.removeEventListener('rhine:replay-vault-boot', onReplay);
      window.removeEventListener('rhine:vault-boot-navigate', onVaultBootNavigate);
    };
  }, [isUnlockVeilActive, pathname, router]);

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

    // Internal /library tab switches (favorites <-> history) animate smoothly inside the page without firing the route laser or stage replay
    if (prevPath === '/library' && pathname === '/library') {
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
    const isWideDesktop =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(min-width: 1024px)').matches;

    const rafId = window.requestAnimationFrame(() => {
      setHudState((prev) => ({
        seq: prev.seq + 1,
        active: true,
        label: nextLabel,
        sidebarScoped: scoped,
        showRouteTag: isWideDesktop,
      }));
    });

    timerRef.current = window.setTimeout(() => {
      setHudState((prev) => ({ ...prev, active: false }));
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

          {/* Floating telemetry route indicator: wide desktop viewports only so narrow screens never flash/overlap */}
          {hudState.showRouteTag ? (
            <div className="rhine-route-tag-flash rhine-chamfer-sm absolute right-4 top-3 hidden items-center gap-2 border border-border/90 bg-card/92 px-3 py-1 font-mono text-[10px] font-semibold tracking-[0.16em] uppercase text-foreground shadow-md backdrop-blur-md lg:flex">
              <span className="h-1.5 w-1.5 bg-rhine-accent" />
              <span>
                NAV // <RhineDecodeTitle text={hudState.label} duration={260} lockLayout={false} />
              </span>
            </div>
          ) : null}
        </div>
      ) : null}

      <div
        key={pageStageKey}
        data-rhine-vt="route-stage"
        className={cn('flex min-h-0 flex-1 flex-col', hudState.active && 'rhine-ef-come')}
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

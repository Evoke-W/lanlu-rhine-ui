'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import {
  ArrowUpRight,
  ChevronLeft,
  Menu,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/contexts/AuthContext';
import { useLanguage } from '@/contexts/LanguageContext';
import { RhineDecodeTitle } from '@/components/rhine-ui/RhineDecodeTitle';
import { RhineAmbientStage } from '@/components/rhine-ui/RhineAmbientStage';
import { playRhineSfx } from '@/lib/audio/rhine-sfx';
import { SettingsVaultModuleHost } from './SettingsVaultModuleHost';
import { VaultSubTabProvider, useVaultSubTab } from './VaultSubTabContext';
import { VAULT_SECTIONS, matchVaultSectionIndex } from './vault-sections';
import { cn } from '@/lib/utils/utils';

interface RhineSettingsVaultShellProps {
  children: React.ReactNode;
}

const KNOWN_HOSTED_IDS = new Set(VAULT_SECTIONS.map((s) => s.id));

function VaultShellInner({ children }: RhineSettingsVaultShellProps) {
  const rawPathname = usePathname() ?? '/settings';
  const routerPathname = rawPathname.length > 1 ? rawPathname.replace(/\/+$/, '') : rawPathname;
  const [pushedPath, setPushedPath] = useState<string | null>(null);
  const pathname = pushedPath ?? routerPathname;

  const router = useRouter();
  const { t, language } = useLanguage();
  const { user, isAuthenticated, userStatus, ensureMe } = useAuth();
  const { getSubTab } = useVaultSubTab();
  const isZh = language === 'zh';

  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sidebarExpanding, setSidebarExpanding] = useState(false);
  const sidebarExpandTimerRef = useRef<number | null>(null);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const toggleDesktopSidebar = useCallback((nextOpen: boolean) => {
    setSidebarOpen(nextOpen);
    setSidebarExpanding(true);
    if (sidebarExpandTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(sidebarExpandTimerRef.current);
    }
    if (typeof window !== 'undefined') {
      sidebarExpandTimerRef.current = window.setTimeout(() => {
        sidebarExpandTimerRef.current = null;
        setSidebarExpanding(false);
      }, 300);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (sidebarExpandTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(sidebarExpandTimerRef.current);
      }
    };
  }, []);

  const prevPathnameRef = useRef<string | null>(null);
  const drawerScrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const rafId = window.requestAnimationFrame(() => setPushedPath(null));
    return () => window.cancelAnimationFrame(rafId);
  }, [routerPathname]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      const next =
        window.location.pathname.length > 1
          ? window.location.pathname.replace(/\/+$/, '')
          : window.location.pathname;
      if (next.startsWith('/settings')) {
        setPushedPath(next);
      }
    };
    const onToggleMobileMenu = () => {
      setMobileDrawerOpen((v) => !v);
    };
    window.addEventListener('popstate', onPopState);
    window.addEventListener('rhine:toggle-settings-menu', onToggleMobileMenu);
    return () => {
      window.removeEventListener('popstate', onPopState);
      window.removeEventListener('rhine:toggle-settings-menu', onToggleMobileMenu);
    };
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    if (userStatus === 'loading' || userStatus === 'error') {
      void ensureMe().catch(() => {});
    }
  }, [ensureMe, isAuthenticated, userStatus]);

  const isAdmin = isAuthenticated && user?.isAdmin === true;

  const sections = useMemo(
    () => VAULT_SECTIONS.filter((item) => !item.requiresAdmin || isAdmin),
    [isAdmin]
  );

  const activeMainIndex = useMemo(
    () => matchVaultSectionIndex(pathname, sections),
    [pathname, sections]
  );
  const activeSection = sections[activeMainIndex] ?? sections[0];
  const isHostedRoute =
    Boolean(activeSection && KNOWN_HOSTED_IDS.has(activeSection.id)) &&
    pathname !== '/settings/server-info';

  const activeSubTabs = useMemo(
    () => activeSection?.subTabs ?? [],
    [activeSection]
  );
  const activeSubId = activeSection ? getSubTab(activeSection.id) : 'default';
  const activeSubIndex = useMemo(() => {
    const idx = activeSubTabs.findIndex((item) => item.id === activeSubId);
    return idx >= 0 ? idx : 0;
  }, [activeSubId, activeSubTabs]);
  const activeSubTab = activeSubTabs[activeSubIndex] ?? activeSubTabs[0];

  const selectMainIndex = useCallback(
    (nextIndex: number) => {
      if (sections.length === 0) return;
      const wrapped = ((nextIndex % sections.length) + sections.length) % sections.length;
      const target = sections[wrapped];
      if (!target) return;
      setMobileDrawerOpen(false);
      if (target.href !== pathname) {
        if (typeof window !== 'undefined' && typeof window.history?.pushState === 'function') {
          window.history.pushState(null, '', target.href);
          setPushedPath(target.href);
        } else {
          router.push(target.href);
        }
      }
    },
    [pathname, router, sections]
  );

  useEffect(() => {
    const prev = prevPathnameRef.current;
    prevPathnameRef.current = pathname;
    if (prev !== null && prev !== pathname) {
      drawerScrollRef.current?.scrollTo({ top: 0 });
    }
  }, [pathname]);

  const activeTitle = activeSection ? t(activeSection.titleKey) || activeSection.zhFallback : '';
  const activeSubLabel = activeSubTab
    ? isZh
      ? activeSubTab.zhLabel
      : activeSubTab.enLabel
    : activeTitle;
  const activeNum = String(activeMainIndex + 1).padStart(2, '0');

  const renderMainMenuList = (isDrawer: boolean) => (
    <div className="flex h-full max-h-full min-h-0 w-full flex-1 flex-col overflow-hidden px-3 py-3 sm:px-3.5">
      {/* Reference Daily Archive Top Tab Row: "控制终端" active tab + underline inset cleanly to corner tangent */}
      <div className="rhine-console-tab-row flex shrink-0 items-end justify-between">
        <button
          type="button"
          data-sfx="none"
          data-testid="vault-terminal-collapse"
          onClick={() => {
            playRhineSfx('panel-close');
            if (isDrawer) {
              setMobileDrawerOpen(false);
            } else {
              toggleDesktopSidebar(false);
            }
          }}
          title={isZh ? '点击向左收回菜单变成“≡”' : 'Collapse sidebar left into ≡'}
          className="group rhine-radius-control inline-flex h-10 items-center gap-2 bg-foreground px-4 text-sm font-bold tracking-[0.04em] text-background transition-[background-color,color,transform,border-radius] duration-[150ms] ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-rhine-orange hover:text-[#111214] active:scale-[0.97]"
        >
          <span className="h-2 w-2 shrink-0 bg-rhine-accent group-hover:bg-[#111214]" aria-hidden="true" />
          <span>{isZh ? '控制终端' : 'CONSOLE'}</span>
          <ChevronLeft className="ml-0.5 h-3.5 w-3.5 opacity-80 transition-transform duration-150 group-hover:-translate-x-0.5" />
        </button>

        {isDrawer ? (
          <div className="flex items-center pb-1.5 pr-0.5">
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={() => setMobileDrawerOpen(false)}
              className="h-7 w-7 rounded-none border border-border/80 text-foreground"
              aria-label={isZh ? '关闭菜单' : 'Close menu'}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        ) : null}
      </div>

      {/* Reference `.index-head`: 左侧目录标题 + 右侧 NODES // XX ACTIVE */}
      <div className="flex h-9 shrink-0 items-center justify-between px-1 text-[11px] font-semibold tracking-[0.06em] text-muted-foreground">
        <strong className="font-semibold text-foreground/85">{isZh ? '系统模块' : 'MODULES'}</strong>
        <span className="rhine-field text-[10.5px]">
          NODES // {String(sections.length).padStart(2, '0')} ACTIVE
        </span>
      </div>

      {/* Reference `#orbitNodes .orbit-node`: stacked paper cards with big index numbers, solid dark active + 4px lime bar + translateX(4px) */}
      <nav
        className="min-h-0 flex-1 space-y-1.5 overflow-y-auto overscroll-contain pr-1.5"
        style={{ scrollbarGutter: 'stable' }}
        aria-label={isZh ? '设置主菜单' : 'Settings Main Menu'}
      >
        {sections.map((section, idx) => {
          const isActive = idx === activeMainIndex;
          const label = t(section.titleKey) || section.zhFallback;
          const num = String(idx + 1).padStart(2, '0');
          return (
            <button
              key={section.id}
              type="button"
              data-testid={`vault-main-menu-${section.id}`}
              onClick={() => selectMainIndex(idx)}
              aria-current={isActive ? 'page' : undefined}
              className={cn(
                'group relative rhine-radius-card flex w-full items-center gap-3 whitespace-nowrap border-b border-t px-3 py-2.5 text-left transition-[background-color,color,transform,box-shadow,border-radius] duration-[220ms] ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.985]',
                isActive
                  ? 'rhine-active-accent-card translate-x-1 border-b-foreground/90 border-t-foreground/90 bg-foreground text-background shadow-[0_6px_14px_-8px_var(--shadow)]'
                  : 'rhine-glass-nav border-b-foreground/20 border-t-white/70 text-foreground hover:translate-x-0.5 dark:border-t-white/10'
              )}
            >
              <span
                className={cn(
                  'rhine-field w-7 shrink-0 text-[20px] font-normal leading-none tracking-[-0.06em] tabular-nums',
                  isActive ? 'text-rhine-accent' : 'text-muted-foreground/85 group-hover:text-foreground'
                )}
              >
                {num}
              </span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-[13.5px] font-bold leading-snug tracking-[0.01em]">
                  {label}
                </div>
                <div
                  className={cn(
                    'mt-0.5 flex items-center gap-1.5 text-[10px] font-medium tracking-[0.08em]',
                    isActive ? 'text-background/70' : 'text-muted-foreground'
                  )}
                >
                  <span
                    className={cn(
                      'inline-block h-1.5 w-1.5 rounded-full border',
                      isActive
                        ? 'border-rhine-accent bg-rhine-accent'
                        : 'border-current bg-transparent'
                    )}
                    aria-hidden="true"
                  />
                  <span className="rhine-field">{section.code}</span>
                </div>
              </div>
              <span
                className={cn(
                  'rhine-field rhine-radius-chip shrink-0 border px-1.5 py-0.5 text-[10px] font-semibold tracking-[0.06em]',
                  isActive
                    ? 'border-background/30 bg-background/12 text-background shadow-[inset_0_-2px_0_hsl(var(--rhine-accent))]'
                    : 'border-foreground/18 bg-background/55 text-muted-foreground group-hover:border-foreground/40 group-hover:text-foreground'
                )}
              >
                {isActive ? 'ACTIVE' : 'OPEN'}
              </span>
            </button>
          );
        })}
      </nav>

      {/* Bottom Terminal Status Strip matching reference `.hud-bl` */}
      <div className="mt-2.5 flex shrink-0 items-center justify-between border-t border-foreground/20 pt-2 text-[10px] font-semibold tracking-[0.1em] text-muted-foreground">
        <span className="rhine-field">RHINE LAB // TERMINAL</span>
        <span className="rhine-field text-foreground/80">VER 4.2</span>
      </div>
    </div>
  );

  return (
    <div
      data-testid="rhine-settings-vault"
      className="rhine-app-grid rhine-contours relative flex -mt-[var(--app-header-height,4rem)] h-[100dvh] max-h-[100dvh] pt-[var(--app-header-height,4rem)] min-h-0 flex-none overflow-hidden bg-background text-foreground"
    >
      {/* Full-viewport seamless background backing + unified Rhine ambient optics */}
      <div
        aria-hidden="true"
        className="rhine-app-grid pointer-events-none fixed inset-0 -z-10 bg-background"
      />
      <RhineAmbientStage label="RHINE-OS // CONTROL CONSOLE" />

      {/* Desktop Left Collapsible Rail: transition width ONLY (keep opacity: 1 ALWAYS so `.rhine-glass-nav`
          module cards never lose their frosted backdrop-filter while the rail slides open!) */}
      <aside
        data-testid="vault-left-sidebar"
        aria-hidden={!sidebarOpen}
        data-rhine-glass-expanding={sidebarExpanding ? 'true' : undefined}
        className={cn(
          'relative z-20 hidden min-h-0 shrink-0 flex-col overflow-hidden text-foreground transition-[width] duration-[280ms] lg:flex lg:h-[calc(100dvh-var(--app-header-height,4rem))] lg:max-h-[calc(100dvh-var(--app-header-height,4rem))]',
          sidebarOpen ? 'w-[276px]' : 'pointer-events-none w-0'
        )}
        style={{ transitionTimingFunction: 'cubic-bezier(0.32, 0.72, 0, 1)' }}
      >
        <div className="flex h-full max-h-full min-h-0 w-[276px] flex-1 flex-col overflow-hidden">
          {renderMainMenuList(false)}
        </div>
      </aside>

      {/* Mobile Slide-Out Main Menu Drawer */}
      <div
        data-testid="vault-mobile-drawer"
        aria-hidden={!mobileDrawerOpen}
        className={cn(
          'fixed inset-0 z-[80] flex lg:hidden transition-[visibility] duration-[260ms]',
          mobileDrawerOpen ? 'visible pointer-events-auto' : 'invisible pointer-events-none'
        )}
      >
        <div
          onClick={() => setMobileDrawerOpen(false)}
          className={cn(
            'fixed inset-0 bg-black/45 backdrop-blur-xs transition-opacity duration-[220ms] ease-[cubic-bezier(0.23,1,0.32,1)]',
            mobileDrawerOpen ? 'opacity-100' : 'opacity-0'
          )}
        />
        <aside
          className={cn(
            'relative z-10 h-full w-fit min-w-[260px] max-w-[86vw] border-r border-foreground/20 border-t-2 border-t-rhine-accent bg-background/96 text-foreground shadow-2xl transition-transform duration-[280ms]',
            mobileDrawerOpen ? 'translate-x-0' : '-translate-x-full'
          )}
          style={{ transitionTimingFunction: 'cubic-bezier(0.32, 0.72, 0, 1)' }}
        >
          {renderMainMenuList(true)}
        </aside>
      </div>

      {/* Right Full-Fill Specimen Detail Card Workspace (independently scrollable body at ALL viewport widths) */}
      <div className="relative z-10 flex h-[calc(100dvh-var(--app-header-height,4rem))] max-h-[calc(100dvh-var(--app-header-height,4rem))] min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-3 py-3 sm:px-5 sm:py-4">
          <div className="rhine-specimen-card rhine-glass-panel rhine-radius-sheet relative flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden border border-foreground/22">
            {/* Signature 4 Corner L-Bracket Registration Ticks from Rhine-Lab-Dashboard */}
            <span aria-hidden="true" className="rhine-corner-tick tl" />
            <span aria-hidden="true" className="rhine-corner-tick tr" />
            <span aria-hidden="true" className="rhine-corner-tick bl" />
            <span aria-hidden="true" className="rhine-corner-tick br" />

            {/* Giant Translucent Watermark Index (`01`, `02`, ...) overlaid ABOVE inner content cards */}
            <span
              aria-hidden="true"
              data-testid="vault-specimen-watermark"
              className="rhine-field pointer-events-none absolute right-6 top-6 z-30 select-none text-[84px] font-extrabold leading-none text-foreground opacity-[0.065] dark:opacity-[0.085] sm:right-8 sm:top-5 sm:text-[104px]"
            >
              {activeNum}
            </span>

            {/* Reference `.specimen-head`: SECTOR // 01 STATUS // ACTIVE + Black Title Banner with Lime Left Bar */}
            <div className="relative z-10 flex flex-wrap items-start justify-between gap-3 border-b border-foreground/18 px-5 pb-4 pt-5 sm:px-7 sm:pt-6">
              <div className="flex min-w-0 items-start gap-3">
                {/* Collapsed "≡" trigger when left sidebar is collapsed */}
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  data-sfx="none"
                  data-testid="vault-menu-toggle"
                  onClick={() => {
                    if (typeof window !== 'undefined' && window.innerWidth < 1024) {
                      setMobileDrawerOpen((v) => {
                        playRhineSfx(v ? 'panel-close' : 'panel-open');
                        return !v;
                      });
                    } else {
                      playRhineSfx(sidebarOpen ? 'panel-close' : 'panel-open');
                      toggleDesktopSidebar(!sidebarOpen);
                    }
                  }}
                  aria-label={isZh ? '展开控制终端菜单' : 'Expand control console menu'}
                  title={isZh ? '展开控制终端菜单' : 'Expand Console Menu'}
                  className={cn(
                    'mt-1 h-9 w-9 shrink-0 rounded-none border-foreground/30 bg-background/85 text-foreground hover:border-foreground hover:bg-foreground hover:text-background',
                    sidebarOpen ? 'hidden' : 'hidden lg:inline-flex'
                  )}
                >
                  <Menu className="h-4 w-4" />
                </Button>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-semibold tracking-[0.14em] text-muted-foreground">
                    <span className="rhine-field text-foreground/80">
                      SECTOR // {activeNum}
                    </span>
                    <span className="rhine-field">
                      STATUS // ACTIVE
                    </span>
                    {activeSubTab ? (
                      <span className="hidden text-muted-foreground sm:inline">
                        · {activeSubLabel}
                      </span>
                    ) : null}
                  </div>

                  {/* Signature Solid Black Title Bar with Straight Aligned Left Accent Stripe */}
                  <div className="rhine-accent-title-banner rhine-radius-chip mt-2 inline-flex max-w-full items-center bg-foreground py-1.5 pr-3.5 text-background shadow-xs">
                    <h1 className="truncate text-lg font-extrabold leading-tight tracking-[0.04em] sm:text-xl">
                      <RhineDecodeTitle text={activeTitle} duration={280} />
                    </h1>
                  </div>
                </div>
              </div>

              {/* Reference Top-Right Action Controls */}
              <div className="flex shrink-0 items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    if (typeof window !== 'undefined') {
                      window.dispatchEvent(new CustomEvent('rhine:replay-vault-boot'));
                    }
                  }}
                  className="rhine-radius-control h-8 gap-1.5 border-foreground/25 bg-muted/70 px-3 text-xs font-semibold text-foreground hover:border-foreground hover:bg-foreground hover:text-background"
                  title={isZh ? '重播控制终端启动序列' : 'Replay Console Boot Sequence'}
                >
                  <span>{isZh ? '重播启动' : 'REBOOT'}</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>

            {/* Full-Fill Concrete Settings Module Interior (scrolls independently at all viewport widths) */}
            <div
              ref={drawerScrollRef}
              className="settings-page-content rhine-terminal-body relative z-10 min-h-0 min-w-0 flex-1 overflow-x-clip overflow-y-auto overscroll-contain px-5 py-5 sm:px-7"
            >
              {isHostedRoute && activeSection ? (
                <SettingsVaultModuleHost activeId={activeSection.id} />
              ) : (
                children
              )}
            </div>

            {/* Reference Specimen Card Footer (`终端配置链路就绪` + `POWERED BY RHINE LAB ▬`) */}
            <div className="relative z-10 mt-auto flex flex-wrap items-center justify-between gap-2 border-t border-foreground/16 bg-card/20 dark:bg-card/18 px-5 py-2.5 text-[11px] font-medium tracking-[0.08em] text-muted-foreground sm:px-7">
              <span className="inline-flex items-center gap-2">
                <span className="h-1.5 w-1.5 bg-rhine-accent" aria-hidden="true" />
                <span>{isZh ? `当前分区 ${activeSection?.code ?? ''} · 实时配置已同步` : `SECTOR ${activeSection?.code ?? ''} · LIVE SYNC`}</span>
              </span>
              <span className="rhine-field inline-flex items-center gap-2 text-[10px] text-foreground/75">
                <span>POWERED BY RHINE LAB</span>
                <span className="inline-block h-1 w-4 bg-foreground" aria-hidden="true" />
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function RhineSettingsVaultShell({ children }: RhineSettingsVaultShellProps) {
  return (
    <VaultSubTabProvider>
      <VaultShellInner>{children}</VaultShellInner>
    </VaultSubTabProvider>
  );
}

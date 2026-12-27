'use client';

import { useState, useEffect, useRef, useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { SearchBar, type SearchBarHandle } from '@/components/search/SearchBar';
import { RecommendationService } from '@/lib/services/recommendation-service';
import { ThemeToggle, ThemeButton } from '@/components/theme/theme-toggle';
import { LanguageButton } from '@/components/language/LanguageButton';
import { HomeViewMenu } from '@/components/layout/HomeViewMenu';
import { UserMenu } from '@/components/user/UserMenu';
import { AppSidebarNav } from '@/components/layout/AppSidebarNav';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { Menu, Home, Shuffle, Settings, ArrowLeft, LogIn, Filter, Search, Globe, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useAppBack } from '@/hooks/use-app-back';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { useServerInfo } from '@/contexts/ServerInfoContext';
import { Logo } from '@/components/brand/Logo';
import { dispatchRhineVaultBootNavigation } from '@/components/navigation/RhineRouteTransition';
import { appEvents, AppEvents } from '@/lib/utils/events';
import { buildReaderPath } from '@/lib/utils/reader';
import { type SourcePluginSummary } from '@/lib/services/source-plugin-service';
import {
  getCachedSidebarSourcePlugins,
  loadSidebarSourcePlugins,
  prefetchSidebarNavData,
} from '@/lib/utils/sidebar-nav-cache';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

export function Header() {
  const { t } = useLanguage();
  const headerRef = useRef<HTMLElement | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false);
  const mobileSearchRef = useRef<SearchBarHandle>(null);
  const suppressSearchBlurRef = useRef(false);
  const [randomLoading, setRandomLoading] = useState(false);
  const [mounted, setMounted] = useState(false);
  const pathname = usePathname();
  const router = useRouter();
  const appBack = useAppBack();
  const { token } = useAuth();
  const { serverName } = useServerInfo();
  const isSettingsPage = pathname?.startsWith('/settings');
  const isLibraryPage = pathname?.startsWith('/library');
  const isSourcePage = pathname?.startsWith('/source');
  const isArchiveDetailPage = pathname?.startsWith('/archive');
  // Suppress duplicate top-navbar Back button on pages that render their own [← INDEX] return bar
  const showBackButton =
    pathname !== '/' &&
    !isSettingsPage &&
    !isLibraryPage &&
    !isSourcePage &&
    !isArchiveDetailPage;

  const [sourcePlugins, setSourcePlugins] = useState<SourcePluginSummary[]>(
    () => getCachedSidebarSourcePlugins() ?? []
  );
  const [sourcePluginsLoading, setSourcePluginsLoading] = useState(
    () => getCachedSidebarSourcePlugins() === null
  );

  useEffect(() => {
    let cancelled = false;
    loadSidebarSourcePlugins()
      .then((data) => {
        if (cancelled) return;
        setSourcePlugins(data);
      })
      .catch(() => {
        if (!cancelled) setSourcePlugins([]);
      })
      .finally(() => {
        if (!cancelled) setSourcePluginsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Pre-warm mobile drawer categories & smart filters while on Home so opening the drawer never flashes skeletons
  useEffect(() => {
    if (pathname === '/') {
      prefetchSidebarNavData();
    }
  }, [pathname]);

  const enabledSourcePlugins = useMemo(
    () => sourcePlugins.filter((p) => p.enabled),
    [sourcePlugins]
  );

  useEffect(() => {
    setMounted(true);
  }, []);

  // Expose the header height as a CSS variable so pages can size their scroll containers
  // without hard-coding a pixel/rem value. This prevents the "white strip" body scroll.
  useEffect(() => {
    if (!mounted) return;
    if (typeof window === 'undefined') return;
    if (!headerRef.current) return;

    const el = headerRef.current;
    const root = document.documentElement;

    const update = () => {
      // offsetHeight is stable for sticky elements and includes padding/borders.
      root.style.setProperty('--app-header-height', `${el.offsetHeight}px`);
    };

    update();

    const ro = new ResizeObserver(() => update());
    ro.observe(el);
    window.addEventListener('resize', update);

    return () => {
      ro.disconnect();
      window.removeEventListener('resize', update);
    };
  }, [mounted]);

  // Close the mobile search mode on navigation.
  useEffect(() => {
    setMobileSearchOpen(false);
  }, [pathname]);

  const handleBack = () => {
    if (!mounted) return;
    appBack('/');
  };

  const handleRandomRead = async () => {
    if (!mounted) return;
    try {
      setRandomLoading(true);
      const recommendations = await RecommendationService.getDiscover({ count: 8 });
      const archiveTarget = recommendations.find((item) => 'arcid' in item);
      if (archiveTarget && 'arcid' in archiveTarget) {
        await RecommendationService.recordInteraction({
          scene: 'discover',
          item_type: 'archive',
          item_id: archiveTarget.arcid,
          interaction_type: 'open_reader',
        });
        router.push(buildReaderPath(archiveTarget.arcid, archiveTarget.progress));
        return;
      }
      const tankTarget = recommendations.find((item) => 'tankoubon_id' in item && item.children?.[0]);
      if (tankTarget && 'tankoubon_id' in tankTarget) {
        const firstArchiveId = tankTarget.children?.[0];
        if (firstArchiveId) {
          await RecommendationService.recordInteraction({
            scene: 'discover',
            item_type: 'tankoubon',
            item_id: tankTarget.tankoubon_id,
            interaction_type: 'open_reader',
          });
          router.push(buildReaderPath(firstArchiveId));
        }
      }
    } catch (error) {
      console.error('Failed to get random archive:', error);
    } finally {
      setRandomLoading(false);
    }
  };


  const navigation = [
    { name: t('navigation.random'), href: '#', icon: Shuffle, action: handleRandomRead },
  ];

  const isSourceActive = pathname === '/source';

  return (
    <header
      ref={headerRef}
      data-rhine-header="true"
      className="sticky top-0 z-50 text-foreground"
    >
      <div className="rhine-header-inner rhine-glass-overlay rhine-glass-bar relative border-b border-border">
      {/* Rhine top registration hairline */}
      <div className="relative h-[2px] w-full overflow-hidden bg-border/60">
        <span className="absolute left-0 top-0 h-full w-24 bg-rhine-accent" />
        <span aria-hidden="true" className="rhine-header-telemetry-pulse absolute inset-y-0 left-0 w-36" />
      </div>
      {/* Slightly shorter top bar on mobile to match typical 48-56px app headers. */}
      <div className="mx-auto px-2 py-1.5 sm:px-4 sm:py-2.5 overflow-x-clip transition-[padding] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]">
        <div className="relative flex min-h-[34px] items-center justify-between gap-1 sm:min-h-[38px] sm:gap-2 transition-[min-height,gap] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]">
          {/* Logo和标题（移动端点击搜索时以 Endfield 机械位移动画向左推开，关闭时反向回归） */}
          <div
            className={`
              rhine-mobile-search-left flex shrink-0 items-center gap-1.5 sm:gap-3
              ${mobileSearchOpen ? 'rhine-mobile-search-left-out md:transform-none md:opacity-100 md:pointer-events-auto' : 'rhine-mobile-search-left-in'}
            `}
          >
            {(isSettingsPage || pathname === '/') && (
              <Button
                variant="ghost"
                size="icon"
                data-testid="header-mobile-menu-toggle"
                className="h-7 w-7 shrink-0 rounded-xs text-foreground sm:h-9 sm:w-9 lg:hidden"
                aria-label={isSettingsPage ? '打开设置菜单' : '打开导航菜单'}
                onClick={() => {
                  if (isSettingsPage && typeof window !== 'undefined') {
                    window.dispatchEvent(new CustomEvent('rhine:toggle-settings-menu'));
                  } else {
                    setMobileMenuOpen(true);
                  }
                }}
              >
                <Menu className="h-4 w-4 sm:h-5 sm:w-5" />
              </Button>
            )}

            {showBackButton && (
              <Button
                variant="ghost"
                size="icon"
                onClick={handleBack}
                className="h-7 w-7 shrink-0 rounded-xs sm:h-9 sm:w-9"
                aria-label={t('common.back')}
                title={t('common.back')}
              >
                <ArrowLeft className="h-4 w-4" />
              </Button>
            )}

            <button
              onClick={() => {
                appEvents.emit(AppEvents.SEARCH_RESET);
                if (isSettingsPage && dispatchRhineVaultBootNavigation('/', 'to-home')) {
                  return;
                }
                router.push('/');
              }}
              className="flex items-center gap-0 text-left transition-opacity hover:opacity-85"
              title={t('navigation.home')}
              aria-label={t('navigation.home')}
            >
              <Logo width={28} height={28} className="shrink-0 transition-[width,height] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] sm:h-8 sm:w-8" />
              <div className="rhine-pill-label-collapse">
                <div className="rhine-pill-label-inner">
                  <div className="flex flex-col pl-2.5">
                    <span className="text-sm font-bold tracking-[0.06em] uppercase leading-tight lg:text-base">
                      {serverName}
                    </span>
                    <span className="rhine-mono-tag mt-0.5 text-[9px] leading-none text-muted-foreground">
                      RHINE · ANALYSIS OS
                    </span>
                  </div>
                </div>
              </div>
            </button>
          </div>

          {/* 移动端：Endfield 机械位移动画（无额外黑色矩形底框，搜索条与按钮直接贴合透明磨砂顶栏） */}
          <div
            data-testid="mobile-search-bar"
            data-open={mobileSearchOpen ? 'true' : 'false'}
            className={`
              rhine-mobile-search-track md:hidden
              absolute inset-0 z-10 bg-transparent
              flex items-center gap-1.5 min-w-0
              ${mobileSearchOpen ? 'rhine-mobile-search-track-open' : 'rhine-mobile-search-track-closed'}
            `}
            onPointerDownCapture={() => {
              // Preserve open state when tapping buttons inside the search bar (iOS Safari sets relatedTarget=null on blur)
              suppressSearchBlurRef.current = true;
              window.setTimeout(() => {
                suppressSearchBlurRef.current = false;
              }, 160);
            }}
            onBlurCapture={(e) => {
              if (!mobileSearchOpen || suppressSearchBlurRef.current) return;
              const next = e.relatedTarget as Node | null;
              if (next && e.currentTarget.contains(next)) return;
              setMobileSearchOpen(false);
            }}
          >
            <div className="flex-1 min-w-0">
              <SearchBar
                ref={mobileSearchRef}
                autoFocus={mobileSearchOpen}
                compact={true}
                submitButtonClassName="rhine-search-btn-plate border border-border/80"
                onSubmitted={() => setMobileSearchOpen(false)}
              />
            </div>
            {pathname === '/' && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                data-testid="mobile-search-filter-btn"
                className="rhine-search-slide-in-1 h-8 w-8 sm:h-9 sm:w-9 shrink-0 rounded-xs border border-border/80 bg-card/85 text-foreground hover:bg-accent"
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.stopPropagation();
                  const r = e.currentTarget.getBoundingClientRect();
                  const anchorRect = { left: r.left, top: r.top, width: r.width, height: r.height };
                  setMobileSearchOpen(false);
                  appEvents.emit(AppEvents.FILTER_OPEN, { anchorRect });
                }}
                aria-label={t('common.filter')}
                title={t('common.filter')}
              >
                <Filter className="h-4 w-4" />
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="rhine-search-slide-in-2 h-8 w-8 sm:h-9 sm:w-9 shrink-0 rounded-xs border border-border/80 bg-muted/45 text-foreground hover:bg-accent"
              onMouseDown={(e) => e.preventDefault()}
              onClick={(e) => {
                e.stopPropagation();
                setMobileSearchOpen(false);
              }}
              aria-label={t('common.cancel')}
              title={t('common.cancel')}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>

          {/* 搜索栏 - 桌面端显示（设置界面隐藏以保持控制台顶栏整洁） */}
          {!isSettingsPage ? (
            <div className="hidden md:flex flex-1 max-w-xl mx-8 items-center gap-2">
              <div className="min-w-0 flex-1">
                <SearchBar />
              </div>
              {pathname === '/' && (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  data-testid="desktop-search-filter-btn"
                  className="h-10 w-10 shrink-0"
                  onClick={(e) => {
                    const r = e.currentTarget.getBoundingClientRect();
                    appEvents.emit(AppEvents.FILTER_OPEN, {
                      anchorRect: { left: r.left, top: r.top, width: r.width, height: r.height },
                    });
                  }}
                  aria-label={t('common.filter')}
                  title={t('common.filter')}
                >
                  <Filter className="h-5 w-5" />
                </Button>
              )}
            </div>
          ) : (
            <div className="hidden md:block flex-1" />
          )}

          {/* 导航菜单 - 桌面端显示 */}
          <nav className="hidden md:flex items-center gap-1">
            <div className="flex items-center gap-1">
              {navigation.map((item) => {
                const Icon = item.icon;
                return (
                  <Button
                    key={item.name}
                    variant="ghost"
                    size="sm"
                    onClick={item.action}
                    disabled={randomLoading}
                    title={item.name}
                    aria-label={item.name}
                    className={`flex h-9 items-center gap-0 rhine-radius-control border border-transparent px-2.5 text-xs font-semibold tracking-[0.06em] uppercase transition-[padding,color,background-color,border-color] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                      randomLoading
                        ? 'text-muted-foreground'
                        : 'text-muted-foreground hover:border-border hover:bg-accent/80 hover:text-foreground'
                    }`}
                  >
                    <Icon className={`h-4 w-4 shrink-0 ${randomLoading ? 'animate-spin' : ''}`} />
                    <span className="rhine-pill-label-collapse-xl">
                      <span className="rhine-pill-label-inner">
                        <span className="inline-block pl-1.5">{item.name}</span>
                      </span>
                    </span>
                  </Button>
                );
              })}

              {/* Online Source dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="sm"
                    title={t('navigation.source')}
                    aria-label={t('navigation.source')}
                    className={`flex h-9 items-center gap-0 rhine-radius-control border px-2.5 text-xs font-semibold tracking-[0.06em] uppercase transition-[padding,color,background-color,border-color] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)] ${
                      isSourceActive
                        ? 'border-b-2 border-primary border-b-rhine-accent bg-primary text-primary-foreground'
                        : 'border-transparent text-muted-foreground hover:border-border hover:bg-accent/80 hover:text-foreground'
                    }`}
                  >
                    <Globe className="h-4 w-4 shrink-0" />
                    <span className="rhine-pill-label-collapse-xl">
                      <span className="rhine-pill-label-inner">
                        <span className="inline-block pl-1.5">{t('navigation.source')}</span>
                      </span>
                    </span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="start" className="min-w-[180px]">
                  <DropdownMenuItem asChild>
                    <Link
                      href="/source"
                      className="flex items-center gap-2 cursor-pointer"
                    >
                      <Search className="h-4 w-4" />
                      <span>{t('source.browse')}</span>
                    </Link>
                  </DropdownMenuItem>
                  {(enabledSourcePlugins.length > 0 || sourcePluginsLoading) && (
                    <DropdownMenuSeparator />
                  )}
                  {sourcePluginsLoading ? (
                    <DropdownMenuItem disabled>
                      <span className="text-muted-foreground">{t('common.loading')}</span>
                    </DropdownMenuItem>
                  ) : enabledSourcePlugins.length === 0 ? (
                    <DropdownMenuItem disabled>
                      <span className="text-muted-foreground">{t('source.empty')}</span>
                    </DropdownMenuItem>
                  ) : (
                    enabledSourcePlugins.map((plugin) => {
                      const pluginHref = `/source?plugin=${encodeURIComponent(plugin.namespace)}`;
                      return (
                        <DropdownMenuItem key={plugin.namespace} asChild>
                          <Link
                            href={pluginHref}
                            className="flex items-center gap-2 cursor-pointer"
                          >
                            <Globe className="h-4 w-4" />
                            <span className="truncate">{plugin.name}</span>
                          </Link>
                        </DropdownMenuItem>
                      );
                    })
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <UserMenu
              middleActions={
                <>
                  {pathname === '/' && <HomeViewMenu />}
                  <ThemeToggle />
                </>
              }
            />
          </nav>

          {/* 移动端右侧按钮组（头像位于最右侧，点击头像左移 3 格并从右侧滑入 语言/设置/退出） */}
          <div
            className={`
              rhine-mobile-search-right md:hidden flex min-w-0 items-center gap-0.5 sm:gap-1
              ${mobileSearchOpen ? 'rhine-mobile-search-right-out' : 'rhine-mobile-search-right-in'}
            `}
          >
            {!isSettingsPage && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="h-7 w-7 shrink-0 rounded-xs text-foreground sm:h-9 sm:w-9"
                onClick={() => {
                  // Focus must happen in the same user gesture on some mobile browsers.
                  mobileSearchRef.current?.focus();
                  setMobileSearchOpen(true);
                }}
                aria-label={t('common.search')}
                title={t('common.search')}
              >
                <Search className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </Button>
            )}
            <Button
              type="button"
              variant="ghost"
              size="icon"
              disabled={randomLoading}
              onClick={handleRandomRead}
              className="h-7 w-7 shrink-0 rounded-xs text-muted-foreground hover:bg-accent hover:text-foreground sm:h-9 sm:w-9"
              aria-label={t('navigation.random')}
              title={t('navigation.random')}
            >
              <Shuffle className={`h-3.5 w-3.5 sm:h-4 sm:w-4 ${randomLoading ? 'animate-spin' : ''}`} />
            </Button>
            <UserMenu
              middleActions={
                <>
                  {pathname === '/' && <HomeViewMenu />}
                  <ThemeButton />
                </>
              }
            />
          </div>
        </div>
      </div>

      {/* 移动端：侧边栏菜单（宽度随最长一行自动适配） */}
      {(isSettingsPage || pathname === '/') && (
        <Sheet open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
          <SheetContent
            side="left"
            className="!w-fit min-w-[180px] max-w-[85vw] p-0 flex flex-col text-foreground"
          >
            <div className="px-4 pt-4 pr-10">
              <SheetTitle className="flex items-center gap-2 whitespace-nowrap text-foreground">
                {isSettingsPage ? (
                  <>
                    <Settings className="w-5 h-5" />
                    {t('settings.title')}
                  </>
                ) : (
                  <>
                    <Home className="w-5 h-5" />
                    {t('navigation.home')}
                  </>
                )}
              </SheetTitle>
            </div>
            <AppSidebarNav
              mode={isSettingsPage ? 'settings' : 'home'}
              fetchCategories={!isSettingsPage}
              onNavigate={() => setMobileMenuOpen(false)}
              className="flex-1"
            />

            {!token && (
              <div className="px-4 pb-4">
                <Button
                  variant="ghost"
                  onClick={() => {
                    router.push('/login');
                    setMobileMenuOpen(false);
                  }}
                  className="flex items-center gap-2 px-3 py-2 rounded-md text-sm font-medium transition-colors justify-start text-muted-foreground hover:text-foreground hover:bg-muted w-full"
                >
                  <LogIn className="h-4 w-4" />
                  <span>{t('auth.login')}</span>
                </Button>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-border px-4 pb-4">
              <ThemeButton />
              {pathname === '/' && <HomeViewMenu />}
              <LanguageButton />
            </div>
          </SheetContent>
        </Sheet>
      )}
      </div>

      {/* Endfield mechanical slanted-strip header collapse / expand shutter blades */}
      <div aria-hidden="true" className="rhine-header-blades pointer-events-none absolute inset-0 overflow-visible">
        <span className="rhine-header-blade rhine-header-blade-left" />
        <span className="rhine-header-blade rhine-header-blade-right" />
        <span className="rhine-header-blade-core" />
      </div>
    </header>
  );
}

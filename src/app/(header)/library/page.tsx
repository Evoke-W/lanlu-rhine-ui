'use client';

import { Suspense, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { AlertTriangle, BookOpen, Heart, RefreshCw, Search, History } from 'lucide-react';

import { LibrarySidebarNav } from '@/components/library/LibrarySidebarNav';
import { PageSidebarLayout } from '@/components/layout/PageSidebarLayout';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { MediaMasonryGrid } from '@/components/media/MediaMasonryGrid';

import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { playRhineSfx } from '@/lib/audio/rhine-sfx';
import { cn } from '@/lib/utils/utils';
import { logger } from '@/lib/utils/logger';
import { groupArchivesByTime } from '@/lib/utils/time-group';
import { ArchiveService } from '@/lib/services/archive-service';
import {
  completeRouteCoverFlight,
  getPendingRouteCoverFlightMeta,
  hasPendingRouteCoverFlight,
} from '@/lib/utils/cover-flight';
import {
  clearArchiveDetailParentStack,
  clearReaderOriginHomeCover,
  readLibrarySnapshot,
  saveLibrarySnapshot,
  updateLibraryScrollTop,
  type LibraryStateSnapshot,
} from '@/lib/utils/home-state-cache';
import { updateNavigationHistory } from '@/lib/utils/navigation';
import type { Archive } from '@/types/archive';
import type { Tankoubon } from '@/types/tankoubon';

type ActiveTab = 'favorites' | 'history';
type FavoriteItem = Archive | Tankoubon;

function getItemTitle(item: FavoriteItem): string {
  return 'arcid' in item ? item.title : item.title;
}

function LibraryPageContent() {
  const { t, language } = useLanguage();
  const { token } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const tabFromUrl = (searchParams?.get('tab') ?? '').toLowerCase();
  const initialTab: ActiveTab = tabFromUrl === 'history' ? 'history' : 'favorites';

  const [isReturnFlightOnMount] = useState<boolean>(() =>
    typeof window !== 'undefined' ? hasPendingRouteCoverFlight('library') : false
  );
  const [initialSnapshot] = useState<LibraryStateSnapshot | null>(() =>
    typeof window !== 'undefined' ? readLibrarySnapshot(language) : null
  );
  const restoredForReturn = Boolean(isReturnFlightOnMount && initialSnapshot);

  const [activeTab, setActiveTab] = useState<ActiveTab>(
    tabFromUrl === 'history' || tabFromUrl === 'favorites'
      ? initialTab
      : initialSnapshot?.activeTab ?? initialTab
  );
  const [favoritesLoading, setFavoritesLoading] = useState(
    () => !(initialSnapshot && initialSnapshot.favoritesLoaded)
  );
  const [favoriteItems, setFavoriteItems] = useState<FavoriteItem[]>(
    () => initialSnapshot?.favoriteItems ?? []
  );
  const [favoritesLoaded, setFavoritesLoaded] = useState<boolean>(
    () => Boolean(initialSnapshot?.favoritesLoaded)
  );
  const [favoritesError, setFavoritesError] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyArchives, setHistoryArchives] = useState<Archive[]>(
    () => initialSnapshot?.historyArchives ?? []
  );
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyLoadedLanguage, setHistoryLoadedLanguage] = useState<string | null>(
    () => initialSnapshot?.historyLoadedLanguage ?? null
  );
  const [query, setQuery] = useState(() => initialSnapshot?.query ?? '');
  const [refreshing, setRefreshing] = useState(false);
  const [tabTransition, setTabTransition] = useState<{ dir: 1 | -1; seq: number } | null>(null);

  const mainScrollRef = useRef<HTMLElement | null>(null);
  const favoritesLoadedRef = useRef<boolean>(Boolean(initialSnapshot?.favoritesLoaded));
  const historyFetchingRef = useRef<boolean>(false);
  const prevExternalTabParamRef = useRef<string>(tabFromUrl);
  const scrollTopByTabRef = useRef<Record<ActiveTab, number>>({
    favorites: initialSnapshot?.scrollTopByTab.favorites ?? 0,
    history: initialSnapshot?.scrollTopByTab.history ?? 0,
  });
  const latestSnapshotRef = useRef<Omit<LibraryStateSnapshot, 'savedAt'> | null>(null);
  const skipInitialFavoritesFetchRef = useRef<boolean>(
    Boolean(restoredForReturn && initialSnapshot?.favoritesLoaded)
  );
  const skipInitialHistoryFetchRef = useRef<boolean>(
    Boolean(restoredForReturn && initialSnapshot?.historyLoadedLanguage === language)
  );

  const loadFavorites = useCallback(
    async (silent = false) => {
      if (!token) {
        setFavoriteItems([]);
        setFavoritesError(null);
        setFavoritesLoading(false);
        return;
      }
      try {
        if (!silent) setFavoritesLoading(true);
        setFavoritesError(null);

        const response = await ArchiveService.search({
          favoriteonly: true,
          groupby_tanks: true,
          sortby: 'created_at',
          order: 'desc',
          page: 1,
          pageSize: 1000,
          lang: language,
        });

        setFavoriteItems((response.data as FavoriteItem[]) ?? []);
        favoritesLoadedRef.current = true;
        setFavoritesLoaded(true);
      } catch (err) {
        logger.apiError('加载收藏列表失败:', err);
        setFavoritesError(t('favorites.loadError'));
      } finally {
        if (!silent) setFavoritesLoading(false);
      }
    },
    [language, t, token]
  );

  const loadReadingHistory = useCallback(
    async (silent = false) => {
      if (!token) {
        setHistoryArchives([]);
        setHistoryError(null);
        setHistoryLoadedLanguage(null);
        setHistoryLoading(false);
        return;
      }
      if (historyFetchingRef.current) return;
      historyFetchingRef.current = true;
      try {
        if (!silent) setHistoryLoading(true);
        setHistoryError(null);

        const response = await ArchiveService.search({
          sortby: 'lastread',
          order: 'desc',
          page: 1,
          pageSize: 1000,
          lang: language,
        });

        const archiveData = response.data as Archive[];
        setHistoryArchives(archiveData);
        setHistoryLoadedLanguage(language);
      } catch (err) {
        logger.apiError('readingHistory.loadError', err);
        setHistoryError(t('readingHistory.loadError'));
      } finally {
        historyFetchingRef.current = false;
        if (!silent) setHistoryLoading(false);
      }
    },
    [language, t, token]
  );

  useEffect(() => {
    if (skipInitialFavoritesFetchRef.current) {
      skipInitialFavoritesFetchRef.current = false;
      return;
    }
    loadFavorites(favoritesLoadedRef.current);
  }, [loadFavorites]);

  // Pre-warm reading history silently so switching tabs is instantaneous with zero skeleton flicker
  useEffect(() => {
    if (!token) return;
    if (skipInitialHistoryFetchRef.current) {
      skipInitialHistoryFetchRef.current = false;
      return;
    }
    if (historyLoadedLanguage !== language) {
      loadReadingHistory(activeTab !== 'history');
    }
  }, [activeTab, historyLoadedLanguage, language, loadReadingHistory, token]);

  // Follow external navigation changes (e.g. clicking a deep link /library?tab=history from the header)
  useEffect(() => {
    if (prevExternalTabParamRef.current === tabFromUrl) return;
    prevExternalTabParamRef.current = tabFromUrl;
    if (tabFromUrl === 'history' || tabFromUrl === 'favorites') {
      setActiveTab((prev) => {
        if (prev === tabFromUrl) return prev;
        setTabTransition((tPrev) => ({
          dir: tabFromUrl === 'history' ? 1 : -1,
          seq: (tPrev?.seq ?? 0) + 1,
        }));
        return tabFromUrl;
      });
    }
  }, [tabFromUrl]);

  // Sync URL query param silently via history.replaceState so switching tabs NEVER triggers Next.js route navigation or the top loading bar
  useEffect(() => {
    const expectedPath = `/library?tab=${activeTab}`;
    if (typeof window !== 'undefined') {
      const currentUrl = `${window.location.pathname}${window.location.search}`;
      if (currentUrl !== expectedPath) {
        window.history.replaceState(window.history.state, '', expectedPath);
      }
    }
    updateNavigationHistory(expectedPath);
  }, [activeTab]);

  // Continuously persist Library snapshot so returning from Reader / Archive Detail restores instantaneously with 0.0px layout shift
  useEffect(() => {
    const nextSnap: Omit<LibraryStateSnapshot, 'savedAt'> = {
      urlPath: `/library?tab=${activeTab}`,
      activeTab,
      query,
      language,
      favoriteItems,
      favoritesLoaded,
      historyArchives,
      historyLoadedLanguage,
      scrollTopByTab: { ...scrollTopByTabRef.current },
    };
    latestSnapshotRef.current = nextSnap;
    if (favoritesLoaded || historyLoadedLanguage !== null) {
      saveLibrarySnapshot(nextSnap);
    }
  }, [activeTab, favoriteItems, favoritesLoaded, historyArchives, historyLoadedLanguage, language, query]);

  useEffect(() => {
    return () => {
      const snap = latestSnapshotRef.current;
      if (snap && (snap.favoritesLoaded || snap.historyLoadedLanguage !== null)) {
        saveLibrarySnapshot({
          ...snap,
          scrollTopByTab: { ...scrollTopByTabRef.current },
        });
      }
    };
  }, []);

  const handleMainScroll = useCallback(
    (scrollTop: number) => {
      scrollTopByTabRef.current[activeTab] = scrollTop;
      updateLibraryScrollTop(activeTab, scrollTop);
    },
    [activeTab]
  );

  const handleTabChange = useCallback(
    (value: string) => {
      const nextTab: ActiveTab = value === 'history' ? 'history' : 'favorites';
      if (nextTab === activeTab) return;
      playRhineSfx('click', { volume: 0.34 });
      if (mainScrollRef.current) {
        scrollTopByTabRef.current[activeTab] = mainScrollRef.current.scrollTop;
        updateLibraryScrollTop(activeTab, mainScrollRef.current.scrollTop);
      }
      setTabTransition((prev) => ({
        dir: nextTab === 'history' ? 1 : -1,
        seq: (prev?.seq ?? 0) + 1,
      }));
      setActiveTab(nextTab);
      if (typeof window !== 'undefined') {
        window.requestAnimationFrame(() => {
          if (mainScrollRef.current) {
            mainScrollRef.current.scrollTop = scrollTopByTabRef.current[nextTab] ?? 0;
          }
        });
      }
    },
    [activeTab]
  );

  // Restore scroll position BEFORE landing reverse cover flight so card coordinates match HomePageClient 100%
  useLayoutEffect(() => {
    if (typeof window === 'undefined') return;
    const targetScroll = initialSnapshot?.scrollTopByTab[activeTab] ?? 0;
    const applyScroll = (): boolean => {
      const el = mainScrollRef.current;
      if (!el || targetScroll <= 0) return true;
      el.scrollTop = targetScroll;
      scrollTopByTabRef.current[activeTab] = el.scrollTop;
      return Math.abs(el.scrollTop - targetScroll) <= 2;
    };

    applyScroll();

    const pendingMeta = hasPendingRouteCoverFlight('library') ? getPendingRouteCoverFlightMeta() : null;
    if (!pendingMeta) {
      clearReaderOriginHomeCover();
      clearArchiveDetailParentStack();
      return;
    }

    const targetId = pendingMeta.id;
    let flightLaunched = false;

    const findTargetCover = (): HTMLElement | null => {
      if (!targetId) return null;
      const escaped =
        typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
          ? CSS.escape(targetId)
          : targetId.replace(/"/g, '\\"');
      const matches = Array.from(
        document.querySelectorAll<HTMLElement>(`[data-rhine-card-cover="${escaped}"]`)
      );
      if (matches.length === 0) return null;
      const vh = window.innerHeight;
      const vw = window.innerWidth;
      return (
        matches.find((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 8 && r.height > 8 && r.bottom > 0 && r.top < vh && r.right > 0 && r.left < vw;
        }) ??
        matches.find((el) => {
          const r = el.getBoundingClientRect();
          return r.width > 8 && r.height > 8;
        }) ??
        matches[0]
      );
    };

    const landFlight = () => {
      if (flightLaunched || !hasPendingRouteCoverFlight('library')) return;
      flightLaunched = true;
      completeRouteCoverFlight({
        target: 'library',
        id: targetId,
        resolveToRect: () => {
          const best = findTargetCover();
          if (!best) return null;
          let rect = best.getBoundingClientRect();
          const vh = window.innerHeight;
          if (rect.bottom <= 24 || rect.top >= vh - 24) {
            best.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' as ScrollBehavior });
            if (mainScrollRef.current) {
              scrollTopByTabRef.current[activeTab] = mainScrollRef.current.scrollTop;
              updateLibraryScrollTop(activeTab, mainScrollRef.current.scrollTop);
            }
            rect = best.getBoundingClientRect();
          }
          if (rect.width < 8 || rect.height < 8) return null;
          return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
        },
        toRadius: '2px',
        durationMs: 400,
        fadeTail: true,
      });
    };

    let rafId = 0;
    let attempts = 0;
    let stableFrames = 0;
    let didScrollIntoView = false;
    let prevRect: { left: number; top: number; width: number; height: number } | null = null;
    const settleScrollAndLand = () => {
      attempts += 1;
      const reached = applyScroll();
      const targetEl = targetId ? findTargetCover() : null;
      if (targetEl && !didScrollIntoView && reached) {
        const probe = targetEl.getBoundingClientRect();
        const vh = window.innerHeight;
        if (probe.width > 8 && probe.height > 8 && (probe.bottom <= 24 || probe.top >= vh - 24)) {
          didScrollIntoView = true;
          targetEl.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' as ScrollBehavior });
          if (mainScrollRef.current) {
            scrollTopByTabRef.current[activeTab] = mainScrollRef.current.scrollTop;
            updateLibraryScrollTop(activeTab, mainScrollRef.current.scrollTop);
          }
          prevRect = null;
          stableFrames = 0;
          rafId = window.requestAnimationFrame(settleScrollAndLand);
          return;
        }
      }

      if (!targetId) {
        if (reached || attempts >= 8) {
          landFlight();
          return;
        }
        rafId = window.requestAnimationFrame(settleScrollAndLand);
        return;
      }

      const rect = targetEl?.getBoundingClientRect();
      const validRect = Boolean(rect && rect.width > 8 && rect.height > 8);
      if (reached && validRect && rect) {
        const sameAsPrev =
          prevRect !== null &&
          Math.abs(rect.left - prevRect.left) < 0.5 &&
          Math.abs(rect.top - prevRect.top) < 0.5 &&
          Math.abs(rect.width - prevRect.width) < 0.5 &&
          Math.abs(rect.height - prevRect.height) < 0.5;
        prevRect = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
        stableFrames = sameAsPrev ? stableFrames + 1 : 0;
      } else {
        prevRect = null;
        stableFrames = 0;
      }

      if (stableFrames >= 2 || attempts >= 16) {
        if (!didScrollIntoView) applyScroll();
        landFlight();
        return;
      }
      rafId = window.requestAnimationFrame(settleScrollAndLand);
    };

    rafId = window.requestAnimationFrame(settleScrollAndLand);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [activeTab, initialSnapshot]);

  const activeError = activeTab === 'favorites' ? favoritesError : historyError;
  const normalizedQuery = query.trim().toLowerCase();

  const filteredFavoriteItems = useMemo(() => {
    if (!normalizedQuery) return favoriteItems;
    return favoriteItems.filter((item) => getItemTitle(item).toLowerCase().includes(normalizedQuery));
  }, [favoriteItems, normalizedQuery]);

  const filteredFavoritesGrouped = useMemo(
    () => groupArchivesByTime(filteredFavoriteItems, 'favoritetime', t),
    [filteredFavoriteItems, t]
  );

  const filteredHistoryItems = useMemo(() => {
    if (!normalizedQuery) return historyArchives;
    return historyArchives.filter((a) => a.title.toLowerCase().includes(normalizedQuery));
  }, [historyArchives, normalizedQuery]);

  const filteredHistoryGrouped = useMemo(
    () => groupArchivesByTime(filteredHistoryItems, 'lastreadtime', t),
    [filteredHistoryItems, t]
  );

  const onRefresh = useCallback(async () => {
    if (!token) return;
    if (refreshing || favoritesLoading || historyLoading) return;
    try {
      setRefreshing(true);
      if (activeTab === 'favorites') await loadFavorites(true);
      else await loadReadingHistory(true);
    } finally {
      setRefreshing(false);
    }
  }, [activeTab, favoritesLoading, historyLoading, loadFavorites, loadReadingHistory, refreshing, token]);

  const historyCountLabel = historyLoadedLanguage === language ? String(historyArchives.length) : '...';

  return (
    <Tabs value={activeTab} onValueChange={handleTabChange}>
      <PageSidebarLayout
        sidebar={
          <LibrarySidebarNav
            activeTab={activeTab}
            favoriteCount={favoriteItems.length}
            historyCountLabel={historyCountLabel}
          />
        }
        contentClassName="pb-6"
        mainScrollRef={mainScrollRef}
        onMainScroll={handleMainScroll}
      >
        {!token ? (
          <div className="mx-auto max-w-xl pt-6 lg:pt-12">
            <Card className="overflow-hidden">
              <CardHeader className="space-y-2">
                <div className="flex items-center gap-2">
                  <Heart className="h-5 w-5" />
                  <CardTitle className="text-xl">{t('library.title')}</CardTitle>
                </div>
                <p className="text-sm text-muted-foreground">{t('library.loginRequired')}</p>
              </CardHeader>
              <CardContent className="flex items-center justify-between gap-4">
                <Button onClick={() => router.push('/login')}>{t('auth.login')}</Button>
                <div className="text-xs text-muted-foreground">{t('favorites.noFavoritesHint')}</div>
              </CardContent>
            </Card>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <div className="flex items-center gap-2">
                  <Heart className="h-5 w-5 text-primary" />
                  <h1 className="text-lg font-semibold tracking-tight md:text-xl">{t('library.title')}</h1>
                </div>
                <div className="text-sm text-muted-foreground">
                  {activeTab === 'favorites'
                    ? t('favorites.count').replace('{count}', String(filteredFavoriteItems.length))
                    : t('readingHistory.count').replace('{count}', String(filteredHistoryItems.length))}
                  {normalizedQuery && (
                    <span className="ml-2 text-xs text-muted-foreground">
                      (
                      {activeTab === 'favorites'
                        ? `${filteredFavoriteItems.length}/${favoriteItems.length}`
                        : `${filteredHistoryItems.length}/${historyArchives.length}`}
                      )
                    </span>
                  )}
                </div>
              </div>

              <div className="flex w-full items-center gap-2 md:w-auto">
                <div className="relative w-full md:w-[360px]">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t('search.placeholder')}
                    className="h-9 pl-9"
                  />
                </div>
                <Button
                  variant="secondary"
                  size="icon"
                  onClick={onRefresh}
                  disabled={refreshing || favoritesLoading || historyLoading}
                  className="h-9 w-9 shrink-0"
                  aria-label={t('common.refresh')}
                  title={t('common.refresh')}
                >
                  <RefreshCw className={refreshing ? 'h-4 w-4 animate-spin' : 'h-4 w-4'} />
                </Button>
              </div>
            </div>

            {activeError && (
              <Alert variant="destructive">
                <AlertTriangle className="h-4 w-4" />
                <AlertTitle>{t('common.error')}</AlertTitle>
                <AlertDescription>{activeError}</AlertDescription>
              </Alert>
            )}

            <div className="lg:hidden">
              <TabsList
                data-testid="library-mobile-tabs"
                className="rhine-glass-panel relative mb-4 grid h-auto min-h-0 w-full grid-cols-2 items-stretch gap-1 border border-border/80 bg-muted/65 p-1"
              >
                {/* Sliding active pill aligned strictly inside p-1 (4px equal top/bottom/left/right gaps) */}
                <span
                  aria-hidden="true"
                  data-testid="library-mobile-tab-pill"
                  className={cn(
                    'rhine-library-tab-pill rhine-radius-chip pointer-events-none absolute top-1 bottom-1 left-1 z-0 w-[calc(50%-6px)] overflow-hidden border border-foreground/14 bg-card shadow-xs transition-transform duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)]',
                    activeTab === 'history'
                      ? 'translate-x-[calc(100%+4px)]'
                      : 'translate-x-0'
                  )}
                />
                <TabsTrigger
                  value="favorites"
                  data-rhine-sliding-tab="true"
                  className="relative z-10 h-full gap-2 border-0 bg-transparent! py-2 text-muted-foreground shadow-none! hover:text-foreground data-[state=active]:bg-transparent! data-[state=active]:text-foreground data-[state=active]:shadow-none!"
                >
                  <Heart className="h-4 w-4 shrink-0" />
                  <span>{t('library.tabs.favorites')}</span>
                  <span className="rhine-radius-chip bg-muted/90 px-1.5 py-0.5 font-mono text-[10px] leading-none tabular-nums text-foreground/80">
                    {favoriteItems.length}
                  </span>
                </TabsTrigger>
                <TabsTrigger
                  value="history"
                  data-rhine-sliding-tab="true"
                  className="relative z-10 h-full gap-2 border-0 bg-transparent! py-2 text-muted-foreground shadow-none! hover:text-foreground data-[state=active]:bg-transparent! data-[state=active]:text-foreground data-[state=active]:shadow-none!"
                >
                  <History className="h-4 w-4 shrink-0" />
                  <span>{t('library.tabs.history')}</span>
                  <span className="rhine-radius-chip bg-muted/90 px-1.5 py-0.5 font-mono text-[10px] leading-none tabular-nums text-foreground/80">
                    {historyCountLabel}
                  </span>
                </TabsTrigger>
              </TabsList>
            </div>

            <TabsContent value="favorites" className="mt-0">
              <div
                key={`library-panel-favorites-${tabTransition?.seq ?? 0}`}
                className={
                  tabTransition
                    ? tabTransition.dir > 0
                      ? 'rhine-tab-slide-right'
                      : 'rhine-tab-slide-left'
                    : undefined
                }
              >
              {favoritesLoading ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 3xl:grid-cols-8 4xl:grid-cols-10 5xl:grid-cols-11 gap-4">
                  {Array.from({ length: 10 }).map((_, i) => (
                    <div key={i} className="space-y-2">
                      <Skeleton className="aspect-3/4 w-full" />
                      <Skeleton className="h-4 w-full" />
                      <Skeleton className="h-4 w-2/3" />
                    </div>
                  ))}
                </div>
              ) : filteredFavoritesGrouped.length === 0 ? (
                <Card className="rhine-glass-card rhine-radius-card border-dashed">
                  <CardContent className="text-center py-12">
                    <Heart className="h-16 w-16 mx-auto mb-4 text-muted-foreground" />
                    <p className="text-lg text-muted-foreground">
                      {normalizedQuery ? t('archive.noMatchingArchives') : t('favorites.noFavorites')}
                    </p>
                    {!normalizedQuery && (
                      <p className="text-sm text-muted-foreground mt-2">{t('favorites.noFavoritesHint')}</p>
                    )}
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-8">
                  {filteredFavoritesGrouped.map((group) => (
                    <div key={group.label} className="space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <h3 className="text-base font-semibold md:text-lg">{group.label}</h3>
                        <Badge variant="secondary">{group.archives.length}</Badge>
                      </div>
                      <MediaMasonryGrid items={group.archives} scrollContainerRef={mainScrollRef} virtualized={false} />
                    </div>
                  ))}
                </div>
              )}
              </div>
            </TabsContent>

            <TabsContent value="history" className="mt-0">
              <div
                key={`library-panel-history-${tabTransition?.seq ?? 0}`}
                className={
                  tabTransition
                    ? tabTransition.dir > 0
                      ? 'rhine-tab-slide-right'
                      : 'rhine-tab-slide-left'
                    : undefined
                }
              >
              {historyLoading || (historyLoadedLanguage !== language && historyArchives.length === 0 && !historyError) ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 2xl:grid-cols-7 3xl:grid-cols-8 4xl:grid-cols-10 5xl:grid-cols-11 gap-4">
                  {Array.from({ length: 10 }).map((_, i) => (
                    <div key={i} className="space-y-2">
                      <Skeleton className="aspect-3/4 w-full" />
                      <Skeleton className="h-4 w-full" />
                      <Skeleton className="h-4 w-2/3" />
                    </div>
                  ))}
                </div>
              ) : filteredHistoryGrouped.length === 0 ? (
                <Card className="rhine-glass-card rhine-radius-card border-dashed">
                  <CardContent className="text-center py-12">
                    <BookOpen className="h-16 w-16 mx-auto mb-4 text-muted-foreground" />
                    <p className="text-lg text-muted-foreground">
                      {normalizedQuery ? t('archive.noMatchingArchives') : t('readingHistory.noHistory')}
                    </p>
                    {!normalizedQuery && (
                      <p className="text-sm text-muted-foreground mt-2">{t('readingHistory.noHistoryHint')}</p>
                    )}
                  </CardContent>
                </Card>
              ) : (
                <div className="space-y-8">
                  {filteredHistoryGrouped.map((group) => (
                    <div key={group.label} className="space-y-3">
                      <div className="flex items-center justify-between gap-3">
                        <h3 className="text-base font-semibold md:text-lg">{group.label}</h3>
                        <Badge variant="secondary">{group.archives.length}</Badge>
                      </div>
                      <MediaMasonryGrid items={group.archives} scrollContainerRef={mainScrollRef} virtualized={false} />
                    </div>
                  ))}
                </div>
              )}
              </div>
            </TabsContent>
          </div>
        )}
      </PageSidebarLayout>
    </Tabs>
  );
}

export default function LibraryPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-background flex items-center justify-center">
          <Spinner size="lg" />
        </div>
      }
    >
      <LibraryPageContent />
    </Suspense>
  );
}

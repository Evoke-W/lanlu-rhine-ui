'use client';

import dynamic from 'next/dynamic';
import { HomeScrollableCardRow } from '@/components/home/HomeScrollableCardRow';
import { RhineAmbientStage } from '@/components/rhine-ui/RhineAmbientStage';
import { RhineRollingNumber } from '@/components/rhine-ui/RhineRollingNumber';
import { RhineLiquidSegmentedControl } from '@/components/settings/RhineLiquidPresetBar';
import { useRhineAppearance } from '@/contexts/RhineAppearanceContext';
import {
  animateGalleryRowsEnter,
  animateGalleryRowsExit,
  cancelGalleryRowAnimations,
  type AppleRowSlideDirection,
} from '@/lib/motion/apple-row-slide';
import { Pagination } from '@/components/ui/pagination';
import { Skeleton } from '@/components/ui/skeleton';
import { Spinner } from '@/components/ui/spinner';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { RhineFilterPopover } from '@/components/ui/rhine-context-popover';
import { ChannelFeedSkeleton, TweetFeedSkeleton } from '@/components/home/HomeFeedLoading';
import { ArchiveService } from '@/lib/services/archive-service';
import { CategoryService, type Category } from '@/lib/services/category-service';
import { RecommendationService } from '@/lib/services/recommendation-service';
import { Archive, type SearchParams } from '@/types/archive';
import { Tankoubon } from '@/types/tankoubon';
import {
  appEvents,
  AppEvents,
  type ArchiveItemMutatedPayload,
  type HomeCategorySwitchPayload,
  type HomeSearchSubmitPayload,
  type HomeSmartFilterSwitchPayload,
} from '@/lib/utils/events';
import { ChevronRight, RefreshCw } from 'lucide-react';
import { startTransition, useState, useEffect, useLayoutEffect, useCallback, Suspense, useRef, useMemo } from 'react';
import { flushSync } from 'react-dom';
import {
  completeRouteCoverFlight,
  getPendingRouteCoverFlightMeta,
  hasPendingRouteCoverFlight,
} from '@/lib/utils/cover-flight';
import {
  clearArchiveDetailParentStack,
  clearHomeSnapshot,
  clearReaderOriginHomeCover,
  readMatchingHomeSnapshot,
  saveHomeSnapshot,
  updateHomeScrollTop,
  type HomeStateSnapshot,
} from '@/lib/utils/home-state-cache';
import { useLanguage } from '@/contexts/LanguageContext';
import { useHomeSelection } from '@/hooks/use-home-selection';
import {
  DEFAULT_SCROLLABLE_CARD_COVER_ASPECT_RATIO,
  useScrollableCardWidth,
} from '@/hooks/use-scrollable-card-cover-height';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { HomeMediaList } from '@/components/home/HomeMediaList';
import { HomeMediaMasonry } from '@/components/home/HomeMediaMasonry';
import { HomeMediaChannel } from '@/components/home/HomeMediaChannel';
import { HomeMediaTweet } from '@/components/home/HomeMediaTweet';
import { SearchSidebar } from '@/components/layout/SearchSidebar';
import { logger } from '@/lib/utils/logger';
import { cn } from '@/lib/utils/utils';
import {
  DEFAULT_HOME_VIEW_MODE,
  DEFAULT_SEARCH_SORT_BY,
  HOME_VIEW_MODE_STORAGE_KEY,
  type HomeViewMode,
  normalizeHomeViewMode,
  normalizeSearchSortBy,
} from '@/lib/utils/constants';
import type { RecommendationItemType } from '@/types/recommendation';

// Bounded LRU in-memory cache so random recommendations don't reshuffle or leak memory.
const RANDOM_CACHE_MAX_ENTRIES = 12;
const randomArchivesCache = new Map<string, Array<Archive | Tankoubon>>();
function setBoundedRandomCache(key: string, items: Array<Archive | Tankoubon>) {
  if (randomArchivesCache.has(key)) {
    randomArchivesCache.delete(key);
  }
  randomArchivesCache.set(key, items);
  while (randomArchivesCache.size > RANDOM_CACHE_MAX_ENTRIES) {
    const oldest = randomArchivesCache.keys().next().value;
    if (oldest === undefined) break;
    randomArchivesCache.delete(oldest);
  }
}

function isAbortLikeError(err: unknown) {
  if (typeof err !== 'object' || err === null) {
    return false;
  }

  const record = err as { name?: unknown; code?: unknown; message?: unknown };
  return (
    record.name === 'AbortError' ||
    record.name === 'CanceledError' ||
    record.code === 'ERR_CANCELED' ||
    record.message === 'canceled'
  );
}

type HomeViewSurface = 'archive-feed-continuous' | 'archive-feed-paged' | 'home-category-rows';

function resolveHomeViewSurface(mode: HomeViewMode, isHomeLanding: boolean): HomeViewSurface {
  if (mode === 'category-rows' && isHomeLanding) return 'home-category-rows';
  if (mode === 'category-rows' || mode === 'list') {
    return 'archive-feed-paged';
  }
  return 'archive-feed-continuous';
}

const HOME_VIEW_MODE_ORDER: readonly HomeViewMode[] = [
  'category-rows',
  'masonry',
  'list',
  'tweet',
  'channel',
];

const HOME_SORT_BY_ORDER = [
  'relevance',
  'lastread',
  'created_at',
  'release_at',
  'updated_at',
  'title',
  'pagecount',
  '_default',
] as const;

const HOME_SORT_ORDER_LIST = ['asc', 'desc'] as const;

function getHomeItemKey(item: Archive | Tankoubon): string {
  return 'tankoubon_id' in item ? `tankoubon:${item.tankoubon_id}` : `archive:${item.arcid}`;
}

function getStoredHomeViewMode(): HomeViewMode {
  if (typeof window === 'undefined') {
    return DEFAULT_HOME_VIEW_MODE;
  }

  return normalizeHomeViewMode(window.localStorage.getItem(HOME_VIEW_MODE_STORAGE_KEY));
}

const AppSidebarNav = dynamic(
  () => import('@/components/layout/AppSidebarNav').then((m) => m.AppSidebarNav),
  {
    loading: () => (
      <div className="space-y-6 px-4 pb-4">
        {Array.from({ length: 8 }).map((_, idx) => (
          <div key={idx} className="flex items-center gap-3 rounded-lg px-3 py-2">
            <Skeleton className="h-4 w-4 rounded-sm" />
            <Skeleton className="h-4 flex-1" />
          </div>
        ))}
      </div>
    ),
  }
);

const HomeBatchActionBar = dynamic(
  () => import('@/components/home/HomeBatchActionBar').then((m) => m.HomeBatchActionBar),
  { loading: () => null }
);

const HOME_ROW_FETCH_COUNT = 16;
const CATEGORY_ROWS_PLACEHOLDER_COUNT = 3;
const CARD_TEXT_PLACEHOLDER_HEIGHT = 52;
const CATEGORY_ROW_HEADER_HEIGHT = 40;
const RANDOM_SECTION_HEADER_HEIGHT = 56;
const ROW_SECTION_GAP_HEIGHT = 24;

function HomePageContent() {
  const { t, language } = useLanguage();
  const { cornerMetrics, categoryRowsPageSize } = useRhineAppearance();
  const searchParams = useSearchParams();
  const skeletonCardWidth = useScrollableCardWidth();
  // 24 divides cleanly across 2 / 3 / 4 / 6 / 8 masonry columns so initial rows never leave trailing gaps;
  // In category-rows mode when showing a specific folder or search results, use the user-configurable WebUI page size (default 35).
  const defaultFeedPageSize = 24;
  const resolvePageSize = useCallback(
    (mode: HomeViewMode, catId: string, query: string) =>
      mode === 'category-rows' && (Boolean(query) || catId !== 'all')
        ? categoryRowsPageSize
        : defaultFeedPageSize,
    [categoryRowsPageSize]
  );
  // Use a fixed row batch size and language-independent discover key so resizing the browser
  // or toggling ZH/EN UI text NEVER reshuffles or refreshes Random Recommendations.
  const categoryRowSize = HOME_ROW_FETCH_COUNT;
  const randomKey = 'discover';
  const languageRef = useRef(language);
  useEffect(() => {
    languageRef.current = language;
  }, [language]);
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const gallerySlideRef = useRef<HTMLDivElement | null>(null);
  const archiveListSlideRef = useRef<HTMLDivElement | null>(null);
  const randomRowSlideRef = useRef<HTMLDivElement | null>(null);
  const pendingRowSlideEnterRef = useRef<AppleRowSlideDirection | null>(null);
  const masonrySentinelRef = useRef<HTMLDivElement | null>(null);
  const lastPageRef = useRef<number | null>(null);
  const lastRandomKeyRef = useRef<string | null>(null);
  const archivesAbortRef = useRef<AbortController | null>(null);
  const archivesRequestIdRef = useRef(0);
  const categoryRowsRequestIdRef = useRef(0);

  // --- URL params ---
  const urlSearchString = searchParams?.toString() || '';
  const urlQuery = searchParams?.get('q') || '';
  const urlSortBy = normalizeSearchSortBy(searchParams?.get('sortby'), urlQuery ? 'relevance' : DEFAULT_SEARCH_SORT_BY);
  const urlSortOrder = searchParams?.get('order') || 'desc';
  const urlNewonly = searchParams?.get('newonly') === 'true';
  const urlUntaggedonly = searchParams?.get('untaggedonly') === 'true';
  const urlFavoriteonly = searchParams?.get('favoriteonly') === 'true';
  const urlDateFrom = searchParams?.get('date_from') || '';
  const urlDateTo = searchParams?.get('date_to') || '';
  const urlGroupByTanks = searchParams?.get('groupby_tanks') !== 'false';
  const urlCategoryId = searchParams?.get('category_id') || 'all';
  const urlPage = parseInt(searchParams?.get('page') || '0', 10);

  // Restore exact in-memory snapshot synchronously when returning from Reader or Archive Detail (zero refresh)
  const [initialSnapshot] = useState<HomeStateSnapshot | null>(() => {
    if (typeof window === 'undefined') return null;
    const isReturnFlight = hasPendingRouteCoverFlight('home');
    return readMatchingHomeSnapshot(urlSearchString, isReturnFlight);
  });
  const restoredFromSnapshot = Boolean(initialSnapshot);

  // --- Filter state ---
  const [homeViewMode, setHomeViewMode] = useState<HomeViewMode>(() =>
    initialSnapshot ? initialSnapshot.homeViewMode : getStoredHomeViewMode()
  );
  const [isInitialized, setIsInitialized] = useState(() => restoredFromSnapshot);
  const [filterDialogOpen, setFilterDialogOpen] = useState(false);
  const [filterAnchorRect, setFilterAnchorRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
  } | null>(null);
  const [searchQuery, setSearchQuery] = useState(() => initialSnapshot ? initialSnapshot.searchQuery : urlQuery);
  const [sortBy, setSortBy] = useState(() => initialSnapshot ? initialSnapshot.sortBy : urlSortBy);
  const [sortOrder, setSortOrder] = useState(() => initialSnapshot ? initialSnapshot.sortOrder : urlSortOrder);
  const [newonly, setNewonly] = useState(() => initialSnapshot ? initialSnapshot.newonly : urlNewonly);
  const [untaggedonly, setUntaggedonly] = useState(() => initialSnapshot ? initialSnapshot.untaggedonly : urlUntaggedonly);
  const [favoriteonly, setFavoriteonly] = useState(() => initialSnapshot ? initialSnapshot.favoriteonly : urlFavoriteonly);
  const [dateFrom, setDateFrom] = useState(() => initialSnapshot ? initialSnapshot.dateFrom : urlDateFrom);
  const [dateTo, setDateTo] = useState(() => initialSnapshot ? initialSnapshot.dateTo : urlDateTo);
  const [groupByTanks, setGroupByTanks] = useState(() => initialSnapshot ? initialSnapshot.groupByTanks : urlGroupByTanks);
  const [categoryId, setCategoryId] = useState<string>(() =>
    initialSnapshot ? initialSnapshot.categoryId : urlCategoryId
  );

  // --- Data state ---
  const [archives, setArchives] = useState<Array<Archive | Tankoubon>>(() => initialSnapshot?.archives ?? []);
  const cachedRandomArchives =
    typeof window !== 'undefined' ? randomArchivesCache.get(randomKey) : undefined;
  const [randomArchives, setRandomArchives] = useState<Array<Archive | Tankoubon>>(() => cachedRandomArchives ?? []);
  const [loading, setLoading] = useState(() => !(initialSnapshot && initialSnapshot.archives.length > 0));
  const [autoLoadingMore, setAutoLoadingMore] = useState(false);
  const [randomLoading, setRandomLoading] = useState(() => !cachedRandomArchives);
  const [currentPage, setCurrentPage] = useState(() =>
    initialSnapshot ? initialSnapshot.currentPage : Number.isFinite(urlPage) && urlPage > 0 ? urlPage : 0
  );
  const [totalPages, setTotalPages] = useState(() => initialSnapshot?.totalPages ?? 0);
  const [totalRecords, setTotalRecords] = useState(() => initialSnapshot?.totalRecords ?? 0);
  const [categories, setCategories] = useState<Category[]>(() => initialSnapshot?.categories ?? []);
  const [categoriesLoading, setCategoriesLoading] = useState(() => !(initialSnapshot && initialSnapshot.categories.length > 0));
  const [categoryRows, setCategoryRows] = useState<Record<string, (Archive | Tankoubon)[]>>(() => initialSnapshot?.categoryRows ?? {});
  const [categoryRowsLoading, setCategoryRowsLoading] = useState(() => !(initialSnapshot && Object.keys(initialSnapshot.categoryRows).length > 0));
  const [categoryRowsRefreshKey, setCategoryRowsRefreshKey] = useState(0);

  // --- Selection (extracted hook) ---
  const visibleSelectionItems = useMemo(() => ({
    archives,
    randomArchives,
    categoryRows,
  }), [archives, categoryRows, randomArchives]);
  const selection = useHomeSelection(visibleSelectionItems);
  const { batchEditOpen, clearSelection, loadMetadataPlugins } = selection;

  // Derived filter values
  const effectiveCategoryId = categoryId;
  const pageSize = resolvePageSize(homeViewMode, effectiveCategoryId, searchQuery);
  const centeredFeedClassName =
    homeViewMode === 'tweet' || homeViewMode === 'channel'
      ? 'mx-auto w-full max-w-2xl'
      : homeViewMode === 'list'
        ? 'mx-auto w-full max-w-6xl'
        : '';

  const fetchInput = useMemo(() => ({
    page: currentPage,
    pageSize,
    sortBy,
    sortOrder,
    searchQuery,
    newonly,
    untaggedonly,
    favoriteonly,
    dateFrom,
    dateTo,
    groupByTanks,
    categoryId: effectiveCategoryId,
    language,
  }), [currentPage, dateFrom, dateTo, effectiveCategoryId, favoriteonly, groupByTanks, language, newonly, pageSize, searchQuery, sortBy, sortOrder, untaggedonly]);
  const fetchInputRef = useRef(fetchInput);
  useEffect(() => { fetchInputRef.current = fetchInput; }, [fetchInput]);

  const debouncedFetchInput = fetchInput;

  const isSearchMode = Boolean(searchQuery);
  const isHomeLanding = !isSearchMode && categoryId === 'all';
  const homeViewSurface = resolveHomeViewSurface(homeViewMode, isHomeLanding);
  const showCategoryRowsView = isHomeLanding && homeViewMode === 'category-rows';
  const showArchiveFeed = !showCategoryRowsView;
  const isContinuousFeed = homeViewSurface === 'archive-feed-continuous';
  const hasMoreFeedPages = totalPages > 0 && currentPage + 1 < totalPages;
  const homeViewSurfaceRef = useRef<HomeViewSurface>(homeViewSurface);
  const homeViewModeRef = useRef<HomeViewMode>(homeViewMode);
  const isHomeLandingRef = useRef(isHomeLanding);
  const urlPageRef = useRef(urlPage);
  const archivesCountRef = useRef(initialSnapshot?.archives.length ?? 0);
  const lastFetchedKeyRef = useRef<string>(initialSnapshot?.lastFetchedKey ?? '');
  const lastCategoryRowsKeyRef = useRef<string>(initialSnapshot?.lastCategoryRowsKey ?? '');
  const categoryRowsCountRef = useRef(initialSnapshot ? Object.keys(initialSnapshot.categoryRows).length : 0);
  const enabledCategoriesRef = useRef<Category[]>([]);
  const categoryRowSizeRef = useRef(categoryRowSize);
  const categoryRowsRefreshKeyRef = useRef(categoryRowsRefreshKey);
  const viewSwitchSeqRef = useRef(0);
  const pendingGalleryShutterRef = useRef(false);
  const pendingGalleryShutterDirectionRef = useRef<'forward' | 'backward'>('forward');
  const pendingGalleryShutterLabelRef = useRef<string | undefined>(undefined);
  const pendingShutterTimerRef = useRef<number | null>(null);

  useEffect(() => {
    homeViewModeRef.current = homeViewMode;
  }, [homeViewMode]);

  useEffect(() => {
    homeViewSurfaceRef.current = homeViewSurface;
  }, [homeViewSurface]);

  useEffect(() => {
    isHomeLandingRef.current = isHomeLanding;
  }, [isHomeLanding]);

  useEffect(() => {
    urlPageRef.current = urlPage;
  }, [urlPage]);

  useEffect(() => {
    archivesCountRef.current = archives.length;
  }, [archives.length]);

  useEffect(() => {
    categoryRowSizeRef.current = categoryRowSize;
  }, [categoryRowSize]);

  useEffect(() => {
    categoryRowsRefreshKeyRef.current = categoryRowsRefreshKey;
  }, [categoryRowsRefreshKey]);

  const clearPendingShutter = useCallback(() => {
    pendingGalleryShutterRef.current = false;
    pendingGalleryShutterDirectionRef.current = 'forward';
    pendingGalleryShutterLabelRef.current = undefined;
    if (pendingShutterTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(pendingShutterTimerRef.current);
      pendingShutterTimerRef.current = null;
    }
  }, []);

  const armPendingGalleryShutter = useCallback((options?: { direction?: 'forward' | 'backward'; label?: string }) => {
    clearPendingShutter();
    pendingGalleryShutterRef.current = true;
    pendingGalleryShutterDirectionRef.current = options?.direction ?? 'forward';
    pendingGalleryShutterLabelRef.current = options?.label;
    if (typeof window !== 'undefined') {
      pendingShutterTimerRef.current = window.setTimeout(() => {
        pendingGalleryShutterRef.current = false;
        pendingShutterTimerRef.current = null;
      }, 1500);
    }
  }, [clearPendingShutter]);

  const runScopedRowSlideSwap = useCallback(
    async (
      scope: 'gallery' | 'archive-list' | 'random-row',
      direction: AppleRowSlideDirection,
      applyState: () => void,
      seqGuard?: () => boolean
    ) => {
      const targetEl =
        scope === 'random-row'
          ? randomRowSlideRef.current
          : scope === 'archive-list'
            ? (archiveListSlideRef.current || gallerySlideRef.current)
            : gallerySlideRef.current;

      if (!targetEl) {
        applyState();
        return;
      }

      targetEl.dataset.rhineRowSliding = 'true';
      await animateGalleryRowsExit(targetEl, direction);
      if (seqGuard && !seqGuard()) {
        delete targetEl.dataset.rhineRowSliding;
        cancelGalleryRowAnimations(targetEl);
        return;
      }

      applyState();

      const enterTarget =
        scope === 'random-row'
          ? randomRowSlideRef.current
          : scope === 'archive-list'
            ? (archiveListSlideRef.current || gallerySlideRef.current)
            : gallerySlideRef.current;

      if (!enterTarget) {
        delete targetEl.dataset.rhineRowSliding;
        return;
      }

      enterTarget.dataset.rhineRowSliding = 'true';
      cancelGalleryRowAnimations(enterTarget);
      const enterDone = animateGalleryRowsEnter(enterTarget, direction);
      void enterDone.then(() => {
        delete enterTarget.dataset.rhineRowSliding;
        if (enterTarget !== targetEl) {
          delete targetEl.dataset.rhineRowSliding;
        }
      });
    },
    []
  );

  // --- Data fetching ---
  const fetchArchives = useCallback(async (
    input: typeof fetchInput,
    options?: { append?: boolean }
  ) => {
    const requestId = (archivesRequestIdRef.current += 1);
    archivesAbortRef.current?.abort();
    const controller = new AbortController();
    archivesAbortRef.current = controller;
    const append = options?.append === true;

    try {
      setLoading(true);
      const params: SearchParams = {
        page: input.page + 1,
        pageSize,
        sortby: input.sortBy,
        order: input.sortOrder,
        groupby_tanks: input.groupByTanks,
        lang: input.language,
      };
      if (input.searchQuery) params.filter = input.searchQuery;
      if (input.newonly) params.newonly = true;
      if (input.untaggedonly) params.untaggedonly = true;
      if (input.favoriteonly) params.favoriteonly = true;
      if (input.dateFrom) params.date_from = input.dateFrom;
      if (input.dateTo) params.date_to = input.dateTo;
      if (input.categoryId && input.categoryId !== 'all') params.category_id = input.categoryId;

      const result = await ArchiveService.search(params, { signal: controller.signal });
      if (requestId !== archivesRequestIdRef.current) return;
      const data: (Archive | Tankoubon)[] = [...result.data];
      const totalRecordsAdjusted = result.recordsTotal;

      if (requestId !== archivesRequestIdRef.current) return;
      if (!append) archivesCountRef.current = data.length;

      if (!append && pendingGalleryShutterRef.current) {
        const direction = pendingGalleryShutterDirectionRef.current;
        clearPendingShutter();
        void runScopedRowSlideSwap(
          archiveListSlideRef.current ? 'archive-list' : 'gallery',
          direction,
          () => {
            flushSync(() => {
              setArchives(data);
              setTotalRecords(totalRecordsAdjusted);
              setTotalPages(Math.ceil(totalRecordsAdjusted / pageSize));
              setLoading(false);
              setAutoLoadingMore(false);
            });
          },
          () => requestId === archivesRequestIdRef.current
        );
        return;
      }

      setArchives((current) => {
        if (!append) return data;
        const merged = [...current];
        const keySet = new Set(
          current.map((item) => (
            item && 'tankoubon_id' in item
              ? `tankoubon:${item.tankoubon_id}`
              : `archive:${item.arcid}`
          ))
        );
        for (const item of data) {
          const key = item && 'tankoubon_id' in item
            ? `tankoubon:${item.tankoubon_id}`
            : `archive:${item.arcid}`;
          if (keySet.has(key)) continue;
          keySet.add(key);
          merged.push(item);
        }
        return merged;
      });
      setTotalRecords(totalRecordsAdjusted);
      setTotalPages(Math.ceil(totalRecordsAdjusted / pageSize));
    } catch (error) {
      if (isAbortLikeError(error)) return;
      if (requestId === archivesRequestIdRef.current) {
        clearPendingShutter();
      }
      logger.apiError('fetch archives', error);
    } finally {
      if (requestId === archivesRequestIdRef.current) {
        setLoading(false);
        setAutoLoadingMore(false);
      }
    }
  }, [clearPendingShutter, pageSize, runScopedRowSlideSwap]);

  const fetchRandomArchives = useCallback(async (options?: { force?: boolean }) => {
    if (typeof window !== 'undefined' && !options?.force) {
      const cached = randomArchivesCache.get(randomKey);
      if (cached) {
        setRandomArchives(cached);
        setRandomLoading(false);
        return;
      }
    }

    if (options?.force && typeof window !== 'undefined') {
      setRandomLoading(true);
      try {
        const nextItems = await RecommendationService.getDiscover({ count: categoryRowSize, lang: languageRef.current });
        setBoundedRandomCache(randomKey, nextItems);

        // Pre-warm the visible incoming random covers (capped at 360ms) so the ridge wipe unveils
        // already-decoded cards with zero stutter or blank frames.
        const coverUrls = nextItems
          .slice(0, 6)
          .map((item) => {
            const assets = 'assets' in item ? item.assets : undefined;
            const coverId = assets?.cover;
            return coverId ? `/api/assets/${coverId}` : null;
          })
          .filter((url): url is string => Boolean(url));
        if (coverUrls.length > 0) {
          await Promise.race([
            Promise.all(
              coverUrls.map(
                (url) =>
                  new Promise<void>((res) => {
                    const im = new window.Image();
                    im.onload = () => res();
                    im.onerror = () => res();
                    im.src = url;
                  })
              )
            ),
            new Promise<void>((res) => window.setTimeout(res, 360)),
          ]);
        }

        void runScopedRowSlideSwap(
          'random-row',
          'forward',
          () => {
            flushSync(() => {
              setRandomArchives(nextItems);
              setRandomLoading(false);
            });
          }
        );
      } catch (error) {
        logger.apiError('fetch random archives', error);
        setRandomLoading(false);
      }
      return;
    }

    try {
      setRandomLoading(true);
      const nextItems = await RecommendationService.getDiscover({ count: categoryRowSize, lang: languageRef.current });
      setRandomArchives(nextItems);
      if (typeof window !== 'undefined') setBoundedRandomCache(randomKey, nextItems);
    } catch (error) {
      logger.apiError('fetch random archives', error);
      setRandomArchives([]);
      if (typeof window !== 'undefined') setBoundedRandomCache(randomKey, []);
    } finally {
      setRandomLoading(false);
    }
  }, [categoryRowSize, randomKey, runScopedRowSlideSwap]);

  const trackDiscoverOpenReader = useCallback(async (itemType: RecommendationItemType, itemId: string) => {
    try {
      await RecommendationService.recordInteraction({ scene: 'discover', item_type: itemType, item_id: itemId, interaction_type: 'open_reader' });
    } catch (error) {
      logger.apiError('track discover open_reader', error);
    }
  }, []);

  const trackDiscoverFavorite = useCallback(async (itemType: RecommendationItemType, itemId: string) => {
    try {
      await RecommendationService.recordInteraction({ scene: 'discover', item_type: itemType, item_id: itemId, interaction_type: 'favorite' });
    } catch (error) {
      logger.apiError('track discover favorite', error);
    }
  }, []);

  // Cancel in-flight list request on unmount.
  useEffect(() => { return () => archivesAbortRef.current?.abort(); }, []);

  // Persist live Home state snapshot continuously (not just on unmount) so scrollTop, sort & filters NEVER get lost
  const liveScrollTopRef = useRef<number>(initialSnapshot?.scrollTop ?? 0);
  const buildCurrentUrlInfo = useCallback(() => {
    const params = new URLSearchParams();
    if (searchQuery) params.set('q', searchQuery);
    if (sortBy !== DEFAULT_SEARCH_SORT_BY) params.set('sortby', sortBy);
    if (sortOrder !== 'desc') params.set('order', sortOrder);
    if (newonly) params.set('newonly', 'true');
    if (untaggedonly) params.set('untaggedonly', 'true');
    if (favoriteonly) params.set('favoriteonly', 'true');
    if (dateFrom) params.set('date_from', dateFrom);
    if (dateTo) params.set('date_to', dateTo);
    if (categoryId && categoryId !== 'all') params.set('category_id', categoryId);
    params.set('groupby_tanks', groupByTanks ? 'true' : 'false');
    if (showArchiveFeed && !isContinuousFeed && currentPage > 0) params.set('page', currentPage.toString());
    const qs = params.toString();
    return { urlSearch: qs, urlPath: qs ? `/?${qs}` : '/' };
  }, [categoryId, currentPage, dateFrom, dateTo, favoriteonly, groupByTanks, isContinuousFeed, newonly, searchQuery, showArchiveFeed, sortBy, sortOrder, untaggedonly]);

  const latestSnapshotRef = useRef<Omit<HomeStateSnapshot, 'savedAt'>>({
    urlSearch: initialSnapshot?.urlSearch ?? urlSearchString,
    urlPath: initialSnapshot?.urlPath ?? (urlSearchString ? `/?${urlSearchString}` : '/'),
    homeViewMode,
    searchQuery,
    sortBy,
    sortOrder,
    newonly,
    untaggedonly,
    favoriteonly,
    dateFrom,
    dateTo,
    groupByTanks,
    categoryId,
    archives,
    totalPages,
    totalRecords,
    currentPage,
    lastFetchedKey: initialSnapshot?.lastFetchedKey ?? '',
    categories,
    categoryRows,
    lastCategoryRowsKey: initialSnapshot?.lastCategoryRowsKey ?? '',
    scrollTop: initialSnapshot?.scrollTop ?? 0,
  });

  useEffect(() => {
    const { urlSearch, urlPath } = buildCurrentUrlInfo();
    const nextSnap: Omit<HomeStateSnapshot, 'savedAt'> = {
      urlSearch,
      urlPath,
      homeViewMode,
      searchQuery,
      sortBy,
      sortOrder,
      newonly,
      untaggedonly,
      favoriteonly,
      dateFrom,
      dateTo,
      groupByTanks,
      categoryId,
      archives,
      totalPages,
      totalRecords,
      currentPage,
      lastFetchedKey: lastFetchedKeyRef.current,
      categories,
      categoryRows,
      lastCategoryRowsKey: lastCategoryRowsKeyRef.current,
      scrollTop: liveScrollTopRef.current,
    };
    latestSnapshotRef.current = nextSnap;
    if (nextSnap.archives.length > 0 || Object.keys(nextSnap.categoryRows).length > 0) {
      saveHomeSnapshot(nextSnap);
    }
  }, [archives, buildCurrentUrlInfo, categories, categoryId, categoryRows, currentPage, dateFrom, dateTo, favoriteonly, groupByTanks, homeViewMode, newonly, searchQuery, sortBy, sortOrder, totalPages, totalRecords, untaggedonly]);

  useEffect(() => {
    return () => {
      const snap = latestSnapshotRef.current;
      if (snap.archives.length > 0 || Object.keys(snap.categoryRows).length > 0) {
        saveHomeSnapshot({
          ...snap,
          scrollTop: liveScrollTopRef.current,
        });
      }
    };
  }, []);

  // Restore scroll position across layout frames BEFORE landing reverse cover flight so card coords are 100% pixel-exact
  useLayoutEffect(() => {
    if (typeof window === 'undefined') return;
    const targetScroll = initialSnapshot?.scrollTop ?? 0;
    const applyScroll = (): boolean => {
      const el = mainScrollRef.current;
      if (!el || targetScroll <= 0) return true;
      el.scrollTop = targetScroll;
      liveScrollTopRef.current = el.scrollTop;
      return Math.abs(el.scrollTop - targetScroll) <= 2;
    };

    applyScroll();

    const pendingMeta = hasPendingRouteCoverFlight('home') ? getPendingRouteCoverFlightMeta() : null;
    if (!pendingMeta) {
      clearReaderOriginHomeCover();
      clearArchiveDetailParentStack();
    }
    const targetId = pendingMeta?.id;
    let flightLaunched = false;

    const findTargetCover = (): HTMLElement | null => {
      if (!targetId) return null;
      const escaped = typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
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
        }) ?? matches[0]
      );
    };

    const landFlight = () => {
      if (flightLaunched || !hasPendingRouteCoverFlight('home')) return;
      flightLaunched = true;
      completeRouteCoverFlight({
        target: 'home',
        id: targetId,
        resolveToRect: () => {
          const best = findTargetCover();
          if (!best) return null;
          let rect = best.getBoundingClientRect();
          const vh = window.innerHeight;
          // If the target card is completely offscreen (e.g., user jumped chapters in Reader), center it first so the cover never flies off-screen
          if (rect.bottom <= 24 || rect.top >= vh - 24) {
            best.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' as ScrollBehavior });
            if (mainScrollRef.current) {
              liveScrollTopRef.current = mainScrollRef.current.scrollTop;
              updateHomeScrollTop(mainScrollRef.current.scrollTop);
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
            liveScrollTopRef.current = mainScrollRef.current.scrollTop;
            updateHomeScrollTop(mainScrollRef.current.scrollTop);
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

      // Require 2 consecutive frames with <0.5px target rect movement (so Masonry ResizeObserver / scrollbar settle completely)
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
  }, [initialSnapshot]);

  // Hydrate filter state strictly on EXTERNAL URL changes (never racing with our own state->URL sync)
  const lastPushedUrlSearchRef = useRef<string | null>(null);
  const lastHydratedUrlSearchRef = useRef<string | null>(restoredFromSnapshot ? urlSearchString : null);
  const hydratingFromUrlRef = useRef(false);

  useEffect(() => {
    if (isInitialized && lastHydratedUrlSearchRef.current === urlSearchString) {
      return;
    }
    lastHydratedUrlSearchRef.current = urlSearchString;
    if (lastPushedUrlSearchRef.current === urlSearchString) {
      lastPushedUrlSearchRef.current = null;
      if (!isInitialized) setIsInitialized(true);
      return;
    }
    hydratingFromUrlRef.current = true;
    setSearchQuery(urlQuery);
    if (urlSortBy) setSortBy(urlSortBy);
    if (urlSortOrder) setSortOrder(urlSortOrder);
    setNewonly(urlNewonly);
    setUntaggedonly(urlUntaggedonly);
    setFavoriteonly(urlFavoriteonly);
    setDateFrom(urlDateFrom);
    setDateTo(urlDateTo);
    setGroupByTanks(urlGroupByTanks);
    setCategoryId(urlCategoryId);
    setCurrentPage(Number.isFinite(urlPage) && urlPage > 0 ? urlPage : 0);
    setIsInitialized(true);
  }, [isInitialized, urlCategoryId, urlDateFrom, urlDateTo, urlFavoriteonly, urlGroupByTanks, urlNewonly, urlQuery, urlSearchString, urlSortBy, urlSortOrder, urlUntaggedonly, urlPage]);

  useEffect(() => {
    if (restoredFromSnapshot) return;
    setHomeViewMode(getStoredHomeViewMode());
  }, [restoredFromSnapshot]);

  // Home view mode change, sidebar category & smart-filter directional wipe listeners
  useEffect(() => {
    const handleHomeViewModeChange = (nextMode?: HomeViewMode) => {
      const normalized = normalizeHomeViewMode(nextMode);
      const previousMode = homeViewModeRef.current;
      const previousSurface = homeViewSurfaceRef.current;
      const nextSurface = resolveHomeViewSurface(normalized, isHomeLandingRef.current);

      if (typeof window !== 'undefined') {
        window.localStorage.setItem(HOME_VIEW_MODE_STORAGE_KEY, normalized);
      }

      if (normalized === previousMode) {
        return;
      }

      const prevOrderIdx = HOME_VIEW_MODE_ORDER.indexOf(previousMode);
      const nextOrderIdx = HOME_VIEW_MODE_ORDER.indexOf(normalized);
      // Left -> Right ('forward'): current rows slide LEFT out, new rows slide in from RIGHT
      // Right -> Left ('backward'): current rows slide RIGHT out, new rows slide in from LEFT
      const slideDirection: AppleRowSlideDirection =
        prevOrderIdx >= 0 && nextOrderIdx >= 0 && nextOrderIdx < prevOrderIdx ? 'backward' : 'forward';

      const seq = (viewSwitchSeqRef.current += 1);
      const targetPage =
        previousSurface !== nextSurface &&
        nextSurface === 'archive-feed-paged'
          ? urlPageRef.current
          : 0;
      const nextPageSize = resolvePageSize(
        normalized,
        fetchInputRef.current.categoryId,
        fetchInputRef.current.searchQuery
      );
      const targetInput = { ...fetchInputRef.current, page: targetPage, pageSize: nextPageSize };
      const targetKey = JSON.stringify(targetInput);

      clearPendingShutter();
      const slideContainer = gallerySlideRef.current;
      if (slideContainer) {
        slideContainer.dataset.rhineRowSliding = 'true';
        slideContainer.dataset.rhineRowSettled = 'true';
      }

      const hideContainerForCommit = () => {
        const el = gallerySlideRef.current;
        if (el) {
          // Use visibility:hidden (NOT opacity:0!) so Chromium never establishes a Backdrop Root
          // that delays backdrop-filter rasterization on incoming List/Tweet/Channel glass cards.
          el.style.visibility = 'hidden';
        }
      };

      // Switching between feed modes or returning to an already-cached feed:
      // Apple accelerating staggered row slide strictly inside gallery container (RhineAmbientStage stays 100% visible!)
      if (nextSurface !== 'home-category-rows') {
        const hasCachedFeed = lastFetchedKeyRef.current === targetKey;
        if (hasCachedFeed) {
          void animateGalleryRowsExit(gallerySlideRef.current, slideDirection).then(() => {
            if (seq !== viewSwitchSeqRef.current) return;
            hideContainerForCommit();
            pendingRowSlideEnterRef.current = slideDirection;
            homeViewModeRef.current = normalized;
            setHomeViewMode(normalized);
            setAutoLoadingMore(false);
            if (fetchInputRef.current.page !== targetPage) {
              setCurrentPage(targetPage);
            }
          });
          return;
        }

        // Switching from category-rows -> uncached feed: fetch + run row exit concurrently,
        // then slide newly populated feed rows cleanly in from the incoming edge.
        const requestId = (archivesRequestIdRef.current += 1);
        archivesAbortRef.current?.abort();
        const controller = new AbortController();
        archivesAbortRef.current = controller;
        setLoading(true);

        const params: SearchParams = {
          page: targetPage + 1,
          pageSize: nextPageSize,
          sortby: targetInput.sortBy,
          order: targetInput.sortOrder,
          groupby_tanks: targetInput.groupByTanks,
          lang: targetInput.language,
        };
        if (targetInput.searchQuery) params.filter = targetInput.searchQuery;
        if (targetInput.newonly) params.newonly = true;
        if (targetInput.untaggedonly) params.untaggedonly = true;
        if (targetInput.favoriteonly) params.favoriteonly = true;
        if (targetInput.dateFrom) params.date_from = targetInput.dateFrom;
        if (targetInput.dateTo) params.date_to = targetInput.dateTo;
        if (targetInput.categoryId && targetInput.categoryId !== 'all') params.category_id = targetInput.categoryId;

        const exitPromise = animateGalleryRowsExit(gallerySlideRef.current, slideDirection);
        void Promise.all([
          ArchiveService.search(params, { signal: controller.signal }),
          exitPromise,
        ])
          .then(([result]) => {
            if (seq !== viewSwitchSeqRef.current || requestId !== archivesRequestIdRef.current) return;
            const data: (Archive | Tankoubon)[] = [...result.data];
            const totalRecordsAdjusted = result.recordsTotal;
            archivesCountRef.current = data.length;
            lastFetchedKeyRef.current = targetKey;
            hideContainerForCommit();
            pendingRowSlideEnterRef.current = slideDirection;
            homeViewModeRef.current = normalized;
            setHomeViewMode(normalized);
            setCurrentPage(targetPage);
            setArchives(data);
            setTotalRecords(totalRecordsAdjusted);
            setTotalPages(Math.ceil(totalRecordsAdjusted / nextPageSize));
            setLoading(false);
            setAutoLoadingMore(false);
          })
          .catch((error) => {
            if (isAbortLikeError(error)) return;
            logger.apiError('switch view mode fetch', error);
            if (seq !== viewSwitchSeqRef.current) return;
            hideContainerForCommit();
            pendingRowSlideEnterRef.current = slideDirection;
            homeViewModeRef.current = normalized;
            setHomeViewMode(normalized);
            setCurrentPage(targetPage);
            setLoading(false);
            setAutoLoadingMore(false);
          });
        return;
      }

      // Switching to category-rows: preload uncached category rows BEFORE committing the view switch
      // so the incoming mode enters 100% populated with ZERO skeleton flash or secondary reload!
      archivesAbortRef.current?.abort();
      const rowCats = enabledCategoriesRef.current;
      const categoryIds = rowCats.map((c) => String(c.id || '').trim()).filter(Boolean);
      const currentInput = fetchInputRef.current;
      const catCacheKey = JSON.stringify({
        categoryRowSize: categoryRowSizeRef.current,
        sortBy: currentInput.sortBy,
        sortOrder: currentInput.sortOrder,
        groupByTanks: currentInput.groupByTanks,
        language: currentInput.language,
        newonly: currentInput.newonly,
        untaggedonly: currentInput.untaggedonly,
        favoriteonly: currentInput.favoriteonly,
        dateFrom: currentInput.dateFrom,
        dateTo: currentInput.dateTo,
        categoryIds,
        categoryRowsRefreshKey: categoryRowsRefreshKeyRef.current,
      });

      const hasCachedCategoryRows =
        lastCategoryRowsKeyRef.current === catCacheKey && categoryRowsCountRef.current > 0;

      if (hasCachedCategoryRows || categoryIds.length === 0) {
        void animateGalleryRowsExit(gallerySlideRef.current, slideDirection).then(() => {
          if (seq !== viewSwitchSeqRef.current) return;
          hideContainerForCommit();
          pendingRowSlideEnterRef.current = slideDirection;
          homeViewModeRef.current = normalized;
          setHomeViewMode(normalized);
          setCurrentPage(0);
          setAutoLoadingMore(false);
          setLoading(false);
          setCategoryRowsLoading(false);
        });
        return;
      }

      const catRequestId = (categoryRowsRequestIdRef.current += 1);
      const catParams: SearchParams = {
        page: 1,
        pageSize: categoryRowSizeRef.current,
        sortby: currentInput.sortBy,
        order: currentInput.sortOrder,
        groupby_tanks: currentInput.groupByTanks,
        lang: currentInput.language,
        category_ids: categoryIds.join(','),
        aggregate_by: 'category',
      };
      if (currentInput.newonly) catParams.newonly = true;
      if (currentInput.untaggedonly) catParams.untaggedonly = true;
      if (currentInput.favoriteonly) catParams.favoriteonly = true;
      if (currentInput.dateFrom) catParams.date_from = currentInput.dateFrom;
      if (currentInput.dateTo) catParams.date_to = currentInput.dateTo;

      const catExitPromise = animateGalleryRowsExit(gallerySlideRef.current, slideDirection);
      void Promise.all([ArchiveService.search(catParams), catExitPromise])
        .then(([result]) => {
          if (seq !== viewSwitchSeqRef.current || catRequestId !== categoryRowsRequestIdRef.current) return;
          const rowData: Record<string, (Archive | Tankoubon)[]> = {};
          for (const cid of categoryIds) rowData[cid] = [];
          for (const group of result.groups ?? []) {
            if (!group.category_id) continue;
            rowData[group.category_id] = group.data || [];
          }
          lastCategoryRowsKeyRef.current = catCacheKey;
          categoryRowsCountRef.current = Object.keys(rowData).length;
          hideContainerForCommit();
          pendingRowSlideEnterRef.current = slideDirection;
          homeViewModeRef.current = normalized;
          setCategoryRows(rowData);
          setCategoryRowsLoading(false);
          setHomeViewMode(normalized);
          setCurrentPage(0);
          setAutoLoadingMore(false);
          setLoading(false);
        })
        .catch((error) => {
          logger.apiError('switch to category-rows fetch', error);
          if (seq !== viewSwitchSeqRef.current) return;
          hideContainerForCommit();
          pendingRowSlideEnterRef.current = slideDirection;
          homeViewModeRef.current = normalized;
          setHomeViewMode(normalized);
          setCurrentPage(0);
          setAutoLoadingMore(false);
          setLoading(false);
          setCategoryRowsLoading(false);
        });
    };

    const handleFreezeCapture = () => {
      armPendingGalleryShutter();
    };

    const handleCategorySwitch = (payload?: string | HomeCategorySwitchPayload) => {
      const targetCatId =
        typeof payload === 'string'
          ? payload || 'all'
          : payload?.categoryId || 'all';
      const wipeDirection: 'forward' | 'backward' =
        typeof payload === 'object' && payload?.direction ? payload.direction : 'forward';
      const currentInput = fetchInputRef.current;
      if (targetCatId === currentInput.categoryId) {
        return;
      }

      const seq = (viewSwitchSeqRef.current += 1);
      const preservedQuery = currentInput.searchQuery;
      const targetIsCategoryRows =
        !preservedQuery && targetCatId === 'all' && homeViewModeRef.current === 'category-rows';
      clearPendingShutter();

      if (targetIsCategoryRows) {
        archivesAbortRef.current?.abort();
        if (categoryRowsCountRef.current > 0) {
          void runScopedRowSlideSwap(
            'gallery',
            wipeDirection,
            () => {
              flushSync(() => {
                setCategoryId('all');
                setCurrentPage(0);
                setLoading(false);
                setAutoLoadingMore(false);
              });
              if (mainScrollRef.current) {
                mainScrollRef.current.scrollTop = 0;
                liveScrollTopRef.current = 0;
                updateHomeScrollTop(0);
              }
            },
            () => seq === viewSwitchSeqRef.current
          );
          return;
        }
        armPendingGalleryShutter({ direction: wipeDirection, label: '00 / LIBRARY' });
        setCategoryId('all');
        setCurrentPage(0);
        setLoading(false);
        setCategoryRowsLoading(true);
        return;
      }

      // Fetch target category archives (preserving active search query & smart filters!) in background
      // while keeping old gallery steady, pre-warm first covers, then reveal synchronously under the directional wipe.
      const requestId = (archivesRequestIdRef.current += 1);
      archivesAbortRef.current?.abort();
      const controller = new AbortController();
      archivesAbortRef.current = controller;

      const nextPageSize = resolvePageSize(homeViewModeRef.current, targetCatId, preservedQuery);
      const targetInput = {
        ...currentInput,
        searchQuery: preservedQuery,
        categoryId: targetCatId,
        page: 0,
        pageSize: nextPageSize,
      };
      const targetKey = JSON.stringify(targetInput);
      const params: SearchParams = {
        page: 1,
        pageSize: nextPageSize,
        sortby: targetInput.sortBy,
        order: targetInput.sortOrder,
        groupby_tanks: targetInput.groupByTanks,
        lang: targetInput.language,
      };
      if (targetInput.searchQuery) params.filter = targetInput.searchQuery;
      if (targetInput.newonly) params.newonly = true;
      if (targetInput.untaggedonly) params.untaggedonly = true;
      if (targetInput.favoriteonly) params.favoriteonly = true;
      if (targetInput.dateFrom) params.date_from = targetInput.dateFrom;
      if (targetInput.dateTo) params.date_to = targetInput.dateTo;
      if (targetCatId !== 'all') params.category_id = targetCatId;

      void ArchiveService.search(params, { signal: controller.signal })
        .then(async (result) => {
          if (seq !== viewSwitchSeqRef.current || requestId !== archivesRequestIdRef.current) return;
          const data: (Archive | Tankoubon)[] = [...result.data];
          const totalRecordsAdjusted = result.recordsTotal;

          if (typeof window !== 'undefined') {
            const coverUrls = data
              .slice(0, 6)
              .map((item) => {
                const assets = 'assets' in item ? item.assets : undefined;
                const coverId = assets?.cover;
                return coverId ? `/api/assets/${coverId}` : null;
              })
              .filter((url): url is string => Boolean(url));
            if (coverUrls.length > 0) {
              await Promise.race([
                Promise.all(
                  coverUrls.map(
                    (url) =>
                      new Promise<void>((res) => {
                        const im = new window.Image();
                        im.onload = () => res();
                        im.onerror = () => res();
                        im.src = url;
                      })
                  )
                ),
                new Promise<void>((res) => window.setTimeout(res, 200)),
              ]);
            }
          }

          if (seq !== viewSwitchSeqRef.current || requestId !== archivesRequestIdRef.current) return;
          archivesCountRef.current = data.length;
          lastFetchedKeyRef.current = targetKey;
          const wipeScope = archiveListSlideRef.current ? 'archive-list' : 'gallery';
          void runScopedRowSlideSwap(
            wipeScope,
            wipeDirection,
            () => {
              flushSync(() => {
                setCategoryId(targetCatId);
                setCurrentPage(0);
                setArchives(data);
                setTotalRecords(totalRecordsAdjusted);
                setTotalPages(Math.ceil(totalRecordsAdjusted / nextPageSize));
                setLoading(false);
                setAutoLoadingMore(false);
              });
              if (mainScrollRef.current) {
                mainScrollRef.current.scrollTop = 0;
                liveScrollTopRef.current = 0;
                updateHomeScrollTop(0);
              }
            },
            () => seq === viewSwitchSeqRef.current && requestId === archivesRequestIdRef.current
          );
        })
        .catch((error) => {
          if (isAbortLikeError(error)) return;
          logger.apiError('switch category fetch', error);
          if (seq !== viewSwitchSeqRef.current) return;
          setCategoryId(targetCatId);
          setCurrentPage(0);
          setLoading(false);
          setAutoLoadingMore(false);
        });
    };

    const handleSearchSubmit = (payload?: HomeSearchSubmitPayload) => {
      const nextQuery = (payload?.query ?? '').trim();
      const currentInput = fetchInputRef.current;
      const nextCategoryId = currentInput.categoryId;
      const nextSortBy = nextQuery
        ? (currentInput.sortBy === DEFAULT_SEARCH_SORT_BY && !currentInput.searchQuery
            ? 'relevance'
            : currentInput.sortBy)
        : (currentInput.sortBy === 'relevance' ? DEFAULT_SEARCH_SORT_BY : currentInput.sortBy);

      const seq = (viewSwitchSeqRef.current += 1);
      const targetIsCategoryRows =
        !nextQuery && nextCategoryId === 'all' && homeViewModeRef.current === 'category-rows';
      clearPendingShutter();

      if (targetIsCategoryRows) {
        archivesAbortRef.current?.abort();
        if (categoryRowsCountRef.current > 0) {
          void runScopedRowSlideSwap(
            'gallery',
            'backward',
            () => {
              flushSync(() => {
                setSearchQuery('');
                setSortBy(nextSortBy);
                setCurrentPage(0);
                setLoading(false);
                setAutoLoadingMore(false);
              });
              if (mainScrollRef.current) {
                mainScrollRef.current.scrollTop = 0;
                liveScrollTopRef.current = 0;
                updateHomeScrollTop(0);
              }
            },
            () => seq === viewSwitchSeqRef.current
          );
          return;
        }
        armPendingGalleryShutter({ direction: 'backward', label: '00 / LIBRARY' });
        setSearchQuery('');
        setSortBy(nextSortBy);
        setCurrentPage(0);
        setLoading(false);
        setCategoryRowsLoading(true);
        return;
      }

      const requestId = (archivesRequestIdRef.current += 1);
      archivesAbortRef.current?.abort();
      const controller = new AbortController();
      archivesAbortRef.current = controller;

      const nextPageSize = resolvePageSize(homeViewModeRef.current, nextCategoryId, nextQuery);
      const targetInput = {
        ...currentInput,
        searchQuery: nextQuery,
        sortBy: nextSortBy,
        categoryId: nextCategoryId,
        page: 0,
        pageSize: nextPageSize,
      };
      const targetKey = JSON.stringify(targetInput);
      const params: SearchParams = {
        page: 1,
        pageSize: nextPageSize,
        sortby: targetInput.sortBy,
        order: targetInput.sortOrder,
        groupby_tanks: targetInput.groupByTanks,
        lang: targetInput.language,
      };
      if (targetInput.searchQuery) params.filter = targetInput.searchQuery;
      if (targetInput.newonly) params.newonly = true;
      if (targetInput.untaggedonly) params.untaggedonly = true;
      if (targetInput.favoriteonly) params.favoriteonly = true;
      if (targetInput.dateFrom) params.date_from = targetInput.dateFrom;
      if (targetInput.dateTo) params.date_to = targetInput.dateTo;
      if (nextCategoryId && nextCategoryId !== 'all') params.category_id = nextCategoryId;

      void ArchiveService.search(params, { signal: controller.signal })
        .then(async (result) => {
          if (seq !== viewSwitchSeqRef.current || requestId !== archivesRequestIdRef.current) return;
          const data: (Archive | Tankoubon)[] = [...result.data];
          const totalRecordsAdjusted = result.recordsTotal;

          if (typeof window !== 'undefined') {
            const coverUrls = data
              .slice(0, 6)
              .map((item) => {
                const assets = 'assets' in item ? item.assets : undefined;
                const coverId = assets?.cover;
                return coverId ? `/api/assets/${coverId}` : null;
              })
              .filter((url): url is string => Boolean(url));
            if (coverUrls.length > 0) {
              await Promise.race([
                Promise.all(
                  coverUrls.map(
                    (url) =>
                      new Promise<void>((res) => {
                        const im = new window.Image();
                        im.onload = () => res();
                        im.onerror = () => res();
                        im.src = url;
                      })
                  )
                ),
                new Promise<void>((res) => window.setTimeout(res, 200)),
              ]);
            }
          }

          if (seq !== viewSwitchSeqRef.current || requestId !== archivesRequestIdRef.current) return;
          archivesCountRef.current = data.length;
          lastFetchedKeyRef.current = targetKey;
          const wipeScope = archiveListSlideRef.current ? 'archive-list' : 'gallery';
          void runScopedRowSlideSwap(
            wipeScope,
            nextQuery ? 'forward' : 'backward',
            () => {
              flushSync(() => {
                setSearchQuery(nextQuery);
                setSortBy(nextSortBy);
                setCurrentPage(0);
                setArchives(data);
                setTotalRecords(totalRecordsAdjusted);
                setTotalPages(Math.ceil(totalRecordsAdjusted / nextPageSize));
                setLoading(false);
                setAutoLoadingMore(false);
              });
              if (mainScrollRef.current) {
                mainScrollRef.current.scrollTop = 0;
                liveScrollTopRef.current = 0;
                updateHomeScrollTop(0);
              }
            },
            () => seq === viewSwitchSeqRef.current && requestId === archivesRequestIdRef.current
          );
        })
        .catch((error) => {
          if (isAbortLikeError(error)) return;
          logger.apiError('submit search fetch', error);
          if (seq !== viewSwitchSeqRef.current) return;
          setSearchQuery(nextQuery);
          setSortBy(nextSortBy);
          setCurrentPage(0);
          setLoading(false);
          setAutoLoadingMore(false);
        });
    };

    const handleSmartFilterSwitch = (payload?: HomeSmartFilterSwitchPayload) => {
      if (!payload) return;
      const currentInput = fetchInputRef.current;
      const wipeDirection: 'forward' | 'backward' = payload.direction ?? 'forward';
      const nextQuery = payload.query ?? '';
      const rawNextSortBy = payload.sortBy ? normalizeSearchSortBy(payload.sortBy, currentInput.sortBy) : currentInput.sortBy;
      const nextSortBy = !nextQuery && rawNextSortBy === 'relevance' ? DEFAULT_SEARCH_SORT_BY : rawNextSortBy;
      const nextSortOrder = payload.sortOrder || currentInput.sortOrder;
      const nextCategoryId = currentInput.categoryId;

      const seq = (viewSwitchSeqRef.current += 1);
      const targetIsCategoryRows = !nextQuery && nextCategoryId === 'all' && homeViewModeRef.current === 'category-rows';
      clearPendingShutter();

      if (targetIsCategoryRows) {
        archivesAbortRef.current?.abort();
        armPendingGalleryShutter({ direction: wipeDirection, label: payload.label || 'FILTER / MATRIX' });
        setSearchQuery(nextQuery);
        setSortBy(nextSortBy);
        setSortOrder(nextSortOrder);
        setNewonly(payload.newonly);
        setUntaggedonly(payload.untaggedonly);
        setDateFrom(payload.dateFrom);
        setDateTo(payload.dateTo);
        setCurrentPage(0);
        return;
      }

      const requestId = (archivesRequestIdRef.current += 1);
      archivesAbortRef.current?.abort();
      const controller = new AbortController();
      archivesAbortRef.current = controller;

      const nextPageSize = resolvePageSize(homeViewModeRef.current, nextCategoryId, nextQuery);
      const targetInput = {
        ...currentInput,
        searchQuery: nextQuery,
        sortBy: nextSortBy,
        sortOrder: nextSortOrder,
        newonly: payload.newonly,
        untaggedonly: payload.untaggedonly,
        dateFrom: payload.dateFrom,
        dateTo: payload.dateTo,
        categoryId: nextCategoryId,
        page: 0,
        pageSize: nextPageSize,
      };
      const targetKey = JSON.stringify(targetInput);
      const params: SearchParams = {
        page: 1,
        pageSize: nextPageSize,
        sortby: targetInput.sortBy,
        order: targetInput.sortOrder,
        groupby_tanks: targetInput.groupByTanks,
        lang: targetInput.language,
      };
      if (targetInput.searchQuery) params.filter = targetInput.searchQuery;
      if (targetInput.newonly) params.newonly = true;
      if (targetInput.untaggedonly) params.untaggedonly = true;
      if (targetInput.favoriteonly) params.favoriteonly = true;
      if (targetInput.dateFrom) params.date_from = targetInput.dateFrom;
      if (targetInput.dateTo) params.date_to = targetInput.dateTo;
      if (nextCategoryId !== 'all') params.category_id = nextCategoryId;

      void ArchiveService.search(params, { signal: controller.signal })
        .then(async (result) => {
          if (seq !== viewSwitchSeqRef.current || requestId !== archivesRequestIdRef.current) return;
          const data: (Archive | Tankoubon)[] = [...result.data];
          const totalRecordsAdjusted = result.recordsTotal;

          if (typeof window !== 'undefined') {
            const coverUrls = data
              .slice(0, 6)
              .map((item) => {
                const assets = 'assets' in item ? item.assets : undefined;
                const coverId = assets?.cover;
                return coverId ? `/api/assets/${coverId}` : null;
              })
              .filter((url): url is string => Boolean(url));
            if (coverUrls.length > 0) {
              await Promise.race([
                Promise.all(
                  coverUrls.map(
                    (url) =>
                      new Promise<void>((res) => {
                        const im = new window.Image();
                        im.onload = () => res();
                        im.onerror = () => res();
                        im.src = url;
                      })
                  )
                ),
                new Promise<void>((res) => window.setTimeout(res, 200)),
              ]);
            }
          }

          if (seq !== viewSwitchSeqRef.current || requestId !== archivesRequestIdRef.current) return;
          archivesCountRef.current = data.length;
          lastFetchedKeyRef.current = targetKey;
          const wipeScope = archiveListSlideRef.current ? 'archive-list' : 'gallery';
          void runScopedRowSlideSwap(
            wipeScope,
            wipeDirection,
            () => {
              flushSync(() => {
                setSearchQuery(nextQuery);
                setSortBy(nextSortBy);
                setSortOrder(nextSortOrder);
                setNewonly(payload.newonly);
                setUntaggedonly(payload.untaggedonly);
                setDateFrom(payload.dateFrom);
                setDateTo(payload.dateTo);
                setCategoryId(nextCategoryId);
                setCurrentPage(0);
                setArchives(data);
                setTotalRecords(totalRecordsAdjusted);
                setTotalPages(Math.ceil(totalRecordsAdjusted / nextPageSize));
                setLoading(false);
                setAutoLoadingMore(false);
              });
              if (mainScrollRef.current) {
                mainScrollRef.current.scrollTop = 0;
                liveScrollTopRef.current = 0;
                updateHomeScrollTop(0);
              }
            },
            () => seq === viewSwitchSeqRef.current && requestId === archivesRequestIdRef.current
          );
        })
        .catch((error) => {
          if (isAbortLikeError(error)) return;
          logger.apiError('switch smart filter fetch', error);
          if (seq !== viewSwitchSeqRef.current) return;
          setSearchQuery(nextQuery);
          setSortBy(nextSortBy);
          setSortOrder(nextSortOrder);
          setNewonly(payload.newonly);
          setUntaggedonly(payload.untaggedonly);
          setDateFrom(payload.dateFrom);
          setDateTo(payload.dateTo);
          setCurrentPage(0);
          setLoading(false);
          setAutoLoadingMore(false);
        });
    };

    appEvents.on(AppEvents.HOME_VIEW_MODE_CHANGE, handleHomeViewModeChange);
    appEvents.on(AppEvents.HOME_FREEZE_CAPTURE, handleFreezeCapture);
    appEvents.on(AppEvents.HOME_CATEGORY_SWITCH, handleCategorySwitch);
    appEvents.on(AppEvents.HOME_SEARCH_SUBMIT, handleSearchSubmit);
    appEvents.on(AppEvents.HOME_SMART_FILTER_SWITCH, handleSmartFilterSwitch);
    return () => {
      appEvents.off(AppEvents.HOME_VIEW_MODE_CHANGE, handleHomeViewModeChange);
      appEvents.off(AppEvents.HOME_FREEZE_CAPTURE, handleFreezeCapture);
      appEvents.off(AppEvents.HOME_CATEGORY_SWITCH, handleCategorySwitch);
      appEvents.off(AppEvents.HOME_SEARCH_SUBMIT, handleSearchSubmit);
      appEvents.off(AppEvents.HOME_SMART_FILTER_SWITCH, handleSmartFilterSwitch);
    };
  }, [armPendingGalleryShutter, clearPendingShutter, pageSize, resolvePageSize, runScopedRowSlideSwap]);

  // Sync state -> URL cleanly via history.replaceState (synchronous Next.js useSearchParams update, zero router ping-pong loop)
  useEffect(() => {
    if (!isInitialized) return;
    if (hydratingFromUrlRef.current) {
      hydratingFromUrlRef.current = false;
      return;
    }

    const { urlSearch, urlPath } = buildCurrentUrlInfo();
    if (typeof window === 'undefined') return;
    const currentSearch = window.location.search.replace(/^\?/, '');
    if (currentSearch !== urlSearch) {
      lastPushedUrlSearchRef.current = urlSearch;
      lastHydratedUrlSearchRef.current = urlSearch;
      window.history.replaceState(window.history.state, '', urlPath);
      window.dispatchEvent(new Event('rhine-url-sync'));
    }
  }, [buildCurrentUrlInfo, isInitialized]);

  const fetchInputKey = useMemo(() => JSON.stringify(debouncedFetchInput), [debouncedFetchInput]);

  // Fetch archives on filter change (reusing cached list across list <-> masonry/tweet/channel & snapshot returns)
  useEffect(() => {
    if (typeof window === 'undefined' || !isInitialized || !showArchiveFeed) return;
    if (lastFetchedKeyRef.current === fetchInputKey && archivesCountRef.current > 0) {
      return;
    }
    const isAppend = isContinuousFeed && debouncedFetchInput.page > 0;
    lastFetchedKeyRef.current = fetchInputKey;
    fetchArchives(debouncedFetchInput, { append: isAppend });
  }, [debouncedFetchInput, fetchArchives, fetchInputKey, isContinuousFeed, isInitialized, showArchiveFeed]);

  useEffect(() => {
    if (!isInitialized) return;
    if (!showArchiveFeed) setLoading(false);
  }, [isInitialized, showArchiveFeed]);

  // Load metadata plugins when batch edit opens
  useEffect(() => {
    if (!batchEditOpen) return;
    loadMetadataPlugins();
  }, [batchEditOpen, loadMetadataPlugins]);

  // Random recommendations for category-rows view
  useEffect(() => {
    if (typeof window === 'undefined' || !isInitialized) return;
    if (!showCategoryRowsView) return;
    if (lastRandomKeyRef.current === randomKey) return;
    lastRandomKeyRef.current = randomKey;
    const cached = randomArchivesCache.get(randomKey);
    if (cached) {
      setRandomArchives(cached);
      setRandomLoading(false);
      return;
    }
    setRandomArchives([]);
    fetchRandomArchives();
  }, [fetchRandomArchives, isInitialized, randomKey, showCategoryRowsView]);

  // Event listeners: upload completed, archives refresh, search reset
  const refreshAllData = useCallback(() => {
    clearHomeSnapshot();
    lastFetchedKeyRef.current = '';
    if (showArchiveFeed) {
      if (isContinuousFeed) {
        setAutoLoadingMore(false);
        setArchives([]);
        setCurrentPage(0);
        if (fetchInputRef.current.page === 0) {
          fetchArchives({ ...fetchInputRef.current, page: 0 }, { append: false });
        }
      } else {
        fetchArchives(fetchInputRef.current, { append: false });
      }
    } else {
      setCategoryRowsRefreshKey((prev) => prev + 1);
    }
    if (!searchQuery && homeViewMode === 'category-rows') fetchRandomArchives({ force: true });
  }, [fetchArchives, fetchRandomArchives, isContinuousFeed, homeViewMode, searchQuery, showArchiveFeed]);

  // Apple Photos / UICollectionView spring deletion & FLIP reflow + next-page tail slide-in
  const archivesRef = useRef(archives);
  useEffect(() => {
    archivesRef.current = archives;
  }, [archives]);

  const animateRemoveItemWithPhotosReflow = useCallback(async (itemKey: string) => {
    clearHomeSnapshot();
    const root = mainScrollRef.current;
    const escapedKey =
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(itemKey)
        : itemKey.replace(/"/g, '\\"');
    const targetNode = root?.querySelector<HTMLElement>(`[data-rhine-item-key="${escapedKey}"]`) ?? null;
    const reduceMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    // Kick off target shrink & fade (Apple Photos exit) while simultaneously fetching 1 replacement item from next page
    const exitPromise =
      targetNode && !reduceMotion && typeof targetNode.animate === 'function'
        ? targetNode
            .animate(
              [
                { opacity: 1, transform: 'scale(1)', filter: 'blur(0px)' },
                { opacity: 0, transform: 'scale(0.82)', filter: 'blur(2px)' },
              ],
              { duration: 220, easing: 'cubic-bezier(0.32, 0.72, 0, 1)', fill: 'forwards' }
            )
            .finished.catch(() => {})
        : Promise.resolve();

    let replacementItem: Archive | Tankoubon | null = null;
    const currentInput = fetchInputRef.current;
    const currentList = archivesRef.current;
    const remainingKeys = new Set(currentList.map(getHomeItemKey));
    remainingKeys.delete(itemKey);

    const fetchReplacementPromise = (async () => {
      if (!showArchiveFeed) return;
      try {
        const params: SearchParams = {
          page: currentInput.page + 1,
          pageSize,
          sortby: currentInput.sortBy,
          order: currentInput.sortOrder,
          groupby_tanks: currentInput.groupByTanks,
          lang: currentInput.language,
        };
        if (currentInput.searchQuery) params.filter = currentInput.searchQuery;
        if (currentInput.newonly) params.newonly = true;
        if (currentInput.untaggedonly) params.untaggedonly = true;
        if (currentInput.favoriteonly) params.favoriteonly = true;
        if (currentInput.dateFrom) params.date_from = currentInput.dateFrom;
        if (currentInput.dateTo) params.date_to = currentInput.dateTo;
        if (currentInput.categoryId && currentInput.categoryId !== 'all') {
          params.category_id = currentInput.categoryId;
        }
        const res = await ArchiveService.search(params);
        const fresh = (res.data || []).find((entry) => {
          const k = getHomeItemKey(entry);
          return k !== itemKey && !remainingKeys.has(k);
        });
        if (fresh) {
          replacementItem = fresh;
        }
      } catch {
        // Best-effort tail backfill; local removal still succeeds cleanly
      }
    })();

    await Promise.all([exitPromise, fetchReplacementPromise]);

    // Step 2 (FLIP First): capture rects of every visible sibling card BEFORE removing the target item
    const firstRects = new Map<string, DOMRect>();
    if (root && !reduceMotion) {
      root.querySelectorAll<HTMLElement>('[data-rhine-item-key]').forEach((el) => {
        const k = el.dataset.rhineItemKey;
        if (k && k !== itemKey) {
          firstRects.set(k, el.getBoundingClientRect());
        }
      });
    }

    const incomingKey = replacementItem ? getHomeItemKey(replacementItem) : null;

    // Commit DOM mutation synchronously so Last rects can be measured immediately in the same frame
    flushSync(() => {
      setArchives((prev) => {
        const filtered = prev.filter((entry) => getHomeItemKey(entry) !== itemKey);
        if (replacementItem && incomingKey && !filtered.some((entry) => getHomeItemKey(entry) === incomingKey)) {
          return [...filtered, replacementItem];
        }
        return filtered;
      });
      setCategoryRows((prev) => {
        const next: Record<string, (Archive | Tankoubon)[]> = {};
        for (const [cid, list] of Object.entries(prev)) {
          next[cid] = list.filter((entry) => getHomeItemKey(entry) !== itemKey);
        }
        return next;
      });
      setRandomArchives((prev) => prev.filter((entry) => getHomeItemKey(entry) !== itemKey));
      setTotalRecords((prev) => {
        const nextTotal = Math.max(0, prev - 1);
        setTotalPages(Math.ceil(nextTotal / pageSize));
        return nextTotal;
      });
    });

    // Step 3 (FLIP Invert & Play): glide shifted siblings with Apple Photos spring, then slide replacement card in from right
    if (root && !reduceMotion) {
      let waveIdx = 0;
      root.querySelectorAll<HTMLElement>('[data-rhine-item-key]').forEach((el) => {
        const k = el.dataset.rhineItemKey;
        if (!k || typeof el.animate !== 'function') return;

        if (incomingKey && k === incomingKey) {
          el.animate(
            [
              { opacity: 0, transform: 'translate3d(44px, 0, 0) scale(0.94)' },
              { opacity: 1, transform: 'translate3d(0, 0, 0) scale(1)' },
            ],
            {
              duration: 380,
              delay: 140,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
              fill: 'both',
            }
          );
          return;
        }

        const first = firstRects.get(k);
        if (!first) return;
        const last = el.getBoundingClientRect();
        const dx = first.left - last.left;
        const dy = first.top - last.top;
        if (Math.abs(dx) < 1 && Math.abs(dy) < 1) return;

        const delay = Math.min(waveIdx * 16, 120);
        waveIdx += 1;
        el.animate(
          [
            { transform: `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)` },
            { transform: 'translate3d(0, 0, 0)' },
          ],
          {
            duration: 400,
            delay,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'backwards',
          }
        );
      });
    }
  }, [pageSize, showArchiveFeed]);

  // Handle single-item delete or edit save (Apple Photos reflow when leaving untaggedonly / deleted; in-place patch otherwise)
  useEffect(() => {
    const handleArchiveItemMutated = (payload?: ArchiveItemMutatedPayload) => {
      if (!payload?.id) return;
      const itemKey = `${payload.type}:${payload.id}`;

      if (payload.action === 'deleted') {
        void animateRemoveItemWithPhotosReflow(itemKey);
        return;
      }

      const hasTagsNow = Boolean(payload.tags && payload.tags.trim().length > 0);
      if (fetchInputRef.current.untaggedonly && hasTagsNow) {
        void animateRemoveItemWithPhotosReflow(itemKey);
        return;
      }

      // In-place silent patch when item remains in the current view (no full-page wipe)
      const patchEntry = (entry: Archive | Tankoubon): Archive | Tankoubon => {
        if (getHomeItemKey(entry) !== itemKey) return entry;
        return {
          ...entry,
          ...(payload.title ? { title: payload.title } : {}),
          ...(typeof payload.summary === 'string' ? { description: payload.summary } : {}),
          ...(typeof payload.tags === 'string' ? { tags: payload.tags } : {}),
        };
      };
      setArchives((prev) => prev.map(patchEntry));
      setRandomArchives((prev) => prev.map(patchEntry));
      setCategoryRows((prev) => {
        const next: Record<string, (Archive | Tankoubon)[]> = {};
        for (const [cid, list] of Object.entries(prev)) {
          next[cid] = list.map(patchEntry);
        }
        return next;
      });
    };

    appEvents.on(AppEvents.ARCHIVE_ITEM_MUTATED, handleArchiveItemMutated);
    return () => {
      appEvents.off(AppEvents.ARCHIVE_ITEM_MUTATED, handleArchiveItemMutated);
    };
  }, [animateRemoveItemWithPhotosReflow]);

  // Scoped directional ridge wipe strictly below the `所有归档` dividing hairline when changing sort
  const runScopedSortChange = useCallback(
    (nextSortBy: string, nextSortOrder: string, direction: 'forward' | 'backward') => {
      const normalizedSortBy = normalizeSearchSortBy(nextSortBy, DEFAULT_SEARCH_SORT_BY);
      const currentInput = fetchInputRef.current;
      if (normalizedSortBy === currentInput.sortBy && nextSortOrder === currentInput.sortOrder) {
        return;
      }

      const seq = (viewSwitchSeqRef.current += 1);
      const requestId = (archivesRequestIdRef.current += 1);
      archivesAbortRef.current?.abort();
      const controller = new AbortController();
      archivesAbortRef.current = controller;

      const targetInput = {
        ...currentInput,
        sortBy: normalizedSortBy,
        sortOrder: nextSortOrder,
        page: 0,
      };
      const targetKey = JSON.stringify(targetInput);
      const params: SearchParams = {
        page: 1,
        pageSize,
        sortby: targetInput.sortBy,
        order: targetInput.sortOrder,
        groupby_tanks: targetInput.groupByTanks,
        lang: targetInput.language,
      };
      if (targetInput.searchQuery) params.filter = targetInput.searchQuery;
      if (targetInput.newonly) params.newonly = true;
      if (targetInput.untaggedonly) params.untaggedonly = true;
      if (targetInput.favoriteonly) params.favoriteonly = true;
      if (targetInput.dateFrom) params.date_from = targetInput.dateFrom;
      if (targetInput.dateTo) params.date_to = targetInput.dateTo;
      if (targetInput.categoryId && targetInput.categoryId !== 'all') {
        params.category_id = targetInput.categoryId;
      }

      void ArchiveService.search(params, { signal: controller.signal })
        .then(async (result) => {
          if (seq !== viewSwitchSeqRef.current || requestId !== archivesRequestIdRef.current) return;
          const data: (Archive | Tankoubon)[] = [...result.data];
          const totalRecordsAdjusted = result.recordsTotal;

          if (typeof window !== 'undefined') {
            const coverUrls = data
              .slice(0, 6)
              .map((item) => {
                const assets = 'assets' in item ? item.assets : undefined;
                const coverId = assets?.cover;
                return coverId ? `/api/assets/${coverId}` : null;
              })
              .filter((url): url is string => Boolean(url));
            if (coverUrls.length > 0) {
              await Promise.race([
                Promise.all(
                  coverUrls.map(
                    (url) =>
                      new Promise<void>((res) => {
                        const im = new window.Image();
                        im.onload = () => res();
                        im.onerror = () => res();
                        im.src = url;
                      })
                  )
                ),
                new Promise<void>((res) => window.setTimeout(res, 180)),
              ]);
            }
          }

          if (seq !== viewSwitchSeqRef.current || requestId !== archivesRequestIdRef.current) return;
          archivesCountRef.current = data.length;
          lastFetchedKeyRef.current = targetKey;
          void runScopedRowSlideSwap(
            'archive-list',
            direction,
            () => {
              flushSync(() => {
                setSortBy(normalizedSortBy);
                setSortOrder(nextSortOrder);
                setCurrentPage(0);
                setArchives(data);
                setTotalRecords(totalRecordsAdjusted);
                setTotalPages(Math.ceil(totalRecordsAdjusted / pageSize));
                setLoading(false);
                setAutoLoadingMore(false);
              });
            },
            () => seq === viewSwitchSeqRef.current && requestId === archivesRequestIdRef.current
          );
        })
        .catch((error) => {
          if (isAbortLikeError(error)) return;
          logger.apiError('sort archives fetch', error);
          if (seq !== viewSwitchSeqRef.current) return;
          setSortBy(normalizedSortBy);
          setSortOrder(nextSortOrder);
          setCurrentPage(0);
        });
    },
    [pageSize, runScopedRowSlideSwap]
  );

  const handleSortByChange = useCallback(
    (nextSortBy: string) => {
      const prevIdx = HOME_SORT_BY_ORDER.indexOf(sortBy as (typeof HOME_SORT_BY_ORDER)[number]);
      const nextIdx = HOME_SORT_BY_ORDER.indexOf(nextSortBy as (typeof HOME_SORT_BY_ORDER)[number]);
      // Top -> Bottom = upward wipe ('forward'); Bottom -> Top = downward wipe ('backward')
      const direction: 'forward' | 'backward' =
        prevIdx >= 0 && nextIdx >= 0 && nextIdx < prevIdx ? 'backward' : 'forward';
      runScopedSortChange(nextSortBy, sortOrder, direction);
    },
    [runScopedSortChange, sortBy, sortOrder]
  );

  const handleSortOrderChange = useCallback(
    (nextSortOrder: string) => {
      const prevIdx = HOME_SORT_ORDER_LIST.indexOf(sortOrder as (typeof HOME_SORT_ORDER_LIST)[number]);
      const nextIdx = HOME_SORT_ORDER_LIST.indexOf(nextSortOrder as (typeof HOME_SORT_ORDER_LIST)[number]);
      const direction: 'forward' | 'backward' =
        prevIdx >= 0 && nextIdx >= 0 && nextIdx < prevIdx ? 'backward' : 'forward';
      runScopedSortChange(sortBy, nextSortOrder, direction);
    },
    [runScopedSortChange, sortBy, sortOrder]
  );

  useEffect(() => {
    const handleSearchReset = () => {
      setSearchQuery('');
      setCategoryId('all');
      setSortBy(DEFAULT_SEARCH_SORT_BY);
      setSortOrder('desc');
      setNewonly(false);
      setUntaggedonly(false);
      setFavoriteonly(false);
      setDateFrom('');
      setDateTo('');
      setGroupByTanks(true);
      setCurrentPage(0);
    };
    appEvents.on(AppEvents.UPLOAD_COMPLETED, refreshAllData);
    appEvents.on(AppEvents.ARCHIVES_REFRESH, refreshAllData);
    appEvents.on(AppEvents.SEARCH_RESET, handleSearchReset);
    return () => {
      appEvents.off(AppEvents.UPLOAD_COMPLETED, refreshAllData);
      appEvents.off(AppEvents.ARCHIVES_REFRESH, refreshAllData);
      appEvents.off(AppEvents.SEARCH_RESET, handleSearchReset);
    };
  }, [refreshAllData]);

  // Load categories (skip network fetch when restored from live in-memory snapshot)
  useEffect(() => {
    if (initialSnapshot && initialSnapshot.categories.length > 0) {
      return;
    }
    let cancelled = false;
    const loadCategories = async () => {
      try {
        setCategoriesLoading(true);
        const cats = await CategoryService.getAllCategories();
        if (cancelled) return;
        setCategories(cats);
      } catch (error) {
        if (!cancelled) logger.apiError('fetch categories', error);
      } finally {
        if (!cancelled) setCategoriesLoading(false);
      }
    };
    if (typeof window !== 'undefined') loadCategories();
    return () => { cancelled = true; };
  }, [initialSnapshot]);

  // Filter popover anchored to the Filter icon button
  useEffect(() => {
    const handleFilterOpen = (payload?: {
      anchorRect?: { left: number; top: number; width: number; height: number };
    }) => {
      if (payload?.anchorRect) {
        setFilterAnchorRect(payload.anchorRect);
      }
      setFilterDialogOpen((prev) => !prev);
    };
    appEvents.on(AppEvents.FILTER_OPEN, handleFilterOpen);
    return () => appEvents.off(AppEvents.FILTER_OPEN, handleFilterOpen);
  }, []);

  const handleSearch = useCallback((params: {
    query?: string;
    sortBy?: string;
    sortOrder?: string;
    dateFrom?: string;
    dateTo?: string;
    newonly?: boolean;
    untaggedonly?: boolean;
    favoriteonly?: boolean;
    groupby_tanks?: boolean;
    category_id?: string;
  }) => {
    armPendingGalleryShutter();
    const hasQueryParam = typeof params.query === 'string';
    if (hasQueryParam) {
      setSearchQuery(params.query ?? '');
    }
    if (params.sortBy) {
      setSortBy(normalizeSearchSortBy(params.sortBy, DEFAULT_SEARCH_SORT_BY));
    } else if (params.query) {
      setSortBy('relevance');
    }
    if (params.sortOrder) setSortOrder(params.sortOrder);
    if (typeof params.dateFrom === 'string') setDateFrom(params.dateFrom);
    if (typeof params.dateTo === 'string') setDateTo(params.dateTo);
    if (typeof params.newonly === 'boolean') setNewonly(params.newonly);
    if (typeof params.untaggedonly === 'boolean') setUntaggedonly(params.untaggedonly);
    if (typeof params.favoriteonly === 'boolean') setFavoriteonly(params.favoriteonly);
    if (typeof params.groupby_tanks === 'boolean') setGroupByTanks(params.groupby_tanks);
    if ('category_id' in params) setCategoryId(params.category_id || 'all');
    setCurrentPage(0);
    setFilterDialogOpen(false);
  }, [armPendingGalleryShutter]);

  const enabledCategories = useMemo(() => {
    return categories
      .filter((category) => category.enabled)
      .sort((a, b) => {
        if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
        return a.name.localeCompare(b.name);
      });
  }, [categories]);

  useEffect(() => {
    enabledCategoriesRef.current = enabledCategories;
  }, [enabledCategories]);

  useEffect(() => {
    return () => {
      clearPendingShutter();
    };
  }, [clearPendingShutter]);

  const handleQuickViewMode = useCallback((nextMode: HomeViewMode) => {
    appEvents.emit(AppEvents.HOME_VIEW_MODE_CHANGE, nextMode);
  }, []);

  // Trigger incoming Apple accelerating staggered row slide SYNCHRONOUSLY before first paint
  // (NEVER delayed in rAF!) so Frame 0 starts cleanly off-axis at opacity 0 with ZERO 1-frame flash!
  const categoryRowsKeysCount = Object.keys(categoryRows).length;
  useLayoutEffect(() => {
    const dir = pendingRowSlideEnterRef.current;
    if (!dir) return;
    const container = gallerySlideRef.current;
    if (!container) return;
    if (showArchiveFeed && loading && archives.length === 0) return;
    if (showCategoryRowsView && categoryRowsLoading && categoryRowsKeysCount === 0 && randomArchives.length === 0) return;

    pendingRowSlideEnterRef.current = null;
    // Restore visibility & clear any opacity BEFORE triggering animateGalleryRowsEnter so
    // Chromium never sees a Backdrop Root on Frame 0 when rasterizing glass cards!
    container.style.removeProperty('visibility');
    container.style.removeProperty('opacity');
    cancelGalleryRowAnimations(container);
    const enterDone = animateGalleryRowsEnter(container, dir);
    let cancelled = false;
    void enterDone.then(() => {
      if (cancelled) return;
      if (!pendingRowSlideEnterRef.current) {
        delete container.dataset.rhineRowSliding;
      }
    });
    return () => {
      cancelled = true;
    };
  }, [
    archives.length,
    categoryRowsKeysCount,
    categoryRowsLoading,
    homeViewMode,
    loading,
    randomArchives.length,
    showArchiveFeed,
    showCategoryRowsView,
  ]);

  const activeCategoryName = useMemo(() => {
    const matchedCategory =
      categoryId !== 'all'
        ? enabledCategories.find((c) => String(c.catid) === String(categoryId))
        : undefined;
    if (searchQuery) {
      return matchedCategory
        ? `${matchedCategory.name} · ${searchQuery}`
        : `${t('home.searchResults')} · ${searchQuery}`;
    }
    if (matchedCategory) return matchedCategory.name;
    if (favoriteonly) return t('search.favoriteOnly');
    if (newonly) return t('search.newOnly');
    return isHomeLanding ? t('navigation.home') : t('home.allArchives');
  }, [categoryId, enabledCategories, favoriteonly, isHomeLanding, newonly, searchQuery, t]);

  const isAnySyncing = showArchiveFeed ? loading : randomLoading || categoryRowsLoading;

  // Category rows
  useEffect(() => {
    if (!showCategoryRowsView) {
      setCategoryRowsLoading(false);
      return;
    }
    if (categoriesLoading) {
      setCategoryRowsLoading(true);
      return;
    }
    if (enabledCategories.length === 0) {
      setCategoryRows({});
      categoryRowsCountRef.current = 0;
      setCategoryRowsLoading(false);
      return;
    }

    const categoryIds = enabledCategories.map((c) => String(c.id || '').trim()).filter(Boolean);
    const cacheKey = JSON.stringify({
      categoryRowSize,
      sortBy,
      sortOrder,
      groupByTanks,
      language,
      newonly,
      untaggedonly,
      favoriteonly,
      dateFrom,
      dateTo,
      categoryIds,
      categoryRowsRefreshKey,
    });

    if (lastCategoryRowsKeyRef.current === cacheKey && categoryRowsCountRef.current > 0) {
      setCategoryRowsLoading(false);
      if (pendingGalleryShutterRef.current) {
        const direction = pendingGalleryShutterDirectionRef.current;
        clearPendingShutter();
        Promise.resolve().then(() => {
          void runScopedRowSlideSwap('gallery', direction, () => {});
        });
      }
      return;
    }

    const requestId = (categoryRowsRequestIdRef.current += 1);
    let cancelled = false;
    const loadCategoryRows = async () => {
      setCategoryRowsLoading(true);
      const rowData: Record<string, (Archive | Tankoubon)[]> = {};
      try {
        for (const cid of categoryIds) rowData[cid] = [];
        if (categoryIds.length > 0) {
          const params: SearchParams = {
            page: 1, pageSize: categoryRowSize, sortby: sortBy, order: sortOrder,
            groupby_tanks: groupByTanks, lang: language, category_ids: categoryIds.join(','), aggregate_by: 'category',
          };
          if (newonly) params.newonly = true;
          if (untaggedonly) params.untaggedonly = true;
          if (favoriteonly) params.favoriteonly = true;
          if (dateFrom) params.date_from = dateFrom;
          if (dateTo) params.date_to = dateTo;
          const result = await ArchiveService.search(params);
          for (const group of result.groups ?? []) {
            if (!group.category_id) continue;
            rowData[group.category_id] = group.data || [];
          }
        }
      } catch (error) {
        logger.apiError('fetch category rows aggregate', error);
      } finally {
        if (cancelled || requestId !== categoryRowsRequestIdRef.current) return;
        lastCategoryRowsKeyRef.current = cacheKey;
        categoryRowsCountRef.current = Object.keys(rowData).length;
        if (pendingGalleryShutterRef.current) {
          const direction = pendingGalleryShutterDirectionRef.current;
          clearPendingShutter();
          void runScopedRowSlideSwap(
            'gallery',
            direction,
            () => {
              flushSync(() => {
                setCategoryRows(rowData);
                setCategoryRowsLoading(false);
              });
            },
            () => !cancelled && requestId === categoryRowsRequestIdRef.current
          );
        } else {
          setCategoryRows(rowData);
          setCategoryRowsLoading(false);
        }
      }
    };
    loadCategoryRows();
    return () => { cancelled = true; };
  }, [categoriesLoading, categoryRowSize, categoryRowsRefreshKey, clearPendingShutter, dateFrom, dateTo, enabledCategories, favoriteonly, groupByTanks, language, newonly, runScopedRowSlideSwap, showCategoryRowsView, sortBy, sortOrder, untaggedonly]);

  const buildCategoryUrl = useCallback((nextCategoryId: string) => {
    const params = new URLSearchParams();
    if (searchQuery) params.set('q', searchQuery);
    if (sortBy !== DEFAULT_SEARCH_SORT_BY) params.set('sortby', sortBy);
    if (sortOrder !== 'desc') params.set('order', sortOrder);
    if (newonly) params.set('newonly', 'true');
    if (untaggedonly) params.set('untaggedonly', 'true');
    if (favoriteonly) params.set('favoriteonly', 'true');
    if (dateFrom) params.set('date_from', dateFrom);
    if (dateTo) params.set('date_to', dateTo);
    if (nextCategoryId && nextCategoryId !== 'all') params.set('category_id', nextCategoryId);
    params.set('groupby_tanks', groupByTanks ? 'true' : 'false');
    const queryString = params.toString();
    return queryString ? `/?${queryString}` : '/';
  }, [dateFrom, dateTo, favoriteonly, groupByTanks, newonly, searchQuery, sortBy, sortOrder, untaggedonly]);

  // Clear selection on filter/view change
  useEffect(() => {
    clearSelection();
  }, [categoryId, clearSelection, searchQuery, sortBy, sortOrder, newonly, untaggedonly, favoriteonly, dateFrom, dateTo, groupByTanks, homeViewMode]);

  useEffect(() => {
    if (isContinuousFeed) return;
    clearSelection();
  }, [clearSelection, currentPage, isContinuousFeed]);

  // Scroll to top on page change
  useEffect(() => {
    if (!isInitialized || isContinuousFeed) return;
    const prev = lastPageRef.current;
    lastPageRef.current = currentPage;
    if (prev === null || prev === currentPage) return;
    const reduceMotion =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    mainScrollRef.current?.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
  }, [currentPage, isContinuousFeed, isInitialized]);

  const statsText = t('home.archivesCount')
    .replace('{count}', String(totalRecords))
    .replace('{page}', String(currentPage + 1))
    .replace('{totalPages}', String(totalPages));
  const categoryRowSkeletonCount = Math.min(6, categoryRowSize);
  const skeletonCoverHeight = Math.round(skeletonCardWidth / DEFAULT_SCROLLABLE_CARD_COVER_ASPECT_RATIO);
  const skeletonRowHeight = skeletonCoverHeight + CARD_TEXT_PLACEHOLDER_HEIGHT;
  const categoryRowPlaceholderMinHeight = `${CATEGORY_ROW_HEADER_HEIGHT + skeletonRowHeight}px`;
  const categoryRowsPlaceholderMinHeight = `${CATEGORY_ROWS_PLACEHOLDER_COUNT * (CATEGORY_ROW_HEADER_HEIGHT + skeletonRowHeight + ROW_SECTION_GAP_HEIGHT)}px`;
  const randomRecommendationsPlaceholderMinHeight = `${RANDOM_SECTION_HEADER_HEIGHT + skeletonRowHeight}px`;

  // Infinite scroll observer
  useEffect(() => {
    if (!isContinuousFeed) return;
    if (!masonrySentinelRef.current || !mainScrollRef.current) return;
    if (loading || autoLoadingMore) return;
    if (!hasMoreFeedPages) return;

    const sentinel = masonrySentinelRef.current;
    const root = mainScrollRef.current;
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setAutoLoadingMore(true);
        startTransition(() => { setCurrentPage((page) => page + 1); });
      },
      { root, rootMargin: '0px 0px 1200px 0px', threshold: 0 },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [autoLoadingMore, currentPage, hasMoreFeedPages, isContinuousFeed, loading]);

  // Selection prop bag for child components
  const selectionProps = useMemo(() => ({
    selectionMode: selection.selectionMode,
    selectedArchiveIds: selection.selectedArchiveIds,
    selectedTankoubonIds: selection.selectedTankoubonIds,
    onRequestEnterSelection: selection.enterSelectionMode,
    onToggleArchiveSelect: selection.toggleArchiveSelect,
    onToggleTankoubonSelect: selection.toggleTankoubonSelect,
  }), [selection.selectionMode, selection.selectedArchiveIds, selection.selectedTankoubonIds, selection.enterSelectionMode, selection.toggleArchiveSelect, selection.toggleTankoubonSelect]);

  return (
    <div
      data-rhine-instant-restore={restoredFromSnapshot ? 'true' : undefined}
      className="rhine-app-grid relative bg-background -mt-[var(--app-header-height,4rem)] h-[100dvh] overflow-hidden"
    >
      {/* Keep ambient stage OUTSIDE <main data-rhine-vt="gallery"> so gallery transitions NEVER drag or shift the background/sidebar */}
      <RhineAmbientStage label="RHINE-OS // ARCHIVE MATRIX" />

      <div className="relative z-10 flex h-full min-h-0">
        <aside className="hidden lg:flex lg:flex-col shrink-0 border-r border-border w-72 h-full min-h-0 overflow-hidden pt-[calc(var(--app-header-height,4rem)+1rem)]">
          <AppSidebarNav
            mode="home"
            categories={categories}
            categoriesLoading={categoriesLoading}
            activeCategoryId={categoryId}
            activeSmartFilterState={{
              newonly,
              untaggedonly,
              dateFrom,
              dateTo,
              query: searchQuery,
            }}
          />
        </aside>

        <main
          ref={mainScrollRef}
          data-rhine-vt="gallery"
          onScroll={(e) => {
            const top = e.currentTarget.scrollTop;
            liveScrollTopRef.current = top;
            latestSnapshotRef.current.scrollTop = top;
            updateHomeScrollTop(top);
          }}
          className="relative flex-1 min-w-0 min-h-0 overflow-y-auto overflow-x-clip [overflow-anchor:none] pb-[calc(env(safe-area-inset-bottom)+0.75rem)] lg:pb-2"
        >
          <div className="relative z-10 px-4 pt-[calc(var(--app-header-height,4rem)+0.75rem)] pb-2">

          {/* Endfield-structured Library Command Header (persistent — no entrance replay after ridge wipes) */}
          <div className="relative mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3">
            {isAnySyncing ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 bottom-[-1px] h-[2px] overflow-hidden"
              >
                <div className="rhine-sync-bar h-full w-1/2" />
              </div>
            ) : null}

            <div className="flex items-center gap-3 min-w-0">
              <span aria-hidden="true" className="h-8 w-1.5 shrink-0 bg-rhine-accent" />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="rhine-eyebrow slash">
                    {searchQuery ? 'SEARCH' : categoryId === 'all' ? 'LIBRARY' : 'CATEGORY'}
                  </span>
                  {isAnySyncing ? (
                    <span className="rhine-field bg-rhine-accent px-1.5 py-0 text-[9px] font-bold text-rhine-accent-foreground">
                      SYNC
                    </span>
                  ) : null}
                </div>
                <div className="mt-0.5 flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                  <h1 className="truncate text-lg font-extrabold tracking-tight text-foreground sm:text-xl">
                    {activeCategoryName}
                  </h1>
                  <div className="rhine-facts hidden sm:inline-flex rhine-field text-xs text-muted-foreground">
                    <span>
                      {showCategoryRowsView ? (
                        <>
                          <RhineRollingNumber value={enabledCategories.length} className="font-semibold text-foreground" /> 分区
                        </>
                      ) : (
                        <>
                          <RhineRollingNumber value={totalRecords} className="font-semibold text-foreground" /> 项
                        </>
                      )}
                    </span>
                    <span className="uppercase">{homeViewMode}</span>
                  </div>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2 shrink-0">
              {cornerMetrics.mode === 'rounded' ? (
                <div className="hidden md:flex items-center" role="group" aria-label={t('home.viewMode') || 'View Mode'}>
                  <RhineLiquidSegmentedControl
                    testId="home-view-mode-liquid-bar"
                    value={homeViewMode}
                    onSelect={handleQuickViewMode}
                    layoutKey={language}
                    items={(
                      [
                        { id: 'category-rows', label: language === 'zh' ? '分区行' : 'ROWS' },
                        { id: 'masonry', label: language === 'zh' ? '瀑布流' : 'MASONRY' },
                        { id: 'list', label: language === 'zh' ? '列表' : 'LIST' },
                        { id: 'tweet', label: language === 'zh' ? '动态' : 'FEED' },
                        { id: 'channel', label: language === 'zh' ? '频道' : 'CHAN' },
                      ] as const
                    ).map((modeItem) => ({
                      value: modeItem.id,
                      content: modeItem.label,
                    }))}
                    buttonClassName="rhine-field px-3 py-1 text-[11px] font-bold tracking-[0.08em]"
                  />
                </div>
              ) : (
                <div className="hidden md:flex items-center gap-1" role="group" aria-label={t('home.viewMode') || 'View Mode'}>
                  {(
                    [
                      { id: 'category-rows', label: language === 'zh' ? '分区行' : 'ROWS' },
                      { id: 'masonry', label: language === 'zh' ? '瀑布流' : 'MASONRY' },
                      { id: 'list', label: language === 'zh' ? '列表' : 'LIST' },
                      { id: 'tweet', label: language === 'zh' ? '动态' : 'FEED' },
                      { id: 'channel', label: language === 'zh' ? '频道' : 'CHAN' },
                    ] as const
                  ).map((modeItem) => {
                    const active = homeViewMode === modeItem.id;
                    return (
                      <button
                        key={modeItem.id}
                        type="button"
                        onClick={() => handleQuickViewMode(modeItem.id)}
                        className={cn(
                          'rhine-chamfer-sm rhine-field px-3 py-1 text-[11px] font-bold tracking-[0.1em] transition-colors',
                          active
                            ? 'bg-rhine-accent text-rhine-accent-foreground'
                            : 'bg-card/85 text-muted-foreground hover:bg-accent hover:text-foreground'
                        )}
                      >
                        {modeItem.label}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="rhine-radius-chip flex items-center gap-1.5 border border-border bg-card/85 px-2.5 py-1 rhine-field text-[11px] font-semibold text-muted-foreground sm:hidden">
                {showCategoryRowsView ? (
                  <>
                    <RhineRollingNumber
                      value={enabledCategories.length}
                      className="font-bold text-foreground"
                    />
                    <span>SEC</span>
                  </>
                ) : (
                  <>
                    <RhineRollingNumber
                      value={totalRecords}
                      className="font-bold text-foreground"
                    />
                    <span>ITEMS</span>
                  </>
                )}
              </div>
            </div>
          </div>

          <div ref={gallerySlideRef} className="relative min-w-0 overflow-x-clip">
            <div>

          {/* Random recommendations */}
          {showCategoryRowsView && (
          <section
            data-testid="home-random-section"
            data-rhine-row-unit="true"
            className="rhine-section-enter mb-8"
            style={randomLoading && randomArchives.length === 0 ? { minHeight: randomRecommendationsPlaceholderMinHeight } : undefined}
          >
            <div className="flex items-center justify-between gap-3 mb-4 border-b border-border/70 pb-2">
              <div className="flex min-w-0 flex-1 items-center gap-3">
                <span aria-hidden="true" className="h-6 w-1 shrink-0 bg-rhine-accent" />
                <div className="min-w-0">
                  <div className="rhine-eyebrow slash">DISCOVER</div>
                  <h2 className="text-lg sm:text-xl font-extrabold tracking-tight truncate">{t('home.randomRecommendations')}</h2>
                </div>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => fetchRandomArchives({ force: true })}
                  disabled={randomLoading}
                  className="rhine-chamfer-sm rhine-press-wipe rhine-field h-8 border-border bg-card/85 px-3 text-xs tracking-wider uppercase"
                >
                  <RefreshCw className={`w-3.5 h-3.5 mr-1.5 ${randomLoading ? 'animate-spin' : ''}`} />
                  {t('common.refresh')}
                </Button>
              </div>
            </div>
            <div ref={randomRowSlideRef} data-rhine-vt="random-row" className="relative overflow-x-clip bg-transparent">
              <div>
                {randomArchives.length > 0 ? (
                  <HomeScrollableCardRow
                    rowId="random"
                    items={randomArchives}
                    {...selectionProps}
                    onRecommendationOpenReader={trackDiscoverOpenReader}
                    onRecommendationFavorite={trackDiscoverFavorite}
                  />
                ) : randomLoading ? (
                  <div
                    className="flex items-start gap-4 overflow-x-auto pb-2 pr-2"
                    style={{ minHeight: `${skeletonRowHeight}px` }}
                  >
                    {Array.from({ length: categoryRowSkeletonCount }).map((_, idx) => (
                      <div key={idx} className="w-32 sm:w-36 md:w-40 lg:w-44 xl:w-48 shrink-0 space-y-2">
                        <Skeleton className="aspect-3/4 w-full rounded-sm" />
                        <Skeleton className="h-4 w-full rounded-sm" />
                        <Skeleton className="h-4 w-2/3 rounded-sm" />
                      </div>
                    ))}
                  </div>
                ) : !randomLoading ? (
                  <div className="rhine-hatch border border-border bg-card/70 text-center py-10 px-4">
                    <p className="rhine-eyebrow text-muted-foreground">{t('home.noRecommendations')}</p>
                  </div>
                ) : null}
              </div>
            </div>
          </section>
          )}

          {/* Filter orb-to-card popover anchored directly to Filter button */}
          <RhineFilterPopover
            open={filterDialogOpen}
            onOpenChange={setFilterDialogOpen}
            anchorRect={filterAnchorRect}
            title={t('home.advancedFilter')}
          >
            <SearchSidebar
              noPadding
              onSearch={handleSearch}
              loading={loading}
              filters={{ sortBy, sortOrder, dateFrom, dateTo, newonly, untaggedonly, favoriteonly, groupByTanks, categoryId }}
            />
          </RhineFilterPopover>

          {/* Category rows view */}
          {showCategoryRowsView && (
            <section
              className="mb-10 space-y-8"
              style={categoriesLoading || categoryRowsLoading ? { minHeight: categoryRowsPlaceholderMinHeight } : undefined}
            >
              {categoriesLoading || (categoryRowsLoading && enabledCategories.length === 0) ? (
                <div className="space-y-6">
                  {Array.from({ length: CATEGORY_ROWS_PLACEHOLDER_COUNT }).map((_, idx) => (
                    <div key={idx} className="space-y-3" style={{ minHeight: categoryRowPlaceholderMinHeight }}>
                      <Skeleton className="h-6 w-32" />
                      <div
                        className="flex items-start gap-4 overflow-x-auto pb-2 pr-2"
                        style={{ minHeight: `${skeletonRowHeight}px` }}
                      >
                        {Array.from({ length: categoryRowSkeletonCount }).map((_, i) => (
                          <div key={i} className="w-32 sm:w-36 md:w-40 lg:w-44 xl:w-48 shrink-0 space-y-2">
                            <Skeleton className="aspect-3/4 w-full" />
                            <Skeleton className="h-4 w-full" />
                            <Skeleton className="h-4 w-2/3" />
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              ) : enabledCategories.length > 0 ? (
                enabledCategories.map((category, catIdx) => {
                  const rowItems = categoryRows[String(category.id)] || [];
                  const rowLoading = categoryRowsLoading && rowItems.length === 0;
                  return (
                    <div
                      key={category.catid}
                      data-rhine-row-unit="true"
                      className="rhine-section-enter space-y-3"
                      style={{
                        ['--rhine-delay' as string]: `${Math.min(catIdx * 45, 280)}ms`,
                        ...(rowLoading ? { minHeight: categoryRowPlaceholderMinHeight } : {}),
                      }}
                    >
                      <div className="flex items-center justify-between gap-3 border-b border-border/60 pb-1.5">
                        <Link
                          href={buildCategoryUrl(category.catid)}
                          onClick={(event) => {
                            if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                              event.preventDefault();
                              appEvents.emit(AppEvents.HOME_CATEGORY_SWITCH, category.catid);
                            }
                          }}
                          className="group flex min-w-0 flex-1 items-center gap-2.5 text-lg font-extrabold tracking-tight hover:text-foreground"
                        >
                          <span aria-hidden="true" className="h-5 w-1 shrink-0 bg-primary transition-colors group-hover:bg-rhine-accent" />
                          <span className="rhine-field shrink-0 bg-foreground px-1.5 py-0.5 text-[10px] font-bold text-background tabular-nums">
                            {String(catIdx + 1).padStart(2, '0')}
                          </span>
                          {category.icon ? <span className="text-lg">{category.icon}</span> : null}
                          <span className="truncate">{category.name}</span>
                          {typeof category.archive_count === 'number' ? (
                            <span className="rhine-field hidden sm:inline text-xs font-medium text-muted-foreground">
                              │ {category.archive_count}
                            </span>
                          ) : null}
                          <ChevronRight className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                        </Link>
                        <Button variant="ghost" size="sm" className="rhine-chamfer-sm rhine-press-wipe rhine-field h-7 gap-1 px-3 text-[11px] tracking-wider uppercase shrink-0" asChild>
                          <Link
                            href={buildCategoryUrl(category.catid)}
                            onClick={(event) => {
                              if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                                event.preventDefault();
                                appEvents.emit(AppEvents.HOME_CATEGORY_SWITCH, category.catid);
                              }
                            }}
                          >
                            {t('home.viewMore')}
                            <ChevronRight className="h-3.5 w-3.5" />
                          </Link>
                        </Button>
                      </div>
                      {rowLoading ? (
                        <div
                          className="flex items-start gap-4 overflow-x-auto pb-2 pr-2"
                          style={{ minHeight: `${skeletonRowHeight}px` }}
                        >
                          {Array.from({ length: categoryRowSkeletonCount }).map((_, idx) => (
                            <div key={idx} className="w-32 sm:w-36 md:w-40 lg:w-44 xl:w-48 shrink-0 space-y-2">
                              <Skeleton className="aspect-3/4 w-full rounded-sm" />
                              <Skeleton className="h-4 w-full rounded-sm" />
                              <Skeleton className="h-4 w-2/3 rounded-sm" />
                            </div>
                          ))}
                        </div>
                      ) : rowItems.length > 0 ? (
                        <HomeScrollableCardRow rowId={`cat-${category.id}`} items={rowItems} {...selectionProps} />
                      ) : (
                        <div className="rounded-sm border border-dashed border-border/70 bg-card/45 px-4 py-6 font-mono text-xs uppercase tracking-widest text-muted-foreground">{t('home.noArchives')}</div>
                      )}
                    </div>
                  );
                })
              ) : (
                <div className="rounded-sm border border-dashed border-border/80 bg-card/55 px-4 py-10 text-center font-mono text-xs uppercase tracking-widest text-muted-foreground">{t('home.noCategories')}</div>
              )}
            </section>
          )}

          {/* Archive feed (search/filter mode) */}
          {showArchiveFeed && (
            <section>
              <div className="flex flex-col gap-3 mb-4">
                <div className="flex items-center justify-between gap-3 border-b border-border/70 pb-2">
                  <div className="flex min-w-0 flex-1 items-center gap-2.5">
                    <span aria-hidden="true" className="h-6 w-1 shrink-0 bg-rhine-accent" />
                    <div>
                      <div className="rhine-eyebrow slash">
                        {searchQuery ? 'RESULTS' : 'INDEX'}
                      </div>
                      <h2 className="text-lg sm:text-xl font-extrabold tracking-tight min-w-0 truncate">
                        {searchQuery ? t('home.searchResults') : t('home.allArchives')}
                      </h2>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="hidden sm:inline text-sm text-muted-foreground">{t('home.sortBy')}</span>
                    <Select value={sortBy} onValueChange={handleSortByChange}>
                      <SelectTrigger className="w-[120px] sm:w-[140px] h-8">
                        <SelectValue>
                          {sortBy === 'lastread' && t('home.lastRead')}
                          {sortBy === 'created_at' && t('home.createdAt')}
                          {sortBy === 'release_at' && t('home.releaseAt')}
                          {sortBy === 'updated_at' && t('home.updatedAt')}
                          {sortBy === 'title' && t('home.titleSort')}
                          {sortBy === 'relevance' && t('home.relevance')}
                          {sortBy === 'pagecount' && t('home.pageCount')}
                          {sortBy === '_default' && t('settings.smartFilterDefault')}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="relevance">{t('home.relevance')}</SelectItem>
                        <SelectItem value="lastread">{t('home.lastRead')}</SelectItem>
                        <SelectItem value="created_at">{t('home.createdAt')}</SelectItem>
                        <SelectItem value="release_at">{t('home.releaseAt')}</SelectItem>
                        <SelectItem value="updated_at">{t('home.updatedAt')}</SelectItem>
                        <SelectItem value="title">{t('home.titleSort')}</SelectItem>
                        <SelectItem value="pagecount">{t('home.pageCount')}</SelectItem>
                        <SelectItem value="_default">{t('settings.smartFilterDefault')}</SelectItem>
                      </SelectContent>
                    </Select>
                    <Select value={sortOrder} onValueChange={handleSortOrderChange}>
                      <SelectTrigger className="w-[88px] sm:w-[100px] h-8">
                        <SelectValue>
                          {sortOrder === 'asc' && t('common.asc')}
                          {sortOrder === 'desc' && t('common.desc')}
                        </SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="asc">{t('common.asc')}</SelectItem>
                        <SelectItem value="desc">{t('common.desc')}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>
              </div>

              <div ref={archiveListSlideRef} data-rhine-vt="archive-list" className="relative min-w-0 overflow-x-clip">
              {archives.length > 0 ? (
                <>
                  <div className={centeredFeedClassName || undefined}>
                    {homeViewMode === 'list' ? (
                      <HomeMediaList items={archives} {...selectionProps} />
                    ) : homeViewMode === 'tweet' ? (
                      <HomeMediaTweet items={archives} {...selectionProps} />
                    ) : homeViewMode === 'channel' ? (
                      <HomeMediaChannel items={archives} {...selectionProps} />
                    ) : (
                      <HomeMediaMasonry
                        items={archives}
                        scrollContainerRef={mainScrollRef}
                        hasMore={isContinuousFeed && hasMoreFeedPages}
                        {...selectionProps}
                      />
                    )}
                  </div>
                  <div className={cn('mt-6 flex flex-col gap-3 border-t border-border/75 pt-4 sm:flex-row sm:items-center sm:justify-between', centeredFeedClassName)}>
                    <div className="font-mono text-xs text-muted-foreground tabular-nums min-w-0 truncate" title={statsText}>
                      {statsText}
                    </div>
                    {showArchiveFeed && !isContinuousFeed && totalPages > 1 && (
                      <Pagination currentPage={currentPage} totalPages={totalPages} onPageChange={setCurrentPage} className="justify-center sm:justify-end py-0" />
                    )}
                  </div>
                  {isContinuousFeed && hasMoreFeedPages && (
                    <div className={cn('mt-6 flex flex-col items-center justify-center gap-3', centeredFeedClassName)}>
                      <div ref={masonrySentinelRef} className="h-1 w-full" />
                      {homeViewMode === 'tweet' && (loading || autoLoadingMore) ? (
                        <TweetFeedSkeleton count={2} append />
                      ) : homeViewMode === 'channel' && (loading || autoLoadingMore) ? (
                        <ChannelFeedSkeleton count={2} append />
                      ) : (loading || autoLoadingMore) && (
                        <div className="flex items-center gap-2 font-mono text-xs tracking-wider uppercase text-muted-foreground">
                          <Spinner size="sm" />
                          <span>{t('common.loading')}</span>
                        </div>
                      )}
                    </div>
                  )}
                </>
              ) : !loading ? (
                <div className="rounded-sm border border-dashed border-border/80 bg-card/55 text-center py-12 px-4">
                  <p className="font-mono text-xs tracking-[0.14em] uppercase text-muted-foreground">
                    {searchQuery ? t('home.noMatchingArchives') : t('home.noArchives')}
                  </p>
                </div>
              ) : homeViewMode === 'tweet' ? (
                <div className={centeredFeedClassName || undefined}><TweetFeedSkeleton /></div>
              ) : homeViewMode === 'channel' ? (
                <div className={centeredFeedClassName || undefined}><ChannelFeedSkeleton /></div>
              ) : homeViewMode === 'list' ? (
                <div className={cn('space-y-3', centeredFeedClassName)}>
                  {Array.from({ length: 4 }).map((_, idx) => (
                    <div key={idx} className="rounded-sm border bg-card p-3 sm:p-4">
                      <div className="flex gap-3 sm:gap-4">
                        <Skeleton className="h-24 w-16 shrink-0 rounded-[2px] sm:h-28 sm:w-20" />
                        <div className="min-w-0 flex-1 space-y-2">
                          <Skeleton className="h-5 w-2/3 rounded-sm" />
                          <Skeleton className="h-4 w-1/3 rounded-sm" />
                          <Skeleton className="h-4 w-full rounded-sm" />
                          <Skeleton className="h-4 w-5/6 rounded-sm" />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="columns-2 gap-4 sm:columns-3 md:columns-4 lg:columns-5 xl:columns-6 2xl:columns-7 3xl:columns-8 4xl:columns-10 5xl:columns-11">
                  {Array.from({ length: 10 }).map((_, idx) => (
                    <div key={idx} className="mb-4 break-inside-avoid">
                      <Skeleton className="aspect-3/4 w-full rounded-sm" />
                    </div>
                  ))}
                </div>
              )}
              </div>
            </section>
          )}
            </div>
          </div>
          </div>
        </main>
      </div>

      {(selection.selectionMode || selection.batchEditOpen) ? (
        <HomeBatchActionBar
          visible={selection.selectionMode}
          selectedTotal={selection.selectedTotal}
          selectedArchiveCount={selection.selectedArchiveCount}
          selectedTankoubonCount={selection.selectedTankoubonCount}
          hasAnySelected={selection.hasAnySelected}
          canBatchDownload={selection.canBatchDownload}
          canBatchDelete={selection.canBatchDelete}
          batchActionRunning={selection.batchActionRunning}
          batchEditApplying={selection.batchEditApplying}
          favoriteActionLabel={selection.favoriteActionLabel}
          allSelectedArchiveIsNew={selection.allSelectedArchiveIsNew}
          batchEditOpen={selection.batchEditOpen}
          setBatchEditOpen={selection.setBatchEditOpen}
          metadataPlugins={selection.metadataPlugins}
          onExit={selection.exitSelectionMode}
          onEdit={selection.openBatchEdit}
          onFavorite={selection.handleBatchFavorite}
          onDownload={selection.handleBatchDownload}
          onReadStatus={selection.handleBatchReadStatus}
          onDelete={selection.handleBatchDelete}
          onApplyBatchEdit={selection.applyBatchEdit}
          t={t}
        />
      ) : null}
    </div>
  );
}

export default function HomePage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-background flex items-center justify-center">
        <Spinner size="lg" />
      </div>
    }>
      <HomePageContent />
    </Suspense>
  );
}

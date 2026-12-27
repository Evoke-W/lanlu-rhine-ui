'use client';

import { useSearchParams, useRouter } from 'next/navigation';
import { useState, useEffect, useLayoutEffect, useCallback, useMemo, useRef } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import Image from 'next/image';
import { ArchiveService } from '@/lib/services/archive-service';
import { parseSourceId } from '@/lib/utils/source-id-utils';
import { FavoriteService } from '@/lib/services/favorite-service';
import { RecommendationService } from '@/lib/services/recommendation-service';
import { TagService } from '@/lib/services/tag-service';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Progress } from '@/components/ui/progress';
import { useLanguage } from '@/contexts/LanguageContext';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';
import { useConfirmContext } from '@/contexts/ConfirmProvider';
import { logger } from '@/lib/utils/logger';
import { useMounted } from '@/hooks/common-hooks';
import { getArchiveAssetId } from '@/lib/utils/archive-assets';
import { extractApiError } from '@/lib/utils/api-utils';
import { formatDate } from '@/lib/utils/utils';

import { getTvMetaSummary, isTvArchiveMetadata } from '@/lib/utils/tv-media';
import { useArchiveMetadata } from './hooks/useArchiveMetadata';
import { useArchivePreview } from './hooks/useArchivePreview';
import { buildExactTagSearchQuery } from '@/lib/utils/tag-utils';
import { ArchiveMobileActions } from './components/ArchiveMobileActions';
import { useArchiveTankoubons } from './hooks/useArchiveTankoubons';
import { BaseMediaCardEditController } from '@/components/ui/base-media-card-edit-controller';
import { ArchiveSearchTagBadge } from '@/components/archive/ArchiveSearchTagBadge';
import { RecommendationCardRow } from '@/components/recommendations/RecommendationCardRow';
import { DetailHeroLayout } from '@/components/detail/DetailHeroLayout';
import {
  armRouteCoverFlight,
  completeRouteCoverFlight,
  getPendingRouteCoverFlightMeta,
  hasPendingRouteCoverFlight,
} from '@/lib/utils/cover-flight';
import { computeDetailPageReturnLayout } from '@/lib/utils/archive-detail-return';
import { buildReaderPath } from '@/lib/utils/reader';
import {
  clearArchiveDetailParentStack,
  clearReaderOriginHomeCover,
  consumeArchiveDetailScroll,
  getCachedArchiveRelated,
  getLastHomeUrl,
  getLastLibraryUrl,
  getReaderOriginHomeCover,
  peekArchiveDetailScroll,
  popArchiveDetailParent,
  popArchiveDetailReturnUrl,
  pushArchiveDetailParent,
  resolveHomeReturnCoverId,
  saveArchiveDetailScroll,
  setCachedArchiveRelated,
  type ArchiveDetailReturnState,
} from '@/lib/utils/home-state-cache';
import { ArchivePreviewCard } from './components/ArchivePreviewCard';
import { ArchiveCollectionsCard } from './components/ArchiveCollectionsCard';
import { DetailContentGrid } from '@/components/detail/DetailContentGrid';
import { DetailSectionCard } from '@/components/detail/DetailSectionCard';
import { DetailActionPanel } from '@/components/detail/DetailActionPanel';
import { CollapsibleTagRow } from '@/components/detail/CollapsibleTagRow';
import { RhineAmbientStage } from '@/components/rhine-ui/RhineAmbientStage';
import { RhineDecodeTitle } from '@/components/rhine-ui/RhineDecodeTitle';
import { RhineRollingNumber } from '@/components/rhine-ui/RhineRollingNumber';
import { ArchiveBasicInfoCard } from './components/ArchiveBasicInfoCard';
import { ArchiveTagGroups } from './components/ArchiveTagGroups';
import type { Archive } from '@/types/archive';
import type { RecommendationItemType } from '@/types/recommendation';
import {
  BookOpen,
  Download,
  Edit,
  Heart,
  RotateCcw,
  CheckCircle,
  Trash2,
  FolderPlus,
} from 'lucide-react';

const AddToTankoubonDialog = dynamic(
  () => import('@/components/tankoubon/AddToTankoubonDialog').then((m) => m.AddToTankoubonDialog)
);

function findNearestVisibleElement(
  selector: string,
  container?: HTMLElement | null
): HTMLElement | null {
  if (typeof document === 'undefined' || typeof window === 'undefined') return null;
  const root: ParentNode = container || document;
  const nodes = Array.from(root.querySelectorAll<HTMLElement>(selector));
  if (nodes.length === 0) return null;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cx = vw / 2;
  const cy = vh / 2;
  const cRect = container ? container.getBoundingClientRect() : null;

  let bestEl: HTMLElement | null = null;
  let bestDist = Infinity;
  for (const el of nodes) {
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) continue;
    const minLeft = cRect ? Math.max(0, cRect.left) : 0;
    const maxRight = cRect ? Math.min(vw, cRect.right) : vw;
    const minTop = cRect ? Math.max(0, cRect.top) : 0;
    const maxBottom = cRect ? Math.min(vh, cRect.bottom) : vh;
    if (r.right <= minLeft + 8 || r.left >= maxRight - 8 || r.bottom <= minTop + 8 || r.top >= maxBottom - 8) {
      continue;
    }
    const dx = r.left + r.width / 2 - cx;
    const dy = r.top + r.height / 2 - cy;
    const dist = dx * dx + dy * dy;
    if (dist < bestDist) {
      bestDist = dist;
      bestEl = el;
    }
  }
  return bestEl;
}

function measureThumbLandRect(el: HTMLElement | null): { left: number; top: number; width: number; height: number } | null {
  if (!el || !el.isConnected) return null;
  const img = el.querySelector('img') as HTMLImageElement | null;
  if (img && img.naturalWidth > 0) {
    const imgRect = img.getBoundingClientRect();
    if (imgRect.width >= 8 && imgRect.height >= 8) {
      return { left: imgRect.left, top: imgRect.top, width: imgRect.width, height: imgRect.height };
    }
  }
  const rect = el.getBoundingClientRect();
  if (rect.width < 8 || rect.height < 8) return null;
  return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
}

function computeVisibleAreaRatio(
  rect: { left: number; top: number; right: number; bottom: number; width: number; height: number },
  container?: HTMLElement | null
): number {
  if (rect.width < 4 || rect.height < 4) return 0;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const headerH =
    parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-header-height')) || 0;
  const cRect = container ? container.getBoundingClientRect() : null;
  const visLeft = cRect ? Math.max(0, cRect.left) : 0;
  const visRight = cRect ? Math.min(vw, cRect.right) : vw;
  const visTop = cRect ? Math.max(headerH, cRect.top) : headerH;
  const visBottom = cRect ? Math.min(vh, cRect.bottom) : vh;

  const interW = Math.max(0, Math.min(rect.right, visRight) - Math.max(rect.left, visLeft));
  const interH = Math.max(0, Math.min(rect.bottom, visBottom) - Math.max(rect.top, visTop));
  const area = rect.width * rect.height;
  return area > 0 ? (interW * interH) / area : 0;
}

const TAG_TRANSLATION_CACHE_MAX = 24;
const TAG_TRANSLATION_CACHE_TTL_MS = 10 * 60 * 1000;
const archiveTagTranslationCache = new Map<string, { map: Record<string, string>; savedAt: number }>();
const EMPTY_RELATED_ARCHIVES: Archive[] = [];
const EMPTY_TAG_TRANSLATION_MAP: Record<string, string> = {};

function readCachedTagTranslations(id: string | null, language: string): Record<string, string> | null {
  if (!id) return null;
  const key = `${id}|${language}`;
  const entry = archiveTagTranslationCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.savedAt > TAG_TRANSLATION_CACHE_TTL_MS) {
    archiveTagTranslationCache.delete(key);
    return null;
  }
  return entry.map;
}

function writeCachedTagTranslations(id: string, language: string, map: Record<string, string>): void {
  const key = `${id}|${language}`;
  if (archiveTagTranslationCache.has(key)) archiveTagTranslationCache.delete(key);
  archiveTagTranslationCache.set(key, { map, savedAt: Date.now() });
  while (archiveTagTranslationCache.size > TAG_TRANSLATION_CACHE_MAX) {
    const oldest = archiveTagTranslationCache.keys().next().value;
    if (oldest === undefined) break;
    archiveTagTranslationCache.delete(oldest);
  }
}

function isRectVisibleInBounds(rect: DOMRect, container?: HTMLElement | null): boolean {
  if (rect.width < 8 || rect.height < 8) return false;
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cRect = container ? container.getBoundingClientRect() : null;
  const minLeft = cRect ? Math.max(0, cRect.left) : 0;
  const maxRight = cRect ? Math.min(vw, cRect.right) : vw;
  const minTop = cRect ? Math.max(0, cRect.top) : 0;
  const maxBottom = cRect ? Math.min(vh, cRect.bottom) : vh;
  return rect.right > minLeft + 12 && rect.left < maxRight - 12 && rect.bottom > minTop + 12 && rect.top < maxBottom - 12;
}

export function ArchiveDetailContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const rawId = searchParams?.get('id') ?? null;
  const id = rawId;
  const sourceParsed = id ? parseSourceId(id) : null;
  const isSourceMode = sourceParsed !== null;
  const sourceNamespace = sourceParsed?.namespace ?? null;
  const remoteId = sourceParsed?.remoteId ?? null;
  const { t, language } = useLanguage();
  const { isAuthenticated, user } = useAuth();
  const isAdmin = user?.isAdmin === true;
  const { success, error: showError } = useToast();
  const { confirm } = useConfirmContext();
  const mounted = useMounted();

  const { metadata, loading, error, isFavorite, setIsFavorite, refetch } = useArchiveMetadata({
    id,
    language,
    t,
  });

  const peekedReturnState = peekArchiveDetailScroll(id);
  const [returnStateForId, setReturnStateForId] = useState<{
    id: string | null;
    state: ArchiveDetailReturnState | null;
  }>(() => ({
    id,
    state: peekedReturnState,
  }));
  const activeReturnState =
    returnStateForId.id === id ? returnStateForId.state : peekedReturnState;
  const [arrivedWithCoverFlight] = useState<boolean>(() => hasPendingRouteCoverFlight('archive'));
  const skipSectionEntrance =
    arrivedWithCoverFlight || Boolean(activeReturnState) || hasPendingRouteCoverFlight('archive');
  const [coverFlightPending, setCoverFlightPending] = useState<boolean>(() => {
    const meta = getPendingRouteCoverFlightMeta();
    const returningToPageThumb =
      peekedReturnState?.clickedPageIndex !== undefined &&
      peekedReturnState.previewViewMode !== 'tree';
    // Only hide the hero cover when the incoming flight actually targets the hero cover!
    return Boolean(meta && meta.target === 'archive' && meta.id === id && !returningToPageThumb);
  });
  const heroCoverRef = useRef<HTMLDivElement | null>(null);
  const relatedRowScrollRef = useRef<HTMLDivElement | null>(null);
  const consumedScrollForIdRef = useRef<string | null>(null);
  const pendingRestoreScrollRef = useRef<(ArchiveDetailReturnState & { case1Normalized?: boolean }) | null>(null);
  const [flightRetryTick, setFlightRetryTick] = useState(0);

  // Consume saved scroll / Page-N / Related state synchronously in useLayoutEffect BEFORE paint!
  // Also handles in-place `/archive?id=A -> /archive?id=B` and nested back `/archive?id=B -> /archive?id=A`:
  // hides the incoming hero cover while the flight glides in AND restores parent scroll without flicker!
  useLayoutEffect(() => {
    if (!id || consumedScrollForIdRef.current === id) return;
    const isIdSwitch = consumedScrollForIdRef.current !== null;
    consumedScrollForIdRef.current = id;
    const restored = consumeArchiveDetailScroll(id);
    pendingRestoreScrollRef.current = restored;
    setReturnStateForId({ id, state: restored });

    const meta = getPendingRouteCoverFlightMeta();
    const returningToPageThumb =
      restored?.clickedPageIndex !== undefined &&
      restored.previewViewMode !== 'tree';
    if (meta && meta.target === 'archive' && meta.id === id && !returningToPageThumb) {
      setCoverFlightPending(true);
    }

    // When navigating forward to a Related Recommendation's Detail page while scrolled down at the bottom,
    // snap immediately to top: 0 BEFORE paint so the new page's top-left hero cover is positioned
    // at the top of the viewport and the cover-flight glides smoothly from the clicked card to the hero!
    if (isIdSwitch && !restored && typeof window !== 'undefined' && window.scrollY > 0) {
      window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [id]);

  useEffect(() => {
    if (typeof window !== 'undefined' && mounted && !loading && Boolean(metadata)) {
      window.dispatchEvent(new CustomEvent('rhine:route-content-ready'));
    }
  }, [loading, metadata, mounted]);

  const showPreview = true;
  const cachedRelatedForCurrent = getCachedArchiveRelated(id, language);
  const [relatedState, setRelatedState] = useState<{
    key: string;
    items: Archive[];
    loading: boolean;
  }>(() => ({
    key: id ? `${id}|${language}` : '',
    items: cachedRelatedForCurrent ?? [],
    loading: Boolean(id) && !cachedRelatedForCurrent,
  }));
  const currentRelatedKey = id ? `${id}|${language}` : '';
  const relatedArchives = useMemo(
    () => (relatedState.key === currentRelatedKey ? relatedState.items : cachedRelatedForCurrent ?? EMPTY_RELATED_ARCHIVES),
    [cachedRelatedForCurrent, currentRelatedKey, relatedState.items, relatedState.key]
  );
  const relatedLoading =
    relatedState.key === currentRelatedKey ? relatedState.loading : Boolean(id) && !cachedRelatedForCurrent;

  const [previewRefreshToken] = useState(0);
  const { previewLoading, previewError, displayPages } = useArchivePreview({
    id,
    showPreview,
    t,
    refreshToken: previewRefreshToken,
  });

  const pages = displayPages;

  // Restore saved Archive Detail vertical + horizontal scroll & land cover flight onto:
  // (1) Exact clicked Page-N thumbnail (or nearest visible thumbnail if viewport width changed),
  // (2) Exact clicked Related Recommendation card (preserving scrollLeft, or nearest visible if resized),
  // (3) Hero cover (when opening from Home or returning from Hero Read / File-Tree view).
  useLayoutEffect(() => {
    if (!mounted || !metadata) return;

    const pendingRestore = pendingRestoreScrollRef.current;
    if (pendingRestore && !pendingRestore.case1Normalized) {
      if (pendingRestore.scrollY > 0) {
        window.scrollTo({ top: pendingRestore.scrollY, behavior: 'instant' as ScrollBehavior });
      }
      if (
        typeof pendingRestore.relatedScrollLeft === 'number' &&
        pendingRestore.relatedScrollLeft > 0 &&
        relatedRowScrollRef.current
      ) {
        relatedRowScrollRef.current.scrollLeft = pendingRestore.relatedScrollLeft;
      }
    }

    const pendingMeta = getPendingRouteCoverFlightMeta();
    if (!pendingMeta || pendingMeta.target !== 'archive') {
      if (pendingRestore && pendingRestore.scrollY > 0) {
        const reached = Math.abs(window.scrollY - pendingRestore.scrollY) <= 48;
        if (reached && (!relatedLoading || relatedArchives.length > 0)) {
          pendingRestoreScrollRef.current = null;
        }
      }
      if (coverFlightPending) {
        const rafId = window.requestAnimationFrame(() => setCoverFlightPending(false));
        return () => window.cancelAnimationFrame(rafId);
      }
      return;
    }

    const widthChanged = Boolean(
      pendingRestore &&
        pendingRestore.viewportWidth > 0 &&
        Math.abs(window.innerWidth - pendingRestore.viewportWidth) > 16
    );

    // Case 1A: Returning from a clicked Page-N thumbnail in Thumbnails or List view.
    // Two deterministic cases (works seamlessly even if user turned pages or resized browser width):
    // - Case 2: Target page thumbnail is visible in BOTH the preview scroll box AND browser canvas
    //   with <= 50% clipped (visibleAreaRatio >= 0.5) -> keep current scroll positions and fly straight to it!
    // - Case 1: Target page thumbnail is outside browser canvas or > 50% clipped -> scroll whole page
    //   to top (0), scroll preview box so target page's row top sits flush at the top row, then fly to it!
    const isChainedReturnToClickedPage =
      pendingMeta.direction === 'return' &&
      pendingRestore?.clickedPageIndex !== undefined &&
      !pendingRestore.clickedRelatedId &&
      pendingRestore.previewViewMode !== 'tree';
    if (
      (pendingMeta.id === metadata.arcid || isChainedReturnToClickedPage) &&
      pendingRestore?.clickedPageIndex !== undefined &&
      pendingRestore.previewViewMode !== 'tree'
    ) {
      if (coverFlightPending) {
        setCoverFlightPending(false);
      }
      const previewScrollBox = document.querySelector<HTMLElement>('[data-rhine-detail-preview-scroll="true"]');
      if (
        !pendingRestore.case1Normalized &&
        previewScrollBox &&
        typeof pendingRestore.previewScrollTop === 'number' &&
        pendingRestore.previewScrollTop > 0
      ) {
        previewScrollBox.scrollTop = pendingRestore.previewScrollTop;
      }

      const targetIndex = pendingRestore.clickedPageIndex;
      const cols = Number(previewScrollBox?.dataset.gridColumns || '0');
      const itemW = Number(previewScrollBox?.dataset.gridItemWidth || '0');
      const rowH = Number(previewScrollBox?.dataset.gridRowHeight || '0');
      const gap = Number(previewScrollBox?.dataset.gridGap || '8');
      const padTop = Number(previewScrollBox?.dataset.gridPaddingTop || '0');
      const padLeft = Number(previewScrollBox?.dataset.gridPaddingLeft || '0');
      const hasGridMetrics = cols > 0 && itemW > 0 && rowH > 0;

      // Wait if preview list/grid is still loading or virtualized grid hasn't measured contentWidth yet
      if (previewLoading && !previewScrollBox) {
        return;
      }
      if (
        pendingRestore.previewViewMode !== 'list' &&
        !hasGridMetrics &&
        pages.length > 0 &&
        flightRetryTick < 4
      ) {
        const rafId = window.requestAnimationFrame(() => setFlightRetryTick((v) => v + 1));
        return () => window.cancelAnimationFrame(rafId);
      }

      let exactThumb = document.querySelector<HTMLElement>(
        `[data-rhine-detail-page-thumb="${targetIndex}"]`
      );

      let targetLockedScrollY = window.scrollY;
      let targetLockedPreviewScrollTop = previewScrollBox?.scrollTop ?? 0;

      if (!pendingRestore.case1Normalized && previewScrollBox) {
        let targetScreenRect: { left: number; top: number; right: number; bottom: number; width: number; height: number } | null = null;
        if (exactThumb) {
          const r = exactThumb.getBoundingClientRect();
          if (r.width >= 8 && r.height >= 8) {
            targetScreenRect = {
              left: r.left,
              top: r.top,
              right: r.right,
              bottom: r.bottom,
              width: r.width,
              height: r.height,
            };
          }
        } else if (hasGridMetrics) {
          // Virtualized item is currently outside overscan: compute its exact screen rect analytically
          const boxRect = previewScrollBox.getBoundingClientRect();
          const row = Math.floor(targetIndex / cols);
          const col = targetIndex % cols;
          const itemTopInContent = padTop + row * (rowH + gap);
          const itemLeftInContent = padLeft + col * (itemW + gap);
          const sTop = boxRect.top + (itemTopInContent - previewScrollBox.scrollTop);
          const sLeft = boxRect.left + itemLeftInContent;
          targetScreenRect = {
            left: sLeft,
            top: sTop,
            right: sLeft + itemW,
            bottom: sTop + rowH,
            width: itemW,
            height: rowH,
          };
        }

        const visibleRatio = targetScreenRect
          ? computeVisibleAreaRatio(targetScreenRect, previewScrollBox)
          : 0;

        if (visibleRatio < 0.5) {
          let desiredRowTop = 0;
          let targetRowHeight = rowH > 0 ? rowH : 160;
          const boxRectBefore = previewScrollBox.getBoundingClientRect();
          if (hasGridMetrics) {
            const row = Math.floor(targetIndex / cols);
            desiredRowTop = Math.max(0, padTop + row * (rowH + gap));
            targetRowHeight = rowH;
          } else if (exactThumb) {
            const rowAnchor = (exactThumb.closest('a') as HTMLElement | null) || exactThumb;
            const anchorRect = rowAnchor.getBoundingClientRect();
            desiredRowTop = Math.max(0, previewScrollBox.scrollTop + (anchorRect.top - boxRectBefore.top));
            targetRowHeight = anchorRect.height || exactThumb.getBoundingClientRect().height || 96;
          }

          const headerH =
            parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-header-height')) || 0;
          const plan = computeDetailPageReturnLayout({
            visibleRatio,
            desiredRowTop,
            targetRowHeight,
            previewScrollHeight: previewScrollBox.scrollHeight,
            previewClientHeight: previewScrollBox.clientHeight,
            currentPreviewScrollTop: previewScrollBox.scrollTop,
            previewBoxDocTop: window.scrollY + boxRectBefore.top,
            currentWindowScrollY: window.scrollY,
            viewportHeight: window.innerHeight,
            headerHeight: headerH,
            documentScrollHeight: document.documentElement.scrollHeight,
          });

          previewScrollBox.scrollTop = plan.previewScrollTop;
          if (hasGridMetrics) {
            previewScrollBox.dispatchEvent(new Event('scroll'));
          }

          let appliedWindowScrollY = plan.windowScrollY;
          if (plan.mode === 'bottom-center' && !hasGridMetrics && exactThumb) {
            const liveAnchor = (exactThumb.closest('a') as HTMLElement | null) || exactThumb;
            const liveRect = liveAnchor.getBoundingClientRect();
            const rowDocCenterY = window.scrollY + liveRect.top + liveRect.height / 2;
            const canvasCenterY = headerH + Math.max(0, window.innerHeight - headerH) / 2;
            const maxWindowScrollY = Math.max(
              0,
              document.documentElement.scrollHeight - window.innerHeight
            );
            appliedWindowScrollY = Math.max(
              0,
              Math.min(maxWindowScrollY, Math.round(rowDocCenterY - canvasCenterY))
            );
          }

          window.scrollTo({ top: appliedWindowScrollY, behavior: 'instant' as ScrollBehavior });
          targetLockedScrollY = appliedWindowScrollY;
          targetLockedPreviewScrollTop = plan.previewScrollTop;
          pendingRestore.scrollY = appliedWindowScrollY;
          pendingRestore.previewScrollTop = plan.previewScrollTop;
          pendingRestore.case1Normalized = true;
          exactThumb = document.querySelector<HTMLElement>(
            `[data-rhine-detail-page-thumb="${targetIndex}"]`
          );
          // If virtualized grid needs 1 render to mount the newly scrolled-to row, retry on next frame!
          if (!exactThumb && pages.length > 0 && flightRetryTick < 5) {
            const rafId = window.requestAnimationFrame(() => setFlightRetryTick((v) => v + 1));
            return () => window.cancelAnimationFrame(rafId);
          }
        }
      }

      if (!exactThumb && pages.length > 0 && flightRetryTick < 5) {
        const rafId = window.requestAnimationFrame(() => setFlightRetryTick((v) => v + 1));
        return () => window.cancelAnimationFrame(rafId);
      }

      const landEl =
        exactThumb ||
        findNearestVisibleElement('[data-rhine-detail-page-thumb]', previewScrollBox) ||
        heroCoverRef.current;

      const lockedScrollY = pendingRestore.case1Normalized ? targetLockedScrollY : window.scrollY;
      const lockedPreviewScrollTop = pendingRestore.case1Normalized
        ? targetLockedPreviewScrollTop
        : (previewScrollBox?.scrollTop ?? 0);
      pendingRestoreScrollRef.current = null;
      const enforceLockedScroll = () => {
        if (Math.abs(window.scrollY - lockedScrollY) > 8) {
          window.scrollTo({ top: lockedScrollY, behavior: 'instant' as ScrollBehavior });
        }
        if (previewScrollBox && Math.abs(previewScrollBox.scrollTop - lockedPreviewScrollTop) > 2) {
          previewScrollBox.scrollTop = lockedPreviewScrollTop;
        }
      };
      window.requestAnimationFrame(() => {
        enforceLockedScroll();
        window.requestAnimationFrame(enforceLockedScroll);
      });

      if (landEl) {
        const measureLandRect = () => measureThumbLandRect(landEl);
        completeRouteCoverFlight({
          target: 'archive',
          id: pendingMeta.id,
          resolveToRect: measureLandRect,
          resolveLiveToRect: measureLandRect,
          toRadius: '2px',
          durationMs: 400,
          fadeTail: true,
          onComplete: () => setCoverFlightPending(false),
        });
      }
      return;
    }

    // Case 1B: Flight targets this archive's main hero cover (opening from Home, Hero Read, Related title, or File-Tree view)
    if (pendingMeta.id === metadata.arcid) {
      if (!heroCoverRef.current) return;
      if (!pendingRestore && typeof window !== 'undefined' && window.scrollY > 0) {
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }
      pendingRestoreScrollRef.current = null;
      const measureHeroRect = () => {
        const rect = heroCoverRef.current?.getBoundingClientRect();
        if (!rect || rect.width < 8 || rect.height < 8) return null;
        return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
      };
      const claimed = completeRouteCoverFlight({
        target: 'archive',
        id: metadata.arcid,
        resolveToRect: measureHeroRect,
        resolveLiveToRect: measureHeroRect,
        toRadius: '2px',
        durationMs: 400,
        onComplete: () => setCoverFlightPending(false),
      });
      if (!claimed && coverFlightPending) {
        const rafId = window.requestAnimationFrame(() => setCoverFlightPending(false));
        return () => window.cancelAnimationFrame(rafId);
      }
      return;
    }

    // Case 2: Returning from a bottom Related Recommendation back to this Archive Detail page
    if (coverFlightPending) {
      setCoverFlightPending(false);
    }
    const pendingId = pendingMeta.id;
    if (!pendingId || (relatedLoading && relatedArchives.length === 0)) {
      return;
    }
    const relatedRowEl = relatedRowScrollRef.current;
    if (relatedRowEl && typeof pendingRestore?.relatedScrollLeft === 'number' && pendingRestore.relatedScrollLeft > 0) {
      relatedRowEl.scrollLeft = pendingRestore.relatedScrollLeft;
    }
    const escapeSelectorValue = (value: string) =>
      typeof CSS !== 'undefined' && typeof CSS.escape === 'function'
        ? CSS.escape(value)
        : value.replace(/"/g, '\\"');
    const exactRelatedCover =
      (relatedRowEl || document).querySelector<HTMLElement>(
        `[data-rhine-card-cover="${escapeSelectorValue(pendingId)}"]`
      ) ||
      (pendingRestore?.clickedRelatedId && pendingRestore.clickedRelatedId !== pendingId
        ? (relatedRowEl || document).querySelector<HTMLElement>(
            `[data-rhine-card-cover="${escapeSelectorValue(pendingRestore.clickedRelatedId)}"]`
          )
        : null);

    if (pendingRestore && pendingRestore.scrollY > 0) {
      window.scrollTo({ top: pendingRestore.scrollY, behavior: 'instant' as ScrollBehavior });
    }

    let landRelatedEl: HTMLElement | null = null;
    if (!widthChanged && exactRelatedCover) {
      const rect = exactRelatedCover.getBoundingClientRect();
      if (!isRectVisibleInBounds(rect, relatedRowEl)) {
        exactRelatedCover.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'instant' as ScrollBehavior });
      }
      landRelatedEl = exactRelatedCover;
    } else if (widthChanged) {
      // Viewport width changed while reading: land on the visible Related Recommendation card closest to screen center!
      landRelatedEl =
        findNearestVisibleElement('[data-rhine-card-cover]', relatedRowEl) || exactRelatedCover;
    }

    if (landRelatedEl) {
      const lockedScrollY = window.scrollY;
      const lockedScrollLeft = relatedRowEl?.scrollLeft ?? 0;
      pendingRestoreScrollRef.current = null;
      // Reinforce vertical + horizontal scroll positions on next frame in case browser restoration nudges them
      window.requestAnimationFrame(() => {
        if (Math.abs(window.scrollY - lockedScrollY) > 16) {
          window.scrollTo({ top: lockedScrollY, behavior: 'instant' as ScrollBehavior });
        }
        if (relatedRowEl && Math.abs(relatedRowEl.scrollLeft - lockedScrollLeft) > 8) {
          relatedRowEl.scrollLeft = lockedScrollLeft;
        }
      });
      const measureRelatedRect = () => {
        if (!landRelatedEl.isConnected) return null;
        const rect = landRelatedEl.getBoundingClientRect();
        if (rect.width < 8 || rect.height < 8) return null;
        return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
      };
      completeRouteCoverFlight({
        target: 'archive',
        id: pendingId,
        resolveToRect: measureRelatedRect,
        resolveLiveToRect: measureRelatedRect,
        toRadius: '2px',
        durationMs: 400,
        fadeTail: true,
        onComplete: () => setCoverFlightPending(false),
      });
    } else if (!relatedLoading) {
      pendingRestoreScrollRef.current = null;
      const heroRect = heroCoverRef.current?.getBoundingClientRect();
      if (
        typeof window !== 'undefined' &&
        heroRect &&
        (heroRect.bottom <= 24 || heroRect.top >= window.innerHeight - 24)
      ) {
        window.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
      }
      completeRouteCoverFlight({
        target: 'archive',
        id: pendingId,
        resolveToRect: () => {
          const rect = heroCoverRef.current?.getBoundingClientRect();
          if (!rect || rect.width < 8 || rect.height < 8) return null;
          return { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
        },
        toRadius: '2px',
        durationMs: 360,
        fadeTail: true,
        onComplete: () => setCoverFlightPending(false),
      });
    }
  }, [coverFlightPending, flightRetryTick, metadata, mounted, pages.length, previewLoading, relatedArchives, relatedLoading]);

  const { tankoubons, tankoubonPreviewArchives, loading: tankoubonsLoading } = useArchiveTankoubons({
    archiveId: isSourceMode ? null : id,
  });

  const metadataTags = metadata?.tags;
  const metadataPageCount = typeof metadata?.pagecount === 'number' ? metadata.pagecount : 0;
  const metadataProgress = typeof metadata?.progress === 'number' ? metadata.progress : 0;
  const metadataArcid = metadata?.arcid;

  const tags = useMemo(() => {
    return Array.isArray(metadataTags)
      ? metadataTags.map((tag) => String(tag || '').trim()).filter(Boolean)
      : [];
  }, [metadataTags]);

  const progressPercent = useMemo(() => {
    if (!metadataPageCount || !metadataProgress) return 0;
    return Math.max(0, Math.min(100, Math.round((metadataProgress / metadataPageCount) * 100)));
  }, [metadataPageCount, metadataProgress]);
  const isTvArchive = useMemo(() => isTvArchiveMetadata(metadata), [metadata]);
  const tvMetaSummary = useMemo(() => getTvMetaSummary(metadataTags), [metadataTags]);

  // metadata.tags can be translated by backend (via ?lang=).
  // Build a reverse map so hover/click can still target the canonical tag stored in DB.
  // Cached in-memory per (id, language) so returning from Reader/Related never re-wraps tags or shifts side height!
  const cachedTagTranslations = readCachedTagTranslations(id, language);
  const [tagTranslationState, setTagTranslationState] = useState<{
    key: string;
    map: Record<string, string>;
  }>(() => ({
    key: id ? `${id}|${language}` : '',
    map: cachedTagTranslations ?? {},
  }));
  useEffect(() => {
    if (!id) return;
    const key = `${id}|${language}`;
    const cached = readCachedTagTranslations(id, language);
    if (cached) {
      setTagTranslationState((prev) => (prev.key === key && prev.map === cached ? prev : { key, map: cached }));
      return;
    }
    let cancelled = false;
    void TagService.getTranslations(language, id)
      .then((map) => {
        if (!cancelled) {
          const resolved = map || {};
          writeCachedTagTranslations(id, language, resolved);
          setTagTranslationState({ key, map: resolved });
        }
      })
      .catch(() => {
        if (!cancelled) setTagTranslationState({ key, map: {} });
      });
    return () => {
      cancelled = true;
    };
  }, [id, language]);

  const currentTagKey = id ? `${id}|${language}` : '';
  const tagTranslationMap = useMemo(
    () => (tagTranslationState.key === currentTagKey ? tagTranslationState.map : cachedTagTranslations ?? EMPTY_TAG_TRANSLATION_MAP),
    [cachedTagTranslations, currentTagKey, tagTranslationState.key, tagTranslationState.map]
  );

  const tagReverseMap = useMemo(() => {
    const rev: Record<string, string> = {};
    for (const [canonical, translated] of Object.entries(tagTranslationMap || {})) {
      const t2 = (translated || '').trim();
      if (!t2) continue;
      const idx = canonical.indexOf(':');
      if (idx > 0) {
        const ns = canonical.slice(0, idx);
        rev[`${ns}:${t2}`] = canonical;
      } else {
        rev[t2] = canonical;
      }
    }
    return rev;
  }, [tagTranslationMap]);

  const toCanonicalTag = useCallback(
    (displayFullTag: string) => {
      return tagReverseMap[displayFullTag] || displayFullTag;
    },
    [tagReverseMap]
  );

  const handleTagClick = useCallback(
    (fullTag: string) => {
      const canonical = toCanonicalTag(fullTag);
      const exactQuery = buildExactTagSearchQuery(canonical);
      if (!exactQuery) return;
      router.push(`/?q=${encodeURIComponent(exactQuery)}`);
    },
    [router, toCanonicalTag]
  );

  const renderTagBadge = useCallback(
    (displayFullTag: string, index: number = 0) => {
      const canonical = toCanonicalTag(displayFullTag);

      return (
        <ArchiveSearchTagBadge
          key={displayFullTag}
          displayFullTag={displayFullTag}
          canonicalFullTag={canonical}
          decodeDelayMs={160 + Math.min(index * 30, 360)}
          onClick={() => handleTagClick(displayFullTag)}
        />
      );
    },
    [handleTagClick, toCanonicalTag]
  );

  const [favoriteLoading, setFavoriteLoading] = useState(false);
  const handleFavoriteClick = useCallback(async () => {
    if (!id || favoriteLoading) return;

    setFavoriteLoading(true);
    try {
      const ok = await FavoriteService.setFavorite('archive', id, !isFavorite);
      if (ok) setIsFavorite(!isFavorite);
    } catch (err) {
      logger.operationFailed('toggle favorite', err);
    } finally {
      setFavoriteLoading(false);
    }
  }, [favoriteLoading, id, isFavorite, setIsFavorite]);

  useEffect(() => {
    if (!metadataArcid) {
      setRelatedState({ key: '', items: [], loading: false });
      return;
    }

    const key = `${metadataArcid}|${language}`;
    // Reuse cached related recommendations so returning from a clicked related archive
    // NEVER reshuffles the row and always lands the reverse cover-flight onto the exact card!
    const cached = getCachedArchiveRelated(metadataArcid, language);
    if (cached) {
      setRelatedState((prev) =>
        prev.key === key && prev.items === cached && !prev.loading
          ? prev
          : { key, items: cached, loading: false }
      );
      return;
    }

    let cancelled = false;
    setRelatedState({ key, items: [], loading: true });

    void RecommendationService.getArchiveRelated(metadataArcid, { count: 12, lang: language })
      .then((items) => {
        if (!cancelled) {
          setCachedArchiveRelated(metadataArcid, language, items);
          setRelatedState({ key, items, loading: false });
        }
      })
      .catch((err) => {
        logger.apiError('fetch archive related recommendations', err);
        if (!cancelled) {
          setRelatedState({ key, items: [], loading: false });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [language, metadataArcid]);

  const trackRelatedInteraction = useCallback(
    async (
      interactionType: 'click' | 'open_reader' | 'favorite',
      itemType: RecommendationItemType,
      itemId: string
    ) => {
      if (!metadataArcid) return;

      try {
        await RecommendationService.recordInteraction({
          scene: 'archive_related',
          seed_entity_type: 'archive',
          seed_entity_id: metadataArcid,
          item_type: itemType,
          item_id: itemId,
          interaction_type: interactionType,
        });
      } catch (err) {
        logger.apiError(`track archive related ${interactionType}`, err);
      }
    },
    [metadataArcid]
  );

  const [editDialogOpen, setEditDialogOpen] = useState(false);

  const openEditDialog = useCallback(() => {
    if (!isAuthenticated) return;
    setEditDialogOpen(true);
  }, [isAuthenticated]);

  const [isNewStatusLoading, setIsNewStatusLoading] = useState(false);
  const handleMarkAsRead = useCallback(async () => {
    if (!metadata) return;
    setIsNewStatusLoading(true);
    try {
      await ArchiveService.clearIsNew(metadata.arcid);
      await refetch();
    } catch (err) {
      logger.operationFailed('mark as read', err);
      showError(t('archive.markAsReadFailed'));
    } finally {
      setIsNewStatusLoading(false);
    }
  }, [metadata, refetch, showError, t]);

  const handleMarkAsNew = useCallback(async () => {
    if (!metadata) return;
    setIsNewStatusLoading(true);
    try {
      await ArchiveService.setIsNew(metadata.arcid);
      await refetch();
    } catch (err) {
      logger.operationFailed('mark as new', err);
      showError(t('archive.markAsNewFailed'));
    } finally {
      setIsNewStatusLoading(false);
    }
  }, [metadata, refetch, showError, t]);

  const [deleteLoading, setDeleteLoading] = useState(false);
  const handleDeleteArchive = useCallback(async () => {
    if (!metadata) return;
    if (!isAdmin) {
      showError('只有管理员才能删除档案');
      return;
    }

    const confirmed = await confirm({
      title: '确认删除',
      description: `确定要删除档案 "${metadata.title}" 吗？\n\n此操作不可恢复，将删除：\n- 档案数据库记录\n- 用户收藏记录\n- 阅读状态记录\n- 标签关联`,
      confirmText: '删除',
      cancelText: '取消',
      variant: 'destructive',
    });

    if (!confirmed) return;

    setDeleteLoading(true);
    try {
      await ArchiveService.deleteArchive(metadata.arcid);
      success('档案删除成功');
      router.push('/');
    } catch (err) {
      logger.operationFailed('delete archive', err);
      const errorMessage = extractApiError(err, '删除失败');
      showError(`删除失败: ${errorMessage}`);
    } finally {
      setDeleteLoading(false);
    }
  }, [confirm, isAdmin, metadata, router, showError, success]);

  if (!mounted || loading) {
    return (
      <div className="rhine-app-grid min-h-dvh">
        <div className="mx-auto w-full max-w-[1400px] px-4 py-8">
          <div className="rounded-sm border border-border/80 bg-card/75 text-center py-12">
            <p className="font-mono text-xs tracking-[0.16em] uppercase text-muted-foreground">{t('common.loading')}</p>
          </div>
        </div>
      </div>
    );
  }

  if (error || !metadata) {
    return (
      <div className="rhine-app-grid min-h-dvh">
        <div className="mx-auto w-full max-w-[1400px] px-4 py-8">
          <div className="rounded-sm border border-border/80 bg-card/85 text-center py-12 px-4">
            <p className="font-mono text-xs tracking-[0.12em] uppercase text-rhine-orange mb-4">{error || t('archive.notFound')}</p>
            <Link href="/">
              <Button variant="outline" className="rounded-[2px] font-mono text-xs tracking-wider uppercase">{t('archive.backToHome')}</Button>
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const coverAssetId = getArchiveAssetId(metadata, 'cover');
  const backdropAssetId = getArchiveAssetId(metadata, 'backdrop');
  const backdropUrl = backdropAssetId ? `/api/assets/${backdropAssetId}` : '';
  const clearlogoAssetId = getArchiveAssetId(metadata, 'clearlogo');
  const clearlogoUrl = clearlogoAssetId ? `/api/assets/${clearlogoAssetId}` : '';
  const readerHref =
    isSourceMode && sourceNamespace && remoteId
      ? `/reader?source=${encodeURIComponent(sourceNamespace)}&remote_id=${encodeURIComponent(remoteId)}`
      : buildReaderPath(rawId ?? metadata.arcid, metadata.progress);

  const badges = (
    <>
      <Badge className="rounded-[2px] bg-primary font-mono text-[10px] tracking-[0.1em] uppercase text-primary-foreground hover:bg-primary/90">
        <BookOpen className="w-3 h-3 mr-1" />
        {t('archive.archiveLabel')}
      </Badge>
      {isTvArchive && tvMetaSummary.season ? (
        <Badge variant="secondary" className="rounded-[2px] font-mono text-[10px]">S{tvMetaSummary.season.padStart(2, '0')}</Badge>
      ) : null}
      {isTvArchive && tvMetaSummary.status ? (
        <Badge variant="outline" className="rounded-[2px] font-mono text-[10px] capitalize">
          {tvMetaSummary.status}
        </Badge>
      ) : null}
      {isTvArchive && tvMetaSummary.year ? (
        <Badge variant="outline" className="rounded-[2px] font-mono text-[10px] tabular-nums">{tvMetaSummary.year}</Badge>
      ) : null}
    </>
  );

  const metaRow = (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-xs text-muted-foreground tabular-nums">
      <span>
        {isTvArchive ? t('archive.episodeCount') : t('archive.pageCount')}{' '}
        <RhineRollingNumber value={metadata.pagecount || 0} className="font-semibold text-foreground" />
      </span>
      <span className="text-muted-foreground/60">/</span>
      <span className="truncate" title={metadata.release_at}>
        {t('archive.releaseAt')} {metadata.release_at ? formatDate(metadata.release_at) : t('archive.unknown')}
      </span>
      <span className="text-muted-foreground/60">/</span>
      <span className="truncate" title={metadata.updated_at}>
        {t('archive.updatedAt')} {metadata.updated_at ? formatDate(metadata.updated_at) : t('archive.unknown')}
      </span>
      <span className="text-muted-foreground/60">/</span>
      <span className="text-foreground font-medium">
        {t('archive.progress')}{' '}
        <RhineRollingNumber value={progressPercent} suffix="%" />
      </span>
      {progressPercent > 0 ? (
        <div className="rhine-progress-sheen w-full">
          <Progress className="mt-2 h-1.5 rounded-[1px]" value={progressPercent} />
        </div>
      ) : null}
    </div>
  );

  const iconActions = [
    !isSourceMode
      ? {
          id: 'add-to-tankoubon',
          icon: <FolderPlus className="w-4 h-4" />,
          title: t('tankoubon.addToCollection'),
          dialog: (
            <AddToTankoubonDialog
              archiveId={metadata.arcid}
              trigger={
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="rhine-icon-square-btn aspect-square h-9 w-9 border-border/85 bg-background/60 transition-[border-color,transform,background-color] duration-200 hover:-translate-y-0.5 hover:border-foreground/50 dark:hover:border-rhine-accent/70"
                  title={t('tankoubon.addToCollection')}
                >
                  <FolderPlus className="w-4 h-4" />
                </Button>
              }
            />
          ),
        }
      : null,
    {
      id: 'favorite',
      icon: (
        <Heart
          className="w-4 h-4"
          fill={isFavorite ? 'hsl(var(--rhine-accent))' : 'none'}
          stroke="currentColor"
          strokeWidth={2.1}
        />
      ),
      title: isFavorite ? t('common.unfavorite') : t('common.favorite'),
      onClick: handleFavoriteClick,
      disabled: !isAuthenticated || favoriteLoading || isSourceMode,
      className: isFavorite ? 'border-foreground/45 text-foreground dark:border-rhine-accent/70' : '',
    },
    {
      id: 'download',
      icon: <Download className="w-4 h-4" />,
      title: t('archive.download'),
      onClick: async () => {
        if (isSourceMode && sourceNamespace && remoteId) {
          try {
            const sourceId = `source:${sourceNamespace}:${remoteId}`;
            await ArchiveService.downloadArchive(sourceId);
            success(t('source.downloadTaskCreated'));
            router.push('/settings/tasks');
          } catch {
            showError(t('source.downloadTaskCreateFailed'));
          }
          return;
        }
        void ArchiveService.downloadArchive(metadata.arcid);
      },
    },
    !isSourceMode
      ? {
          id: 'read-status',
          icon: metadata.isnew ? (
            <CheckCircle className="w-4 h-4" />
          ) : (
            <RotateCcw className="w-4 h-4" />
          ),
          title: metadata.isnew ? t('archive.markAsRead') : t('archive.markAsNew'),
          onClick: metadata.isnew ? handleMarkAsRead : handleMarkAsNew,
          disabled: !isAuthenticated || isNewStatusLoading,
        }
      : null,
    !isSourceMode
      ? {
          id: 'edit',
          icon: <Edit className="w-4 h-4" />,
          title: t('common.edit'),
          onClick: openEditDialog,
          disabled: !isAuthenticated,
        }
      : null,
    !isSourceMode && isAdmin
      ? {
          id: 'delete',
          icon: <Trash2 className="w-4 h-4" />,
          title: t('common.delete'),
          onClick: handleDeleteArchive,
          disabled: deleteLoading,
          destructive: true,
        }
      : null,
  ].filter(Boolean) as {
    id: string;
    icon: React.ReactNode;
    title: string;
    dialog?: React.ReactNode;
    onClick?: () => void;
    disabled?: boolean;
    destructive?: boolean;
    className?: string;
  }[];

  const specimenCode = metadata.arcid.slice(0, 10).toUpperCase();

  return (
    <div className="rhine-app-grid relative min-h-dvh bg-background overflow-hidden pb-[calc(env(safe-area-inset-bottom)+4rem)] lg:pb-0">
      <RhineAmbientStage label={`DOSSIER // ${specimenCode}`} />

      {/* Top-only backdrop, fading into the page background (mirrors the prototype).
          Falls back to the cover image when no backdrop is available. */}
      {backdropUrl || coverAssetId ? (
        <div className="detail-backdrop rhine-backdrop-iris" aria-hidden="true">
          <Image
            src={backdropUrl || `/api/assets/${coverAssetId}`}
            alt=""
            fill
            className="object-cover saturate-110"
            style={{ filter: 'blur(1px)' }}
            sizes="100vw"
            unoptimized
          />
          <div className="detail-backdrop-overlay" />
        </div>
      ) : null}

      <main className="relative z-10 mx-auto w-full max-w-[1400px] px-4 pt-5 pb-2 sm:pb-6">
        <div className="space-y-7">
          {/* Rhine Lab Specimen Telemetry Strip */}
          <div
            className={`${skipSectionEntrance ? '' : 'rhine-section-enter '}flex flex-wrap items-center justify-between gap-2 border-b border-border pb-2.5 text-[11px] uppercase`}
            style={skipSectionEntrance ? undefined : { ['--rhine-delay' as string]: '40ms' }}
          >
            <div className="flex items-center gap-2.5 text-muted-foreground min-w-0">
              <button
                type="button"
                onClick={() => {
                  const parentArchiveId = popArchiveDetailParent(metadata.arcid);
                  const originReturnUrl = parentArchiveId ? null : popArchiveDetailReturnUrl(metadata.arcid);
                  const readerOrigin = getReaderOriginHomeCover();
                  const isReturningLibrary =
                    !parentArchiveId &&
                    (Boolean(originReturnUrl?.startsWith('/library')) ||
                      (!originReturnUrl && readerOrigin?.surface === 'library'));
                  const isReturningHome = !parentArchiveId && !originReturnUrl && !isReturningLibrary;
                  const coverEl = heroCoverRef.current;
                  const rect = coverEl?.getBoundingClientRect();
                  const coverSrc = coverAssetId ? `/api/assets/${coverAssetId}` : '';
                  const imgEl = coverEl?.querySelector('img') as HTMLImageElement | null;
                  const naturalAspect =
                    imgEl && imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0
                      ? imgEl.naturalWidth / imgEl.naturalHeight
                      : undefined;
                  if (rect && coverSrc && rect.width >= 8 && rect.height >= 8) {
                    if (parentArchiveId || isReturningHome || isReturningLibrary) {
                      const flightTarget = parentArchiveId
                        ? 'archive'
                        : isReturningLibrary
                          ? 'library'
                          : 'home';
                      const flightId = parentArchiveId
                        ? metadata.arcid
                        : resolveHomeReturnCoverId(metadata.arcid);
                      armRouteCoverFlight({
                        target: flightTarget,
                        id: flightId,
                        src: imgEl?.currentSrc || coverSrc,
                        fromRect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
                        fromRadius: '2px',
                        fromNaturalAspect: naturalAspect,
                        direction: 'return',
                      });
                    }
                  }
                  if (isReturningHome || isReturningLibrary) {
                    clearReaderOriginHomeCover();
                    clearArchiveDetailParentStack();
                  }
                  const destination = parentArchiveId
                    ? `/archive?id=${parentArchiveId}`
                    : isReturningLibrary
                      ? (originReturnUrl?.startsWith('/library')
                          ? originReturnUrl
                          : readerOrigin?.returnUrl) || getLastLibraryUrl()
                      : originReturnUrl || getLastHomeUrl();
                  router.push(destination, { scroll: false });
                }}
                className="rhine-chamfer-sm rhine-press-wipe rhine-field inline-flex items-center gap-1.5 border border-border bg-card/85 px-2.5 py-0.5 text-foreground"
              >
                <span>←</span>
                <span>INDEX</span>
              </button>
              <span className="opacity-45">│</span>
              <span aria-hidden="true" className="rhine-status-pulse h-1.5 w-1.5 shrink-0 bg-rhine-accent" />
              <span className="rhine-eyebrow truncate font-semibold text-foreground/90">
                <RhineDecodeTitle text={`ARCHIVE // ${specimenCode}`} duration={560} delayMs={120} />
              </span>
              {metadata.archivetype ? (
                <span className="rhine-field rhine-radius-chip ml-0.5 hidden sm:inline border border-border bg-card/70 px-1.5 py-0.5 text-[10px]">
                  {metadata.archivetype.toUpperCase()}
                </span>
              ) : null}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {metadata.isnew ? (
                <span className="rhine-radius-chip bg-rhine-orange px-2 py-0.5 rhine-field text-[10px] font-bold text-[#111214]">
                  NEW ENTRY
                </span>
              ) : (
                <span className="text-[10px] text-muted-foreground tabular-nums">
                  VERIFIED · <RhineRollingNumber value={progressPercent} suffix="%" />
                </span>
              )}
            </div>
          </div>

          <DetailHeroLayout
            coverContainerRef={heroCoverRef}
            coverHidden={coverFlightPending}
            skipCoverDecrypt={arrivedWithCoverFlight}
            disableEntrance={skipSectionEntrance}
            cover={
              coverAssetId ? (
                <Image
                  src={`/api/assets/${coverAssetId}`}
                  alt={metadata.title || ''}
                  fill
                  className="object-cover"
                  sizes="(max-width: 640px) 112px, (max-width: 1024px) 164px, 232px"
                  unoptimized
                />
              ) : (
                <div className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">
                  {t('archive.noCover')}
                </div>
              )
            }
            badges={badges}
            title={metadata.title}
            meta={metaRow}
            description={metadata.description || undefined}
            tags={tags.length > 0 ? <CollapsibleTagRow items={tags.map((tag, idx) => renderTagBadge(tag, idx))} /> : undefined}
            clearlogoUrl={clearlogoUrl || undefined}
            clearlogoAlt={metadata.title || ''}
            actions={
              <DetailActionPanel
                primary={{
                  label: t('archive.startReading'),
                  icon: <BookOpen className="w-4 h-4" />,
                  href: readerHref,
                  onClick: () => {
                    const coverEl = heroCoverRef.current;
                    const rect = coverEl?.getBoundingClientRect();
                    const imgEl = coverEl?.querySelector('img') as HTMLImageElement | null;
                    const naturalAspect =
                      imgEl && imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0
                        ? imgEl.naturalWidth / imgEl.naturalHeight
                        : undefined;
                    if (rect && coverAssetId) {
                      armRouteCoverFlight({
                        target: 'reader',
                        id: rawId ?? metadata.arcid,
                        src: imgEl?.currentSrc || `/api/assets/${coverAssetId}`,
                        fromRect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
                        fromRadius: '2px',
                        fromNaturalAspect: naturalAspect,
                        direction: 'open',
                      });
                    }
                  },
                }}
                actions={iconActions}
              />
            }
          />

          {editDialogOpen && metadata ? (
            <BaseMediaCardEditController
              id={metadata.arcid}
              type="archive"
              initialTitle={metadata.title || ''}
              initialSummary={metadata.description || ''}
              initialTags={
                Array.isArray(metadata.tags) ? metadata.tags.join(', ') : (metadata.tags || '')
              }
              thumbnailAssetId={metadata.assets?.cover}
              onOpenChange={setEditDialogOpen}
              onSaved={() => {
                setEditDialogOpen(false);
                refetch();
              }}
            />
          ) : null}

          <DetailContentGrid
            cacheKey={metadata.arcid}
            main={
              <>
                <ArchivePreviewCard
                  metadata={metadata}
                  t={t}
                  previewLoading={previewLoading}
                  previewError={previewError}
                  pages={pages}
                  initialPreviewScrollTop={activeReturnState?.previewScrollTop}
                />

                {tankoubonsLoading || tankoubons.length > 0 ? (
                  <ArchiveCollectionsCard
                    t={t}
                    currentArchiveId={metadata.arcid}
                    tankoubons={tankoubons}
                    previewArchivesByTankoubonId={tankoubonPreviewArchives}
                    loading={tankoubonsLoading}
                  />
                ) : null}

                {relatedLoading || relatedArchives.length > 0 ? (
                  <section
                    className={`${skipSectionEntrance ? '' : 'rhine-section-enter '}rounded-sm border-none bg-transparent p-0 shadow-none dark:bg-transparent min-w-0`}
                    style={skipSectionEntrance ? undefined : { ['--rhine-delay' as string]: '280ms' }}
                  >
                    <div className="mb-4 border-b border-border/70 pb-2.5">
                      <div className="flex items-center gap-2">
                        <span aria-hidden="true" className="h-4 w-1 shrink-0 bg-rhine-accent" />
                        <span className="font-mono text-[10px] tracking-[0.16em] uppercase text-muted-foreground">
                          <RhineDecodeTitle text="REL // SIMILAR SPECIMENS" duration={320} />
                        </span>
                      </div>
                      <h2 className="mt-1 text-lg font-bold tracking-tight">{t('archive.relatedTitle')}</h2>
                      <p className="text-xs text-muted-foreground">{t('archive.relatedDescription')}</p>
                    </div>

                    {relatedLoading ? (
                      <div className="flex min-h-32 items-center justify-center">
                        <p className="text-sm text-muted-foreground">{t('common.loading')}</p>
                      </div>
                    ) : relatedArchives.length > 0 ? (
                      <RecommendationCardRow
                        items={relatedArchives}
                        scene="archive_related"
                        seedEntityType="archive"
                        seedEntityId={metadata.arcid}
                        cardSurfaceClassName="border-none shadow-none bg-transparent"
                        scrollContainerRef={relatedRowScrollRef}
                        initialScrollLeft={activeReturnState?.relatedScrollLeft}
                        onOpenReader={(itemType, itemId) => {
                          if (typeof window !== 'undefined') {
                            saveArchiveDetailScroll(metadata.arcid, {
                              scrollY: window.scrollY,
                              clickedRelatedId: itemId,
                              relatedScrollLeft: relatedRowScrollRef.current?.scrollLeft ?? 0,
                            });
                            if (itemType === 'archive') {
                              pushArchiveDetailParent(itemId, metadata.arcid);
                            }
                          }
                          void trackRelatedInteraction('open_reader', itemType, itemId);
                        }}
                        onOpenDetails={(itemType, itemId) => {
                          if (typeof window !== 'undefined') {
                            saveArchiveDetailScroll(metadata.arcid, {
                              scrollY: window.scrollY,
                              clickedRelatedId: itemId,
                              relatedScrollLeft: relatedRowScrollRef.current?.scrollLeft ?? 0,
                            });
                            if (itemType === 'archive') {
                              pushArchiveDetailParent(itemId, metadata.arcid);
                            }
                          }
                          void trackRelatedInteraction('click', itemType, itemId);
                        }}
                        onFavorite={(itemType, itemId) => {
                          void trackRelatedInteraction('favorite', itemType, itemId);
                        }}
                      />
                    ) : (
                      <p className="text-sm text-muted-foreground">{t('archive.noRelated')}</p>
                    )}
                  </section>
                ) : null}
              </>
            }
            side={
              <>
                {tags.length > 0 ? (
                  <DetailSectionCard title={t('archive.tagsAndMetadata') || '标签与元数据'} variant="glass">
                    <ArchiveTagGroups tags={tags} renderTag={renderTagBadge} />
                  </DetailSectionCard>
                ) : null}
                <ArchiveBasicInfoCard metadata={metadata} t={t} />
              </>
            }
          />
        </div>
      </main>

      <ArchiveMobileActions
        metadata={metadata}
        t={t}
        isEditing={false}
        isAuthenticated={isAuthenticated}
        isAdmin={isAdmin}
        isFavorite={isFavorite}
        favoriteLoading={favoriteLoading}
        isNewStatusLoading={isNewStatusLoading}
        deleteLoading={deleteLoading}
        isSourceMode={isSourceMode}
        sourceNamespace={sourceNamespace}
        remoteId={remoteId}
        onFavoriteClick={handleFavoriteClick}
        onMarkAsRead={handleMarkAsRead}
        onMarkAsNew={handleMarkAsNew}
        onStartEdit={openEditDialog}
        onDeleteArchive={handleDeleteArchive}
      />
    </div>
  );
}

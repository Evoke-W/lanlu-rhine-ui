'use client';

import Link from 'next/link';
import { useMemo, useState, useCallback, useRef, useEffect, useLayoutEffect } from 'react';
import { Film, FileText, Music } from 'lucide-react';
import { MemoizedImage } from '@/components/reader/components/MemoizedMedia';
import { RhineMobius2DLogo } from '@/components/rhine-ui/RhineMobiusLogos';
import { ArchiveService, type PageInfo } from '@/lib/services/archive-service';
import {
  buildVirtualMasonryLayout,
  useVirtualMasonryLayout,
  type VirtualMasonryLayoutItem,
} from '@/components/ui/hooks/useVirtualMasonryLayout';
import {
  cancelGridResizeReflow,
  captureGridReflowSnapshot,
  computeAnchoredScrollTop,
  computeAnchorTransformOriginY,
  computePhaseAlignedLeadingSlots,
  findTopLeftVisibleAnchor,
  GridMagneticScaleController,
  playGridResizeReflow,
  type GridReflowSnapshot,
  type GridVisibleAnchor,
} from '@/lib/motion/grid-resize-reflow';
import { armRouteCoverFlight } from '@/lib/utils/cover-flight';
import { saveArchiveDetailScroll } from '@/lib/utils/home-state-cache';
import type React from 'react';
import { getPageReleaseAt } from '@/lib/utils/tv-media';
import { formatDate } from '@/lib/utils/utils';

const GRID_GAP_PX = 8;
const OVERSCAN_PX = 480;
const DEFAULT_ASPECT_RATIO = 3 / 4;
const THUMB_IMAGE_CLASS = 'block max-h-full max-w-full object-contain';
const CONTENT_PADDING_CLASS = 'px-3 pb-2 pt-2';
const THUMB_CAPTION_HEIGHT_PX = 34;
const TOP_NORMALIZE_THRESHOLD_PX = 48;
const BOTTOM_ALIGN_THRESHOLD_PX = 48;

// Bounded module-level warm image cache so returning from Reader or Related Recommendations
// restores already-decoded thumbnails on Frame 0 with ZERO loading-logo flash or layout shift!
const WARM_THUMB_SRC_LIMIT = 1200;
const warmDetailThumbSrcCache = new Set<string>();

function markWarmDetailThumbSrc(src: string): void {
  if (!src) return;
  if (warmDetailThumbSrcCache.has(src)) return;
  warmDetailThumbSrcCache.add(src);
  while (warmDetailThumbSrcCache.size > WARM_THUMB_SRC_LIMIT) {
    const oldest = warmDetailThumbSrcCache.values().next().value;
    if (oldest === undefined) break;
    warmDetailThumbSrcCache.delete(oldest);
  }
}

function RhineDetailThumbImage({
  src,
  alt,
  widthPx,
  className,
  onLoad,
}: {
  src: string;
  alt: string;
  widthPx: number;
  className: string;
  onLoad?: (image: HTMLImageElement) => void;
}) {
  const isWarm = warmDetailThumbSrcCache.has(src);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(() => (isWarm ? src : null));
  const [settledOutSrc, setSettledOutSrc] = useState<string | null>(() => (isWarm ? src : null));
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const onLoadRef = useRef(onLoad);

  useEffect(() => {
    onLoadRef.current = onLoad;
  }, [onLoad]);

  const imgLoaded = loadedSrc === src || warmDetailThumbSrcCache.has(src);
  const logoSettledOut = settledOutSrc === src || warmDetailThumbSrcCache.has(src);

  useLayoutEffect(() => {
    const img = wrapRef.current?.querySelector('img');
    if (img && img.complete && img.naturalWidth > 0) {
      markWarmDetailThumbSrc(src);
      setLoadedSrc(src);
      setSettledOutSrc(src);
      onLoadRef.current?.(img);
    }
  }, [src]);

  useEffect(() => {
    if (!imgLoaded || logoSettledOut) return;
    const timer = window.setTimeout(() => setSettledOutSrc(src), 230);
    return () => window.clearTimeout(timer);
  }, [imgLoaded, logoSettledOut, src]);

  const logoWidth = Math.min(70, Math.max(44, Math.round(widthPx * 0.44)));

  return (
    <div ref={wrapRef} className="relative flex h-full w-full items-center justify-center overflow-hidden">
      {!logoSettledOut ? (
        <div
          aria-hidden="true"
          data-thumb-loader={imgLoaded ? 'exiting' : 'active'}
          className={`pointer-events-none absolute inset-0 z-[1] flex items-center justify-center transition-[opacity,transform] duration-[220ms] ease-out ${
            imgLoaded ? 'opacity-0 -translate-y-1.5 scale-95' : 'opacity-100 translate-y-0 scale-100'
          }`}
        >
          <div className="rhine-thumb-logo-enter">
            <RhineMobius2DLogo width={logoWidth} surface="auto" accent="orange" active={!imgLoaded} />
          </div>
        </div>
      ) : null}
      <MemoizedImage
        src={src}
        alt={alt}
        className={`${className} ${
          isWarm ? 'opacity-100' : `transition-opacity duration-[220ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${imgLoaded ? 'opacity-100' : 'opacity-0'}`
        }`}
        decoding="async"
        loading="eager"
        draggable={false}
        onLoad={(e) => {
          markWarmDetailThumbSrc(src);
          setLoadedSrc(src);
          onLoadRef.current?.(e.currentTarget);
        }}
        onError={() => {
          setLoadedSrc(src);
        }}
      />
    </div>
  );
}

type ThumbnailLayoutItem = {
  layout: VirtualMasonryLayoutItem<PageInfo>;
  mediaHeight: number;
};

type MasonryThumbnailGridProps = {
  pages: PageInfo[];
  currentPage?: number;
  onSelectPage?: (pageIndex: number) => void;
  isLink?: boolean;
  archiveId?: string;
  initialScrollTop?: number;
  t: (key: string) => string;
  className?: string;
  contentClassName?: string;
};

function getPageDisplayTitle(page: PageInfo, pageIndex: number, t: (key: string) => string): string {
  const customTitle = ArchiveService.getPageDisplayTitle(page);
  if (customTitle) return customTitle;
  return t('reader.pageAlt').replace('{page}', String(pageIndex + 1));
}

function getPageDisplayDescription(page: PageInfo): string {
  const releaseAt = getPageReleaseAt(page);
  return releaseAt ? formatDate(releaseAt) : '';
}

function getColumnCount(contentWidth: number): number {
  if (contentWidth < 400) return 2;
  if (contentWidth < 600) return 3;
  if (contentWidth < 900) return 4;
  if (contentWidth < 1200) return 5;
  if (contentWidth < 1600) return 6;
  return 7;
}

function computeThumbnailRowHeight(width: number, columns: number): number {
  const safeCols = Math.max(1, columns);
  const itemWidth = Math.max(1, (width - GRID_GAP_PX * Math.max(0, safeCols - 1)) / safeCols);
  return Math.max(64, itemWidth / DEFAULT_ASPECT_RATIO) + THUMB_CAPTION_HEIGHT_PX + GRID_GAP_PX;
}

const THUMBNAIL_LEADING_CACHE_LIMIT = 32;
const thumbnailLeadingCache = new Map<string, { leadingSlots: number; columns: number }>();

function writeThumbnailLeadingCache(key: string, leadingSlots: number, columns: number) {
  if (!key) return;
  if (leadingSlots <= 0) {
    thumbnailLeadingCache.delete(key);
    return;
  }
  if (thumbnailLeadingCache.has(key)) {
    thumbnailLeadingCache.delete(key);
  }
  thumbnailLeadingCache.set(key, { leadingSlots, columns });
  while (thumbnailLeadingCache.size > THUMBNAIL_LEADING_CACHE_LIMIT) {
    const oldest = thumbnailLeadingCache.keys().next().value;
    if (oldest === undefined) break;
    thumbnailLeadingCache.delete(oldest);
  }
}

export function MasonryThumbnailGrid({
  pages,
  currentPage,
  onSelectPage,
  isLink = false,
  archiveId,
  initialScrollTop,
  t,
  className = '',
  contentClassName = CONTENT_PADDING_CLASS,
}: MasonryThumbnailGridProps) {
  const [scrollTop, setScrollTop] = useState(() => (typeof initialScrollTop === 'number' && initialScrollTop > 0 ? initialScrollTop : 0));
  const [viewportHeight, setViewportHeight] = useState(500);
  const [contentWidth, setContentWidth] = useState(0);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const contentWrapperRef = useRef<HTMLDivElement | null>(null);
  const innerContainerRef = useRef<HTMLDivElement | null>(null);
  const restoredScrollRef = useRef<string | null>(null);
  const [contentPadding, setContentPadding] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const [videoReadyMap, setVideoReadyMap] = useState<Record<string, boolean>>({});
  const datasetScopeKey = `${archiveId ?? ''}:${pages.length > 0 ? ArchiveService.getPagePrimaryKey(pages[0]) || '0' : ''}`;
  const [leadingState, setLeadingState] = useState<{ scopeKey: string; count: number }>(() => {
    if (
      typeof initialScrollTop === 'number' &&
      initialScrollTop > TOP_NORMALIZE_THRESHOLD_PX &&
      datasetScopeKey
    ) {
      const cached = thumbnailLeadingCache.get(datasetScopeKey);
      if (cached && cached.leadingSlots > 0) {
        return { scopeKey: datasetScopeKey, count: cached.leadingSlots };
      }
    }
    return { scopeKey: datasetScopeKey, count: 0 };
  });
  const leadingSlots = leadingState.scopeKey === datasetScopeKey ? leadingState.count : 0;
  const magneticSpringRef = useRef<GridMagneticScaleController | null>(null);
  const resizeSessionAnchorRef = useRef<GridVisibleAnchor | null>(null);
  const resizeSessionTimerRef = useRef<number | null>(null);
  const pendingReflowRef = useRef<{
    snapshot: GridReflowSnapshot;
    targetScrollTop: number;
    expectedColumns: number;
    expectedWidth: number;
    expectedLeadingSlots: number;
    allowSameColumns?: boolean;
    preserveAnchoredScroll?: boolean;
    directionOverride?: 'widen' | 'narrow';
  } | null>(null);
  const pendingMagneticChaseRef = useRef<{
    targetWidth: number;
    columns: number;
    leadingSlots: number;
    targetScrollTop: number;
  } | null>(null);
  const pendingScrollAdjustRef = useRef<number | null>(null);
  const programmaticScrollRef = useRef<{ top: number; until: number } | null>(null);

  const clearResizeSessionAnchor = useCallback(() => {
    resizeSessionAnchorRef.current = null;
    if (resizeSessionTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(resizeSessionTimerRef.current);
      resizeSessionTimerRef.current = null;
    }
  }, []);

  const evaluateBottomAlignFromLiveViewportRef = useRef<() => void>(() => {});

  const touchResizeSessionAnchor = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (resizeSessionTimerRef.current !== null) {
      window.clearTimeout(resizeSessionTimerRef.current);
    }
    resizeSessionTimerRef.current = window.setTimeout(() => {
      resizeSessionAnchorRef.current = null;
      resizeSessionTimerRef.current = null;
      evaluateBottomAlignFromLiveViewportRef.current();
    }, 420);
  }, []);

  const getLayoutKey = useCallback((page: PageInfo, index: number) => {
    const pageKey = ArchiveService.getPagePrimaryKey(page);
    if (pageKey) return pageKey;
    return `page-${index}`;
  }, []);

  const getUniformItemHeight = useCallback(
    (_page: PageInfo, _index: number, itemWidth: number) => {
      const mediaHeight = Math.max(64, itemWidth / DEFAULT_ASPECT_RATIO);
      return mediaHeight + THUMB_CAPTION_HEIGHT_PX;
    },
    []
  );

  const handleVideoReady = useCallback((page: PageInfo, index: number) => {
    const key = getLayoutKey(page, index);
    setVideoReadyMap((prev) => {
      if (prev[key]) return prev;
      return {
        ...prev,
        [key]: true,
      };
    });
  }, [getLayoutKey]);

  const relativeScrollTop = Math.max(0, scrollTop - contentPadding.top);

  const gridLayout = useVirtualMasonryLayout({
    items: pages,
    containerWidth: contentWidth,
    scrollTop: relativeScrollTop,
    viewportHeight,
    gap: GRID_GAP_PX,
    overscan: OVERSCAN_PX,
    ordering: 'row-major',
    leadingSlots,
    getColumns: getColumnCount,
    getItemKey: getLayoutKey,
    getItemHeight: getUniformItemHeight,
  });

  const latestMetricsRef = useRef<{
    pages: PageInfo[];
    layoutItems: VirtualMasonryLayoutItem<PageInfo>[];
    totalHeight: number;
    columns: number;
    leadingSlots: number;
    scopeKey: string;
    contentWidth: number;
    viewportHeight: number;
    paddingTop: number;
    paddingLeft: number;
    scrollTop: number;
    getLayoutKey: (page: PageInfo, index: number) => string;
    getUniformItemHeight: (page: PageInfo, index: number, itemWidth: number) => number;
  }>({
    pages,
    layoutItems: gridLayout.layoutItems,
    totalHeight: gridLayout.totalHeight,
    columns: gridLayout.columns,
    leadingSlots,
    scopeKey: datasetScopeKey,
    contentWidth,
    viewportHeight,
    paddingTop: contentPadding.top,
    paddingLeft: contentPadding.left,
    scrollTop,
    getLayoutKey,
    getUniformItemHeight,
  });
  useLayoutEffect(() => {
    latestMetricsRef.current = {
      pages,
      layoutItems: gridLayout.layoutItems,
      totalHeight: gridLayout.totalHeight,
      columns: gridLayout.columns,
      leadingSlots,
      scopeKey: datasetScopeKey,
      contentWidth,
      viewportHeight,
      paddingTop: contentPadding.top,
      paddingLeft: contentPadding.left,
      scrollTop,
      getLayoutKey,
      getUniformItemHeight,
    };
  });

  useEffect(() => {
    if (!datasetScopeKey || gridLayout.columns <= 0) return;
    writeThumbnailLeadingCache(datasetScopeKey, leadingSlots, gridLayout.columns);
  }, [datasetScopeKey, gridLayout.columns, leadingSlots]);

  const evaluateBottomAlignFromLiveViewport = useCallback(() => {
    const scrollElement = scrollRef.current;
    const prev = latestMetricsRef.current;
    if (!scrollElement || pendingReflowRef.current) return;
    if (
      prev.columns <= 1 ||
      prev.pages.length <= prev.columns ||
      prev.contentWidth <= 0 ||
      prev.viewportHeight <= 0 ||
      prev.totalHeight <= prev.viewportHeight + 160
    ) {
      return;
    }
    const liveTop = scrollElement.scrollTop;
    const liveRelativeTop = Math.max(0, liveTop - prev.paddingTop);
    if (liveRelativeTop <= Math.max(200, prev.viewportHeight * 0.45)) {
      return;
    }
    const tailLeading = (prev.columns - (prev.pages.length % prev.columns)) % prev.columns;
    const distanceToBottom = prev.totalHeight - (liveRelativeTop + prev.viewportHeight);
    if (distanceToBottom <= BOTTOM_ALIGN_THRESHOLD_PX && tailLeading !== prev.leadingSlots) {
      const nextPreview = buildVirtualMasonryLayout({
        items: prev.pages,
        containerWidth: prev.contentWidth,
        gap: GRID_GAP_PX,
        ordering: 'row-major',
        leadingSlots: tailLeading,
        getColumns: () => prev.columns,
        getItemKey: prev.getLayoutKey,
        getItemHeight: prev.getUniformItemHeight,
      });
      const targetScrollTop = Math.max(0, liveTop + (nextPreview.totalHeight - prev.totalHeight));
      const innerEl = innerContainerRef.current;
      if (innerEl && prev.layoutItems.length > 0) {
        const snapshot = captureGridReflowSnapshot({
          innerEl,
          scrollRoot: scrollElement,
          prevLayoutItems: prev.layoutItems,
          prevColumns: prev.columns,
          prevScrollTop: liveTop,
          prevContainerOffsetTop: prev.paddingTop,
          prevViewportHeight: prev.viewportHeight,
        });
        pendingReflowRef.current = {
          snapshot,
          targetScrollTop,
          expectedColumns: prev.columns,
          expectedWidth: prev.contentWidth,
          expectedLeadingSlots: tailLeading,
          allowSameColumns: true,
          directionOverride: 'narrow',
        };
        pendingMagneticChaseRef.current = null;
      }
      setLeadingState({ scopeKey: prev.scopeKey, count: tailLeading });
      setScrollTop(targetScrollTop);
    }
  }, []);

  useLayoutEffect(() => {
    evaluateBottomAlignFromLiveViewportRef.current = evaluateBottomAlignFromLiveViewport;
  });

  useEffect(() => {
    if (resizeSessionAnchorRef.current) return;
    evaluateBottomAlignFromLiveViewport();
  }, [contentWidth, evaluateBottomAlignFromLiveViewport, gridLayout.columns, gridLayout.totalHeight, viewportHeight]);

  useEffect(() => {
    clearResizeSessionAnchor();
    pendingReflowRef.current = null;
    pendingMagneticChaseRef.current = null;
    pendingScrollAdjustRef.current = null;
  }, [archiveId, clearResizeSessionAnchor]);

  const applyScrollPosition = useCallback((targetScrollTop: number) => {
    const scrollElement = scrollRef.current;
    if (!scrollElement) return;
    const clamped = Math.max(0, Math.round(targetScrollTop));
    if (Math.abs(scrollElement.scrollTop - clamped) >= 1) {
      scrollElement.scrollTop = clamped;
    }
    const actualTop = scrollElement.scrollTop;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    programmaticScrollRef.current = { top: actualTop, until: now + 120 };
  }, []);

  const updateViewport = useCallback(() => {
    const scrollElement = scrollRef.current;
    if (!scrollElement) return;

    const contentEl = contentWrapperRef.current ?? scrollElement;
    const computedStyle = window.getComputedStyle(contentEl);
    const paddingLeft = parseFloat(computedStyle.paddingLeft) || 0;
    const paddingRight = parseFloat(computedStyle.paddingRight) || 0;
    const paddingTop = parseFloat(computedStyle.paddingTop) || 0;
    const paddingBottom = parseFloat(computedStyle.paddingBottom) || 0;
    const nextContentWidth = Math.max(0, scrollElement.clientWidth - paddingLeft - paddingRight);
    const nextViewportHeight = scrollElement.clientHeight;
    const currentScrollTop = scrollElement.scrollTop;

    const prev = latestMetricsRef.current;
    const sameDimensions =
      nextContentWidth === prev.contentWidth &&
      nextViewportHeight === prev.viewportHeight &&
      paddingTop === prev.paddingTop &&
      paddingLeft === prev.paddingLeft;
    if (sameDimensions) {
      return;
    }

    let nextScrollTop: number | null = null;
    let nextLeadingSlots = prev.leadingSlots;
    const isLiveWidthResize =
      prev.contentWidth > 0 &&
      nextContentWidth > 0 &&
      nextContentWidth !== prev.contentWidth &&
      prev.layoutItems.length > 0;

    if (isLiveWidthResize) {
      const nextColumns = getColumnCount(nextContentWidth);
      const prevRelativeScrollTop = Math.max(0, currentScrollTop - prev.paddingTop);
      if (!resizeSessionAnchorRef.current) {
        resizeSessionAnchorRef.current = findTopLeftVisibleAnchor(
          prev.layoutItems,
          prevRelativeScrollTop,
          prev.viewportHeight || nextViewportHeight
        );
      }
      touchResizeSessionAnchor();
      const anchor = resizeSessionAnchorRef.current;

      if (anchor?.wasAtTop || prevRelativeScrollTop <= 4) {
        nextLeadingSlots = 0;
      } else if (nextColumns !== prev.columns) {
        nextLeadingSlots = computePhaseAlignedLeadingSlots(anchor, nextColumns);
      } else {
        nextLeadingSlots = nextColumns > 1 ? prev.leadingSlots % nextColumns : 0;
      }

      const preliminaryLayout = buildVirtualMasonryLayout({
        items: prev.pages,
        containerWidth: nextContentWidth,
        gap: GRID_GAP_PX,
        ordering: 'row-major',
        leadingSlots: nextLeadingSlots,
        getColumns: getColumnCount,
        getItemKey: prev.getLayoutKey,
        getItemHeight: prev.getUniformItemHeight,
      });

      const preliminaryScrollTop = computeAnchoredScrollTop({
        anchor,
        nextLayoutItems: preliminaryLayout.layoutItems,
        prevScrollTop: currentScrollTop,
        prevContainerOffsetTop: prev.paddingTop,
        nextContainerOffsetTop: paddingTop,
      });

      const effectiveViewportH =
        nextViewportHeight > 0 ? nextViewportHeight : prev.viewportHeight;
      let adjustedForBottom = false;
      if (
        !(anchor?.wasAtTop || prevRelativeScrollTop <= 4) &&
        nextColumns > 1 &&
        prev.pages.length > nextColumns &&
        preliminaryLayout.totalHeight > effectiveViewportH + 160
      ) {
        const maxPossibleScrollTop = Math.max(
          0,
          paddingTop + preliminaryLayout.totalHeight + paddingBottom - effectiveViewportH
        );
        const effectiveNextScrollTop = Math.min(preliminaryScrollTop, maxPossibleScrollTop);
        const effectiveNextRelativeTop = Math.max(0, effectiveNextScrollTop - paddingTop);
        if (effectiveNextRelativeTop <= TOP_NORMALIZE_THRESHOLD_PX) {
          if (nextLeadingSlots !== 0) {
            nextLeadingSlots = 0;
            adjustedForBottom = true;
          }
        } else if (effectiveNextRelativeTop > Math.max(200, effectiveViewportH * 0.45)) {
          const distanceToBottom =
            preliminaryLayout.totalHeight - (effectiveNextRelativeTop + effectiveViewportH);
          if (distanceToBottom <= BOTTOM_ALIGN_THRESHOLD_PX) {
            const tailLeading = (nextColumns - (prev.pages.length % nextColumns)) % nextColumns;
            if (tailLeading !== nextLeadingSlots) {
              nextLeadingSlots = tailLeading;
              adjustedForBottom = true;
            }
          }
        }
      }

      const nextLayoutPreview = adjustedForBottom
        ? buildVirtualMasonryLayout({
            items: prev.pages,
            containerWidth: nextContentWidth,
            gap: GRID_GAP_PX,
            ordering: 'row-major',
            leadingSlots: nextLeadingSlots,
            getColumns: getColumnCount,
            getItemKey: prev.getLayoutKey,
            getItemHeight: prev.getUniformItemHeight,
          })
        : preliminaryLayout;

      const anchoredScrollTop = adjustedForBottom
        ? computeAnchoredScrollTop({
            anchor,
            nextLayoutItems: nextLayoutPreview.layoutItems,
            prevScrollTop: currentScrollTop,
            prevContainerOffsetTop: prev.paddingTop,
            nextContainerOffsetTop: paddingTop,
          })
        : preliminaryScrollTop;

      const innerEl = innerContainerRef.current;
      const sameColumnsLeadingChange =
        nextColumns === prev.columns && nextLeadingSlots !== prev.leadingSlots;
      if ((nextColumns !== prev.columns || nextLeadingSlots !== prev.leadingSlots) && innerEl) {
        const existingPending = pendingReflowRef.current;
        const snapshot =
          existingPending && !existingPending.allowSameColumns
            ? existingPending.snapshot
            : captureGridReflowSnapshot({
                innerEl,
                scrollRoot: scrollElement,
                prevLayoutItems: prev.layoutItems,
                prevColumns: prev.columns,
                prevScrollTop: currentScrollTop,
                prevContainerOffsetTop: prev.paddingTop,
                prevViewportHeight: prev.viewportHeight || nextViewportHeight,
              });
        pendingReflowRef.current = {
          snapshot,
          targetScrollTop: anchoredScrollTop,
          expectedColumns: nextColumns,
          expectedWidth: nextContentWidth,
          expectedLeadingSlots: nextLeadingSlots,
          allowSameColumns: sameColumnsLeadingChange ? true : undefined,
          preserveAnchoredScroll: sameColumnsLeadingChange ? true : undefined,
          directionOverride: sameColumnsLeadingChange
            ? nextLeadingSlots > prev.leadingSlots
              ? 'narrow'
              : 'widen'
            : undefined,
        };
        pendingMagneticChaseRef.current = null;
      } else if (nextContentWidth !== prev.contentWidth && innerEl) {
        pendingMagneticChaseRef.current = {
          targetWidth: nextContentWidth,
          columns: nextColumns,
          leadingSlots: nextLeadingSlots,
          targetScrollTop: anchoredScrollTop,
        };
      } else if (Math.abs(anchoredScrollTop - currentScrollTop) >= 1) {
        pendingScrollAdjustRef.current = anchoredScrollTop;
      }

      // Sync React scrollTop state for virtualization in the same commit; apply DOM scrollTop
      // synchronously inside useLayoutEffect AFTER new card tops commit (zero 1-frame jump!).
      if (Math.abs(anchoredScrollTop - currentScrollTop) >= 1) {
        nextScrollTop = anchoredScrollTop;
      }
    }

    if (nextLeadingSlots !== prev.leadingSlots) {
      setLeadingState({ scopeKey: prev.scopeKey, count: nextLeadingSlots });
    }
    setViewportHeight(nextViewportHeight);
    setContentWidth((prevWidth) => (prevWidth === nextContentWidth ? prevWidth : nextContentWidth));
    setContentPadding((prevPadding) =>
      prevPadding.top === paddingTop && prevPadding.left === paddingLeft
        ? prevPadding
        : { top: paddingTop, left: paddingLeft }
    );
    if (nextScrollTop !== null) {
      setScrollTop(nextScrollTop);
    }
  }, [touchResizeSessionAnchor]);

  // Measure width & restore saved scrollTop synchronously BEFORE paint so returning
  // cover-flight targets `[data-rhine-detail-page-thumb="N"]` are already mounted on Frame 0!
  useLayoutEffect(() => {
    const scrollElement = scrollRef.current;
    if (!scrollElement) return;
    updateViewport();
    if (
      typeof initialScrollTop === 'number' &&
      initialScrollTop > 0 &&
      restoredScrollRef.current !== `${archiveId ?? ''}:${initialScrollTop}`
    ) {
      restoredScrollRef.current = `${archiveId ?? ''}:${initialScrollTop}`;
      scrollElement.scrollTop = initialScrollTop;
      setScrollTop(initialScrollTop);
    }
  }, [archiveId, initialScrollTop, pages.length, updateViewport]);

  // Run anchored scroll correction, magnetic spring chase, & FLIP reflow synchronously BEFORE paint
  useLayoutEffect(() => {
    const innerEl = innerContainerRef.current;
    const scrollElement = scrollRef.current;
    if (!magneticSpringRef.current) {
      magneticSpringRef.current = new GridMagneticScaleController();
    }
    const spring = magneticSpringRef.current;
    const computeRowH = (w: number) => computeThumbnailRowHeight(w, gridLayout.columns);

    const pendingReflow = pendingReflowRef.current;
    if (
      pendingReflow &&
      gridLayout.columns === pendingReflow.expectedColumns &&
      leadingSlots === pendingReflow.expectedLeadingSlots &&
      Math.abs(contentWidth - pendingReflow.expectedWidth) < 1
    ) {
      pendingReflowRef.current = null;
      pendingMagneticChaseRef.current = null;
      spring.snap(innerEl, contentWidth, computeRowH);
      if (!pendingReflow.allowSameColumns || pendingReflow.preserveAnchoredScroll) {
        const liveTop = scrollElement?.scrollTop ?? 0;
        const exactTarget = resizeSessionAnchorRef.current
          ? computeAnchoredScrollTop({
              anchor: resizeSessionAnchorRef.current,
              nextLayoutItems: gridLayout.layoutItems,
              prevScrollTop: liveTop,
              prevContainerOffsetTop: contentPadding.top,
              nextContainerOffsetTop: contentPadding.top,
            })
          : pendingReflow.targetScrollTop;
        if (scrollElement && Math.abs(liveTop - exactTarget) >= 1) {
          applyScrollPosition(exactTarget);
        }
      } else if (
        scrollElement &&
        Math.abs(scrollElement.scrollTop - pendingReflow.targetScrollTop) >= 1
      ) {
        applyScrollPosition(pendingReflow.targetScrollTop);
      }
      playGridResizeReflow({
        innerEl,
        scrollRoot: scrollElement,
        snapshot: pendingReflow.snapshot,
        nextLayoutItems: gridLayout.layoutItems,
        nextColumns: gridLayout.columns,
        viewportHeight,
        allowSameColumns: pendingReflow.allowSameColumns,
        directionOverride: pendingReflow.directionOverride,
      });
      return;
    }

    const pendingChase = pendingMagneticChaseRef.current;
    if (
      pendingChase &&
      gridLayout.columns === pendingChase.columns &&
      leadingSlots === pendingChase.leadingSlots &&
      Math.abs(contentWidth - pendingChase.targetWidth) < 1
    ) {
      pendingMagneticChaseRef.current = null;
      const liveTop = scrollElement?.scrollTop ?? 0;
      const exactTarget = resizeSessionAnchorRef.current
        ? computeAnchoredScrollTop({
            anchor: resizeSessionAnchorRef.current,
            nextLayoutItems: gridLayout.layoutItems,
            prevScrollTop: liveTop,
            prevContainerOffsetTop: contentPadding.top,
            nextContainerOffsetTop: contentPadding.top,
          })
        : pendingChase.targetScrollTop;
      if (scrollElement && Math.abs(liveTop - exactTarget) >= 1) {
        applyScrollPosition(exactTarget);
      }
      const actualRelativeTop = Math.max(0, (scrollElement?.scrollTop ?? 0) - contentPadding.top);
      const anchorOriginY = computeAnchorTransformOriginY(
        resizeSessionAnchorRef.current,
        gridLayout.layoutItems,
        actualRelativeTop
      );
      spring.chase({
        innerEl,
        targetWidth: contentWidth,
        anchorOriginY,
        computeRowHeight: computeRowH,
      });
      return;
    }

    if (contentWidth > 0 && spring.getCurrentWidth() === 0) {
      spring.snap(innerEl, contentWidth, computeRowH);
    }

    const pendingScroll = pendingScrollAdjustRef.current;
    if (pendingScroll !== null) {
      pendingScrollAdjustRef.current = null;
      if (scrollElement && Math.abs(scrollElement.scrollTop - pendingScroll) >= 1) {
        applyScrollPosition(pendingScroll);
      }
    }
  }, [applyScrollPosition, contentPadding.top, contentWidth, gridLayout.columns, gridLayout.layoutItems, leadingSlots, viewportHeight]);

  useEffect(() => {
    const innerEl = innerContainerRef.current;
    return () => {
      clearResizeSessionAnchor();
      cancelGridResizeReflow(innerEl);
      magneticSpringRef.current?.dispose();
    };
  }, [clearResizeSessionAnchor]);

  useEffect(() => {
    const scrollElement = scrollRef.current;
    if (!scrollElement) return;

    updateViewport();
    if (typeof initialScrollTop !== 'number' || initialScrollTop <= 0) {
      setScrollTop(scrollElement.scrollTop);
    }

    if (typeof ResizeObserver === 'undefined') {
      window.addEventListener('resize', updateViewport);
      return () => {
        window.removeEventListener('resize', updateViewport);
      };
    }

    const observer = new ResizeObserver(updateViewport);
    observer.observe(scrollElement);
    window.addEventListener('resize', updateViewport);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', updateViewport);
    };
  }, [initialScrollTop, updateViewport]);

  // Strict left-to-right, top-to-bottom row-major grid with deterministic 3:4 frames:
  // - Smaller page numbers NEVER appear to the right of larger ones regardless of image aspect ratios.
  // - Card positions & total scrollHeight NEVER reflow as images load or when returning from Reader/Related.
  const fixedCellHeight = useMemo(() => {
    if (gridLayout.itemWidth <= 0) return 0;
    return Math.round((Math.max(64, gridLayout.itemWidth / DEFAULT_ASPECT_RATIO) + THUMB_CAPTION_HEIGHT_PX) * 100) / 100;
  }, [gridLayout.itemWidth]);

  const visibleItems = useMemo(() => {
    return gridLayout.visibleItems.map((layoutItem) => ({
      layout: layoutItem,
      mediaHeight: Math.max(64, layoutItem.height - THUMB_CAPTION_HEIGHT_PX),
    }));
  }, [gridLayout.visibleItems]);

  const renderThumbnailItem = (item: ThumbnailLayoutItem) => {
    const { layout, mediaHeight } = item;
    const { item: page, index, top, left, width, height } = layout;
    const isCurrentPage = currentPage === index;
    const metadataThumb = ArchiveService.getPageDisplayMetadata(page)?.thumb?.trim() || '';
    const isVideoPage = page.type === 'video';
    const pageUrl = ArchiveService.getResolvedPageUrl(page);
    const thumbSrc = isVideoPage ? '' : metadataThumb || (page.type === 'image' ? pageUrl : '');
    const showImageThumb = Boolean(thumbSrc);
    const itemKey = layout.key;
    const isVideoReady = Boolean(videoReadyMap[itemKey]);
    const displayTitle = getPageDisplayTitle(page, index, t);
    const displayDescription = getPageDisplayDescription(page);
    const hasCustomTitle = ArchiveService.getPageDisplayTitle(page).length > 0;
    const captionText = hasCustomTitle ? displayTitle : String(index + 1);

    const content = (
      <>
        {isCurrentPage ? <div className="pointer-events-none absolute inset-0 z-10 bg-primary/10" /> : null}

        <div className="rhine-radius-chip pointer-events-none absolute right-2 top-2 z-20 inline-flex items-center gap-1 border border-white/15 bg-[#111214]/82 px-1.5 py-0.5 font-mono text-[10px] font-medium tracking-wider tabular-nums text-[#f4f3f0] shadow-xs backdrop-blur-xs">
          <span>{index + 1}</span>
          {page.type === 'video' ? <Film className="h-3 w-3" /> : null}
          {page.type === 'audio' ? <Music className="h-3 w-3" /> : null}
          {page.type === 'html' ? <FileText className="h-3 w-3" /> : null}
        </div>

        <div
          data-rhine-detail-page-thumb={isLink ? index : undefined}
          className="relative w-full overflow-hidden bg-muted/70"
          style={{ height: `${mediaHeight}px` }}
        >
          <div className="rhine-decrypt-sheen pointer-events-none absolute inset-0 z-10" aria-hidden="true" />
          <span aria-hidden="true" className="rhine-reticle-corner pointer-events-none absolute left-1 top-1 z-20 h-2 w-2 border-l border-t border-rhine-accent" />
          <span aria-hidden="true" className="rhine-reticle-corner pointer-events-none absolute bottom-1 right-1 z-20 h-2 w-2 border-b border-r border-rhine-accent" />
          {isVideoPage ? (
            <div className="relative h-full w-full bg-muted/80">
              {!isVideoReady ? (
                <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center bg-muted/85 text-muted-foreground">
                  <div className="flex flex-col items-center gap-2 px-3 text-center">
                    <Film className="h-8 w-8" />
                    <span className="line-clamp-2 text-xs font-medium">{displayTitle}</span>
                  </div>
                </div>
              ) : null}
              <video
                src={pageUrl}
                poster={metadataThumb || undefined}
                className="block h-full w-full object-cover"
                muted
                loop
                playsInline
                preload={metadataThumb ? 'metadata' : 'auto'}
                onLoadedData={(e) => {
                  const video = e.currentTarget;
                  handleVideoReady(page, index);
                  if (metadataThumb || video.dataset.previewBootstrapped === '1') return;
                  video.dataset.previewBootstrapped = '1';
                  void video.play()
                    .then(() => {
                      window.setTimeout(() => {
                        video.pause();
                      }, 80);
                    })
                    .catch(() => {});
                }}
                onMouseEnter={(e) => {
                  const video = e.target as HTMLVideoElement;
                  video.play().catch(() => {});
                }}
                onMouseLeave={(e) => {
                  const video = e.target as HTMLVideoElement;
                  video.pause();
                }}
              />
            </div>
          ) : showImageThumb ? (
            <RhineDetailThumbImage
              src={thumbSrc}
              alt={displayTitle || t('archive.previewPage').replace('{current}', String(index + 1)).replace('{total}', String(pages.length))}
              widthPx={width}
              className={THUMB_IMAGE_CLASS}
            />
          ) : (
            <div className="flex h-full w-full items-center justify-center text-muted-foreground/80">
              {page.type === 'audio' ? <Music className="h-7 w-7" /> : <FileText className="h-7 w-7" />}
            </div>
          )}
        </div>

        <div className="flex min-h-[34px] items-center justify-center border-t border-border/60 bg-card/90 px-2 py-1 text-center backdrop-blur-xs">
          <span className={`block max-w-full tracking-tight ${hasCustomTitle ? 'line-clamp-2 text-[11px] font-normal text-foreground/85' : 'truncate font-mono text-[10px] tabular-nums text-muted-foreground'}`}>
            {captionText}
          </span>
        </div>
      </>
    );

    // Animate ONLY border-color/box-shadow — NEVER `transition-all`, which animates top/left/width/height
    // and causes visible horizontal/vertical jitter on return or resize!
    const baseClassName = `group absolute overflow-hidden rounded-[2px] border border-border/75 bg-card shadow-xs hover:border-rhine-accent hover:ring-1 hover:ring-rhine-accent transition-[border-color,box-shadow] duration-200 ${
      isCurrentPage ? 'border-rhine-accent ring-2 ring-rhine-accent' : ''
    }`;

    if (isLink && archiveId) {
      return (
        <Link
          key={itemKey}
          href={`/reader?id=${archiveId}&page=${index + 1}`}
          data-reflow-key={itemKey}
          className={baseClassName}
          title={displayDescription || displayTitle}
          onClick={(e) => {
            if (typeof window !== 'undefined') {
              saveArchiveDetailScroll(archiveId, {
                scrollY: window.scrollY,
                clickedPageIndex: index,
                previewScrollTop: scrollRef.current?.scrollTop ?? 0,
                previewViewMode: 'thumbnails',
              });
            }
            const imgEl = e.currentTarget.querySelector('img') as HTMLImageElement | null;
            const imgRect = imgEl && imgEl.naturalWidth > 0 ? imgEl.getBoundingClientRect() : null;
            const mediaBox = imgEl?.closest('[data-rhine-detail-page-thumb]') || e.currentTarget;
            const rect = imgRect && imgRect.width >= 8 && imgRect.height >= 8 ? imgRect : mediaBox.getBoundingClientRect();
            const src = imgEl?.currentSrc || thumbSrc;
            if (src && rect.width >= 8 && rect.height >= 8) {
              const naturalAspect =
                imgEl && imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0
                  ? imgEl.naturalWidth / imgEl.naturalHeight
                  : undefined;
              armRouteCoverFlight({
                target: 'reader',
                id: archiveId,
                src,
                fromRect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
                fromRadius: '2px',
                fromNaturalAspect: naturalAspect,
                direction: 'open',
              });
            }
          }}
          style={{
            top,
            left,
            width: `${width}px`,
            height: `${height}px`,
          }}
        >
          {content}
        </Link>
      );
    }

    return (
      <button
        key={itemKey}
        type="button"
        data-reflow-key={itemKey}
        onClick={() => onSelectPage?.(index)}
        className={baseClassName}
        title={displayDescription || displayTitle}
        style={{
          top,
          left,
          width: `${width}px`,
          height: `${height}px`,
        }}
      >
        {content}
      </button>
    );
  };

  return (
    <div ref={containerRef} className={className}>
      <div
        ref={scrollRef}
        data-rhine-detail-preview-scroll="true"
        data-grid-columns={String(gridLayout.columns)}
        data-grid-item-width={String(gridLayout.itemWidth)}
        data-grid-row-height={String(fixedCellHeight)}
        data-grid-gap={String(GRID_GAP_PX)}
        data-grid-padding-top={String(contentPadding.top)}
        data-grid-padding-left={String(contentPadding.left)}
        className="overflow-y-auto overflow-x-hidden h-full [scrollbar-gutter:stable] [overflow-anchor:none]"
        onScroll={(e) => {
          const nextTop = e.currentTarget.scrollTop;
          const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
          const prog = programmaticScrollRef.current;
          if (prog && now <= prog.until && Math.abs(nextTop - prog.top) <= 4) {
            return;
          }
          programmaticScrollRef.current = null;
          clearResizeSessionAnchor();

          const prev = latestMetricsRef.current;
          const nextRelativeTop = Math.max(0, nextTop - prev.paddingTop);
          if (
            prev.leadingSlots > 0 &&
            nextRelativeTop <= TOP_NORMALIZE_THRESHOLD_PX &&
            !pendingReflowRef.current
          ) {
            const innerEl = innerContainerRef.current;
            if (innerEl && prev.layoutItems.length > 0) {
              const snapshot = captureGridReflowSnapshot({
                innerEl,
                scrollRoot: scrollRef.current,
                prevLayoutItems: prev.layoutItems,
                prevColumns: prev.columns,
                prevScrollTop: nextTop,
                prevContainerOffsetTop: prev.paddingTop,
                prevViewportHeight: prev.viewportHeight,
              });
              pendingReflowRef.current = {
                snapshot,
                targetScrollTop: nextTop,
                expectedColumns: prev.columns,
                expectedWidth: prev.contentWidth,
                expectedLeadingSlots: 0,
                allowSameColumns: true,
                directionOverride: 'widen',
              };
              pendingMagneticChaseRef.current = null;
            }
            setLeadingState({ scopeKey: prev.scopeKey, count: 0 });
          } else if (
            !pendingReflowRef.current &&
            prev.columns > 1 &&
            prev.pages.length > prev.columns &&
            prev.totalHeight > prev.viewportHeight + 160 &&
            nextRelativeTop > Math.max(200, prev.viewportHeight * 0.45)
          ) {
            const tailLeading = (prev.columns - (prev.pages.length % prev.columns)) % prev.columns;
            const distanceToBottom = prev.totalHeight - (nextRelativeTop + prev.viewportHeight);
            if (distanceToBottom <= BOTTOM_ALIGN_THRESHOLD_PX && tailLeading !== prev.leadingSlots) {
              const nextPreview = buildVirtualMasonryLayout({
                items: prev.pages,
                containerWidth: prev.contentWidth,
                gap: GRID_GAP_PX,
                ordering: 'row-major',
                leadingSlots: tailLeading,
                getColumns: () => prev.columns,
                getItemKey: prev.getLayoutKey,
                getItemHeight: prev.getUniformItemHeight,
              });
              const targetScrollTop = Math.max(
                0,
                nextTop + (nextPreview.totalHeight - prev.totalHeight)
              );
              const innerEl = innerContainerRef.current;
              if (innerEl && prev.layoutItems.length > 0) {
                const snapshot = captureGridReflowSnapshot({
                  innerEl,
                  scrollRoot: scrollRef.current,
                  prevLayoutItems: prev.layoutItems,
                  prevColumns: prev.columns,
                  prevScrollTop: nextTop,
                  prevContainerOffsetTop: prev.paddingTop,
                  prevViewportHeight: prev.viewportHeight,
                });
                pendingReflowRef.current = {
                  snapshot,
                  targetScrollTop,
                  expectedColumns: prev.columns,
                  expectedWidth: prev.contentWidth,
                  expectedLeadingSlots: tailLeading,
                  allowSameColumns: true,
                  directionOverride: 'narrow',
                };
                pendingMagneticChaseRef.current = null;
              }
              setLeadingState({ scopeKey: prev.scopeKey, count: tailLeading });
              setScrollTop(targetScrollTop);
              return;
            }
          }

          setScrollTop(nextTop);
        }}
      >
        <div ref={contentWrapperRef} className={contentClassName}>
          <div ref={innerContainerRef} className="relative" style={{ height: `${gridLayout.totalHeight}px` }}>
            {visibleItems.map(renderThumbnailItem)}
          </div>
        </div>
      </div>
    </div>
  );
}

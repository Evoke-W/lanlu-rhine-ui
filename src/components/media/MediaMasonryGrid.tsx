'use client';

import { memo, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { ArchiveCard } from '@/components/archive/ArchiveCard';
import { TankoubonCard } from '@/components/tankoubon/TankoubonCard';
import {
  buildVirtualMasonryLayout,
  useVirtualMasonryLayout,
  type VirtualMasonryLayoutItem,
} from '@/components/ui/hooks/useVirtualMasonryLayout';
import { useRhineAppearance } from '@/contexts/RhineAppearanceContext';
import {
  cancelGridResizeReflow,
  captureGridReflowSnapshot,
  computeAnchoredScrollTop,
  computeAnchorTransformOriginY,
  findTopLeftVisibleAnchor,
  GridMagneticScaleController,
  playGridResizeReflow,
  type GridReflowSnapshot,
  type GridVisibleAnchor,
} from '@/lib/motion/grid-resize-reflow';
import {
  clearHomeMasonryPhase,
  getHomeMasonryPhase,
  getLastHomeScrollTop,
  saveHomeMasonryPhase,
} from '@/lib/utils/home-state-cache';
import type { Archive } from '@/types/archive';
import type { Tankoubon } from '@/types/tankoubon';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

type MeasuredHeightEntry = {
  width: number;
  height: number;
  canonicalHeight: number;
};

// Persist last measured masonry metrics across route transitions (bounded LRU to prevent unbounded growth)
const MASONRY_HEIGHT_CACHE_LIMIT = 2400;
const SEEN_MASONRY_KEYS_LIMIT = 3000;
const seenMasonryCardKeys = new Set<string>();
function markSeenMasonryCardKey(key: string) {
  if (!key || seenMasonryCardKeys.has(key)) return;
  seenMasonryCardKeys.add(key);
  while (seenMasonryCardKeys.size > SEEN_MASONRY_KEYS_LIMIT) {
    const oldest = seenMasonryCardKeys.values().next().value;
    if (oldest === undefined) break;
    seenMasonryCardKeys.delete(oldest);
  }
}

const masonryMeasuredHeightsCache: Record<string, MeasuredHeightEntry> = {};
const masonryMeasuredHeightsOrder: string[] = [];
function writeMasonryHeightCache(key: string, entry: MeasuredHeightEntry) {
  if (!(key in masonryMeasuredHeightsCache)) {
    masonryMeasuredHeightsOrder.push(key);
    while (masonryMeasuredHeightsOrder.length > MASONRY_HEIGHT_CACHE_LIMIT) {
      const oldest = masonryMeasuredHeightsOrder.shift();
      if (oldest) delete masonryMeasuredHeightsCache[oldest];
    }
  }
  masonryMeasuredHeightsCache[key] = entry;
}
let lastMasonryContainerWidth = 0;
let lastMasonryViewportHeight = 0;

const ITEM_GAP_PX = 16;
const OVERSCAN_PX = 640;
const DEFAULT_ASPECT_RATIO = 3 / 4;
const DEFAULT_TEXT_HEIGHT = 88;
const MIN_VALID_MEASURE_PX = 40;
const TOP_NORMALIZE_THRESHOLD_PX = 48;
const BOTTOM_FLUSH_THRESHOLD_PX = 72;

function canMaintainBottomFlush(
  hasMore: boolean,
  totalHeight: number,
  viewportHeight: number,
  relativeScrollTop: number
): boolean {
  if (hasMore) return false;
  if (viewportHeight <= 0) return false;
  if (totalHeight <= viewportHeight + 200) return false;
  return relativeScrollTop > Math.max(240, viewportHeight * 0.45);
}

function isAtBottomForFlush(
  hasMore: boolean,
  totalHeight: number,
  viewportHeight: number,
  relativeScrollTop: number
): boolean {
  if (!canMaintainBottomFlush(hasMore, totalHeight, viewportHeight, relativeScrollTop)) {
    return false;
  }
  const distanceToBottom = totalHeight - (relativeScrollTop + viewportHeight);
  return distanceToBottom <= BOTTOM_FLUSH_THRESHOLD_PX;
}
const CANONICAL_PLACEMENT_WIDTH = 240;
const CANONICAL_HEIGHT_BUCKET_PX = 8;
const CANONICAL_HEIGHT_LOCK_THRESHOLD_PX = 24;
const DEFAULT_CANONICAL_HEIGHT =
  Math.round(
    (CANONICAL_PLACEMENT_WIDTH / DEFAULT_ASPECT_RATIO + DEFAULT_TEXT_HEIGHT) /
      CANONICAL_HEIGHT_BUCKET_PX
  ) * CANONICAL_HEIGHT_BUCKET_PX;

function computeCanonicalHeight(width: number, height: number): number {
  if (width <= 0 || height <= 0) return DEFAULT_CANONICAL_HEIGHT;
  const coverHeight = Math.max(MIN_VALID_MEASURE_PX, height - DEFAULT_TEXT_HEIGHT);
  const normalized = coverHeight * (CANONICAL_PLACEMENT_WIDTH / width) + DEFAULT_TEXT_HEIGHT;
  return Math.max(
    MIN_VALID_MEASURE_PX,
    Math.round(normalized / CANONICAL_HEIGHT_BUCKET_PX) * CANONICAL_HEIGHT_BUCKET_PX
  );
}
const EMPTY_SELECTED_IDS = new Set<string>();
const NOOP = () => {};
const NOOP_SELECT: (id: string, selected: boolean) => void = () => {};
const ENABLE_MEDIA_MASONRY_VIRTUALIZATION =
  process.env.NEXT_PUBLIC_HOME_MASONRY_VIRTUALIZATION !== 'false';

type MediaMasonryGridProps = {
  items: Array<Archive | Tankoubon>;
  selectionMode?: boolean;
  selectedArchiveIds?: ReadonlySet<string>;
  selectedTankoubonIds?: ReadonlySet<string>;
  onRequestEnterSelection?: () => void;
  onToggleArchiveSelect?: (id: string, selected: boolean) => void;
  onToggleTankoubonSelect?: (id: string, selected: boolean) => void;
  scrollContainerRef?: RefObject<HTMLElement | null>;
  priorityCount?: number;
  virtualized?: boolean;
  hasMore?: boolean;
};

function isTankoubonItem(item: Archive | Tankoubon): item is Tankoubon {
  return 'tankoubon_id' in item;
}

function getItemKey(item: Archive | Tankoubon): string {
  return isTankoubonItem(item)
    ? `tankoubon:${item.tankoubon_id}`
    : `archive:${item.arcid}`;
}

function getColumnCount(containerWidth: number): number {
  if (containerWidth < 640) return 2;
  if (containerWidth < 768) return 3;
  if (containerWidth < 1024) return 4;
  if (containerWidth < 1280) return 5;
  if (containerWidth < 1400) return 6;
  if (containerWidth < 1920) return 7;
  if (containerWidth < 2560) return 8;
  if (containerWidth < 3200) return 10;
  return 11;
}

function findNearestScrollableAncestor(element: HTMLElement | null): HTMLElement | null {
  if (!element || typeof window === 'undefined') return null;
  let parent = element.parentElement;
  while (parent && parent !== document.body && parent !== document.documentElement) {
    const overflowY = window.getComputedStyle(parent).overflowY;
    if (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') {
      return parent;
    }
    parent = parent.parentElement;
  }
  return null;
}

const MediaTankoubonMasonryCard = memo(function MediaTankoubonMasonryCard({
  disableContentVisibility,
  disableEntranceAnimation,
  eagerImage,
  index,
  onRequestEnterSelection,
  onToggleTankoubonSelect,
  priorityCount,
  selectable,
  selectionMode,
  selected,
  tankoubon,
}: {
  disableContentVisibility: boolean;
  disableEntranceAnimation: boolean;
  eagerImage: boolean;
  index: number;
  onRequestEnterSelection: () => void;
  onToggleTankoubonSelect: (id: string, selected: boolean) => void;
  priorityCount: number;
  selectable: boolean;
  selectionMode: boolean;
  selected: boolean;
  tankoubon: Tankoubon;
}) {
  return (
    <TankoubonCard
      tankoubon={tankoubon}
      priority={index < priorityCount}
      eagerImage={eagerImage}
      disableContentVisibility={disableContentVisibility}
      disableEntranceAnimation={disableEntranceAnimation}
      selectable={selectable}
      selectionMode={selectionMode}
      selected={selected}
      onRequestEnterSelection={onRequestEnterSelection}
      onToggleSelect={(nextSelected) => onToggleTankoubonSelect(tankoubon.tankoubon_id, nextSelected)}
    />
  );
});

const MediaArchiveMasonryCard = memo(function MediaArchiveMasonryCard({
  archive,
  disableContentVisibility,
  disableEntranceAnimation,
  eagerImage,
  index,
  onRequestEnterSelection,
  onToggleArchiveSelect,
  priorityCount,
  selectable,
  selectionMode,
  selected,
}: {
  archive: Archive;
  disableContentVisibility: boolean;
  disableEntranceAnimation: boolean;
  eagerImage: boolean;
  index: number;
  onRequestEnterSelection: () => void;
  onToggleArchiveSelect: (id: string, selected: boolean) => void;
  priorityCount: number;
  selectable: boolean;
  selectionMode: boolean;
  selected: boolean;
}) {
  return (
    <ArchiveCard
      archive={archive}
      index={index}
      priority={index < priorityCount}
      eagerImage={eagerImage}
      disableContentVisibility={disableContentVisibility}
      disableEntranceAnimation={disableEntranceAnimation}
      selectable={selectable}
      selectionMode={selectionMode}
      selected={selected}
      onRequestEnterSelection={onRequestEnterSelection}
      onToggleSelect={(nextSelected) => onToggleArchiveSelect(archive.arcid, nextSelected)}
    />
  );
});

function computeRepresentativeRowHeight(width: number, columns: number): number {
  const safeCols = Math.max(1, columns);
  const itemWidth = Math.max(1, (width - ITEM_GAP_PX * Math.max(0, safeCols - 1)) / safeCols);
  return itemWidth / DEFAULT_ASPECT_RATIO + DEFAULT_TEXT_HEIGHT + ITEM_GAP_PX;
}

const MediaMeasuredSlot = memo(function MediaMeasuredSlot({
  children,
  heightKey,
  itemKey,
  left,
  onRegisterNode,
  top,
  width,
}: {
  children: ReactNode;
  heightKey: string;
  itemKey: string;
  left: number;
  onRegisterNode: (heightKey: string, node: HTMLDivElement | null) => void;
  top: number;
  width: number;
}) {
  const slotRef = useRef<HTMLDivElement | null>(null);
  const [shouldReveal] = useState(() => {
    const unseen = !seenMasonryCardKeys.has(itemKey);
    markSeenMasonryCardKey(itemKey);
    return unseen;
  });

  useEffect(() => {
    const node = slotRef.current;
    onRegisterNode(heightKey, node);
    return () => {
      onRegisterNode(heightKey, null);
    };
  }, [heightKey, onRegisterNode]);

  return (
    <div
      ref={slotRef}
      data-rhine-item-key={itemKey}
      data-reflow-key={itemKey}
      className="absolute"
      style={{
        top: `${top}px`,
        left: `${left}px`,
        width: `${width}px`,
      }}
    >
      <div className={shouldReveal ? 'rhine-masonry-reveal' : undefined}>
        {children}
      </div>
    </div>
  );
});

export const MediaMasonryGrid = memo(function MediaMasonryGrid({
  items,
  selectionMode = false,
  selectedArchiveIds = EMPTY_SELECTED_IDS,
  selectedTankoubonIds = EMPTY_SELECTED_IDS,
  onRequestEnterSelection,
  onToggleArchiveSelect,
  onToggleTankoubonSelect,
  scrollContainerRef,
  priorityCount = 4,
  virtualized = ENABLE_MEDIA_MASONRY_VIRTUALIZATION,
  hasMore = false,
}: MediaMasonryGridProps) {
  const { coverCrop } = useRhineAppearance();
  const cropSuffix = coverCrop ? 'crop' : 'orig';
  const containerRef = useRef<HTMLDivElement | null>(null);
  const innerContainerRef = useRef<HTMLDivElement | null>(null);
  const resizeObserverRef = useRef<ResizeObserver | null>(null);
  const observedElementsRef = useRef(new Map<string, HTMLElement>());
  const [containerWidth, setContainerWidth] = useState(() => lastMasonryContainerWidth);
  const [containerOffsetTop, setContainerOffsetTop] = useState(0);
  const [scrollTop, setScrollTop] = useState(() =>
    typeof window !== 'undefined' ? getLastHomeScrollTop() : 0
  );
  const [viewportHeight, setViewportHeight] = useState(() => lastMasonryViewportHeight);
  const [viewportWidth, setViewportWidth] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth || 0 : 0
  );
  const [measuredHeights, setMeasuredHeights] = useState<Record<string, MeasuredHeightEntry>>(() => ({
    ...masonryMeasuredHeightsCache,
  }));
  const datasetScopeKey = items.length > 0 ? getItemKey(items[0]) : '';
  const [phaseState, setPhaseState] = useState<{
    scopeKey: string;
    anchorIndex: number;
    bottomFlush: boolean;
  }>(() => {
    if (typeof window !== 'undefined' && scrollContainerRef && datasetScopeKey) {
      const savedScrollTop = getLastHomeScrollTop();
      if (savedScrollTop > TOP_NORMALIZE_THRESHOLD_PX) {
        const savedPhase = getHomeMasonryPhase(datasetScopeKey);
        if (savedPhase) {
          return {
            scopeKey: datasetScopeKey,
            anchorIndex: savedPhase.anchorIndex,
            bottomFlush: !hasMore && savedPhase.bottomFlush,
          };
        }
      }
    }
    return {
      scopeKey: datasetScopeKey,
      anchorIndex: 0,
      bottomFlush: false,
    };
  });
  const anchorIndex = phaseState.scopeKey === datasetScopeKey ? phaseState.anchorIndex : 0;
  const bottomFlush =
    phaseState.scopeKey === datasetScopeKey && !hasMore ? phaseState.bottomFlush : false;

  const magneticSpringRef = useRef<GridMagneticScaleController | null>(null);
  const resizeSessionAnchorRef = useRef<GridVisibleAnchor | null>(null);
  const resizeSessionTimerRef = useRef<number | null>(null);
  const pendingReflowRef = useRef<{
    snapshot: GridReflowSnapshot;
    targetScrollTop: number;
    expectedColumns: number;
    expectedWidth: number;
    expectedAnchorIndex: number;
    expectedBottomFlush: boolean;
    allowSameColumns?: boolean;
    preserveAnchoredScroll?: boolean;
    directionOverride?: 'widen' | 'narrow';
  } | null>(null);
  const pendingMagneticChaseRef = useRef<{
    targetWidth: number;
    columns: number;
    anchorIndex: number;
    bottomFlush: boolean;
    targetScrollTop: number;
  } | null>(null);
  const pendingScrollAdjustRef = useRef<number | null>(null);
  const programmaticScrollRef = useRef<{ top: number; until: number } | null>(null);
  const hasMeasuredOffsetTopRef = useRef(false);

  const resolveScrollRoot = useCallback((): HTMLElement | null => {
    if (scrollContainerRef?.current) return scrollContainerRef.current;
    // In React 19, child useLayoutEffect executes BEFORE ancestor host refs (e.g. <main ref={mainScrollRef}>)
    // are attached during commitLayoutEffects. When scrollContainerRef is provided on a same-commit mount
    // (such as restoring Home from snapshot), resolve the actual scroll ancestor so Frame 0 and listeners
    // never silently fall back to `window`.
    if (scrollContainerRef) {
      return findNearestScrollableAncestor(containerRef.current);
    }
    return null;
  }, [scrollContainerRef]);

  const clearResizeSessionAnchor = useCallback(() => {
    resizeSessionAnchorRef.current = null;
    if (resizeSessionTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(resizeSessionTimerRef.current);
      resizeSessionTimerRef.current = null;
    }
  }, []);

  const evaluateBottomFlushFromLiveViewportRef = useRef<() => void>(NOOP);

  const touchResizeSessionAnchor = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (resizeSessionTimerRef.current !== null) {
      window.clearTimeout(resizeSessionTimerRef.current);
    }
    resizeSessionTimerRef.current = window.setTimeout(() => {
      resizeSessionAnchorRef.current = null;
      resizeSessionTimerRef.current = null;
      evaluateBottomFlushFromLiveViewportRef.current();
    }, 420);
  }, []);

  const handleRequestEnterSelection = onRequestEnterSelection ?? NOOP;
  const handleToggleArchiveSelect = onToggleArchiveSelect ?? NOOP_SELECT;
  const handleToggleTankoubonSelect = onToggleTankoubonSelect ?? NOOP_SELECT;
  const selectable = Boolean(onRequestEnterSelection);

  const getEstimatedHeight = useCallback(
    (item: Archive | Tankoubon, _index: number, itemWidth: number) => {
      const key = `${getItemKey(item)}:${cropSuffix}`;
      const measured = measuredHeights[key];
      if (measured && measured.width > 0 && measured.height > 0) {
        if (Math.abs(measured.width - itemWidth) <= 0.5) {
          return measured.height;
        }
        const coverHeight = Math.max(MIN_VALID_MEASURE_PX, measured.height - DEFAULT_TEXT_HEIGHT);
        return coverHeight * (itemWidth / measured.width) + DEFAULT_TEXT_HEIGHT;
      }
      return itemWidth / Math.max(DEFAULT_ASPECT_RATIO, 0.05) + DEFAULT_TEXT_HEIGHT;
    },
    [cropSuffix, measuredHeights]
  );

  const getPlacementHeight = useCallback(
    (item: Archive | Tankoubon) => {
      const key = `${getItemKey(item)}:${cropSuffix}`;
      const measured = measuredHeights[key];
      return measured && measured.canonicalHeight > 0
        ? measured.canonicalHeight
        : DEFAULT_CANONICAL_HEIGHT;
    },
    [cropSuffix, measuredHeights]
  );

  const relativeScrollTop = Math.max(0, scrollTop - containerOffsetTop);
  const effectiveViewportWidth = viewportWidth > 0 ? viewportWidth : containerWidth;
  const getColumns = useCallback(
    () => getColumnCount(effectiveViewportWidth),
    [effectiveViewportWidth]
  );
  const masonry = useVirtualMasonryLayout({
    items,
    containerWidth,
    scrollTop: relativeScrollTop,
    viewportHeight,
    gap: ITEM_GAP_PX,
    overscan: OVERSCAN_PX,
    ordering: 'balanced-masonry',
    anchorIndex,
    bottomFlush,
    getPlacementHeight,
    getColumns,
    getItemKey,
    getItemHeight: getEstimatedHeight,
  });

  // Keep a synchronous ref of the latest committed layout metrics for zero-flash resize anchoring & FLIP capture
  const latestMetricsRef = useRef<{
    items: Array<Archive | Tankoubon>;
    layoutItems: VirtualMasonryLayoutItem<Archive | Tankoubon>[];
    totalHeight: number;
    columns: number;
    anchorIndex: number;
    bottomFlush: boolean;
    hasMore: boolean;
    scopeKey: string;
    containerWidth: number;
    viewportWidth: number;
    viewportHeight: number;
    containerOffsetTop: number;
    scrollTop: number;
    getEstimatedHeight: (item: Archive | Tankoubon, index: number, itemWidth: number) => number;
    getPlacementHeight: (item: Archive | Tankoubon) => number;
  }>({
    items,
    layoutItems: masonry.layoutItems,
    totalHeight: masonry.totalHeight,
    columns: masonry.columns,
    anchorIndex,
    bottomFlush,
    hasMore,
    scopeKey: datasetScopeKey,
    containerWidth,
    viewportWidth,
    viewportHeight,
    containerOffsetTop,
    scrollTop,
    getEstimatedHeight,
    getPlacementHeight,
  });
  useIsomorphicLayoutEffect(() => {
    latestMetricsRef.current = {
      items,
      layoutItems: masonry.layoutItems,
      totalHeight: masonry.totalHeight,
      columns: masonry.columns,
      anchorIndex,
      bottomFlush,
      hasMore,
      scopeKey: datasetScopeKey,
      containerWidth,
      viewportWidth,
      viewportHeight,
      containerOffsetTop,
      scrollTop,
      getEstimatedHeight,
      getPlacementHeight,
    };
  });

  // Persist Home masonry phase (bottomFlush & anchorIndex) across Reader/Detail navigation
  // so returning to the bottom of the Home feed restores pixel-identical alignment on Frame 0.
  useEffect(() => {
    if (!scrollContainerRef || !datasetScopeKey) return;
    if (anchorIndex === 0 && !bottomFlush) {
      if (getHomeMasonryPhase(datasetScopeKey)) {
        clearHomeMasonryPhase();
      }
      return;
    }
    saveHomeMasonryPhase({
      scopeKey: datasetScopeKey,
      anchorIndex,
      bottomFlush,
      columns: masonry.columns,
    });
  }, [anchorIndex, bottomFlush, datasetScopeKey, masonry.columns, scrollContainerRef]);

  const evaluateBottomFlushFromLiveViewport = useCallback(() => {
    const prev = latestMetricsRef.current;
    if (prev.hasMore || prev.bottomFlush || pendingReflowRef.current) return;
    if (prev.containerWidth <= 0 || prev.viewportHeight <= 0 || prev.layoutItems.length === 0) {
      return;
    }
    const scrollRoot = resolveScrollRoot();
    if (scrollContainerRef && !scrollRoot) return;
    const liveTop = scrollRoot ? scrollRoot.scrollTop : window.scrollY || 0;
    const liveRelativeTop = Math.max(0, liveTop - prev.containerOffsetTop);
    if (!isAtBottomForFlush(prev.hasMore, prev.totalHeight, prev.viewportHeight, liveRelativeTop)) {
      return;
    }
    const innerEl = innerContainerRef.current;
    if (innerEl) {
      const snapshot = captureGridReflowSnapshot({
        innerEl,
        scrollRoot,
        prevLayoutItems: prev.layoutItems,
        prevColumns: prev.columns,
        prevScrollTop: liveTop,
        prevContainerOffsetTop: prev.containerOffsetTop,
        prevViewportHeight: prev.viewportHeight,
      });
      pendingReflowRef.current = {
        snapshot,
        targetScrollTop: liveTop,
        expectedColumns: prev.columns,
        expectedWidth: prev.containerWidth,
        expectedAnchorIndex: prev.anchorIndex,
        expectedBottomFlush: true,
        allowSameColumns: true,
        directionOverride: 'narrow',
      };
      pendingMagneticChaseRef.current = null;
    }
    setPhaseState({
      scopeKey: prev.scopeKey,
      anchorIndex: prev.anchorIndex,
      bottomFlush: true,
    });
  }, [resolveScrollRoot, scrollContainerRef]);

  useIsomorphicLayoutEffect(() => {
    evaluateBottomFlushFromLiveViewportRef.current = evaluateBottomFlushFromLiveViewport;
  });

  useEffect(() => {
    if (hasMore || bottomFlush || resizeSessionAnchorRef.current) return;
    evaluateBottomFlushFromLiveViewport();
  }, [bottomFlush, containerWidth, evaluateBottomFlushFromLiveViewport, hasMore, masonry.totalHeight, viewportHeight]);

  const applyScrollPosition = useCallback(
    (targetScrollTop: number) => {
      const clamped = Math.max(0, Math.round(targetScrollTop));
      const scrollRoot = resolveScrollRoot();
      let actualTop = clamped;
      if (scrollRoot) {
        if (Math.abs(scrollRoot.scrollTop - clamped) >= 1) {
          scrollRoot.scrollTo({ top: clamped, behavior: 'instant' as ScrollBehavior });
        }
        actualTop = scrollRoot.scrollTop;
      } else if (typeof window !== 'undefined') {
        if (Math.abs((window.scrollY || 0) - clamped) >= 1) {
          window.scrollTo({ top: clamped, behavior: 'instant' as ScrollBehavior });
        }
        actualTop = window.scrollY || 0;
      }
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      programmaticScrollRef.current = { top: actualTop, until: now + 120 };
    },
    [resolveScrollRoot]
  );

  const refreshViewportMetrics = useCallback(() => {
    const container = containerRef.current;
    if (!container || !container.isConnected) return;

    const nextContainerWidth = container.clientWidth;
    const nextViewportWidth = window.innerWidth || 0;
    const scrollRoot = resolveScrollRoot();

    // Ignore detached / hidden 0-size frames so containerOffsetTop & viewportHeight never corrupt
    if (nextContainerWidth <= 0) return;

    let nextContainerOffsetTop: number;
    let currentScrollTop: number;
    let nextViewportHeight: number;

    if (scrollRoot) {
      nextViewportHeight = scrollRoot.clientHeight;
      if (nextViewportHeight <= 0) return;
      const containerRect = container.getBoundingClientRect();
      const rootRect = scrollRoot.getBoundingClientRect();
      nextContainerOffsetTop = containerRect.top - rootRect.top + scrollRoot.scrollTop;
      currentScrollTop = scrollRoot.scrollTop;
      // On Frame 0 before the parent host ref has attached (and before HomePageClient's parent
      // useLayoutEffect restores saved scrollTop), keep the cached initial scrollTop so returning
      // cover-flight cards stay mounted without a 1-frame jump to top.
      if (
        scrollContainerRef &&
        !scrollContainerRef.current &&
        currentScrollTop === 0 &&
        latestMetricsRef.current.scrollTop > 0
      ) {
        currentScrollTop = latestMetricsRef.current.scrollTop;
      }
    } else if (scrollContainerRef) {
      // scrollContainerRef was passed, but the ancestor scroll container has not attached yet
      // (e.g. child useLayoutEffect before parent ref attach in jsdom). Wait for post-commit useEffect.
      return;
    } else {
      currentScrollTop = window.scrollY || 0;
      nextContainerOffsetTop = container.getBoundingClientRect().top + currentScrollTop;
      nextViewportHeight = window.innerHeight || 0;
    }

    const prev = latestMetricsRef.current;
    const sameDimensions =
      nextContainerWidth === prev.containerWidth &&
      nextViewportWidth === prev.viewportWidth &&
      (nextViewportHeight <= 0 || nextViewportHeight === prev.viewportHeight) &&
      Math.abs(nextContainerOffsetTop - prev.containerOffsetTop) < 1 &&
      Math.abs(currentScrollTop - prev.scrollTop) < 1;
    if (sameDimensions) {
      return;
    }

    let nextScrollTop = currentScrollTop;
    let nextAnchorIndex = prev.anchorIndex;
    let nextBottomFlush = prev.bottomFlush;
    const isLiveWidthResize =
      prev.containerWidth > 0 &&
      nextContainerWidth > 0 &&
      (nextContainerWidth !== prev.containerWidth || nextViewportWidth !== prev.viewportWidth) &&
      prev.layoutItems.length > 0;

    if (isLiveWidthResize) {
      const nextEffectiveVw = nextViewportWidth > 0 ? nextViewportWidth : nextContainerWidth;
      const nextColumns = getColumnCount(nextEffectiveVw);
      const prevRelativeScrollTop = Math.max(0, currentScrollTop - prev.containerOffsetTop);
      // Lock ONE anchor at the start of a resize drag so continuous ticks never jump rows
      if (!resizeSessionAnchorRef.current) {
        resizeSessionAnchorRef.current = findTopLeftVisibleAnchor(
          prev.layoutItems,
          prevRelativeScrollTop,
          prev.viewportHeight || nextViewportHeight
        );
      }
      touchResizeSessionAnchor();
      const anchor = resizeSessionAnchorRef.current;

      const effectiveViewportH =
        nextViewportHeight > 0 ? nextViewportHeight : prev.viewportHeight;

      // Pin anchorIndex on column change so the top-left visible comic ALWAYS stays at col 0
      if (anchor?.wasAtTop || prevRelativeScrollTop <= 4) {
        nextAnchorIndex = 0;
        nextBottomFlush = false;
      } else if (nextColumns !== prev.columns) {
        nextAnchorIndex = anchor ? anchor.index : 0;
      }
      const preliminaryAnchorIndex = nextAnchorIndex;

      const preliminaryLayout = buildVirtualMasonryLayout({
        items: prev.items,
        containerWidth: nextContainerWidth,
        gap: ITEM_GAP_PX,
        ordering: 'balanced-masonry',
        anchorIndex: preliminaryAnchorIndex,
        bottomFlush: false,
        getPlacementHeight: prev.getPlacementHeight,
        getColumns: () => nextColumns,
        getItemKey,
        getItemHeight: prev.getEstimatedHeight,
      });

      const preliminaryScrollTop = computeAnchoredScrollTop({
        anchor,
        nextLayoutItems: preliminaryLayout.layoutItems,
        prevScrollTop: currentScrollTop,
        prevContainerOffsetTop: prev.containerOffsetTop,
        nextContainerOffsetTop,
      });

      if (!(anchor?.wasAtTop || prevRelativeScrollTop <= 4)) {
        const currentScrollHeight = scrollRoot
          ? scrollRoot.scrollHeight
          : document.documentElement?.scrollHeight ?? 0;
        const extraBelowGrid =
          prev.totalHeight > 0
            ? Math.max(0, currentScrollHeight - prev.containerOffsetTop - prev.totalHeight)
            : 0;
        const maxPossibleScrollTop = Math.max(
          0,
          nextContainerOffsetTop + preliminaryLayout.totalHeight + extraBelowGrid - effectiveViewportH
        );
        const effectiveNextScrollTop = Math.min(preliminaryScrollTop, maxPossibleScrollTop);
        const effectiveNextRelativeTop = Math.max(
          0,
          effectiveNextScrollTop - nextContainerOffsetTop
        );

        if (effectiveNextRelativeTop <= TOP_NORMALIZE_THRESHOLD_PX) {
          nextAnchorIndex = 0;
          nextBottomFlush = false;
        } else if (prev.bottomFlush) {
          // Stay bottom-flushed across width/column changes whenever the resized grid remains
          // scrolled past the top region; unflush if widening collapses the grid near the top.
          nextBottomFlush = canMaintainBottomFlush(
            prev.hasMore,
            preliminaryLayout.totalHeight,
            effectiveViewportH,
            effectiveNextRelativeTop
          );
        } else {
          // Also detect when resizing brings the bottom of the grid into the viewport.
          nextBottomFlush = isAtBottomForFlush(
            prev.hasMore,
            preliminaryLayout.totalHeight,
            effectiveViewportH,
            effectiveNextRelativeTop
          );
        }
      }

      const needsRebuild =
        nextBottomFlush || nextAnchorIndex !== preliminaryAnchorIndex;
      const nextLayoutPreview = needsRebuild
        ? buildVirtualMasonryLayout({
            items: prev.items,
            containerWidth: nextContainerWidth,
            gap: ITEM_GAP_PX,
            ordering: 'balanced-masonry',
            anchorIndex: nextAnchorIndex,
            bottomFlush: nextBottomFlush,
            getPlacementHeight: prev.getPlacementHeight,
            getColumns: () => nextColumns,
            getItemKey,
            getItemHeight: prev.getEstimatedHeight,
          })
        : preliminaryLayout;

      const anchoredScrollTop = needsRebuild
        ? computeAnchoredScrollTop({
            anchor,
            nextLayoutItems: nextLayoutPreview.layoutItems,
            prevScrollTop: currentScrollTop,
            prevContainerOffsetTop: prev.containerOffsetTop,
            nextContainerOffsetTop,
          })
        : preliminaryScrollTop;

      const innerEl = innerContainerRef.current;
      const sameColumnsPhaseChange =
        nextColumns === prev.columns &&
        (nextAnchorIndex !== prev.anchorIndex || nextBottomFlush !== prev.bottomFlush);
      if (
        (nextColumns !== prev.columns ||
          nextAnchorIndex !== prev.anchorIndex ||
          nextBottomFlush !== prev.bottomFlush) &&
        innerEl
      ) {
        // Reuse existing pre-commit snapshot if both window.resize and ResizeObserver fire before commit
        const existingPending = pendingReflowRef.current;
        const snapshot =
          existingPending && !existingPending.allowSameColumns
            ? existingPending.snapshot
            : captureGridReflowSnapshot({
                innerEl,
                scrollRoot,
                prevLayoutItems: prev.layoutItems,
                prevColumns: prev.columns,
                prevScrollTop: currentScrollTop,
                prevContainerOffsetTop: prev.containerOffsetTop,
                prevViewportHeight: prev.viewportHeight || nextViewportHeight,
              });
        pendingReflowRef.current = {
          snapshot,
          targetScrollTop: anchoredScrollTop,
          expectedColumns: nextColumns,
          expectedWidth: nextContainerWidth,
          expectedAnchorIndex: nextAnchorIndex,
          expectedBottomFlush: nextBottomFlush,
          allowSameColumns: sameColumnsPhaseChange ? true : undefined,
          preserveAnchoredScroll: sameColumnsPhaseChange ? true : undefined,
          directionOverride: sameColumnsPhaseChange
            ? nextBottomFlush
              ? 'narrow'
              : 'widen'
            : undefined,
        };
        pendingMagneticChaseRef.current = null;
      } else if (nextContainerWidth !== prev.containerWidth && innerEl) {
        pendingMagneticChaseRef.current = {
          targetWidth: nextContainerWidth,
          columns: nextColumns,
          anchorIndex: nextAnchorIndex,
          bottomFlush: nextBottomFlush,
          targetScrollTop: anchoredScrollTop,
        };
      } else if (Math.abs(anchoredScrollTop - currentScrollTop) >= 1) {
        pendingScrollAdjustRef.current = anchoredScrollTop;
      }

      // Sync React scrollTop state for virtualization in the same commit; apply DOM scrollTop
      // synchronously inside useIsomorphicLayoutEffect AFTER new card tops commit (zero 1-frame jump!).
      if (Math.abs(anchoredScrollTop - currentScrollTop) >= 1) {
        nextScrollTop = anchoredScrollTop;
      }
    } else if (
      hasMeasuredOffsetTopRef.current &&
      Math.abs(nextContainerOffsetTop - prev.containerOffsetTop) >= 1 &&
      currentScrollTop > prev.containerOffsetTop + 4
    ) {
      // Compensate header/toolbar flex-wrap height changes above the grid while scrolled down
      const offsetDelta = nextContainerOffsetTop - prev.containerOffsetTop;
      const compensated = Math.max(0, Math.round(currentScrollTop + offsetDelta));
      pendingScrollAdjustRef.current = compensated;
      nextScrollTop = compensated;
    }

    hasMeasuredOffsetTopRef.current = true;
    if (nextAnchorIndex !== prev.anchorIndex || nextBottomFlush !== prev.bottomFlush) {
      setPhaseState({
        scopeKey: prev.scopeKey,
        anchorIndex: nextAnchorIndex,
        bottomFlush: nextBottomFlush,
      });
    }
    if (nextContainerWidth > 0) {
      lastMasonryContainerWidth = nextContainerWidth;
      setContainerWidth(nextContainerWidth);
    }
    setViewportWidth(nextViewportWidth);
    setContainerOffsetTop(nextContainerOffsetTop);
    setScrollTop(nextScrollTop);
    if (nextViewportHeight > 0) {
      lastMasonryViewportHeight = nextViewportHeight;
      setViewportHeight(nextViewportHeight);
    }
  }, [resolveScrollRoot, scrollContainerRef, touchResizeSessionAnchor]);

  // Synchronous Frame-0 measurement before paint (prevents flash on instant snapshot restore)
  useIsomorphicLayoutEffect(() => {
    refreshViewportMetrics();
  }, [refreshViewportMetrics]);

  // Bind scroll & resize listeners in passive useEffect (guaranteed to run AFTER React attaches
  // ancestor host refs like `<main ref={mainScrollRef}>` on same-commit mounts!).
  useEffect(() => {
    refreshViewportMetrics();

    const scrollRoot = resolveScrollRoot();
    const handleScroll = () => {
      const liveScrollRoot = scrollRoot ?? resolveScrollRoot();
      const nextTop = liveScrollRoot ? liveScrollRoot.scrollTop : window.scrollY || 0;
      const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
      const prog = programmaticScrollRef.current;
      if (prog && now <= prog.until && Math.abs(nextTop - prog.top) <= 4) {
        setScrollTop((prevTop) => (Math.abs(prevTop - nextTop) < 0.5 ? prevTop : nextTop));
        return;
      }
      programmaticScrollRef.current = null;
      clearResizeSessionAnchor();

      // Top-arrival smooth normalization: when user actually scrolls back to the top while
      // phase-shifted (anchorIndex > 0) or bottom-flushed, smoothly animate cards back to slot (0, 0).
      const prev = latestMetricsRef.current;
      const nextRelativeTop = Math.max(0, nextTop - prev.containerOffsetTop);
      if (
        (prev.anchorIndex > 0 || prev.bottomFlush) &&
        nextRelativeTop <= TOP_NORMALIZE_THRESHOLD_PX &&
        !pendingReflowRef.current
      ) {
        const innerEl = innerContainerRef.current;
        if (innerEl && prev.layoutItems.length > 0) {
          const snapshot = captureGridReflowSnapshot({
            innerEl,
            scrollRoot: liveScrollRoot,
            prevLayoutItems: prev.layoutItems,
            prevColumns: prev.columns,
            prevScrollTop: nextTop,
            prevContainerOffsetTop: prev.containerOffsetTop,
            prevViewportHeight: prev.viewportHeight,
          });
          pendingReflowRef.current = {
            snapshot,
            targetScrollTop: nextTop,
            expectedColumns: prev.columns,
            expectedWidth: prev.containerWidth,
            expectedAnchorIndex: 0,
            expectedBottomFlush: false,
            allowSameColumns: true,
            directionOverride: 'widen',
          };
          pendingMagneticChaseRef.current = null;
        }
        setPhaseState({ scopeKey: prev.scopeKey, anchorIndex: 0, bottomFlush: false });
      } else if (
        !prev.hasMore &&
        !prev.bottomFlush &&
        !pendingReflowRef.current &&
        isAtBottomForFlush(prev.hasMore, prev.totalHeight, prev.viewportHeight, nextRelativeTop)
      ) {
        // Apple-style bottom-arrival flush latch: align all populated columns to exact totalHeight
        // with 0px totalHeight delta (zero scroll jump) and stay latched until returning to top.
        const innerEl = innerContainerRef.current;
        if (innerEl && prev.layoutItems.length > 0) {
          const snapshot = captureGridReflowSnapshot({
            innerEl,
            scrollRoot: liveScrollRoot,
            prevLayoutItems: prev.layoutItems,
            prevColumns: prev.columns,
            prevScrollTop: nextTop,
            prevContainerOffsetTop: prev.containerOffsetTop,
            prevViewportHeight: prev.viewportHeight,
          });
          pendingReflowRef.current = {
            snapshot,
            targetScrollTop: nextTop,
            expectedColumns: prev.columns,
            expectedWidth: prev.containerWidth,
            expectedAnchorIndex: prev.anchorIndex,
            expectedBottomFlush: true,
            allowSameColumns: true,
            directionOverride: 'narrow',
          };
          pendingMagneticChaseRef.current = null;
        }
        setPhaseState({
          scopeKey: prev.scopeKey,
          anchorIndex: prev.anchorIndex,
          bottomFlush: true,
        });
      }

      setScrollTop(nextTop);
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        refreshViewportMetrics();
      }
    };

    const attachTarget: EventTarget = scrollRoot || window;
    attachTarget.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', refreshViewportMetrics);
    window.addEventListener('pageshow', refreshViewportMetrics);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    if (typeof ResizeObserver !== 'undefined' && containerRef.current) {
      const observer = new ResizeObserver(refreshViewportMetrics);
      observer.observe(containerRef.current);
      if (scrollRoot) observer.observe(scrollRoot);
      return () => {
        attachTarget.removeEventListener('scroll', handleScroll);
        window.removeEventListener('resize', refreshViewportMetrics);
        window.removeEventListener('pageshow', refreshViewportMetrics);
        document.removeEventListener('visibilitychange', handleVisibilityChange);
        observer.disconnect();
      };
    }

    return () => {
      attachTarget.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', refreshViewportMetrics);
      window.removeEventListener('pageshow', refreshViewportMetrics);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [clearResizeSessionAnchor, refreshViewportMetrics, resolveScrollRoot]);

  // Execute anchored scroll correction, magnetic spring chase, and cross-column FLIP synchronously BEFORE paint
  useIsomorphicLayoutEffect(() => {
    const innerEl = innerContainerRef.current;
    const scrollRoot = resolveScrollRoot();
    if (!magneticSpringRef.current) {
      magneticSpringRef.current = new GridMagneticScaleController();
    }
    const spring = magneticSpringRef.current;
    const computeRowH = (w: number) => computeRepresentativeRowHeight(w, masonry.columns);
    const getLiveScrollTop = () => (scrollRoot ? scrollRoot.scrollTop : window.scrollY || 0);

    const pendingReflow = pendingReflowRef.current;
    if (
      pendingReflow &&
      masonry.columns === pendingReflow.expectedColumns &&
      anchorIndex === pendingReflow.expectedAnchorIndex &&
      bottomFlush === pendingReflow.expectedBottomFlush &&
      Math.abs(containerWidth - pendingReflow.expectedWidth) < 1
    ) {
      pendingReflowRef.current = null;
      pendingMagneticChaseRef.current = null;
      spring.snap(innerEl, containerWidth, computeRowH);
      if (!pendingReflow.allowSameColumns || pendingReflow.preserveAnchoredScroll) {
        const exactTarget = resizeSessionAnchorRef.current
          ? computeAnchoredScrollTop({
              anchor: resizeSessionAnchorRef.current,
              nextLayoutItems: masonry.layoutItems,
              prevScrollTop: getLiveScrollTop(),
              prevContainerOffsetTop: containerOffsetTop,
              nextContainerOffsetTop: containerOffsetTop,
            })
          : pendingReflow.targetScrollTop;
        if (Math.abs(getLiveScrollTop() - exactTarget) >= 1) {
          applyScrollPosition(exactTarget);
        }
      }
      playGridResizeReflow({
        innerEl,
        scrollRoot,
        snapshot: pendingReflow.snapshot,
        nextLayoutItems: masonry.layoutItems,
        nextColumns: masonry.columns,
        viewportHeight,
        allowSameColumns: pendingReflow.allowSameColumns,
        directionOverride: pendingReflow.directionOverride,
      });
      return;
    }

    const pendingChase = pendingMagneticChaseRef.current;
    if (
      pendingChase &&
      masonry.columns === pendingChase.columns &&
      anchorIndex === pendingChase.anchorIndex &&
      bottomFlush === pendingChase.bottomFlush &&
      Math.abs(containerWidth - pendingChase.targetWidth) < 1
    ) {
      pendingMagneticChaseRef.current = null;
      const exactTarget = resizeSessionAnchorRef.current
        ? computeAnchoredScrollTop({
            anchor: resizeSessionAnchorRef.current,
            nextLayoutItems: masonry.layoutItems,
            prevScrollTop: getLiveScrollTop(),
            prevContainerOffsetTop: containerOffsetTop,
            nextContainerOffsetTop: containerOffsetTop,
          })
        : pendingChase.targetScrollTop;
      if (Math.abs(getLiveScrollTop() - exactTarget) >= 1) {
        applyScrollPosition(exactTarget);
      }
      const actualRelativeTop = Math.max(0, getLiveScrollTop() - containerOffsetTop);
      const anchorOriginY = computeAnchorTransformOriginY(
        resizeSessionAnchorRef.current,
        masonry.layoutItems,
        actualRelativeTop
      );
      spring.chase({
        innerEl,
        targetWidth: containerWidth,
        anchorOriginY,
        computeRowHeight: computeRowH,
      });
      return;
    }

    if (containerWidth > 0 && spring.getCurrentWidth() === 0) {
      spring.snap(innerEl, containerWidth, computeRowH);
    }

    // Compensate synchronous ResizeObserver card height updates while a resize drag session is active
    const sessionAnchor = resizeSessionAnchorRef.current;
    if (sessionAnchor && !sessionAnchor.wasAtTop) {
      const liveTop = getLiveScrollTop();
      const compensated = computeAnchoredScrollTop({
        anchor: sessionAnchor,
        nextLayoutItems: masonry.layoutItems,
        prevScrollTop: liveTop,
        prevContainerOffsetTop: containerOffsetTop,
        nextContainerOffsetTop: containerOffsetTop,
      });
      if (Math.abs(compensated - liveTop) >= 1) {
        applyScrollPosition(compensated);
      }
      const actualRelativeTop = Math.max(0, getLiveScrollTop() - containerOffsetTop);
      spring.updateAnchorOriginY(
        computeAnchorTransformOriginY(sessionAnchor, masonry.layoutItems, actualRelativeTop)
      );
      return;
    }

    const pendingScroll = pendingScrollAdjustRef.current;
    if (pendingScroll !== null) {
      pendingScrollAdjustRef.current = null;
      if (Math.abs(getLiveScrollTop() - pendingScroll) >= 1) {
        applyScrollPosition(pendingScroll);
      }
    }
  }, [anchorIndex, applyScrollPosition, bottomFlush, containerOffsetTop, containerWidth, masonry.columns, masonry.layoutItems, resolveScrollRoot, viewportHeight]);

  useEffect(() => {
    const innerEl = innerContainerRef.current;
    return () => {
      clearResizeSessionAnchor();
      cancelGridResizeReflow(innerEl);
      magneticSpringRef.current?.dispose();
    };
  }, [clearResizeSessionAnchor]);

  useEffect(() => {
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver((entries) => {
      setMeasuredHeights((prev) => {
        let changed = false;
        const next = { ...prev };
        for (const entry of entries) {
          const key = (entry.target as HTMLElement).dataset.masonryKey || '';
          if (!key) continue;
          const width = Math.round(entry.contentRect.width * 10) / 10;
          const height = Math.round(entry.contentRect.height * 10) / 10;
          // Ignore detached / zero-size transient frames so heights never collapse
          if (width < MIN_VALID_MEASURE_PX || height < MIN_VALID_MEASURE_PX) continue;
          const existing = next[key];
          if (existing && Math.abs(existing.width - width) < 1.5 && Math.abs(existing.height - height) < 1.5) {
            continue;
          }
          const candidateCanonical = computeCanonicalHeight(width, height);
          const canonicalHeight =
            existing &&
            existing.canonicalHeight > 0 &&
            (resizeSessionAnchorRef.current !== null ||
              Math.abs(candidateCanonical - existing.canonicalHeight) <
                CANONICAL_HEIGHT_LOCK_THRESHOLD_PX)
              ? existing.canonicalHeight
              : candidateCanonical;
          const updated: MeasuredHeightEntry = { width, height, canonicalHeight };
          next[key] = updated;
          writeMasonryHeightCache(key, updated);
          changed = true;
        }
        return changed ? next : prev;
      });
    });
    resizeObserverRef.current = observer;
    observedElementsRef.current.forEach((element) => observer.observe(element));
    return () => {
      observer.disconnect();
      resizeObserverRef.current = null;
    };
  }, []);

  // Stable node registrar called only on slot mount/unmount (zero ResizeObserver churn on scroll)
  const registerMeasuredNode = useCallback((itemKey: string, node: HTMLDivElement | null) => {
    const prev = observedElementsRef.current.get(itemKey);
    if (prev && prev !== node && resizeObserverRef.current) {
      resizeObserverRef.current.unobserve(prev);
    }
    if (!node) {
      observedElementsRef.current.delete(itemKey);
      return;
    }
    node.dataset.masonryKey = itemKey;
    observedElementsRef.current.set(itemKey, node);
    if (resizeObserverRef.current) {
      resizeObserverRef.current.observe(node);
    }
  }, []);

  const renderedItems = virtualized ? masonry.visibleItems : masonry.layoutItems;
  const disableEntranceAnimation = true;

  return (
    <div ref={containerRef}>
      <div
        ref={innerContainerRef}
        data-bottom-flush={bottomFlush ? 'true' : 'false'}
        className="relative [overflow-anchor:none]"
        style={{ height: `${masonry.totalHeight}px` }}
      >
        {renderedItems.map((layoutItem) => {
          const { item, index, key, top, left, width } = layoutItem;
          const heightKey = `${key}:${cropSuffix}`;
          if (isTankoubonItem(item)) {
            return (
              <MediaMeasuredSlot
                key={key}
                heightKey={heightKey}
                itemKey={key}
                top={top}
                left={left}
                width={width}
                onRegisterNode={registerMeasuredNode}
              >
                <MediaTankoubonMasonryCard
                  disableContentVisibility={virtualized}
                  disableEntranceAnimation={disableEntranceAnimation}
                  eagerImage={virtualized}
                  index={index}
                  onRequestEnterSelection={handleRequestEnterSelection}
                  onToggleTankoubonSelect={handleToggleTankoubonSelect}
                  priorityCount={priorityCount}
                  selectable={selectable}
                  selectionMode={selectionMode}
                  selected={selectedTankoubonIds.has(item.tankoubon_id)}
                  tankoubon={item}
                />
              </MediaMeasuredSlot>
            );
          }

          return (
            <MediaMeasuredSlot
              key={key}
              heightKey={heightKey}
              itemKey={key}
              top={top}
              left={left}
              width={width}
              onRegisterNode={registerMeasuredNode}
            >
              <MediaArchiveMasonryCard
                archive={item}
                disableContentVisibility={virtualized}
                disableEntranceAnimation={disableEntranceAnimation}
                eagerImage={virtualized}
                index={index}
                onRequestEnterSelection={handleRequestEnterSelection}
                onToggleArchiveSelect={handleToggleArchiveSelect}
                priorityCount={priorityCount}
                selectable={selectable}
                selectionMode={selectionMode}
                selected={selectedArchiveIds.has(item.arcid)}
              />
            </MediaMeasuredSlot>
          );
        })}
      </div>
    </div>
  );
});

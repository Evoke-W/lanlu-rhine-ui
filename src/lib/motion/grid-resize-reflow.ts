'use client';

import { prefersReducedMotion } from '@/lib/utils/view-transition';

export interface GridLayoutRectItem {
  key: string;
  index: number;
  top: number;
  left: number;
  width: number;
  height: number;
}

export interface GridVisibleAnchor {
  key: string;
  index: number;
  top: number;
  left: number;
  width: number;
  height: number;
  /** Distance from scroll viewport top to item's top edge (negative when top is clipped). */
  viewportTop: number;
  /**
   * Fraction of the item's height clipped above the viewport top edge (0 when top edge is visible,
   * in (0, 1) when partially clipped at the top). Preserving this ratio keeps the exact visual
   * slice of the top-left comic pinned as its height scales during resize.
   */
  clippedRatio: number;
  /** True when the user was scrolled to the very top of the grid when the resize session started. */
  wasAtTop: boolean;
}

export interface GridReflowVisualRect {
  visualLeft: number;
  visualTop: number;
  width: number;
  height: number;
}

export interface GridReflowSnapshot {
  prevColumns: number;
  anchor: GridVisibleAnchor | null;
  positions: Map<string, GridReflowVisualRect>;
}

const MIN_PARTIAL_VISIBLE_PX = 16;
const ROW_BAND_TOLERANCE_PX = 28;
const CROSS_ROW_THRESHOLD_PX = 24;
const VIEWPORT_MARGIN_PX = 140;
const REFLOW_EASING = 'cubic-bezier(0.22, 1, 0.36, 1)';
const SAME_ROW_DURATION_MS = 280;
const CROSS_ROW_DURATION_MS = 360;
const ROW_WAVE_STEP_MS = 18;
const MAX_STAGGER_DELAY_MS = 108;
const MAGNETIC_SPRING_STIFFNESS = 260;
const MAGNETIC_SPRING_DAMPING = 2 * Math.sqrt(MAGNETIC_SPRING_STIFFNESS);

type ActiveReflowEntry = {
  anim: Animation;
  prevZIndex: string;
  prevTransformOrigin: string;
};

const activeReflowAnims = new WeakMap<HTMLElement, ActiveReflowEntry>();

function clampScale(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 1;
  return Math.min(2.0, Math.max(0.5, value));
}

/**
 * Critically-damped magnetic spring controller for continuous same-column container resizing.
 * Preserves BOTH visual width and velocity (C1 continuity) across discrete OS resize ticks,
 * eliminating sawtooth velocity resets and left-right twitching when holding & dragging the
 * browser border continuously.
 */
export class GridMagneticScaleController {
  private innerEl: HTMLElement | null = null;
  private domWidth = 0;
  private domRowHeight = 1;
  private springWidth = 0;
  private velocity = 0;
  private anchorOriginY = 0;
  private computeRowHeight: (width: number) => number = () => 1;
  private rafId = 0;
  private lastTime = 0;

  getCurrentWidth(): number {
    return this.springWidth;
  }

  updateAnchorOriginY(anchorOriginY: number): void {
    this.anchorOriginY = Math.max(0, anchorOriginY);
    if (this.rafId) {
      this.applyTransform();
    }
  }

  stop(): void {
    if (this.rafId && typeof window !== 'undefined') {
      window.cancelAnimationFrame(this.rafId);
    }
    this.rafId = 0;
  }

  clearTransform(): void {
    if (!this.innerEl) return;
    this.innerEl.style.removeProperty('transform');
    this.innerEl.style.removeProperty('transform-origin');
    this.innerEl.style.removeProperty('will-change');
  }

  snap(
    innerEl: HTMLElement | null,
    width: number,
    computeRowHeight: (w: number) => number
  ): void {
    this.stop();
    this.innerEl = innerEl;
    this.domWidth = width;
    this.springWidth = width;
    this.velocity = 0;
    this.computeRowHeight = computeRowHeight;
    this.domRowHeight = Math.max(1, computeRowHeight(width));
    this.clearTransform();
  }

  chase({
    innerEl,
    targetWidth,
    anchorOriginY,
    computeRowHeight,
  }: {
    innerEl: HTMLElement | null;
    targetWidth: number;
    anchorOriginY: number;
    computeRowHeight: (w: number) => number;
  }): void {
    this.innerEl = innerEl;
    if (!innerEl || targetWidth <= 0 || prefersReducedMotion()) {
      this.snap(innerEl, targetWidth, computeRowHeight);
      return;
    }

    if (this.springWidth <= 0) {
      this.snap(innerEl, targetWidth, computeRowHeight);
      return;
    }

    this.domWidth = targetWidth;
    this.computeRowHeight = computeRowHeight;
    this.domRowHeight = Math.max(1, computeRowHeight(targetWidth));
    this.anchorOriginY = Math.max(0, anchorOriginY);

    // Apply Frame 0 compensating scale synchronously before paint so DOM resize step is invisible
    this.applyTransform();

    if (!this.rafId && typeof window !== 'undefined') {
      this.lastTime = performance.now();
      this.rafId = window.requestAnimationFrame(this.tick);
    }
  }

  dispose(): void {
    this.stop();
    this.clearTransform();
    this.innerEl = null;
  }

  private applyTransform(): void {
    const el = this.innerEl;
    if (!el || this.domWidth <= 0) return;

    const sx = clampScale(this.springWidth / this.domWidth);
    const springRowH = Math.max(1, this.computeRowHeight(this.springWidth));
    const sy = clampScale(springRowH / this.domRowHeight);

    if (Math.abs(sx - 1) < 0.0004 && Math.abs(sy - 1) < 0.0004) {
      this.clearTransform();
      return;
    }

    el.style.willChange = 'transform';
    el.style.transformOrigin = `0px ${this.anchorOriginY.toFixed(1)}px`;
    el.style.transform = `scale3d(${sx.toFixed(5)}, ${sy.toFixed(5)}, 1)`;
  }

  private tick = (now: number): void => {
    this.rafId = 0;
    if (!this.innerEl || !this.innerEl.isConnected || this.domWidth <= 0) {
      this.stop();
      return;
    }

    const rawDt = Math.min(0.032, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;

    // Sub-step integration keeps the critically-damped spring stable across variable frame rates
    const substeps = rawDt > 0.012 ? 2 : 1;
    const dt = rawDt / substeps;
    for (let i = 0; i < substeps; i += 1) {
      const displacement = this.domWidth - this.springWidth;
      const acceleration =
        MAGNETIC_SPRING_STIFFNESS * displacement - MAGNETIC_SPRING_DAMPING * this.velocity;
      this.velocity += acceleration * dt;
      this.springWidth += this.velocity * dt;
    }

    const settled =
      Math.abs(this.domWidth - this.springWidth) < 0.2 &&
      Math.abs(this.velocity) < 1.5;

    if (settled) {
      this.springWidth = this.domWidth;
      this.velocity = 0;
      this.clearTransform();
      return;
    }

    this.applyTransform();
    this.rafId = window.requestAnimationFrame(this.tick);
  };
}

function buildAnchorFromItem(
  item: GridLayoutRectItem,
  relativeScrollTop: number
): GridVisibleAnchor {
  const viewportTop = item.top - relativeScrollTop;
  const clippedPx = Math.max(0, relativeScrollTop - item.top);
  const clippedRatio =
    item.height > 0 && clippedPx > 0
      ? Math.min(0.99, clippedPx / item.height)
      : 0;
  return {
    key: item.key,
    index: item.index,
    top: item.top,
    left: item.left,
    width: item.width,
    height: item.height,
    viewportTop,
    clippedRatio,
    wasAtTop: relativeScrollTop <= 4,
  };
}

function pickTopLeftFromPool(
  pool: ReadonlyArray<GridLayoutRectItem>,
  relativeScrollTop: number
): GridVisibleAnchor | null {
  if (pool.length === 0) return null;

  // Prefer the top-most item in the leftmost column (left <= 2px) so even uneven
  // columns always anchor on the literal top-left visible comic.
  let topLeftColBest: GridLayoutRectItem | null = null;
  for (const item of pool) {
    if (item.left > 2) continue;
    if (
      !topLeftColBest ||
      item.top < topLeftColBest.top - 1 ||
      (Math.abs(item.top - topLeftColBest.top) <= 1 && item.index < topLeftColBest.index)
    ) {
      topLeftColBest = item;
    }
  }
  if (topLeftColBest) {
    return buildAnchorFromItem(topLeftColBest, relativeScrollTop);
  }

  let minTop = Infinity;
  for (const item of pool) {
    if (item.top < minTop) minTop = item.top;
  }

  let best: GridLayoutRectItem | null = null;
  for (const item of pool) {
    if (item.top > minTop + ROW_BAND_TOLERANCE_PX) continue;
    if (
      !best ||
      item.left < best.left - 1 ||
      (Math.abs(item.left - best.left) <= 1 &&
        (item.top < best.top - 1 ||
          (Math.abs(item.top - best.top) <= 1 && item.index < best.index)))
    ) {
      best = item;
    }
  }

  if (!best) return null;
  return buildAnchorFromItem(best, relativeScrollTop);
}

/**
 * Finds the top-left-most visible item intersecting the scroll viewport — INCLUDING items
 * partially clipped at the top edge (with at least 16px visible).
 * Using the top-left intersecting item with proportional clipped-ratio anchoring prevents
 * row-skipping jumps and keeps the exact top-left comic pinned across continuous resizes.
 */
export function findTopLeftVisibleAnchor(
  layoutItems: ReadonlyArray<GridLayoutRectItem>,
  relativeScrollTop: number,
  viewportHeight: number
): GridVisibleAnchor | null {
  if (layoutItems.length === 0) return null;

  if (relativeScrollTop <= 4) {
    return buildAnchorFromItem(layoutItems[0], relativeScrollTop);
  }

  const effectiveViewportHeight = viewportHeight > 0 ? viewportHeight : 900;
  const viewBottom = relativeScrollTop + effectiveViewportHeight;

  const visibleEnough: GridLayoutRectItem[] = [];
  const intersecting: GridLayoutRectItem[] = [];

  for (const item of layoutItems) {
    const itemBottom = item.top + item.height;
    if (itemBottom <= relativeScrollTop || item.top >= viewBottom) {
      continue;
    }
    intersecting.push(item);
    const visibleHeight = Math.min(itemBottom, viewBottom) - Math.max(item.top, relativeScrollTop);
    if (visibleHeight >= MIN_PARTIAL_VISIBLE_PX) {
      visibleEnough.push(item);
    }
  }

  if (visibleEnough.length > 0) {
    return pickTopLeftFromPool(visibleEnough, relativeScrollTop);
  }
  if (intersecting.length > 0) {
    return pickTopLeftFromPool(intersecting, relativeScrollTop);
  }
  return buildAnchorFromItem(layoutItems[0], relativeScrollTop);
}

/**
 * Computes the leading empty slot count (0 <= leadingSlots < nextColumns) needed so that
 * `anchor.index` lands strictly in column 0 (`(anchor.index + leadingSlots) % nextColumns === 0`)
 * when changing column counts mid-scroll.
 * Returns 0 when already at the top of the grid or anchored at item 0.
 */
export function computePhaseAlignedLeadingSlots(
  anchor: GridVisibleAnchor | null,
  nextColumns: number
): number {
  const safeCols = Math.max(1, Math.floor(nextColumns));
  if (!anchor || anchor.wasAtTop || anchor.index <= 0 || safeCols <= 1) {
    return 0;
  }
  return (safeCols - (anchor.index % safeCols)) % safeCols;
}

/**
 * Computes the exact Y coordinate inside `innerEl` that remains invariant during
 * continuous magnetic scaling (the anchor's clipped cut line when partially clipped,
 * or its top edge when fully visible).
 */
export function computeAnchorTransformOriginY(
  anchor: GridVisibleAnchor | null,
  layoutItems: ReadonlyArray<GridLayoutRectItem>,
  fallbackRelativeScrollTop: number
): number {
  if (!anchor) return Math.max(0, fallbackRelativeScrollTop);
  const current = layoutItems.find((item) => item.key === anchor.key);
  if (!current) return Math.max(0, fallbackRelativeScrollTop);
  if (anchor.clippedRatio > 0) {
    return Math.max(0, current.top + anchor.clippedRatio * current.height);
  }
  return Math.max(0, current.top);
}

/**
 * Computes the scrollTop needed after a width/column/height change so the locked
 * top-left anchor remains pinned at its exact visual position (preserving proportional
 * clipped ratio when partially clipped at the top, or exact viewportTop when unclipped).
 */
export function computeAnchoredScrollTop({
  anchor,
  nextLayoutItems,
  prevScrollTop,
  nextContainerOffsetTop,
}: {
  anchor: GridVisibleAnchor | null;
  nextLayoutItems: ReadonlyArray<GridLayoutRectItem>;
  prevScrollTop: number;
  prevContainerOffsetTop?: number;
  nextContainerOffsetTop: number;
}): number {
  if (!anchor || anchor.wasAtTop) {
    return prevScrollTop;
  }

  const nextAnchor = nextLayoutItems.find((item) => item.key === anchor.key);
  if (!nextAnchor) {
    return prevScrollTop;
  }

  const nextRelativeScrollTop =
    anchor.clippedRatio > 0
      ? Math.max(0, nextAnchor.top + anchor.clippedRatio * nextAnchor.height)
      : Math.max(0, nextAnchor.top - anchor.viewportTop);

  return Math.max(0, Math.round(nextContainerOffsetTop + nextRelativeScrollTop));
}

function getScrollRootTop(scrollRoot: HTMLElement | null | undefined): number {
  if (!scrollRoot) return 0;
  return scrollRoot.getBoundingClientRect().top;
}

/**
 * Captures pre-resize visual positions of every item in the grid.
 * Mounted elements use live `getBoundingClientRect()` so rapid back-and-forth
 * drags seamlessly interrupt in-flight WAAPI animations from their exact visual coords;
 * unmounted items (e.g. entering from below on widen) use theoretical layout coords.
 */
export function captureGridReflowSnapshot({
  innerEl,
  scrollRoot,
  prevLayoutItems,
  prevColumns,
  prevScrollTop,
  prevContainerOffsetTop,
  prevViewportHeight,
}: {
  innerEl: HTMLElement;
  scrollRoot?: HTMLElement | null;
  prevLayoutItems: ReadonlyArray<GridLayoutRectItem>;
  prevColumns: number;
  prevScrollTop: number;
  prevContainerOffsetTop: number;
  prevViewportHeight: number;
}): GridReflowSnapshot {
  const prevRelativeScrollTop = Math.max(0, prevScrollTop - prevContainerOffsetTop);
  const anchor = findTopLeftVisibleAnchor(prevLayoutItems, prevRelativeScrollTop, prevViewportHeight);
  const positions = new Map<string, GridReflowVisualRect>();

  const innerRect = innerEl.getBoundingClientRect();
  const scrollRootTop = getScrollRootTop(scrollRoot);
  // Compute untransformed container top from scroll math so offscreen fallback coords
  // are never shifted by an active GridMagneticScaleController transform or wrapper padding.
  const unscaledInnerTopInViewport = prevContainerOffsetTop - prevScrollTop;

  for (const item of prevLayoutItems) {
    positions.set(item.key, {
      visualLeft: item.left,
      visualTop: unscaledInnerTopInViewport + item.top,
      width: item.width,
      height: item.height,
    });
  }

  const mountedNodes = innerEl.querySelectorAll<HTMLElement>('[data-reflow-key]');
  mountedNodes.forEach((el) => {
    const key = el.dataset.reflowKey;
    if (!key) return;
    const rect = el.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    positions.set(key, {
      visualLeft: rect.left - innerRect.left,
      visualTop: rect.top - scrollRootTop,
      width: rect.width,
      height: rect.height,
    });
  });

  return {
    prevColumns,
    anchor,
    positions,
  };
}

function clearElementReflowAnim(el: HTMLElement): void {
  const existing = activeReflowAnims.get(el);
  if (!existing) return;
  activeReflowAnims.delete(el);
  try {
    existing.anim.cancel();
  } catch {
    // ignore
  }
  if (el.isConnected) {
    el.style.zIndex = existing.prevZIndex;
    el.style.transformOrigin = existing.prevTransformOrigin;
  }
}

export function cancelGridResizeReflow(innerEl: HTMLElement | null): void {
  if (!innerEl) return;
  innerEl.querySelectorAll<HTMLElement>('[data-reflow-key]').forEach(clearElementReflowAnim);
}

/**
 * Runs a GPU-composited FLIP transform reflow/scale synchronously after React commits
 * a width or column-count change.
 * - Same column count: smooth Bezier `translate3d + scale` from `top left` eliminates
 *   stepped/choppy resize ticks during continuous browser border dragging.
 * - Widen: promoted cards sweep smoothly from bottom-left to the right side of the row above,
 *   while all cards ease into their new scaled size along `cubic-bezier(0.22, 1, 0.36, 1)`.
 * - Narrow: overflow cards glide from the right edge down to the next row while siblings push right.
 * - Top-left anchor stays pinned at its top-left origin while scaling smoothly.
 * - Respects `prefers-reduced-motion` (instant reposition, scroll anchor still preserved).
 */
export function playGridResizeReflow({
  innerEl,
  scrollRoot,
  snapshot,
  nextLayoutItems,
  nextColumns,
  viewportHeight,
  allowSameColumns = false,
  directionOverride,
}: {
  innerEl: HTMLElement | null;
  scrollRoot?: HTMLElement | null;
  snapshot: GridReflowSnapshot;
  nextLayoutItems: ReadonlyArray<GridLayoutRectItem>;
  nextColumns: number;
  viewportHeight: number;
  /** Allows FLIP reflow even when column count is unchanged (e.g. top-arrival phase normalization). */
  allowSameColumns?: boolean;
  directionOverride?: 'widen' | 'narrow';
}): void {
  if (!innerEl || typeof Element === 'undefined') return;

  cancelGridResizeReflow(innerEl);

  if ((!allowSameColumns && nextColumns === snapshot.prevColumns) || prefersReducedMotion()) {
    return;
  }

  const direction: 'widen' | 'narrow' =
    directionOverride ?? (nextColumns >= snapshot.prevColumns ? 'widen' : 'narrow');
  const effectiveViewportHeight = viewportHeight > 0 ? viewportHeight : 900;
  const innerRect = innerEl.getBoundingClientRect();
  const scrollRootTop = getScrollRootTop(scrollRoot);
  const innerTopInViewport = innerRect.top - scrollRootTop;

  const nextByKey = new Map<string, GridLayoutRectItem>();
  for (const item of nextLayoutItems) {
    nextByKey.set(item.key, item);
  }

  type Candidate = {
    el: HTMLElement;
    dx: number;
    dy: number;
    scale: number;
    isCrossRow: boolean;
    rowBucket: number;
    colOrder: number;
  };

  const candidates: Candidate[] = [];
  const mountedNodes = innerEl.querySelectorAll<HTMLElement>('[data-reflow-key]');

  mountedNodes.forEach((el) => {
    const key = el.dataset.reflowKey;
    if (!key || typeof el.animate !== 'function') return;

    const prev = snapshot.positions.get(key);
    const next = nextByKey.get(key);
    if (!prev || !next || next.width < 8) return;

    const nextVisualLeft = next.left;
    const nextVisualTop = innerTopInViewport + next.top;
    const dx = prev.visualLeft - nextVisualLeft;
    const dy = prev.visualTop - nextVisualTop;
    const scale = clampScale(prev.width / next.width);

    if (Math.abs(dx) < 0.25 && Math.abs(dy) < 0.25 && Math.abs(scale - 1) < 0.002) {
      return;
    }

    const prevVisible =
      prev.visualTop + prev.height >= -VIEWPORT_MARGIN_PX &&
      prev.visualTop <= effectiveViewportHeight + VIEWPORT_MARGIN_PX;
    const nextVisible =
      nextVisualTop + next.height >= -VIEWPORT_MARGIN_PX &&
      nextVisualTop <= effectiveViewportHeight + VIEWPORT_MARGIN_PX;
    if (!prevVisible && !nextVisible) return;

    const isCrossRow = Math.abs(dy) >= CROSS_ROW_THRESHOLD_PX;
    const rowBucket =
      direction === 'narrow'
        ? Math.round(prev.visualTop / 64)
        : Math.round(nextVisualTop / 64);
    const colOrder = direction === 'narrow' ? prev.visualLeft : nextVisualLeft;

    candidates.push({
      el,
      dx,
      dy,
      scale,
      isCrossRow,
      rowBucket,
      colOrder,
    });
  });

  if (candidates.length === 0) return;

  candidates.sort((a, b) => {
    if (a.rowBucket !== b.rowBucket) return a.rowBucket - b.rowBucket;
    return a.colOrder - b.colOrder;
  });

  const rowRanks = new Map<number, number>();
  let nextRowRank = 0;
  for (const candidate of candidates) {
    if (!rowRanks.has(candidate.rowBucket)) {
      rowRanks.set(candidate.rowBucket, nextRowRank);
      nextRowRank += 1;
    }
  }

  for (const candidate of candidates) {
    const { el, dx, dy, scale, isCrossRow, rowBucket } = candidate;
    const rowRank = rowRanks.get(rowBucket) ?? 0;
    const crossRowOffset = direction === 'widen' && isCrossRow ? 10 : 0;
    const delay = Math.min(MAX_STAGGER_DELAY_MS, rowRank * ROW_WAVE_STEP_MS + crossRowOffset);
    const duration = isCrossRow ? CROSS_ROW_DURATION_MS : SAME_ROW_DURATION_MS;

    const prevZIndex = el.style.zIndex;
    const prevTransformOrigin = el.style.transformOrigin;
    el.style.zIndex = isCrossRow ? '5' : '2';
    el.style.transformOrigin = 'top left';

    const startScale = isCrossRow ? clampScale(scale * 0.96) : scale;
    const keyframes: Keyframe[] = [
      { transform: `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) scale(${startScale.toFixed(4)})` },
      { transform: 'translate3d(0, 0, 0) scale(1)' },
    ];

    const anim = el.animate(keyframes, {
      duration,
      delay,
      easing: REFLOW_EASING,
      fill: 'backwards',
    });

    const entry: ActiveReflowEntry = { anim, prevZIndex, prevTransformOrigin };
    activeReflowAnims.set(el, entry);

    const cleanup = () => {
      if (activeReflowAnims.get(el) === entry) {
        activeReflowAnims.delete(el);
        if (el.isConnected) {
          el.style.zIndex = prevZIndex;
          el.style.transformOrigin = prevTransformOrigin;
        }
      }
    };
    anim.onfinish = cleanup;
    anim.oncancel = cleanup;
  }
}

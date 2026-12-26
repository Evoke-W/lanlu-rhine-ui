export interface DetailPageReturnLayoutInput {
  /** Fraction (0..1) of the target thumbnail currently visible in both preview scroll box and browser canvas */
  visibleRatio: number;
  /** Exact offset of the target row's top edge inside the preview scroll box's scrollable content (px) */
  desiredRowTop: number;
  /** Height of the target row inside the preview scroll box (px) */
  targetRowHeight: number;
  /** Current preview scroll box scrollHeight (px) */
  previewScrollHeight: number;
  /** Current preview scroll box clientHeight (px) */
  previewClientHeight: number;
  /** Current preview scroll box scrollTop (px) */
  currentPreviewScrollTop: number;
  /** Current document Y coordinate of the preview scroll box top edge (window.scrollY + boxRect.top) */
  previewBoxDocTop: number;
  /** Current window.scrollY (px) */
  currentWindowScrollY: number;
  /** Browser viewport height (window.innerHeight) */
  viewportHeight: number;
  /** Fixed top header height (--app-header-height) */
  headerHeight: number;
  /** Document scrollable height (document.documentElement.scrollHeight) */
  documentScrollHeight: number;
}

export interface DetailPageReturnLayoutResult {
  mode: 'in-place' | 'top-row' | 'bottom-center';
  previewScrollTop: number;
  windowScrollY: number;
}

/**
 * Computes the deterministic scroll positions when returning from Reader to Archive Detail's
 * Pagination Info (both Thumbnails view and List view):
 *
 * - Case 2 (`in-place`): Target page is visible inside the browser canvas & preview box with
 *   <= 50% clipped (`visibleRatio >= 0.5`) -> preserve current page and preview scroll positions.
 * - Case 1A (`top-row`): Target page is outside the canvas or > 50% clipped, and the preview box
 *   CAN scroll the target row flush to Row 1 (`desiredRowTop <= maxPreviewScrollTop + 2`) ->
 *   scroll preview box to `desiredRowTop` and scroll the whole page to top (`0`).
 * - Case 1B (`bottom-center`): Target page is outside the canvas or > 50% clipped, and even when
 *   the preview box is scrolled to its very bottom (`maxPreviewScrollTop`), the target row STILL
 *   cannot reach Row 1 -> scroll preview box to `maxPreviewScrollTop` AND scroll the whole page
 *   so that row sits vertically centered in the visible browser canvas.
 */
export function computeDetailPageReturnLayout(
  input: DetailPageReturnLayoutInput
): DetailPageReturnLayoutResult {
  const maxPreviewScrollTop = Math.max(0, input.previewScrollHeight - input.previewClientHeight);

  if (input.visibleRatio >= 0.5) {
    return {
      mode: 'in-place',
      previewScrollTop: Math.max(0, Math.min(maxPreviewScrollTop, input.currentPreviewScrollTop)),
      windowScrollY: Math.max(0, input.currentWindowScrollY),
    };
  }

  const desiredRowTop = Math.max(0, input.desiredRowTop);
  const cannotReachTopRow = desiredRowTop > maxPreviewScrollTop + 2;

  if (!cannotReachTopRow) {
    return {
      mode: 'top-row',
      previewScrollTop: Math.min(maxPreviewScrollTop, desiredRowTop),
      windowScrollY: 0,
    };
  }

  const appliedPreviewScrollTop = maxPreviewScrollTop;
  const rowOffsetInBox = desiredRowTop - appliedPreviewScrollTop;
  const rowDocCenterY = input.previewBoxDocTop + rowOffsetInBox + Math.max(0, input.targetRowHeight) / 2;
  const headerH = Math.max(0, input.headerHeight);
  const canvasCenterY = headerH + Math.max(0, input.viewportHeight - headerH) / 2;
  const maxWindowScrollY = Math.max(0, input.documentScrollHeight - input.viewportHeight);
  const appliedWindowScrollY = Math.max(
    0,
    Math.min(maxWindowScrollY, Math.round(rowDocCenterY - canvasCenterY))
  );

  return {
    mode: 'bottom-center',
    previewScrollTop: appliedPreviewScrollTop,
    windowScrollY: appliedWindowScrollY,
  };
}

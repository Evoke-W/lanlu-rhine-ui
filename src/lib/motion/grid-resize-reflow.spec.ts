import { describe, expect, it } from 'vitest';
import {
  computeAnchoredScrollTop,
  computePhaseAlignedLeadingSlots,
  findTopLeftVisibleAnchor,
  type GridLayoutRectItem,
} from '@/lib/motion/grid-resize-reflow';
import { buildVirtualMasonryLayout } from '@/components/ui/hooks/useVirtualMasonryLayout';

function makeGrid(
  count: number,
  columns: number,
  containerWidth: number,
  gap = 16,
  leadingSlots = 0
): GridLayoutRectItem[] {
  const items = Array.from({ length: count }, (_, idx) => `item-${idx}`);
  return buildVirtualMasonryLayout({
    items,
    containerWidth,
    gap,
    ordering: 'row-major',
    leadingSlots,
    getColumns: () => columns,
    getItemKey: (item) => item,
    getItemHeight: (_item, _index, itemWidth) => Math.round(itemWidth / (3 / 4)) + 80,
  }).layoutItems;
}

describe('grid-resize-reflow anchoring', () => {
  it('picks the top-left partially clipped item when scrolled mid-row and preserves proportional clipped ratio', () => {
    const prevLayout = makeGrid(40, 4, 1000, 16);
    const nextLayout = makeGrid(40, 4, 1200, 16);
    const row1 = prevLayout[4];
    // Scroll 40% down into row 1 so item-4 is partially clipped at top-left
    const prevRelativeScrollTop = row1.top + row1.height * 0.4;
    const anchor = findTopLeftVisibleAnchor(prevLayout, prevRelativeScrollTop, 900);

    expect(anchor).not.toBeNull();
    expect(anchor?.key).toBe('item-4');
    expect(anchor?.left).toBe(0);
    expect(anchor?.clippedRatio).toBeCloseTo(0.4, 2);

    const containerOffsetTop = 100;
    const nextScrollTop = computeAnchoredScrollTop({
      anchor,
      nextLayoutItems: nextLayout,
      prevScrollTop: containerOffsetTop + prevRelativeScrollTop,
      prevContainerOffsetTop: containerOffsetTop,
      nextContainerOffsetTop: containerOffsetTop,
    });

    const nextRow1 = nextLayout[4];
    const nextRelativeScrollTop = nextScrollTop - containerOffsetTop;
    // Exact 40% vertical slice of item-4 stays pinned at the viewport top edge
    const nextClippedRatio = (nextRelativeScrollTop - nextRow1.top) / nextRow1.height;
    expect(nextClippedRatio).toBeCloseTo(0.4, 2);
  });

  it('ignores tiny (<16px) bottom slivers and anchors to the next top-left card instead', () => {
    const layout = makeGrid(40, 4, 1000, 16);
    const row1 = layout[4];
    // Only 6px of row 1 bottom remains visible -> should pick row 2 (item-8)
    const scrollTop = row1.top + row1.height - 6;
    const anchor = findTopLeftVisibleAnchor(layout, scrollTop, 900);

    expect(anchor?.key).toBe('item-8');
    expect(anchor?.left).toBe(0);
    expect(anchor?.clippedRatio).toBe(0);
  });

  it('keeps scrollTop unchanged when already at the top of the grid', () => {
    const prevLayout = makeGrid(24, 4, 1000, 16);
    const nextLayout = makeGrid(24, 5, 1280, 16);
    const anchor = findTopLeftVisibleAnchor(prevLayout, 0, 900);

    expect(anchor?.key).toBe('item-0');

    const nextScrollTop = computeAnchoredScrollTop({
      anchor,
      nextLayoutItems: nextLayout,
      prevScrollTop: 0,
      prevContainerOffsetTop: 160,
      nextContainerOffsetTop: 160,
    });

    expect(nextScrollTop).toBe(0);
  });

  it('adjusts scrollTop on widen so the anchored top-left item stays at the same viewport Y', () => {
    const prevLayout = makeGrid(60, 4, 1000, 16);
    const nextLayout = makeGrid(60, 5, 1300, 16);
    // Scrolled so row 5 (item-20) is near top of viewport (offset +12px below top)
    const containerOffsetTop = 140;
    const prevRelativeScrollTop = prevLayout[20].top - 12;
    const prevScrollTop = containerOffsetTop + prevRelativeScrollTop;

    const anchor = findTopLeftVisibleAnchor(prevLayout, prevRelativeScrollTop, 900);
    expect(anchor?.key).toBe('item-20');
    expect(anchor?.viewportTop).toBe(12);

    const nextScrollTop = computeAnchoredScrollTop({
      anchor,
      nextLayoutItems: nextLayout,
      prevScrollTop,
      prevContainerOffsetTop: containerOffsetTop,
      nextContainerOffsetTop: containerOffsetTop,
    });

    const nextRelativeScrollTop = nextScrollTop - containerOffsetTop;
    // Item 20's new viewportTop must match previous viewportTop (12px) within 1px rounding
    expect(Math.abs(nextLayout[20].top - nextRelativeScrollTop - 12)).toBeLessThanOrEqual(1);
    // Item 20 is still at col 0 in 5-col layout (20 % 5 === 0)
    expect(nextLayout[20].left).toBe(0);
    // Item 24 (was row 6 col 0 = bottom-left) is now at row 4 col 4 (to the right of item-23!)
    expect(prevLayout[24].left).toBe(0);
    expect(prevLayout[24].top).toBeGreaterThan(prevLayout[20].top);
    expect(nextLayout[24].top).toBe(nextLayout[20].top);
    expect(nextLayout[24].left).toBeGreaterThan(nextLayout[23].left);
  });

  it('adjusts scrollTop on narrow so the anchored top-left item stays at the same viewport Y', () => {
    const prevLayout = makeGrid(60, 5, 1300, 16);
    const nextLayout = makeGrid(60, 4, 1000, 16);
    const containerOffsetTop = 140;
    const prevRelativeScrollTop = prevLayout[20].top - 16;
    const prevScrollTop = containerOffsetTop + prevRelativeScrollTop;

    const anchor = findTopLeftVisibleAnchor(prevLayout, prevRelativeScrollTop, 900);
    expect(anchor?.key).toBe('item-20');

    const nextScrollTop = computeAnchoredScrollTop({
      anchor,
      nextLayoutItems: nextLayout,
      prevScrollTop,
      prevContainerOffsetTop: containerOffsetTop,
      nextContainerOffsetTop: containerOffsetTop,
    });

    const nextRelativeScrollTop = nextScrollTop - containerOffsetTop;
    expect(Math.abs(nextLayout[20].top - nextRelativeScrollTop - 16)).toBeLessThanOrEqual(1);
    // Item 24 (was row 4 col 4, rightmost) wraps down to next row col 0
    expect(nextLayout[24].left).toBe(0);
    expect(nextLayout[24].top).toBeGreaterThan(nextLayout[20].top);
    // Item 25 (was row 5 col 0) is pushed right to col 1
    expect(prevLayout[25].left).toBe(0);
    expect(nextLayout[25].left).toBeGreaterThan(0);
  });

  it('prefers the top-most fully visible item in column 0 even when masonry columns are uneven', () => {
    const unevenLayout: GridLayoutRectItem[] = [
      { key: 'col1-higher', index: 5, left: 220, top: 300, width: 200, height: 280 },
      { key: 'col0-anchor', index: 6, left: 0, top: 360, width: 200, height: 280 },
      { key: 'col0-lower', index: 10, left: 0, top: 656, width: 200, height: 280 },
    ];

    const anchor = findTopLeftVisibleAnchor(unevenLayout, 280, 900);
    expect(anchor?.key).toBe('col0-anchor');
    expect(anchor?.left).toBe(0);
    expect(anchor?.viewportTop).toBe(80);
  });

  it('keeps an arbitrary top-left anchor (e.g. index 17) strictly at column 0 across every column-count change', () => {
    // Start in 4-col grid where item-17 is at col 0 via leadingSlots=3 (e.g. after prior resizes)
    const grid4 = makeGrid(60, 4, 1000, 16, 3);
    const relativeScrollTop4 = grid4[17].top + grid4[17].height * 0.25;
    const anchor = findTopLeftVisibleAnchor(grid4, relativeScrollTop4, 900);
    expect(anchor?.key).toBe('item-17');
    expect(anchor?.index).toBe(17);
    expect(anchor?.left).toBe(0);

    // Widen 4 -> 5 -> 6 and narrow 6 -> 5 -> 4 -> 3 -> 2: item-17 NEVER leaves col 0
    for (const nextCols of [5, 6, 5, 4, 3, 2]) {
      const nextLeading = computePhaseAlignedLeadingSlots(anchor, nextCols);
      const nextGrid = makeGrid(60, nextCols, nextCols * 240, 16, nextLeading);
      expect(nextGrid[17].left).toBe(0);

      // On 4 -> 5 widen, item-21 (previously row below at col 0) fills the right end of item-17's top row
      if (nextCols === 5) {
        expect(grid4[21].left).toBe(0);
        expect(grid4[21].top).toBeGreaterThan(grid4[17].top);
        expect(nextGrid[21].top).toBe(nextGrid[17].top);
        expect(nextGrid[21].left).toBeGreaterThan(nextGrid[20].left);
      }

      // On 5 -> 4 narrow, item-21 wraps down to the next row at col 0 while item-17..20 stay on top row
      if (nextCols === 4) {
        expect(nextGrid[20].top).toBe(nextGrid[17].top);
        expect(nextGrid[21].left).toBe(0);
        expect(nextGrid[21].top).toBeGreaterThan(nextGrid[17].top);
      }
    }
  });

  it('returns 0 leading slots when anchored at the top of the grid or at item 0', () => {
    const grid = makeGrid(30, 4, 1000, 16, 0);
    const topAnchor = findTopLeftVisibleAnchor(grid, 0, 900);
    expect(computePhaseAlignedLeadingSlots(topAnchor, 5)).toBe(0);

    const partialItem0Anchor = findTopLeftVisibleAnchor(grid, 60, 900);
    expect(partialItem0Anchor?.index).toBe(0);
    expect(computePhaseAlignedLeadingSlots(partialItem0Anchor, 5)).toBe(0);
  });
});

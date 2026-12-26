'use client';

import { useMemo } from 'react';

export type VirtualMasonryLayoutItem<T> = {
  item: T;
  index: number;
  key: string;
  top: number;
  left: number;
  width: number;
  height: number;
};

type BuildVirtualMasonryLayoutInput<T> = {
  items: T[];
  containerWidth: number;
  gap: number;
  ordering?: 'masonry' | 'column-order' | 'row-major' | 'balanced-masonry';
  /**
   * Optional number of empty leading slots in row 0 (0 <= leadingSlots < columns).
   * Used for viewport-anchored phase shifting so the top-left visible item remains
   * strictly pinned to column 0 when column count changes mid-scroll.
   */
  leadingSlots?: number;
  /**
   * For 'balanced-masonry': locks items[anchorIndex .. anchorIndex + 2*columns - 1]
   * in strict left-to-right order starting at column 0 on a level horizontal line so
   * mid-scroll widen/narrow keeps the top-left comic fixed while balancing all other items.
   */
  anchorIndex?: number;
  /**
   * When true, shifts shorter columns downward by (maxColHeight - colHeight[c]) so every
   * column ends pixel-perfect flush at the bottom edge with zero change to totalHeight.
   */
  bottomFlush?: boolean;
  /**
   * Optional width-invariant height estimator used solely for shortest-column decisions in
   * 'balanced-masonry', preventing 1px width drags from flipping column assignments.
   */
  getPlacementHeight?: (item: T, index: number) => number;
  getColumns: (containerWidth: number) => number;
  getItemKey: (item: T, index: number) => string;
  getItemHeight: (item: T, index: number, itemWidth: number) => number;
};

type BuildVirtualMasonryLayoutOutput<T> = {
  layoutItems: VirtualMasonryLayoutItem<T>[];
  totalHeight: number;
  columns: number;
  itemWidth: number;
};

type BuildVisibleItemsInput<T> = {
  layoutItems: VirtualMasonryLayoutItem<T>[];
  scrollTop: number;
  viewportHeight: number;
  overscan: number;
};

function roundSubpixel(value: number): number {
  return Math.round(value * 100) / 100;
}

export function buildVirtualMasonryLayout<T>(
  input: BuildVirtualMasonryLayoutInput<T>,
): BuildVirtualMasonryLayoutOutput<T> {
  const {
    items,
    containerWidth,
    gap,
    ordering = 'masonry',
    leadingSlots = 0,
    anchorIndex = 0,
    bottomFlush = false,
    getPlacementHeight,
    getColumns,
    getItemKey,
    getItemHeight,
  } = input;
  const columns = Math.max(1, getColumns(containerWidth));
  const safeLeadingSlots =
    columns > 1 && Number.isFinite(leadingSlots)
      ? ((Math.floor(leadingSlots) % columns) + columns) % columns
      : 0;
  const totalGaps = gap * Math.max(0, columns - 1);
  const itemWidth = Math.max(0, roundSubpixel((containerWidth - totalGaps) / columns));
  if (!items.length || itemWidth <= 0) {
    return { layoutItems: [], totalHeight: 0, columns, itemWidth };
  }

  if (ordering === 'balanced-masonry') {
    const safeAnchor =
      Number.isFinite(anchorIndex) && anchorIndex > 0
        ? Math.min(items.length - 1, Math.floor(anchorIndex))
        : 0;
    const layoutItems: VirtualMasonryLayoutItem<T>[] = [];
    const itemCols: number[] = [];
    const actualColHeights = Array.from({ length: columns }, () => 0);
    const placementColHeights = Array.from({ length: columns }, () => 0);

    const resolvePlacementH = (item: T, idx: number, actualH: number): number => {
      if (getPlacementHeight) {
        return Math.max(1, roundSubpixel(getPlacementHeight(item, idx)));
      }
      return actualH;
    };

    const pickShortestCol = (heights: number[]): number => {
      let best = 0;
      for (let c = 1; c < heights.length; c += 1) {
        if (heights[c] < heights[best] - 0.01) best = c;
      }
      return best;
    };

    const placeItem = (index: number, col: number) => {
      const item = items[index];
      const height = Math.max(1, roundSubpixel(getItemHeight(item, index, itemWidth)));
      const placementH = resolvePlacementH(item, index, height);
      const top = roundSubpixel(actualColHeights[col]);
      const left = roundSubpixel(col * (itemWidth + gap));
      const key = getItemKey(item, index);
      layoutItems.push({ item, index, key, top, left, width: itemWidth, height });
      itemCols.push(col);
      actualColHeights[col] = roundSubpixel(actualColHeights[col] + height + gap);
      placementColHeights[col] = roundSubpixel(placementColHeights[col] + placementH + gap);
    };

    // Zone 1: Items above mid-scroll anchor balanced cleanly, then level-aligned to Y_anchor
    if (safeAnchor > 0) {
      for (let i = 0; i < safeAnchor; i += 1) {
        placeItem(i, pickShortestCol(placementColHeights));
      }
      const anchorTop = roundSubpixel(Math.max(...actualColHeights));
      const topPads = actualColHeights.map((h) => roundSubpixel(Math.max(0, anchorTop - h)));
      for (let i = 0; i < layoutItems.length; i += 1) {
        const pad = topPads[itemCols[i]];
        if (pad > 0) {
          layoutItems[i].top = roundSubpixel(layoutItems[i].top + pad);
        }
      }
      for (let c = 0; c < columns; c += 1) {
        actualColHeights[c] = anchorTop;
        placementColHeights[c] = 0;
      }
    }

    // Zone 2: Lock top 2 rows from anchorIndex left-to-right so widen pulls bottom-left -> top-right
    // and narrow pushes top-right -> row 2 col 0 deterministically
    const deterministicEnd = Math.min(items.length, safeAnchor + columns * 2);
    for (let i = safeAnchor; i < deterministicEnd; i += 1) {
      const col = (i - safeAnchor) % columns;
      placeItem(i, col);
    }

    // Zone 3: Balance all remaining items via width-invariant shortest-column placement
    for (let i = deterministicEnd; i < items.length; i += 1) {
      placeItem(i, pickShortestCol(placementColHeights));
    }

    const colBottoms = actualColHeights.map((h) => (h > 0 ? roundSubpixel(h - gap) : 0));
    const totalHeight = Math.max(0, roundSubpixel(Math.max(...colBottoms)));

    // Zone 4: Apple-style bottom-flush alignment — shift shorter columns down so every
    // populated column ends flush at totalHeight with 0px change to totalHeight.
    if (bottomFlush && totalHeight > 0) {
      const colHasItems = Array.from({ length: columns }, () => false);
      for (let i = 0; i < itemCols.length; i += 1) {
        colHasItems[itemCols[i]] = true;
      }
      const bottomPads = colBottoms.map((bottom, c) =>
        colHasItems[c] ? roundSubpixel(Math.max(0, totalHeight - bottom)) : 0
      );
      for (let i = 0; i < layoutItems.length; i += 1) {
        const pad = bottomPads[itemCols[i]];
        if (pad > 0) {
          layoutItems[i].top = roundSubpixel(layoutItems[i].top + pad);
        }
      }
    }

    return { layoutItems, totalHeight, columns, itemWidth };
  }

  if (ordering === 'row-major') {
    const layoutItems: VirtualMasonryLayoutItem<T>[] = [];
    let currentTop = 0;
    let index = 0;

    while (index < items.length) {
      const startCol = index === 0 ? safeLeadingSlots : 0;
      const rowCapacity = Math.max(1, columns - startCol);
      const rowEnd = Math.min(items.length, index + rowCapacity);
      let rowMaxHeight = 0;
      const rowStartIdx = layoutItems.length;

      for (let i = index; i < rowEnd; i += 1) {
        const item = items[i];
        const col = startCol + (i - index);
        const height = Math.max(1, roundSubpixel(getItemHeight(item, i, itemWidth)));
        if (height > rowMaxHeight) rowMaxHeight = height;
        const left = roundSubpixel(col * (itemWidth + gap));
        const key = getItemKey(item, i);
        layoutItems.push({ item, index: i, key, top: currentTop, left, width: itemWidth, height });
      }

      // Normalize all cells in this row to the row's uniform height so borders align cleanly
      for (let i = rowStartIdx; i < layoutItems.length; i += 1) {
        layoutItems[i].height = rowMaxHeight;
      }

      currentTop = roundSubpixel(currentTop + rowMaxHeight + gap);
      index = rowEnd;
    }

    const totalHeight = Math.max(0, roundSubpixel(currentTop - gap));
    return { layoutItems, totalHeight, columns, itemWidth };
  }

  if (ordering === 'column-order') {
    const columnHeights = Array.from({ length: columns }, () => 0);
    const layoutItems: VirtualMasonryLayoutItem<T>[] = [];

    if (safeLeadingSlots > 0) {
      // Balance empty leading slots in row 0 against the real row-0 cards so row 1 starts level across all columns
      const firstRowCount = Math.min(items.length, columns - safeLeadingSlots);
      let row0HeightSum = 0;
      for (let i = 0; i < firstRowCount; i += 1) {
        row0HeightSum += Math.max(1, roundSubpixel(getItemHeight(items[i], i, itemWidth)));
      }
      const leadingSlotHeight =
        firstRowCount > 0 ? roundSubpixel(row0HeightSum / firstRowCount) : 0;
      for (let c = 0; c < safeLeadingSlots; c += 1) {
        columnHeights[c] = roundSubpixel(leadingSlotHeight + gap);
      }
    }

    for (let index = 0; index < items.length; index += 1) {
      const item = items[index];
      const column = (index + safeLeadingSlots) % columns;
      const height = Math.max(1, roundSubpixel(getItemHeight(item, index, itemWidth)));
      const top = roundSubpixel(columnHeights[column]);
      const left = roundSubpixel(column * (itemWidth + gap));
      const key = getItemKey(item, index);
      layoutItems.push({ item, index, key, top, left, width: itemWidth, height });
      columnHeights[column] = roundSubpixel(columnHeights[column] + height + gap);
    }

    const totalHeight = Math.max(0, roundSubpixel(Math.max(...columnHeights) - gap));
    return { layoutItems, totalHeight, columns, itemWidth };
  }

  const columnHeights = Array.from({ length: columns }, () => 0);
  const layoutItems: VirtualMasonryLayoutItem<T>[] = [];

  for (let index = 0; index < items.length; index += 1) {
    const item = items[index];
    let column = 0;
    for (let i = 1; i < columnHeights.length; i += 1) {
      if (columnHeights[i] < columnHeights[column]) column = i;
    }

    const height = Math.max(1, roundSubpixel(getItemHeight(item, index, itemWidth)));
    const top = roundSubpixel(columnHeights[column]);
    const left = roundSubpixel(column * (itemWidth + gap));
    const key = getItemKey(item, index);
    layoutItems.push({ item, index, key, top, left, width: itemWidth, height });
    columnHeights[column] = roundSubpixel(columnHeights[column] + height + gap);
  }

  const totalHeight = Math.max(0, roundSubpixel(Math.max(...columnHeights) - gap));
  return { layoutItems, totalHeight, columns, itemWidth };
}

export function buildVisibleMasonryItems<T>(
  input: BuildVisibleItemsInput<T>,
): VirtualMasonryLayoutItem<T>[] {
  const { layoutItems, scrollTop, viewportHeight, overscan } = input;
  if (!layoutItems.length) return [];
  if (viewportHeight <= 0) return layoutItems;

  const minTop = Math.max(0, scrollTop - overscan);
  const maxBottom = scrollTop + viewportHeight + overscan;
  return layoutItems.filter(
    (item) => item.top + item.height >= minTop && item.top <= maxBottom,
  );
}

type UseVirtualMasonryLayoutInput<T> = {
  items: T[];
  containerWidth: number;
  scrollTop: number;
  viewportHeight: number;
  gap?: number;
  overscan?: number;
  ordering?: 'masonry' | 'column-order' | 'row-major' | 'balanced-masonry';
  leadingSlots?: number;
  anchorIndex?: number;
  bottomFlush?: boolean;
  getPlacementHeight?: (item: T, index: number) => number;
  getColumns: (containerWidth: number) => number;
  getItemKey: (item: T, index: number) => string;
  getItemHeight: (item: T, index: number, itemWidth: number) => number;
};

type UseVirtualMasonryLayoutOutput<T> = BuildVirtualMasonryLayoutOutput<T> & {
  visibleItems: VirtualMasonryLayoutItem<T>[];
};

export function useVirtualMasonryLayout<T>(
  input: UseVirtualMasonryLayoutInput<T>,
): UseVirtualMasonryLayoutOutput<T> {
  const {
    items,
    containerWidth,
    scrollTop,
    viewportHeight,
    gap = 8,
    overscan = 480,
    ordering = 'masonry',
    leadingSlots = 0,
    anchorIndex = 0,
    bottomFlush = false,
    getPlacementHeight,
    getColumns,
    getItemKey,
    getItemHeight,
  } = input;

  const layout = useMemo(
    () => buildVirtualMasonryLayout({
      items,
      containerWidth,
      gap,
      ordering,
      leadingSlots,
      anchorIndex,
      bottomFlush,
      getPlacementHeight,
      getColumns,
      getItemKey,
      getItemHeight,
    }),
    [
      anchorIndex,
      bottomFlush,
      containerWidth,
      gap,
      getColumns,
      getItemHeight,
      getItemKey,
      getPlacementHeight,
      items,
      leadingSlots,
      ordering,
    ],
  );

  const visibleItems = useMemo(
    () => buildVisibleMasonryItems({
      layoutItems: layout.layoutItems,
      scrollTop,
      viewportHeight,
      overscan,
    }),
    [layout.layoutItems, overscan, scrollTop, viewportHeight],
  );

  return {
    ...layout,
    visibleItems,
  };
}

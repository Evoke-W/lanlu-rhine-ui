import { describe, expect, it } from 'vitest';
import {
  buildVirtualMasonryLayout,
  buildVisibleMasonryItems,
} from '@/components/ui/hooks/useVirtualMasonryLayout';

describe('buildVirtualMasonryLayout', () => {
  it('places items into the shortest column first', () => {
    const items = ['a', 'b', 'c', 'd'];
    const layout = buildVirtualMasonryLayout({
      items,
      containerWidth: 300,
      gap: 10,
      getColumns: () => 2,
      getItemKey: (item) => item,
      getItemHeight: (item) => {
        if (item === 'a') return 120;
        if (item === 'b') return 60;
        if (item === 'c') return 80;
        return 90;
      },
    });

    expect(layout.columns).toBe(2);
    expect(layout.layoutItems.map((item) => ({
      key: item.key,
      left: item.left,
      top: item.top,
    }))).toEqual([
      { key: 'a', left: 0, top: 0 },
      { key: 'b', left: 155, top: 0 },
      { key: 'c', left: 155, top: 70 },
      { key: 'd', left: 0, top: 130 },
    ]);
  });

  it('places items strictly left-to-right, top-to-bottom in row-major mode even with mixed heights', () => {
    const items = ['p1', 'p2', 'p3', 'p4', 'p5'];
    const layout = buildVirtualMasonryLayout({
      items,
      containerWidth: 300,
      gap: 10,
      ordering: 'row-major',
      getColumns: () => 2,
      getItemKey: (item) => item,
      getItemHeight: (item) => {
        if (item === 'p1') return 140;
        if (item === 'p2') return 70;
        if (item === 'p3') return 80;
        if (item === 'p4') return 120;
        return 100;
      },
    });

    expect(layout.columns).toBe(2);
    expect(layout.layoutItems.map((item) => ({
      key: item.key,
      left: item.left,
      top: item.top,
      height: item.height,
    }))).toEqual([
      { key: 'p1', left: 0, top: 0, height: 140 },
      { key: 'p2', left: 155, top: 0, height: 140 },
      { key: 'p3', left: 0, top: 150, height: 120 },
      { key: 'p4', left: 155, top: 150, height: 120 },
      { key: 'p5', left: 0, top: 280, height: 100 },
    ]);
    expect(layout.totalHeight).toBe(380);
  });

  it('keeps deterministic column assignment in column-order mode without swapping columns on small height changes', () => {
    const items = ['a', 'b', 'c', 'd'];
    const layout1 = buildVirtualMasonryLayout({
      items,
      containerWidth: 300,
      gap: 10,
      ordering: 'column-order',
      getColumns: () => 2,
      getItemKey: (item) => item,
      getItemHeight: (item) => (item === 'a' ? 101 : 100),
    });
    const layout2 = buildVirtualMasonryLayout({
      items,
      containerWidth: 300,
      gap: 10,
      ordering: 'column-order',
      getColumns: () => 2,
      getItemKey: (item) => item,
      getItemHeight: (item) => (item === 'a' ? 99 : 100),
    });

    expect(layout1.layoutItems.map((i) => ({ key: i.key, left: i.left }))).toEqual(
      layout2.layoutItems.map((i) => ({ key: i.key, left: i.left }))
    );
    expect(layout1.layoutItems[2].left).toBe(0);
    expect(layout1.layoutItems[3].left).toBe(155);
  });

  it('supports leadingSlots phase offset in row-major mode so an arbitrary anchor lands at column 0', () => {
    const items = Array.from({ length: 25 }, (_, i) => `p${i}`);
    // 5 columns, anchor index = 17 -> leadingSlots = (5 - 17 % 5) % 5 = 3
    const layout = buildVirtualMasonryLayout({
      items,
      containerWidth: 540,
      gap: 10,
      ordering: 'row-major',
      leadingSlots: 3,
      getColumns: () => 5,
      getItemKey: (item) => item,
      getItemHeight: () => 100,
    });

    // Row 0 has 3 empty leading slots, so p0 sits at col 3 and p1 at col 4
    expect(layout.layoutItems[0].top).toBe(0);
    expect(layout.layoutItems[0].left).toBe(3 * 110);
    expect(layout.layoutItems[1].top).toBe(0);
    expect(layout.layoutItems[1].left).toBe(4 * 110);
    // Row 1 starts cleanly at col 0 with p2
    expect(layout.layoutItems[2].top).toBe(110);
    expect(layout.layoutItems[2].left).toBe(0);
    // Anchor item p17 lands strictly at col 0 (left === 0), with p18..p21 to its right on the same row
    expect(layout.layoutItems[17].left).toBe(0);
    expect(layout.layoutItems[18].top).toBe(layout.layoutItems[17].top);
    expect(layout.layoutItems[21].top).toBe(layout.layoutItems[17].top);
    expect(layout.layoutItems[21].left).toBe(4 * 110);
  });

  it('balances leadingSlots in column-order mode so columns stay level below row 0', () => {
    const items = Array.from({ length: 25 }, (_, i) => `c${i}`);
    const layout = buildVirtualMasonryLayout({
      items,
      containerWidth: 540,
      gap: 10,
      ordering: 'column-order',
      leadingSlots: 3,
      getColumns: () => 5,
      getItemKey: (item) => item,
      getItemHeight: () => 120,
    });

    // Row 0 real items at cols 3 & 4
    expect(layout.layoutItems[0].top).toBe(0);
    expect(layout.layoutItems[0].left).toBe(3 * 110);
    expect(layout.layoutItems[1].top).toBe(0);
    expect(layout.layoutItems[1].left).toBe(4 * 110);
    // Row 1 items c2..c6 all start at y = 130 (no 1-card vertical stagger in cols 3..4)
    for (let i = 2; i <= 6; i += 1) {
      expect(layout.layoutItems[i].top).toBe(130);
    }
    // Anchor c17 sits strictly at column 0
    expect(layout.layoutItems[17].left).toBe(0);
    expect(layout.layoutItems[21].top).toBe(layout.layoutItems[17].top);
    expect(layout.layoutItems[21].left).toBe(4 * 110);
  });

  it('balances 175 variable-height items in balanced-masonry and aligns all columns flush at bottom with 0px totalHeight delta', () => {
    const items = Array.from({ length: 175 }, (_, i) => ({
      id: `m${i}`,
      // Deliberately skewed heights per column mod 5 to reproduce the ~700px cliff in column-order
      aspect: i % 5 === 2 ? 0.52 : i % 5 === 4 ? 1.05 : 0.72,
    }));
    const getH = (item: { id: string; aspect: number }, _idx: number, w: number) =>
      Math.round(w / item.aspect + 88);

    const balanced = buildVirtualMasonryLayout({
      items,
      containerWidth: 1100,
      gap: 16,
      ordering: 'balanced-masonry',
      bottomFlush: false,
      getColumns: () => 5,
      getItemKey: (item) => item.id,
      getItemHeight: getH,
    });
    const flushed = buildVirtualMasonryLayout({
      items,
      containerWidth: 1100,
      gap: 16,
      ordering: 'balanced-masonry',
      bottomFlush: true,
      getColumns: () => 5,
      getItemKey: (item) => item.id,
      getItemHeight: getH,
    });

    const getColBottoms = (layout: typeof balanced) => {
      const bottoms = new Map<number, number>();
      for (const it of layout.layoutItems) {
        const b = Math.round((it.top + it.height) * 100) / 100;
        bottoms.set(it.left, Math.max(bottoms.get(it.left) ?? 0, b));
      }
      return Array.from(bottoms.values());
    };

    const columnOrder = buildVirtualMasonryLayout({
      items,
      containerWidth: 1100,
      gap: 16,
      ordering: 'column-order',
      getColumns: () => 5,
      getItemKey: (item) => item.id,
      getItemHeight: getH,
    });
    const columnOrderBottoms = getColBottoms(columnOrder);
    const columnOrderSpread = Math.max(...columnOrderBottoms) - Math.min(...columnOrderBottoms);

    const balancedBottoms = getColBottoms(balanced);
    const balancedSpread = Math.max(...balancedBottoms) - Math.min(...balancedBottoms);
    const maxItemHeight = Math.max(...balanced.layoutItems.map((it) => it.height));
    // Greedy shortest-column spread is strictly bounded by a single tallest card (vs multi-thousand px cliff in column-order)
    expect(balancedSpread).toBeLessThanOrEqual(maxItemHeight);
    expect(columnOrderSpread).toBeGreaterThan(balancedSpread * 5);

    // Zero totalHeight change on bottomFlush activation -> zero scroll jump
    expect(flushed.totalHeight).toBe(balanced.totalHeight);
    const flushedBottoms = getColBottoms(flushed);
    expect(flushedBottoms.length).toBe(5);
    for (const bottom of flushedBottoms) {
      expect(Math.abs(bottom - flushed.totalHeight)).toBeLessThan(0.05);
    }
  });

  it('preserves column assignments across width changes when width-invariant getPlacementHeight is supplied', () => {
    const items = Array.from({ length: 40 }, (_, i) => ({
      id: `w${i}`,
      canonicalH: 300 + ((i * 53) % 140),
    }));
    const buildAtWidth = (containerWidth: number) =>
      buildVirtualMasonryLayout({
        items,
        containerWidth,
        gap: 16,
        ordering: 'balanced-masonry',
        getPlacementHeight: (item) => item.canonicalH,
        getColumns: () => 5,
        getItemKey: (item) => item.id,
        getItemHeight: (item, _idx, w) => item.canonicalH * (w / 240),
      });

    const narrow = buildAtWidth(1040);
    const wide = buildAtWidth(1240);
    const narrowCols = narrow.layoutItems.map((it) => Math.round(it.left / (narrow.itemWidth + 16)));
    const wideCols = wide.layoutItems.map((it) => Math.round(it.left / (wide.itemWidth + 16)));
    expect(wideCols).toEqual(narrowCols);
  });

  it('locks anchorIndex at column 0 with 2 deterministic left-to-right rows across widen and narrow column changes', () => {
    const items = Array.from({ length: 60 }, (_, i) => ({
      id: `a${i}`,
      h: 220 + ((i * 37) % 110),
    }));

    for (const cols of [4, 5, 6, 4]) {
      const layout = buildVirtualMasonryLayout({
        items,
        containerWidth: cols * 220,
        gap: 16,
        ordering: 'balanced-masonry',
        anchorIndex: 17,
        getPlacementHeight: (item) => item.h,
        getColumns: () => cols,
        getItemKey: (item) => item.id,
        getItemHeight: (item) => item.h,
      });

      const anchor = layout.layoutItems[17];
      expect(anchor.left).toBe(0);
      // Entire first row from anchorIndex starts on the exact same horizontal baseline
      for (let offset = 0; offset < cols; offset += 1) {
        const rowItem = layout.layoutItems[17 + offset];
        expect(rowItem.top).toBe(anchor.top);
        const colIdx = Math.round(rowItem.left / (layout.itemWidth + 16));
        expect(colIdx).toBe(offset);
      }
      // Second deterministic row also follows strict left-to-right column order
      for (let offset = 0; offset < cols; offset += 1) {
        const row2Item = layout.layoutItems[17 + cols + offset];
        const colIdx = Math.round(row2Item.left / (layout.itemWidth + 16));
        expect(colIdx).toBe(offset);
      }
    }
  });
});

describe('buildVisibleMasonryItems', () => {
  it('respects viewport and overscan bounds', () => {
    const layout = buildVirtualMasonryLayout({
      items: ['a', 'b', 'c'],
      containerWidth: 320,
      gap: 8,
      getColumns: () => 1,
      getItemKey: (item) => item,
      getItemHeight: () => 100,
    });

    const visible = buildVisibleMasonryItems({
      layoutItems: layout.layoutItems,
      scrollTop: 110,
      viewportHeight: 80,
      overscan: 10,
    });

    expect(visible.map((item) => item.key)).toEqual(['a', 'b']);
  });

  it('includes nearby items when overscan expands the range', () => {
    const layout = buildVirtualMasonryLayout({
      items: ['a', 'b', 'c'],
      containerWidth: 320,
      gap: 8,
      getColumns: () => 1,
      getItemKey: (item) => item,
      getItemHeight: () => 100,
    });

    const visible = buildVisibleMasonryItems({
      layoutItems: layout.layoutItems,
      scrollTop: 110,
      viewportHeight: 80,
      overscan: 140,
    });

    expect(visible.map((item) => item.key)).toEqual(['a', 'b', 'c']);
  });
});

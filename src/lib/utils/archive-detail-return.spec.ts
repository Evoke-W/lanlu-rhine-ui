import { describe, expect, it } from 'vitest';
import { computeDetailPageReturnLayout } from './archive-detail-return';

describe('computeDetailPageReturnLayout', () => {
  it('Case 2 (in-place): keeps current scroll positions when target page is visible with <= 50% clipped', () => {
    const res = computeDetailPageReturnLayout({
      visibleRatio: 0.65,
      desiredRowTop: 1408,
      targetRowHeight: 124,
      previewScrollHeight: 3720,
      previewClientHeight: 620,
      currentPreviewScrollTop: 1408,
      previewBoxDocTop: 480,
      currentWindowScrollY: 320,
      viewportHeight: 900,
      headerHeight: 64,
      documentScrollHeight: 1900,
    });

    expect(res).toEqual({
      mode: 'in-place',
      previewScrollTop: 1408,
      windowScrollY: 320,
    });
  });

  it('Case 1A (list mode: Row 1 = Page 12 -> flip back to Page 9 -> return): scrolls list so Page 9 is Row 1 and page top is 0', () => {
    const res = computeDetailPageReturnLayout({
      visibleRatio: 0,
      desiredRowTop: 8 * 124, // Page 9 (index 8) = 992px
      targetRowHeight: 124,
      previewScrollHeight: 30 * 124, // 3720px
      previewClientHeight: 620,
      currentPreviewScrollTop: 11 * 124, // Page 12 (index 11) = 1364px
      previewBoxDocTop: 480,
      currentWindowScrollY: 420,
      viewportHeight: 900,
      headerHeight: 64,
      documentScrollHeight: 1900,
    });

    expect(res).toEqual({
      mode: 'top-row',
      previewScrollTop: 992,
      windowScrollY: 0,
    });
  });

  it('Case 1B (list mode tail page): scrolls list to bottom and centers the target row in browser canvas', () => {
    // 20 pages * 124px = 2480px; previewClientHeight = 620px -> maxPreviewScrollTop = 1860px
    // Page 20 (index 19): desiredRowTop = 19 * 124 = 2356px > 1860px (cannot reach Row 1!)
    // After scrolling list to bottom (1860px), row sits at offset 2356 - 1860 = 496px inside box.
    // rowDocCenterY = 480 + 496 + 62 = 1038px.
    // canvasCenterY = 64 + (720 - 64) / 2 = 392px.
    // windowScrollY = 1038 - 392 = 646px.
    const res = computeDetailPageReturnLayout({
      visibleRatio: 0,
      desiredRowTop: 19 * 124,
      targetRowHeight: 124,
      previewScrollHeight: 20 * 124,
      previewClientHeight: 620,
      currentPreviewScrollTop: 0,
      previewBoxDocTop: 480,
      currentWindowScrollY: 0,
      viewportHeight: 720,
      headerHeight: 64,
      documentScrollHeight: 2000,
    });

    expect(res).toEqual({
      mode: 'bottom-center',
      previewScrollTop: 1860,
      windowScrollY: 646,
    });
  });

  it('Case 1B (short list with maxPreviewScrollTop = 0): centers target row via whole-page scroll', () => {
    const res = computeDetailPageReturnLayout({
      visibleRatio: 0,
      desiredRowTop: 4 * 124, // 496px
      targetRowHeight: 124,
      previewScrollHeight: 8 * 124, // 992px
      previewClientHeight: 992, // fits without internal scrollbar
      currentPreviewScrollTop: 0,
      previewBoxDocTop: 480,
      currentWindowScrollY: 900,
      viewportHeight: 720,
      headerHeight: 64,
      documentScrollHeight: 2000,
    });

    // rowDocCenterY = 480 + 496 + 62 = 1038; canvasCenterY = 392; scrollY = 646
    expect(res).toEqual({
      mode: 'bottom-center',
      previewScrollTop: 0,
      windowScrollY: 646,
    });
  });
});

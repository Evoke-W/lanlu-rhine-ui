'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

export const DEFAULT_SCROLLABLE_CARD_COVER_ASPECT_RATIO = 3 / 4;

export function getScrollableCardWidth(viewportWidth: number): number {
  if (viewportWidth < 640) return 128;
  if (viewportWidth < 768) return 144;
  if (viewportWidth < 1024) return 160;
  if (viewportWidth < 1280) return 176;
  return 192;
}

/**
 * Only re-renders when the viewport crosses a Tailwind card-width breakpoint
 * (640 / 768 / 1024 / 1280), preventing per-pixel full-page re-renders during window dragging.
 */
export function useScrollableCardWidth(): number {
  const [cardWidth, setCardWidth] = useState(() =>
    typeof window !== 'undefined' ? getScrollableCardWidth(window.innerWidth || 1280) : 192
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const sync = () => {
      const next = getScrollableCardWidth(window.innerWidth || 1280);
      setCardWidth((prev) => (prev === next ? prev : next));
    };
    sync();
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, []);

  return cardWidth;
}

export function useScrollableCardCoverHeight(itemKeys: string[]) {
  const itemWidth = useScrollableCardWidth();

  const reportAspectRatio: (key: string, aspectRatio: number) => void = useCallback(() => {
    // Aspect ratios are intentionally locked to standard 3:4 so random recommendation rows
    // never fluctuate in height after refreshing compared to regular category rows.
  }, []);

  const sharedCoverHeight = useMemo(() => {
    if (itemKeys.length === 0) return undefined;
    return Math.round(itemWidth / DEFAULT_SCROLLABLE_CARD_COVER_ASPECT_RATIO);
  }, [itemKeys.length, itemWidth]);

  return {
    reportAspectRatio,
    sharedCoverHeight,
  };
}

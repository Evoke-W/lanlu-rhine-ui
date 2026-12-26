'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { cn } from '@/lib/utils/utils';

type DetailContentGridProps = {
  main: ReactNode;
  side: ReactNode;
  cacheKey?: string;
  className?: string;
  mainClassName?: string;
  sideClassName?: string;
};

const SIDE_HEIGHT_CACHE_MAX = 24;
const detailSideHeightCache = new Map<string, number>();

function readCachedSideHeight(cacheKey?: string): number | undefined {
  if (!cacheKey) return undefined;
  return detailSideHeightCache.get(cacheKey);
}

function writeCachedSideHeight(cacheKey: string | undefined, height: number): void {
  if (!cacheKey || height <= 0) return;
  if (detailSideHeightCache.has(cacheKey)) detailSideHeightCache.delete(cacheKey);
  detailSideHeightCache.set(cacheKey, height);
  while (detailSideHeightCache.size > SIDE_HEIGHT_CACHE_MAX) {
    const oldest = detailSideHeightCache.keys().next().value;
    if (oldest === undefined) break;
    detailSideHeightCache.delete(oldest);
  }
}

export function DetailContentGrid({
  main,
  side,
  cacheKey,
  className,
  mainClassName,
  sideClassName,
}: DetailContentGridProps) {
  const gridRef = useRef<HTMLDivElement | null>(null);
  const sideRef = useRef<HTMLElement | null>(null);
  const cachedSideHeight = readCachedSideHeight(cacheKey);

  // Measure side column height synchronously BEFORE parent ArchiveDetailContent's useLayoutEffect
  // restores window.scrollY & computes cover-flight rects (eliminates 1-frame height shift & scroll clamp!)
  useLayoutEffect(() => {
    const grid = gridRef.current;
    const aside = sideRef.current;
    if (!grid || !aside) return;

    const syncSideHeight = () => {
      const h = Math.round(aside.getBoundingClientRect().height);
      if (h > 0) {
        writeCachedSideHeight(cacheKey, h);
        grid.style.setProperty('--detail-side-height', `${h}px`);
      }
    };

    syncSideHeight();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(syncSideHeight);
    ro.observe(aside);
    return () => ro.disconnect();
  }, [cacheKey]);

  return (
    <div
      ref={gridRef}
      className={cn('detail-content-grid', className)}
      style={
        cachedSideHeight
          ? ({ '--detail-side-height': `${cachedSideHeight}px` } as React.CSSProperties)
          : undefined
      }
    >
      <div className={cn('grid grid-cols-1 gap-7 min-w-0', mainClassName)}>{main}</div>
      <aside
        ref={sideRef}
        className={cn(
          'grid gap-6 content-start',
          'lg:sticky lg:top-[calc(var(--app-header-height)+1rem)]',
          sideClassName
        )}
      >
        {side}
      </aside>
    </div>
  );
}

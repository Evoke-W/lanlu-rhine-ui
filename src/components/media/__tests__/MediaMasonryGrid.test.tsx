import { useLayoutEffect, useRef } from 'react';
import { act, fireEvent, render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MediaMasonryGrid } from '../MediaMasonryGrid';
import { clearHomeSnapshot, saveHomeSnapshot } from '@/lib/utils/home-state-cache';
import type { Archive } from '@/types/archive';

vi.mock('@/components/archive/ArchiveCard', () => ({
  ArchiveCard: ({ archive }: { archive: Archive }) => (
    <div data-testid={`card-${archive.arcid}`}>{archive.title}</div>
  ),
}));

vi.mock('@/components/tankoubon/TankoubonCard', () => ({
  TankoubonCard: ({ tankoubon }: { tankoubon: { tankoubon_id: string; title: string } }) => (
    <div data-testid={`tank-${tankoubon.tankoubon_id}`}>{tankoubon.title}</div>
  ),
}));

vi.mock('@/contexts/RhineAppearanceContext', () => ({
  useRhineAppearance: () => ({
    coverCrop: false,
  }),
}));

function makeArchives(count: number): Archive[] {
  return Array.from({ length: count }, (_, idx) => ({
    arcid: `arc-${idx}`,
    title: `Comic ${idx}`,
    tags: '',
    description: '',
    pagecount: 20,
    progress: 0,
    size: 1024,
    isnew: false,
    isfavorite: false,
  })) as unknown as Archive[];
}

describe('MediaMasonryGrid scroll container binding', () => {
  const originalResizeObserver = globalThis.ResizeObserver;
  const originalInnerWidth = window.innerWidth;
  const originalInnerHeight = window.innerHeight;

  beforeEach(() => {
    clearHomeSnapshot();
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1200 });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 800 });

    class NoopResizeObserver {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    globalThis.ResizeObserver = NoopResizeObserver as unknown as typeof ResizeObserver;
  });

  afterEach(() => {
    clearHomeSnapshot();
    globalThis.ResizeObserver = originalResizeObserver;
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: originalInnerWidth });
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: originalInnerHeight });
  });

  it('binds scroll listener to parent scrollContainerRef on same-commit snapshot restore and renders upper cards on scroll up', () => {
    const items = makeArchives(120);
    saveHomeSnapshot({
      urlSearch: '',
      urlPath: '/',
      homeViewMode: 'masonry',
      searchQuery: '',
      sortBy: 'created_at',
      sortOrder: 'desc',
      newonly: false,
      untaggedonly: true,
      favoriteonly: false,
      dateFrom: '',
      dateTo: '',
      groupByTanks: true,
      categoryId: '1',
      archives: items,
      totalPages: 5,
      totalRecords: 120,
      currentPage: 4,
      lastFetchedKey: 'k',
      categories: [],
      categoryRows: {},
      lastCategoryRowsKey: '',
      scrollTop: 5000,
    });

    let scrollRootEl: HTMLElement | null = null;
    let currentScrollTop = 0;

    function Host() {
      const mainRef = useRef<HTMLElement | null>(null);

      // Mirrors HomePageClient restoring scrollTop in parent useLayoutEffect
      useLayoutEffect(() => {
        if (mainRef.current) {
          currentScrollTop = 5000;
          mainRef.current.scrollTop = 5000;
        }
      }, []);

      return (
        <main
          ref={(node) => {
            mainRef.current = node;
            scrollRootEl = node;
            if (node) {
              Object.defineProperty(node, 'clientHeight', { configurable: true, get: () => 800 });
              Object.defineProperty(node, 'clientWidth', { configurable: true, get: () => 1000 });
              Object.defineProperty(node, 'scrollTop', {
                configurable: true,
                get: () => currentScrollTop,
                set: (v: number) => {
                  currentScrollTop = v;
                },
              });
              node.getBoundingClientRect = () =>
                ({ top: 0, left: 0, width: 1000, height: 800, right: 1000, bottom: 800, x: 0, y: 0, toJSON: () => {} }) as DOMRect;
            }
          }}
          style={{ overflowY: 'auto' }}
        >
          <div style={{ height: 180 }} />
          <MediaMasonryGrid items={items} scrollContainerRef={mainRef} />
        </main>
      );
    }

    const { container } = render(<Host />);
    const gridOuter = container.querySelector('main > div + div') as HTMLElement;
    expect(gridOuter).toBeTruthy();

    Object.defineProperty(gridOuter, 'clientWidth', { configurable: true, get: () => 1000 });
    gridOuter.getBoundingClientRect = () =>
      ({
        top: 180 - currentScrollTop,
        left: 0,
        width: 1000,
        height: 10000,
        right: 1000,
        bottom: 10180 - currentScrollTop,
        x: 0,
        y: 180 - currentScrollTop,
        toJSON: () => {},
      }) as DOMRect;

    // Trigger resize once so jsdom picks up the mocked container dimensions (no ResizeObserver churn afterwards)
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });

    // At scrollTop = 5000, top items (arc-0) are virtualized out while lower items around y~5000 are mounted
    expect(container.querySelector('[data-testid="card-arc-0"]')).toBeNull();
    const cardsAt5000 = container.querySelectorAll('[data-rhine-item-key]').length;
    expect(cardsAt5000).toBeGreaterThan(0);

    // Simulate scrolling UP far above after idling (no ResizeObserver events, ONLY scroll event on <main>!)
    act(() => {
      currentScrollTop = 0;
      fireEvent.scroll(scrollRootEl!);
    });

    // Upper comics MUST mount immediately when <main> scrolls up
    expect(container.querySelector('[data-testid="card-arc-0"]')).not.toBeNull();
    expect(container.querySelector('[data-testid="card-arc-4"]')).not.toBeNull();

    // And scrolling back DOWN must also update virtualization cleanly
    act(() => {
      currentScrollTop = 4500;
      fireEvent.scroll(scrollRootEl!);
    });
    expect(container.querySelector('[data-testid="card-arc-0"]')).toBeNull();
    expect(container.querySelectorAll('[data-rhine-item-key]').length).toBeGreaterThan(0);
  });

  it('ignores transient zero-size hidden frames and resyncs when tab visibility returns', () => {
    const items = makeArchives(80);
    let scrollRootEl: HTMLElement | null = null;
    let currentScrollTop = 3000;
    let hidden = false;

    function Host() {
      const mainRef = useRef<HTMLElement | null>(null);
      return (
        <main
          ref={(node) => {
            mainRef.current = node;
            scrollRootEl = node;
            if (node) {
              Object.defineProperty(node, 'clientHeight', {
                configurable: true,
                get: () => (hidden ? 0 : 800),
              });
              Object.defineProperty(node, 'scrollTop', {
                configurable: true,
                get: () => currentScrollTop,
                set: (v: number) => {
                  currentScrollTop = v;
                },
              });
              node.getBoundingClientRect = () =>
                ({
                  top: 0,
                  left: 0,
                  width: hidden ? 0 : 1000,
                  height: hidden ? 0 : 800,
                  right: hidden ? 0 : 1000,
                  bottom: hidden ? 0 : 800,
                  x: 0,
                  y: 0,
                  toJSON: () => {},
                }) as DOMRect;
            }
          }}
          style={{ overflowY: 'auto' }}
        >
          <div style={{ height: 180 }} />
          <MediaMasonryGrid items={items} scrollContainerRef={mainRef} />
        </main>
      );
    }

    const { container } = render(<Host />);
    const gridOuter = container.querySelector('main > div + div') as HTMLElement;
    Object.defineProperty(gridOuter, 'clientWidth', {
      configurable: true,
      get: () => (hidden ? 0 : 1000),
    });
    gridOuter.getBoundingClientRect = () =>
      ({
        top: hidden ? 0 : 180 - currentScrollTop,
        left: 0,
        width: hidden ? 0 : 1000,
        height: hidden ? 0 : 8000,
        right: hidden ? 0 : 1000,
        bottom: hidden ? 0 : 8180 - currentScrollTop,
        x: 0,
        y: hidden ? 0 : 180 - currentScrollTop,
        toJSON: () => {},
      }) as DOMRect;

    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(container.querySelector('[data-testid="card-arc-0"]')).toBeNull();

    // Simulate hidden / zero-size transient frame
    act(() => {
      hidden = true;
      window.dispatchEvent(new Event('resize'));
    });

    // Restore visibility at scrollTop = 0 without firing a scroll event
    act(() => {
      hidden = false;
      currentScrollTop = 0;
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(container.querySelector('[data-testid="card-arc-0"]')).not.toBeNull();
    expect(scrollRootEl).toBeTruthy();
  });
});

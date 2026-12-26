'use client';

import { useEffect, useRef, useState } from 'react';

type PreviewStatus = 'idle' | 'loading' | 'ready' | 'error';

type UseArchivePreviewFeedOptions<TItem> = {
  archiveId?: string;
  eager?: boolean;
  enabled?: boolean;
  loaderKey: string;
  loadItems: (archiveId: string) => Promise<TItem[]>;
  rootMargin?: string;
};

const MAX_CONCURRENT_PREVIEW_REQUESTS = 4;
const PREVIEW_CACHE_LIMIT = 120;
const previewCache = new Map<string, unknown[]>();
function setBoundedPreviewCache(key: string, items: unknown[]) {
  if (previewCache.has(key)) previewCache.delete(key);
  previewCache.set(key, items);
  while (previewCache.size > PREVIEW_CACHE_LIMIT) {
    const oldest = previewCache.keys().next().value;
    if (oldest === undefined) break;
    previewCache.delete(oldest);
  }
}
const previewInflight = new Map<string, Promise<unknown[]>>();
const previewQueue: Array<() => void> = [];
let activePreviewRequests = 0;

function buildPreviewCacheKey(loaderKey: string, archiveId: string): string {
  return `${loaderKey}:${archiveId}`;
}

function dequeuePreviewRequest(): void {
  while (activePreviewRequests < MAX_CONCURRENT_PREVIEW_REQUESTS && previewQueue.length > 0) {
    const nextTask = previewQueue.shift();
    nextTask?.();
  }
}

function enqueuePreviewRequest<TItem>(cacheKey: string, loadItems: () => Promise<TItem[]>): Promise<TItem[]> {
  const cachedPromise = previewInflight.get(cacheKey) as Promise<TItem[]> | undefined;
  if (cachedPromise) return cachedPromise;

  const request = new Promise<TItem[]>((resolve, reject) => {
    const run = () => {
      activePreviewRequests += 1;
      loadItems()
        .then((items) => {
          setBoundedPreviewCache(cacheKey, items);
          resolve(items);
        })
        .catch(reject)
        .finally(() => {
          activePreviewRequests = Math.max(0, activePreviewRequests - 1);
          previewInflight.delete(cacheKey);
          dequeuePreviewRequest();
        });
    };

    if (activePreviewRequests < MAX_CONCURRENT_PREVIEW_REQUESTS) {
      run();
      return;
    }

    previewQueue.push(run);
  });

  previewInflight.set(cacheKey, request as Promise<unknown[]>);
  return request;
}

export function useArchivePreviewFeed<TItem, TElement extends HTMLElement = HTMLDivElement>({
  archiveId,
  eager = false,
  enabled = true,
  loaderKey,
  loadItems,
  rootMargin = '320px 0px',
}: UseArchivePreviewFeedOptions<TItem>) {
  const targetRef = useRef<TElement | null>(null);
  const initialCacheKey = enabled && archiveId ? buildPreviewCacheKey(loaderKey, archiveId) : null;
  const initialCachedItems = initialCacheKey
    ? (previewCache.get(initialCacheKey) as TItem[] | undefined)
    : undefined;

  const [shouldLoad, setShouldLoad] = useState(() => Boolean(eager || initialCachedItems));
  const [items, setItems] = useState<TItem[]>(() => initialCachedItems ?? []);
  const [status, setStatus] = useState<PreviewStatus>(() =>
    initialCachedItems ? 'ready' : enabled && archiveId && eager ? 'loading' : 'idle'
  );
  const lastCacheKeyRef = useRef<string | null>(initialCacheKey);

  useEffect(() => {
    if (!enabled || !archiveId) {
      lastCacheKeyRef.current = null;
      setItems([]);
      setStatus('idle');
      setShouldLoad(Boolean(eager));
      return;
    }

    const cacheKey = buildPreviewCacheKey(loaderKey, archiveId);
    const cachedItems = previewCache.get(cacheKey) as TItem[] | undefined;
    if (lastCacheKeyRef.current === cacheKey && cachedItems) {
      // Already synchronously hydrated from cache on mount; avoid redundant state churn
      return;
    }
    lastCacheKeyRef.current = cacheKey;
    setItems(cachedItems ?? []);
    setStatus(cachedItems ? 'ready' : eager ? 'loading' : 'idle');
    setShouldLoad(Boolean(eager || cachedItems));
  }, [archiveId, eager, enabled, loaderKey]);

  useEffect(() => {
    if (!enabled || !archiveId || shouldLoad) return;
    const target = targetRef.current;
    if (!target) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setShouldLoad(true);
      },
      {
        rootMargin,
        threshold: 0.01,
      }
    );

    observer.observe(target);
    return () => observer.disconnect();
  }, [archiveId, enabled, rootMargin, shouldLoad]);

  useEffect(() => {
    if (!enabled || !archiveId || !shouldLoad) return;

    const cacheKey = buildPreviewCacheKey(loaderKey, archiveId);
    const cachedItems = previewCache.get(cacheKey) as TItem[] | undefined;
    if (cachedItems) {
      setItems(cachedItems);
      setStatus('ready');
      return;
    }

    let cancelled = false;
    let deferTimer: number | null = null;

    const startFetch = () => {
      if (cancelled) return;
      setStatus('loading');
      void enqueuePreviewRequest(cacheKey, () => loadItems(archiveId))
        .then((nextItems) => {
          if (cancelled) return;
          setItems(nextItems);
          setStatus('ready');
        })
        .catch(() => {
          if (cancelled) return;
          setItems([]);
          setStatus('error');
        });
    };

    // Yield preview fetches while Home display-mode horizontal row slide is running so
    // List -> Feed and Feed -> Channel enter slides animate at a locked 60fps with zero jank!
    const isRowSliding =
      typeof document !== 'undefined' && Boolean(document.querySelector('[data-rhine-row-sliding="true"]'));
    if (isRowSliding) {
      deferTimer = window.setTimeout(startFetch, 260);
    } else {
      startFetch();
    }

    return () => {
      cancelled = true;
      if (deferTimer !== null) {
        window.clearTimeout(deferTimer);
      }
    };
  }, [archiveId, enabled, loadItems, loaderKey, shouldLoad]);

  return {
    items,
    loading: status === 'loading',
    ready: status === 'ready',
    shouldLoad,
    targetRef,
  };
}

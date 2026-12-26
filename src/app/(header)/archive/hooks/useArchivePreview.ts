'use client';

import { useEffect, useState } from 'react';
import { ArchiveService, type PageInfo } from '@/lib/services/archive-service';
import { logger } from '@/lib/utils/logger';

type UseArchivePreviewParams = {
  id: string | null;
  showPreview: boolean;
  t: (key: string) => string;
  refreshToken?: number;
};

const PAGES_CACHE_MAX = 24;
const PAGES_CACHE_TTL_MS = 10 * 60 * 1000;
const archivePagesCache = new Map<string, { pages: PageInfo[]; savedAt: number }>();

function readCachedPages(id: string | null): PageInfo[] | null {
  if (!id) return null;
  const entry = archivePagesCache.get(id);
  if (!entry) return null;
  if (Date.now() - entry.savedAt > PAGES_CACHE_TTL_MS) {
    archivePagesCache.delete(id);
    return null;
  }
  return entry.pages;
}

function writeCachedPages(id: string, pages: PageInfo[]): void {
  if (archivePagesCache.has(id)) archivePagesCache.delete(id);
  archivePagesCache.set(id, { pages, savedAt: Date.now() });
  while (archivePagesCache.size > PAGES_CACHE_MAX) {
    const oldest = archivePagesCache.keys().next().value;
    if (oldest === undefined) break;
    archivePagesCache.delete(oldest);
  }
}

function arePageListsEquivalent(a: PageInfo[], b: PageInfo[]): boolean {
  if (a.length !== b.length) return false;
  if (a.length === 0) return true;
  const checkIndices = [0, Math.floor(a.length / 2), a.length - 1];
  for (const idx of checkIndices) {
    const pa = a[idx];
    const pb = b[idx];
    if (!pa || !pb) return false;
    if (
      ArchiveService.getPagePrimaryKey(pa) !== ArchiveService.getPagePrimaryKey(pb) ||
      pa.type !== pb.type ||
      ArchiveService.getResolvedPageUrl(pa) !== ArchiveService.getResolvedPageUrl(pb)
    ) {
      return false;
    }
  }
  return true;
}

export function useArchivePreview({ id, showPreview, t, refreshToken = 0 }: UseArchivePreviewParams) {
  const cachedForCurrent = showPreview && refreshToken === 0 ? readCachedPages(id) : null;
  const [previewLoading, setPreviewLoading] = useState<boolean>(() => Boolean(id && showPreview && !cachedForCurrent));
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [pagesState, setPagesState] = useState<{ id: string | null; pages: PageInfo[] }>(() => ({
    id,
    pages: cachedForCurrent ?? [],
  }));

  useEffect(() => {
    let cancelled = false;

    async function fetchPages() {
      if (!id || !showPreview) return;

      const cached = refreshToken === 0 ? readCachedPages(id) : null;
      if (cached) {
        // Already cached: keep exact array reference so returning from Reader or Related Recommendations
        // NEVER refreshes or re-mounts thumbnails or shifts page height!
        setPagesState((prev) => (prev.id === id && prev.pages === cached ? prev : { id, pages: cached }));
        setPreviewLoading(false);
        setPreviewError(null);
        return;
      }

      setPreviewLoading(true);
      setPreviewError(null);

      try {
        const data = await ArchiveService.getFiles(id);
        if (cancelled) return;
        const existing = readCachedPages(id);
        if (existing && arePageListsEquivalent(existing, data.pages)) {
          writeCachedPages(id, existing);
          setPagesState({ id, pages: existing });
        } else {
          writeCachedPages(id, data.pages);
          setPagesState({ id, pages: data.pages });
        }
      } catch (err) {
        logger.apiError('fetch archive pages', err);
        if (!cancelled) setPreviewError(t('archive.loadPreviewError'));
      } finally {
        if (!cancelled) setPreviewLoading(false);
      }
    }

    fetchPages();
    return () => {
      cancelled = true;
    };
  }, [id, showPreview, t, refreshToken]);

  useEffect(() => {
    if (!showPreview) {
      setPagesState({ id: null, pages: [] });
      setPreviewError(null);
    }
  }, [showPreview]);

  // Synchronously resolve cached pages on in-place `/archive?id=B -> /archive?id=A` transitions
  const resolvedPages =
    pagesState.id === id ? pagesState.pages : cachedForCurrent ?? [];
  const resolvedLoading =
    pagesState.id === id ? previewLoading : Boolean(id && showPreview && !cachedForCurrent);

  return {
    previewLoading: resolvedLoading,
    previewError,
    archivePages: resolvedPages,
    displayPages: resolvedPages,
  };
}


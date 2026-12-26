'use client';

import { useCallback, useEffect, useState } from 'react';
import { ArchiveService } from '@/lib/services/archive-service';
import { logger } from '@/lib/utils/logger';
import { extractApiError } from '@/lib/utils/api-utils';
import type { ArchiveMetadata } from '@/types/archive';

type UseArchiveMetadataParams = {
  id: string | null;
  language: string;
  t: (key: string) => string;
};

const METADATA_CACHE_MAX = 24;
const METADATA_CACHE_TTL_MS = 10 * 60 * 1000;
const archiveMetadataCache = new Map<string, { data: ArchiveMetadata; savedAt: number }>();

function readCachedMetadata(id: string | null, language: string): ArchiveMetadata | null {
  if (!id) return null;
  const key = `${id}::${language}`;
  const entry = archiveMetadataCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.savedAt > METADATA_CACHE_TTL_MS) {
    archiveMetadataCache.delete(key);
    return null;
  }
  return entry.data;
}

function writeCachedMetadata(id: string, language: string, data: ArchiveMetadata): void {
  const key = `${id}::${language}`;
  if (archiveMetadataCache.has(key)) archiveMetadataCache.delete(key);
  archiveMetadataCache.set(key, { data, savedAt: Date.now() });
  while (archiveMetadataCache.size > METADATA_CACHE_MAX) {
    const oldest = archiveMetadataCache.keys().next().value;
    if (oldest === undefined) break;
    archiveMetadataCache.delete(oldest);
  }
}

export function useArchiveMetadata({ id, language, t }: UseArchiveMetadataParams) {
  const cachedForCurrent = readCachedMetadata(id, language);
  const [metadata, setMetadata] = useState<ArchiveMetadata | null>(() => cachedForCurrent);
  const [loading, setLoading] = useState<boolean>(() => Boolean(id) && !cachedForCurrent);
  const [error, setError] = useState<string | null>(null);
  const [isFavorite, setIsFavorite] = useState<boolean>(() => Boolean(cachedForCurrent?.isfavorite));

  const fetchMetadata = useCallback(async (): Promise<ArchiveMetadata | null> => {
    if (!id) return null;

    try {
      const data = await ArchiveService.getMetadata(id, language);
      writeCachedMetadata(id, language, data);
      setMetadata(data);
      setIsFavorite(Boolean(data.isfavorite));
      return data;
    } catch (err) {
      logger.apiError('fetch metadata', err);
      setError(extractApiError(err, t('archive.fetchError')));
      setMetadata(null);
      return null;
    }
  }, [id, language, t]);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      if (!id) {
        setError(t('archive.missingId'));
        setLoading(false);
        return;
      }

      const cached = readCachedMetadata(id, language);
      setError(null);
      if (cached) {
        // Hydrate immediately from cache on return from Reader / nested Detail (zero blank/lag frame!),
        // then revalidate quietly in the background.
        setMetadata(cached);
        setIsFavorite(Boolean(cached.isfavorite));
        setLoading(false);
      } else {
        setLoading(true);
      }
      try {
        await fetchMetadata();
      } catch (err) {
        logger.apiError('fetch archive metadata', err);
        if (!cancelled && !cached) setError(t('archive.fetchError'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [id, language, t, fetchMetadata]);

  // Synchronously resolve cached metadata on in-place `/archive?id=B -> /archive?id=A` transitions
  // so Frame 0 already renders Archive A with zero loading spinner or stale B flash!
  const effectiveMetadata =
    metadata && (!id || metadata.arcid === id) ? metadata : cachedForCurrent ?? metadata;
  const effectiveLoading = effectiveMetadata && (!id || effectiveMetadata.arcid === id) ? false : loading;
  const effectiveIsFavorite =
    metadata && (!id || metadata.arcid === id)
      ? isFavorite
      : Boolean(cachedForCurrent?.isfavorite ?? isFavorite);

  return {
    metadata: effectiveMetadata,
    setMetadata,
    loading: effectiveLoading,
    error,
    isFavorite: effectiveIsFavorite,
    setIsFavorite,
    refetch: fetchMetadata,
  };
}

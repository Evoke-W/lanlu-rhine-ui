'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Tankoubon } from '@/types/tankoubon';
import type { Archive } from '@/types/archive';
import { TankoubonService } from '@/lib/services/tankoubon-service';
import { ArchiveService } from '@/lib/services/archive-service';
import { logger } from '@/lib/utils/logger';
import { useLanguage } from '@/contexts/LanguageContext';

type Params = {
  archiveId: string | null;
  maxPreviewArchivesPerTankoubon?: number;
};

type CachedTankoubonEntry = {
  tankoubons: Tankoubon[];
  previewArchivesByTankoubonId: Record<string, Archive[]>;
  savedAt: number;
};

const TANKOUBON_CACHE_MAX = 24;
const TANKOUBON_CACHE_TTL_MS = 10 * 60 * 1000;
const archiveTankoubonsCache = new Map<string, CachedTankoubonEntry>();
const EMPTY_TANKOUBONS: Tankoubon[] = [];
const EMPTY_TANKOUBON_PREVIEW: Record<string, Archive[]> = {};

function readCachedTankoubons(archiveId: string | null, language: string): CachedTankoubonEntry | null {
  if (!archiveId) return null;
  const key = `${archiveId}|${language}`;
  const entry = archiveTankoubonsCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.savedAt > TANKOUBON_CACHE_TTL_MS) {
    archiveTankoubonsCache.delete(key);
    return null;
  }
  return entry;
}

function writeCachedTankoubons(
  archiveId: string,
  language: string,
  tankoubons: Tankoubon[],
  previewArchivesByTankoubonId: Record<string, Archive[]>
): void {
  const key = `${archiveId}|${language}`;
  if (archiveTankoubonsCache.has(key)) archiveTankoubonsCache.delete(key);
  archiveTankoubonsCache.set(key, {
    tankoubons,
    previewArchivesByTankoubonId,
    savedAt: Date.now(),
  });
  while (archiveTankoubonsCache.size > TANKOUBON_CACHE_MAX) {
    const oldest = archiveTankoubonsCache.keys().next().value;
    if (oldest === undefined) break;
    archiveTankoubonsCache.delete(oldest);
  }
}

export function useArchiveTankoubons({ archiveId, maxPreviewArchivesPerTankoubon = 6 }: Params) {
  const { language } = useLanguage();
  const cachedForCurrent = readCachedTankoubons(archiveId, language);
  const [state, setState] = useState<{
    key: string;
    tankoubons: Tankoubon[];
    previewArchivesByTankoubonId: Record<string, Archive[]>;
  }>(() => ({
    key: archiveId ? `${archiveId}|${language}` : '',
    tankoubons: cachedForCurrent?.tankoubons ?? [],
    previewArchivesByTankoubonId: cachedForCurrent?.previewArchivesByTankoubonId ?? {},
  }));
  const [loading, setLoading] = useState(() => Boolean(archiveId && !cachedForCurrent));
  const [error, setError] = useState<string | null>(null);
  const seqRef = useRef(0);
  const searchCacheRef = useRef<Map<string, Archive[]>>(new Map());

  const getPreviewArchives = useCallback(
    async (tank: Tankoubon, windowSize: number): Promise<{ tankoubonId: string; archives: Archive[] }> => {
      const arcids = (tank.children || []).filter((id) => id);
      const idx = archiveId ? arcids.indexOf(archiveId) : -1;
      const start = idx >= 0 ? Math.max(0, idx - Math.floor(windowSize / 2)) : 0;
      const page = Math.floor(start / windowSize) + 1;
      const cacheKey = `${language}|${tank.tankoubon_id}|${page}|${windowSize}`;

      const cached = searchCacheRef.current.get(cacheKey);
      if (cached) {
        return { tankoubonId: tank.tankoubon_id, archives: cached };
      }

      const resp = await ArchiveService.search({
        tankoubon_id: tank.tankoubon_id,
        sortby: 'tank_order',
        order: 'asc',
        page,
        pageSize: windowSize,
        groupby_tanks: false,
        lang: language,
      });

      const archives = resp.data.filter((item): item is Archive => Boolean(item) && typeof item === 'object' && 'arcid' in item);
      searchCacheRef.current.set(cacheKey, archives);
      return { tankoubonId: tank.tankoubon_id, archives };
    },
    [archiveId, language]
  );

  const runWithConcurrency = useCallback(
    async <T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>): Promise<Array<PromiseSettledResult<R>>> => {
      const safeLimit = Math.max(1, limit);
      const results: Array<PromiseSettledResult<R>> = new Array(items.length);
      let nextIndex = 0;
      const workerRun = async () => {
        while (true) {
          const currentIndex = nextIndex;
          nextIndex += 1;
          if (currentIndex >= items.length) break;
          try {
            const value = await worker(items[currentIndex]);
            results[currentIndex] = { status: 'fulfilled', value };
          } catch (reason) {
            results[currentIndex] = { status: 'rejected', reason };
          }
        }
      };

      await Promise.all(Array.from({ length: Math.min(safeLimit, items.length) }, () => workerRun()));
      return results;
    },
    []
  );

  const refetch = useCallback(async () => {
    const seq = ++seqRef.current;
    const currentKey = archiveId ? `${archiveId}|${language}` : '';
    if (!archiveId) {
      setState({ key: '', tankoubons: [], previewArchivesByTankoubonId: {} });
      setLoading(false);
      setError(null);
      return;
    }

    const cached = readCachedTankoubons(archiveId, language);
    if (cached) {
      setState({
        key: currentKey,
        tankoubons: cached.tankoubons,
        previewArchivesByTankoubonId: cached.previewArchivesByTankoubonId,
      });
      setLoading(false);
      setError(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const tanks = await TankoubonService.getTankoubonsForArchive(archiveId);
      if (seq !== seqRef.current) return;

      if (tanks.length === 0) {
        writeCachedTankoubons(archiveId, language, tanks, {});
        setState({ key: currentKey, tankoubons: tanks, previewArchivesByTankoubonId: {} });
        return;
      }

      const windowSize = Math.max(1, maxPreviewArchivesPerTankoubon);
      const results = await runWithConcurrency(
        tanks,
        4,
        async (tank) => getPreviewArchives(tank, windowSize)
      );

      if (seq !== seqRef.current) return;
      const preview: Record<string, Archive[]> = {};
      for (const r of results) {
        if (r.status !== 'fulfilled') continue;
        const { tankoubonId, archives } = r.value;
        const idx = archives.findIndex((a) => a.arcid === archiveId);
        const ordered = idx > 0 ? [archives[idx], ...archives.slice(0, idx), ...archives.slice(idx + 1)] : archives;
        preview[tankoubonId] = ordered.slice(0, maxPreviewArchivesPerTankoubon);
      }
      writeCachedTankoubons(archiveId, language, tanks, preview);
      setState({ key: currentKey, tankoubons: tanks, previewArchivesByTankoubonId: preview });
    } catch (e) {
      logger.apiError('fetch archive tankoubons', e);
      if (seq === seqRef.current) setError('failed');
    } finally {
      if (seq === seqRef.current) setLoading(false);
    }
  }, [archiveId, getPreviewArchives, language, maxPreviewArchivesPerTankoubon, runWithConcurrency]);

  useEffect(() => {
    refetch();
  }, [refetch]);

  const currentKey = archiveId ? `${archiveId}|${language}` : '';
  const resolvedTankoubons =
    state.key === currentKey ? state.tankoubons : cachedForCurrent?.tankoubons ?? EMPTY_TANKOUBONS;
  const tankoubonPreviewArchives = useMemo(
    () =>
      state.key === currentKey
        ? state.previewArchivesByTankoubonId
        : cachedForCurrent?.previewArchivesByTankoubonId ?? EMPTY_TANKOUBON_PREVIEW,
    [cachedForCurrent?.previewArchivesByTankoubonId, currentKey, state.key, state.previewArchivesByTankoubonId]
  );
  const resolvedLoading =
    state.key === currentKey ? loading : Boolean(archiveId && !cachedForCurrent);

  return {
    tankoubons: resolvedTankoubons,
    tankoubonPreviewArchives,
    loading: resolvedLoading,
    error,
    refetch,
  };
}

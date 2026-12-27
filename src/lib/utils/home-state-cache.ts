'use client';

import type { Category } from '@/lib/services/category-service';
import type { HomeViewMode } from '@/lib/utils/constants';
import type { Archive } from '@/types/archive';
import type { Tankoubon } from '@/types/tankoubon';

export interface HomeStateSnapshot {
  urlSearch: string;
  urlPath: string;
  homeViewMode: HomeViewMode;
  searchQuery: string;
  sortBy: string;
  sortOrder: string;
  newonly: boolean;
  untaggedonly: boolean;
  favoriteonly: boolean;
  dateFrom: string;
  dateTo: string;
  groupByTanks: boolean;
  categoryId: string;
  archives: Array<Archive | Tankoubon>;
  totalPages: number;
  totalRecords: number;
  currentPage: number;
  lastFetchedKey: string;
  categories: Category[];
  categoryRows: Record<string, (Archive | Tankoubon)[]>;
  lastCategoryRowsKey: string;
  scrollTop: number;
  savedAt: number;
}

export interface HomeMasonryPhaseState {
  scopeKey: string;
  anchorIndex: number;
  bottomFlush: boolean;
  columns: number;
  savedAt: number;
}

const SNAPSHOT_TTL_MS = 10 * 60 * 1000;

let cachedSnapshot: HomeStateSnapshot | null = null;
let cachedHomeMasonryPhase: HomeMasonryPhaseState | null = null;

function normalizeSearch(search: string): string {
  const params = new URLSearchParams(search || '');
  const entries = Array.from(params.entries()).sort(([a], [b]) => a.localeCompare(b));
  return new URLSearchParams(entries).toString();
}

export function saveHomeSnapshot(snapshot: Omit<HomeStateSnapshot, 'savedAt'>): void {
  cachedSnapshot = {
    ...snapshot,
    urlSearch: normalizeSearch(snapshot.urlSearch),
    scrollTop: Math.max(0, snapshot.scrollTop),
    savedAt: Date.now(),
  };
}

export function updateHomeScrollTop(scrollTop: number): void {
  if (!cachedSnapshot) return;
  const clamped = Math.max(0, scrollTop);
  cachedSnapshot.scrollTop = clamped;
  if (clamped <= 48 && cachedHomeMasonryPhase) {
    cachedHomeMasonryPhase = null;
  }
}

export function saveHomeMasonryPhase(phase: Omit<HomeMasonryPhaseState, 'savedAt'>): void {
  if (!phase.scopeKey) {
    cachedHomeMasonryPhase = null;
    return;
  }
  cachedHomeMasonryPhase = {
    scopeKey: phase.scopeKey,
    anchorIndex: Math.max(0, Math.trunc(phase.anchorIndex)),
    bottomFlush: Boolean(phase.bottomFlush),
    columns: Math.max(0, Math.trunc(phase.columns)),
    savedAt: Date.now(),
  };
}

export function getHomeMasonryPhase(scopeKey: string): HomeMasonryPhaseState | null {
  if (!cachedHomeMasonryPhase || !scopeKey) return null;
  if (Date.now() - cachedHomeMasonryPhase.savedAt > SNAPSHOT_TTL_MS) {
    cachedHomeMasonryPhase = null;
    return null;
  }
  if (cachedHomeMasonryPhase.scopeKey !== scopeKey) return null;
  return cachedHomeMasonryPhase;
}

export function clearHomeMasonryPhase(): void {
  cachedHomeMasonryPhase = null;
}

export function updateHomeSnapshotProgress(archiveId: string, page: number): void {
  if (!archiveId) return;
  const normalized = Math.max(0, Math.trunc(page));
  const patchList = (list: Array<Archive | Tankoubon>) =>
    list.map((item) =>
      'arcid' in item && item.arcid === archiveId
        ? { ...item, progress: normalized, isnew: false }
        : item
    );
  if (cachedSnapshot) {
    cachedSnapshot.archives = patchList(cachedSnapshot.archives);
    const nextRows: Record<string, (Archive | Tankoubon)[]> = {};
    for (const [key, items] of Object.entries(cachedSnapshot.categoryRows)) {
      nextRows[key] = patchList(items);
    }
    cachedSnapshot.categoryRows = nextRows;
  }
  if (cachedLibrarySnapshot) {
    cachedLibrarySnapshot.favoriteItems = patchList(cachedLibrarySnapshot.favoriteItems);
    cachedLibrarySnapshot.historyArchives = cachedLibrarySnapshot.historyArchives.map((item) =>
      item.arcid === archiveId ? { ...item, progress: normalized, isnew: false } : item
    );
  }
}

export function readMatchingHomeSnapshot(
  urlSearch: string,
  allowReturnFallback = false
): HomeStateSnapshot | null {
  if (!cachedSnapshot) return null;
  if (Date.now() - cachedSnapshot.savedAt > SNAPSHOT_TTL_MS) {
    cachedSnapshot = null;
    return null;
  }
  const normalized = normalizeSearch(urlSearch);
  if (cachedSnapshot.urlSearch === normalized) {
    return cachedSnapshot;
  }
  if (allowReturnFallback && (!normalized || normalized === 'groupby_tanks=true')) {
    return cachedSnapshot;
  }
  return null;
}

export function getLastHomeUrl(): string {
  if (!cachedSnapshot) return '/';
  return cachedSnapshot.urlPath || '/';
}

export function getLastHomeScrollTop(): number {
  return cachedSnapshot?.scrollTop ?? 0;
}

export function clearHomeSnapshot(): void {
  cachedSnapshot = null;
  cachedHomeMasonryPhase = null;
}

// ============================================================================
// Library (Favorites & Reading History) in-memory snapshot cache
// ============================================================================
export type LibraryTabKey = 'favorites' | 'history';

export interface LibraryStateSnapshot {
  urlPath: string;
  activeTab: LibraryTabKey;
  query: string;
  language: string;
  favoriteItems: Array<Archive | Tankoubon>;
  favoritesLoaded: boolean;
  historyArchives: Archive[];
  historyLoadedLanguage: string | null;
  scrollTopByTab: Record<LibraryTabKey, number>;
  savedAt: number;
}

let cachedLibrarySnapshot: LibraryStateSnapshot | null = null;

export function saveLibrarySnapshot(snapshot: Omit<LibraryStateSnapshot, 'savedAt'>): void {
  cachedLibrarySnapshot = {
    ...snapshot,
    scrollTopByTab: {
      favorites: Math.max(0, snapshot.scrollTopByTab.favorites || 0),
      history: Math.max(0, snapshot.scrollTopByTab.history || 0),
    },
    savedAt: Date.now(),
  };
}

export function readLibrarySnapshot(language?: string): LibraryStateSnapshot | null {
  if (!cachedLibrarySnapshot) return null;
  if (Date.now() - cachedLibrarySnapshot.savedAt > SNAPSHOT_TTL_MS) {
    cachedLibrarySnapshot = null;
    return null;
  }
  if (language && cachedLibrarySnapshot.language !== language) {
    return null;
  }
  return cachedLibrarySnapshot;
}

export function updateLibraryScrollTop(tab: LibraryTabKey, scrollTop: number): void {
  if (!cachedLibrarySnapshot) return;
  cachedLibrarySnapshot.scrollTopByTab[tab] = Math.max(0, scrollTop);
  cachedLibrarySnapshot.savedAt = Date.now();
}

export function getLastLibraryUrl(): string {
  if (!cachedLibrarySnapshot) return '/library?tab=favorites';
  return cachedLibrarySnapshot.urlPath || `/library?tab=${cachedLibrarySnapshot.activeTab}`;
}

export function clearLibrarySnapshot(): void {
  cachedLibrarySnapshot = null;
}

// ============================================================================
// Reader chained-related return-to-Home / Library origin cover tracker
// ============================================================================
export type ReaderOriginSurface = 'home' | 'library';

interface ReaderOriginHomeCover {
  coverId: string;
  surface: ReaderOriginSurface;
  returnUrl: string;
  chained: boolean;
  savedAt: number;
}

let readerOriginHomeCover: ReaderOriginHomeCover | null = null;

export function setReaderOriginHomeCoverId(
  coverId: string,
  options?: { surface?: ReaderOriginSurface; returnUrl?: string }
): void {
  if (!coverId) return;
  const surface: ReaderOriginSurface = options?.surface ?? 'home';
  const returnUrl =
    options?.returnUrl ||
    (surface === 'library' ? getLastLibraryUrl() : getLastHomeUrl());
  readerOriginHomeCover = {
    coverId,
    surface,
    returnUrl,
    chained: false,
    savedAt: Date.now(),
  };
}

export function markReaderChainedRelated(): void {
  if (!readerOriginHomeCover) return;
  readerOriginHomeCover = {
    ...readerOriginHomeCover,
    chained: true,
    savedAt: Date.now(),
  };
}

export function getReaderOriginHomeCover(): ReaderOriginHomeCover | null {
  if (!readerOriginHomeCover) return null;
  if (Date.now() - readerOriginHomeCover.savedAt > SNAPSHOT_TTL_MS) {
    readerOriginHomeCover = null;
    return null;
  }
  return readerOriginHomeCover;
}

export function resolveHomeReturnCoverId(fallbackId: string): string {
  const origin = getReaderOriginHomeCover();
  if (origin?.coverId) {
    return origin.coverId;
  }
  return fallbackId;
}

export function clearReaderOriginHomeCover(): void {
  readerOriginHomeCover = null;
}

// ============================================================================
// Archive Detail scroll, Page-N & Related-Recommendation return stack (bounded LRU)
// ============================================================================
export interface ArchiveDetailReturnState {
  scrollY: number;
  viewportWidth: number;
  clickedRelatedId?: string;
  relatedScrollLeft?: number;
  clickedPageIndex?: number;
  previewScrollTop?: number;
  previewViewMode?: 'thumbnails' | 'list' | 'tree';
  savedAt: number;
}

export type SaveArchiveDetailReturnInput = {
  scrollY: number;
  clickedRelatedId?: string;
  relatedScrollLeft?: number;
  clickedPageIndex?: number;
  previewScrollTop?: number;
  previewViewMode?: 'thumbnails' | 'list' | 'tree';
};

const ARCHIVE_DETAIL_HISTORY_LIMIT = 24;
const archiveDetailScrollMap = new Map<string, ArchiveDetailReturnState>();
const archiveDetailParentStack: Array<{ childId: string; parentId: string; savedAt: number }> = [];

export function saveArchiveDetailScroll(
  archiveId: string,
  scrollYOrState: number | SaveArchiveDetailReturnInput,
  clickedRelatedId?: string
): void {
  if (!archiveId) return;
  if (archiveDetailScrollMap.has(archiveId)) {
    archiveDetailScrollMap.delete(archiveId);
  }
  const viewportWidth = typeof window !== 'undefined' ? window.innerWidth : 0;
  const payload: ArchiveDetailReturnState =
    typeof scrollYOrState === 'number'
      ? {
          scrollY: Math.max(0, scrollYOrState),
          viewportWidth,
          clickedRelatedId,
          savedAt: Date.now(),
        }
      : {
          scrollY: Math.max(0, scrollYOrState.scrollY),
          viewportWidth,
          clickedRelatedId: scrollYOrState.clickedRelatedId,
          relatedScrollLeft:
            typeof scrollYOrState.relatedScrollLeft === 'number'
              ? Math.max(0, scrollYOrState.relatedScrollLeft)
              : undefined,
          clickedPageIndex:
            typeof scrollYOrState.clickedPageIndex === 'number'
              ? Math.max(0, Math.trunc(scrollYOrState.clickedPageIndex))
              : undefined,
          previewScrollTop:
            typeof scrollYOrState.previewScrollTop === 'number'
              ? Math.max(0, scrollYOrState.previewScrollTop)
              : undefined,
          previewViewMode: scrollYOrState.previewViewMode,
          savedAt: Date.now(),
        };

  archiveDetailScrollMap.set(archiveId, payload);
  while (archiveDetailScrollMap.size > ARCHIVE_DETAIL_HISTORY_LIMIT) {
    const oldest = archiveDetailScrollMap.keys().next().value;
    if (oldest === undefined) break;
    archiveDetailScrollMap.delete(oldest);
  }
}

export function peekArchiveDetailScroll(archiveId: string | null | undefined): ArchiveDetailReturnState | null {
  if (!archiveId) return null;
  const entry = archiveDetailScrollMap.get(archiveId);
  if (!entry) return null;
  if (Date.now() - entry.savedAt > SNAPSHOT_TTL_MS) {
    archiveDetailScrollMap.delete(archiveId);
    return null;
  }
  return entry;
}

export function updateArchiveDetailReturnPage(archiveId: string, pageIndex: number): void {
  if (!archiveId) return;
  const entry = archiveDetailScrollMap.get(archiveId);
  if (!entry || entry.clickedPageIndex === undefined) return;
  const normalized = Math.max(0, Math.trunc(pageIndex));
  archiveDetailScrollMap.set(archiveId, {
    ...entry,
    clickedPageIndex: normalized,
    savedAt: Date.now(),
  });
}

export function consumeArchiveDetailScroll(archiveId: string): ArchiveDetailReturnState | null {
  if (!archiveId) return null;
  const entry = archiveDetailScrollMap.get(archiveId);
  if (!entry) return null;
  archiveDetailScrollMap.delete(archiveId);
  if (Date.now() - entry.savedAt > SNAPSHOT_TTL_MS) return null;
  return entry;
}

const archiveDetailOriginUrlMap = new Map<string, { url: string; savedAt: number }>();

export function setArchiveDetailReturnUrl(archiveId: string, returnUrl: string): void {
  if (!archiveId || !returnUrl) return;
  if (archiveDetailOriginUrlMap.has(archiveId)) {
    archiveDetailOriginUrlMap.delete(archiveId);
  }
  archiveDetailOriginUrlMap.set(archiveId, { url: returnUrl, savedAt: Date.now() });
  while (archiveDetailOriginUrlMap.size > ARCHIVE_DETAIL_HISTORY_LIMIT) {
    const oldest = archiveDetailOriginUrlMap.keys().next().value;
    if (oldest === undefined) break;
    archiveDetailOriginUrlMap.delete(oldest);
  }
}

export function popArchiveDetailReturnUrl(archiveId: string): string | null {
  if (!archiveId) return null;
  const entry = archiveDetailOriginUrlMap.get(archiveId);
  if (!entry) return null;
  archiveDetailOriginUrlMap.delete(archiveId);
  if (Date.now() - entry.savedAt > SNAPSHOT_TTL_MS) return null;
  return entry.url;
}

export function pushArchiveDetailParent(childId: string, parentId: string): void {
  if (!childId || !parentId || childId === parentId) return;
  archiveDetailParentStack.push({ childId, parentId, savedAt: Date.now() });
  while (archiveDetailParentStack.length > ARCHIVE_DETAIL_HISTORY_LIMIT) {
    archiveDetailParentStack.shift();
  }
}

export function popArchiveDetailParent(childId: string): string | null {
  if (!childId) return null;
  for (let i = archiveDetailParentStack.length - 1; i >= 0; i -= 1) {
    const item = archiveDetailParentStack[i];
    if (item.childId === childId) {
      archiveDetailParentStack.splice(i, 1);
      if (Date.now() - item.savedAt <= SNAPSHOT_TTL_MS) {
        return item.parentId;
      }
      return null;
    }
  }
  return null;
}

export function removeArchiveDetailParent(childId: string, parentId?: string): void {
  if (!childId) return;
  for (let i = archiveDetailParentStack.length - 1; i >= 0; i -= 1) {
    const item = archiveDetailParentStack[i];
    if (item.childId === childId && (!parentId || item.parentId === parentId)) {
      archiveDetailParentStack.splice(i, 1);
      return;
    }
  }
}

export function clearArchiveDetailParentStack(): void {
  archiveDetailParentStack.length = 0;
}

// ============================================================================
// Archive Detail Related Recommendations LRU cache (prevents reshuffling on back)
// ============================================================================
const ARCHIVE_RELATED_CACHE_LIMIT = 24;
const archiveRelatedCache = new Map<string, { items: Archive[]; savedAt: number }>();

export function getCachedArchiveRelated(archiveId: string | null | undefined, lang: string): Archive[] | null {
  if (!archiveId) return null;
  const key = `${archiveId}|${lang}`;
  const entry = archiveRelatedCache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.savedAt > SNAPSHOT_TTL_MS) {
    archiveRelatedCache.delete(key);
    return null;
  }
  return entry.items;
}

export function setCachedArchiveRelated(archiveId: string, lang: string, items: Archive[]): void {
  if (!archiveId) return;
  const key = `${archiveId}|${lang}`;
  if (archiveRelatedCache.has(key)) {
    archiveRelatedCache.delete(key);
  }
  archiveRelatedCache.set(key, { items, savedAt: Date.now() });
  while (archiveRelatedCache.size > ARCHIVE_RELATED_CACHE_LIMIT) {
    const oldest = archiveRelatedCache.keys().next().value;
    if (oldest === undefined) break;
    archiveRelatedCache.delete(oldest);
  }
}

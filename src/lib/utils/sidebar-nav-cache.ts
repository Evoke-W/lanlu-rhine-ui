'use client';

import { CategoryService, type Category } from '@/lib/services/category-service';
import { SmartFilterService, type SmartFilter } from '@/lib/services/smart-filter-service';
import {
  SourcePluginService,
  type SourcePluginSummary,
} from '@/lib/services/source-plugin-service';

const SIDEBAR_CACHE_TTL_MS = 5 * 60 * 1000;

interface CacheEntry<T> {
  data: T;
  fetchedAt: number;
}

let categoriesCache: CacheEntry<Category[]> | null = null;
let smartFiltersCache: CacheEntry<SmartFilter[]> | null = null;
let sourcePluginsCache: CacheEntry<SourcePluginSummary[]> | null = null;

let categoriesInFlight: Promise<Category[]> | null = null;
let smartFiltersInFlight: Promise<SmartFilter[]> | null = null;
let sourcePluginsInFlight: Promise<SourcePluginSummary[]> | null = null;

function isFresh<T>(entry: CacheEntry<T> | null): boolean {
  return Boolean(entry && Date.now() - entry.fetchedAt <= SIDEBAR_CACHE_TTL_MS);
}

export function getCachedSidebarCategories(): Category[] | null {
  return categoriesCache ? categoriesCache.data : null;
}

export function setCachedSidebarCategories(categories: Category[]): void {
  categoriesCache = {
    data: categories,
    fetchedAt: Date.now(),
  };
}

export function getCachedSidebarSmartFilters(): SmartFilter[] | null {
  return smartFiltersCache ? smartFiltersCache.data : null;
}

export function getCachedSidebarSourcePlugins(): SourcePluginSummary[] | null {
  return sourcePluginsCache ? sourcePluginsCache.data : null;
}

export async function loadSidebarCategories(options?: { force?: boolean }): Promise<Category[]> {
  if (!options?.force && isFresh(categoriesCache) && categoriesCache) {
    return categoriesCache.data;
  }
  if (!categoriesInFlight) {
    categoriesInFlight = CategoryService.getAllCategories()
      .then((cats) => {
        categoriesCache = { data: cats, fetchedAt: Date.now() };
        return cats;
      })
      .finally(() => {
        categoriesInFlight = null;
      });
  }
  return categoriesInFlight;
}

export async function loadSidebarSmartFilters(options?: { force?: boolean }): Promise<SmartFilter[]> {
  if (!options?.force && isFresh(smartFiltersCache) && smartFiltersCache) {
    return smartFiltersCache.data;
  }
  if (!smartFiltersInFlight) {
    smartFiltersInFlight = SmartFilterService.getPublicFilters()
      .then((filters) => {
        const enabled = filters
          .filter((filter) => filter.enabled !== false)
          .sort((left, right) => (left.sort_order_num ?? 0) - (right.sort_order_num ?? 0));
        smartFiltersCache = { data: enabled, fetchedAt: Date.now() };
        return enabled;
      })
      .finally(() => {
        smartFiltersInFlight = null;
      });
  }
  return smartFiltersInFlight;
}

export async function loadSidebarSourcePlugins(
  options?: { force?: boolean }
): Promise<SourcePluginSummary[]> {
  if (!options?.force && isFresh(sourcePluginsCache) && sourcePluginsCache) {
    return sourcePluginsCache.data;
  }
  if (!sourcePluginsInFlight) {
    sourcePluginsInFlight = SourcePluginService.listSourcePlugins()
      .then((plugins) => {
        const enabled = plugins.filter((p) => p.enabled);
        sourcePluginsCache = { data: enabled, fetchedAt: Date.now() };
        return enabled;
      })
      .finally(() => {
        sourcePluginsInFlight = null;
      });
  }
  return sourcePluginsInFlight;
}

export function prefetchSidebarNavData(): void {
  if (typeof window === 'undefined') return;
  void loadSidebarCategories().catch(() => {});
  void loadSidebarSmartFilters().catch(() => {});
  void loadSidebarSourcePlugins().catch(() => {});
}

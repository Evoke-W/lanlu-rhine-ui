import {
  buildSmartFilterHref,
  resolveSmartFilterDate,
  type SmartFilter,
} from './services/smart-filter-service';

export const SMART_FILTER_PARAM_KEYS = [
  'newonly',
  'untaggedonly',
  'date_from',
  'date_to',
] as const;

type SearchParamsLike = { toString(): string } | null | undefined;

function toParams(searchParams: SearchParamsLike): URLSearchParams {
  return new URLSearchParams(searchParams?.toString() || '');
}

function hrefFromParams(params: URLSearchParams): string {
  const queryString = params.toString();
  return queryString ? `/?${queryString}` : '/';
}

function paramsFromHref(href: string): URLSearchParams {
  const queryIndex = href.indexOf('?');
  return new URLSearchParams(queryIndex >= 0 ? href.slice(queryIndex + 1) : '');
}

export function normalizeSidebarParams(params: URLSearchParams): string {
  const normalized = new URLSearchParams(params.toString());
  normalized.delete('page');
  const entries = Array.from(normalized.entries()).sort(([left], [right]) =>
    left.localeCompare(right)
  );
  return new URLSearchParams(entries).toString();
}

export function hasActiveSmartFilterParams(params: URLSearchParams): boolean {
  return (
    params.get('newonly') === 'true'
    || params.get('newonly') === '1'
    || params.get('untaggedonly') === 'true'
    || params.get('untaggedonly') === '1'
    || Boolean(params.get('date_from')?.trim())
    || Boolean(params.get('date_to')?.trim())
  );
}

export function clearSmartFilterParams(params: URLSearchParams): URLSearchParams {
  const cleared = new URLSearchParams(params.toString());
  for (const key of SMART_FILTER_PARAM_KEYS) cleared.delete(key);
  return cleared;
}

/**
 * Builds a category href while preserving any active search query (`q`) and Smart Filter params so
 * Categories, Search, and Smart Filters can be combined simultaneously.
 */
export function buildCategoryHref(
  categoryId: string,
  searchParams: SearchParamsLike,
): string {
  const params = toParams(searchParams);
  params.delete('page');
  if (!params.get('q')?.trim() && params.get('sortby') === 'relevance') {
    params.delete('sortby');
  }

  if (categoryId === 'all') {
    params.delete('category_id');
  } else {
    params.set('category_id', categoryId);
  }

  return hrefFromParams(params);
}

/**
 * Top Categories remain active simultaneously alongside search queries and bottom Smart Filters.
 */
export function isCategoryActive({
  pathname,
  activeCategoryId,
  categoryId,
}: {
  pathname: string;
  searchQuery?: string;
  activeCategoryId: string;
  categoryId: string;
  searchParams: SearchParamsLike;
}): boolean {
  return (
    pathname === '/'
    && activeCategoryId === categoryId
  );
}

export function buildSmartFilterCancelHref(
  searchParams: SearchParamsLike,
  filter?: SmartFilter,
): string {
  const params = clearSmartFilterParams(toParams(searchParams));
  const filterQuery = (filter?.query || '').trim();
  const currentQuery = (params.get('q') || '').trim();
  if (filterQuery && currentQuery === filterQuery) {
    params.delete('q');
    if (params.get('sortby') === 'relevance') {
      params.delete('sortby');
    }
  }
  params.delete('page');
  return hrefFromParams(params);
}

/**
 * Builds a Smart Filter href that preserves the currently active category_id,
 * groupby_tanks, and sort settings (unless the smart filter specifies its own).
 */
export function buildSmartFilterMergeHref(
  filter: SmartFilter,
  searchParams: SearchParamsLike,
): string {
  const base = clearSmartFilterParams(toParams(searchParams));
  base.delete('page');
  base.delete('q');

  const smartHref = buildSmartFilterHref(filter);
  const smartParams = paramsFromHref(smartHref);

  const q = smartParams.get('q');
  if (q) base.set('q', q);
  if (smartParams.get('newonly') === 'true') base.set('newonly', 'true');
  if (smartParams.get('untaggedonly') === 'true') base.set('untaggedonly', 'true');
  const dateFrom = smartParams.get('date_from');
  if (dateFrom) base.set('date_from', dateFrom);
  const dateTo = smartParams.get('date_to');
  if (dateTo) base.set('date_to', dateTo);
  const sortBy = smartParams.get('sortby');
  if (sortBy) base.set('sortby', sortBy);
  const order = smartParams.get('order');
  if (order) base.set('order', order);
  if (!base.has('groupby_tanks')) {
    base.set('groupby_tanks', 'true');
  }

  return hrefFromParams(base);
}

function matchesSmartFilterStructuralCriteria(
  filter: SmartFilter,
  current: URLSearchParams,
): boolean {
  const filterNewonly = Boolean(filter.newonly);
  const filterUntaggedonly = Boolean(filter.untaggedonly);
  const filterDateFrom = resolveSmartFilterDate(filter.date_from);
  const filterDateTo = resolveSmartFilterDate(filter.date_to);

  const currentNewonly = current.get('newonly') === 'true' || current.get('newonly') === '1';
  const currentUntaggedonly = current.get('untaggedonly') === 'true' || current.get('untaggedonly') === '1';
  const currentDateFrom = (current.get('date_from') || '').trim();
  const currentDateTo = (current.get('date_to') || '').trim();

  return (
    currentNewonly === filterNewonly
    && currentUntaggedonly === filterUntaggedonly
    && currentDateFrom === filterDateFrom
    && currentDateTo === filterDateTo
  );
}

export function isSmartFilterActive(
  filter: SmartFilter,
  searchParams: SearchParamsLike,
  pathname: string,
  allFilters?: readonly SmartFilter[],
): boolean {
  if (pathname !== '/') return false;

  const current = toParams(searchParams);
  const filterNewonly = Boolean(filter.newonly);
  const filterUntaggedonly = Boolean(filter.untaggedonly);
  const filterDateFrom = resolveSmartFilterDate(filter.date_from);
  const filterDateTo = resolveSmartFilterDate(filter.date_to);
  const filterQuery = (filter.query || '').trim();
  const currentQuery = (current.get('q') || '').trim();

  const hasStructuralCriterion =
    filterNewonly || filterUntaggedonly || Boolean(filterDateFrom) || Boolean(filterDateTo);

  if (!hasStructuralCriterion && !filterQuery) {
    return !hasActiveSmartFilterParams(current) && !currentQuery;
  }

  if (!matchesSmartFilterStructuralCriteria(filter, current)) {
    return false;
  }

  if (filterQuery) {
    return currentQuery === filterQuery;
  }

  // Structural smart filters (newonly / untaggedonly / date range) without their own query
  // remain active when combined with a top-bar search query (`q`), unless another smart
  // filter matches both the same structural criteria and the active `q` specifically.
  if (currentQuery && allFilters?.length) {
    const hasMoreSpecificQueryMatch = allFilters.some((candidate) => {
      if (candidate === filter || candidate.id === filter.id) return false;
      const candidateQuery = (candidate.query || '').trim();
      if (!candidateQuery || candidateQuery !== currentQuery) return false;
      return matchesSmartFilterStructuralCriteria(candidate, current);
    });
    if (hasMoreSpecificQueryMatch) return false;
  }

  return true;
}

export function getSmartFilterSidebarState(
  filter: SmartFilter,
  searchParams: SearchParamsLike,
  pathname: string,
  allFilters?: readonly SmartFilter[],
): { href: string; isActive: boolean } {
  const isActive = isSmartFilterActive(filter, searchParams, pathname, allFilters);
  return {
    href: isActive
      ? buildSmartFilterCancelHref(searchParams, filter)
      : buildSmartFilterMergeHref(filter, searchParams),
    isActive,
  };
}

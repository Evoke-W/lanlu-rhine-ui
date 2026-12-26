import { describe, expect, it } from 'vitest';

import {
  buildSmartFilterHref,
  type SmartFilter,
} from './services/smart-filter-service';
import {
  SMART_FILTER_PARAM_KEYS,
  buildCategoryHref,
  getSmartFilterSidebarState,
  isCategoryActive,
} from './sidebar-navigation';

function paramsFromHref(href: string): URLSearchParams {
  const queryIndex = href.indexOf('?');
  return new URLSearchParams(queryIndex >= 0 ? href.slice(queryIndex + 1) : '');
}

function smartFilterWithNewonly(): SmartFilter {
  return {
    id: 1,
    name: '未读档案',
    translations: {},
    icon: 'BookOpen',
    query: '',
    sort_by: '_default',
    sort_order: 'desc',
    date_from: '',
    date_to: '',
    newonly: true,
    untaggedonly: false,
  };
}

describe('sidebar navigation', () => {
  it('preserves search query and smart-filter params when switching between categories so all combine simultaneously', () => {
    const source = new URLSearchParams({
      newonly: 'true',
      date_from: '2026-01-01',
      q: 'search',
      page: '3',
      sortby: 'relevance',
      groupby_tanks: 'true',
    });

    const folder = paramsFromHref(buildCategoryHref('42', source));
    expect(folder.get('category_id')).toBe('42');
    expect(folder.get('groupby_tanks')).toBe('true');
    expect(folder.get('newonly')).toBe('true');
    expect(folder.get('date_from')).toBe('2026-01-01');
    expect(folder.get('q')).toBe('search');
    expect(folder.has('page')).toBe(false);
    expect(folder.get('sortby')).toBe('relevance');

    const withoutQuery = paramsFromHref(
      buildCategoryHref('42', new URLSearchParams('sortby=relevance&page=2')),
    );
    expect(withoutQuery.get('category_id')).toBe('42');
    expect(withoutQuery.has('sortby')).toBe(false);
    expect(withoutQuery.has('page')).toBe(false);

    const all = paramsFromHref(
      buildCategoryHref('all', new URLSearchParams('category_id=42&q=search&newonly=true')),
    );
    expect(all.has('category_id')).toBe(false);
    expect(all.get('q')).toBe('search');
    expect(all.get('newonly')).toBe('true');
  });

  it('keeps the selected category active simultaneously while search query or smart-filter params are active', () => {
    expect(
      isCategoryActive({
        pathname: '/',
        searchQuery: '',
        activeCategoryId: 'all',
        categoryId: 'all',
        searchParams: new URLSearchParams('groupby_tanks=true'),
      }),
    ).toBe(true);

    for (const [key, value] of [
      ['newonly', 'true'],
      ['untaggedonly', 'true'],
      ['date_from', '2026-01-01'],
      ['date_to', '2026-02-01'],
    ] as const) {
      expect(
        isCategoryActive({
          pathname: '/',
          searchQuery: '',
          activeCategoryId: 'all',
          categoryId: 'all',
          searchParams: new URLSearchParams({ [key]: value }),
        }),
      ).toBe(true);
    }

    expect(
      isCategoryActive({
        pathname: '/',
        searchQuery: 'tag:test',
        activeCategoryId: '42',
        categoryId: '42',
        searchParams: new URLSearchParams('q=tag%3Atest&newonly=true'),
      }),
    ).toBe(true);

    expect(
      isCategoryActive({
        pathname: '/',
        searchQuery: 'tag:test',
        activeCategoryId: 'all',
        categoryId: 'all',
        searchParams: new URLSearchParams('q=tag%3Atest'),
      }),
    ).toBe(true);
  });

  it('turns an active smart filter into a cancellation link while preserving folder state', () => {
    const filter = smartFilterWithNewonly();
    const smartHref = buildSmartFilterHref(filter);
    const current = paramsFromHref(smartHref);
    current.set('category_id', '42');
    current.set('sortby', 'title');

    const active = getSmartFilterSidebarState(filter, current, '/');
    expect(active.isActive).toBe(true);

    const cancel = paramsFromHref(active.href);
    expect(cancel.get('category_id')).toBe('42');
    expect(cancel.get('groupby_tanks')).toBe('true');
    for (const key of SMART_FILTER_PARAM_KEYS) {
      expect(cancel.has(key)).toBe(false);
    }

    const inactive = getSmartFilterSidebarState(
      filter,
      new URLSearchParams('category_id=42'),
      '/',
    );
    expect(inactive.isActive).toBe(false);
    const merged = paramsFromHref(inactive.href);
    expect(merged.get('category_id')).toBe('42');
    expect(merged.get('newonly')).toBe('true');
  });

  it('keeps structural smart filters active when a top-bar search query is applied on top, and preserves q when cancelled', () => {
    const unread = smartFilterWithNewonly();
    const untagged: SmartFilter = {
      ...unread,
      id: 2,
      name: '无标签档案',
      newonly: false,
      untaggedonly: true,
    };
    const recentWeek: SmartFilter = {
      ...unread,
      id: 3,
      name: '最近一周',
      newonly: false,
      date_from: '-7',
    };
    const allFilters = [unread, untagged, recentWeek];

    const unreadWithSearch = getSmartFilterSidebarState(
      unread,
      new URLSearchParams('q=rhine&newonly=true&category_id=42&sortby=relevance'),
      '/',
      allFilters,
    );
    expect(unreadWithSearch.isActive).toBe(true);
    const cancelUnread = paramsFromHref(unreadWithSearch.href);
    expect(cancelUnread.get('q')).toBe('rhine');
    expect(cancelUnread.get('category_id')).toBe('42');
    expect(cancelUnread.has('newonly')).toBe(false);

    const untaggedWithSearch = getSmartFilterSidebarState(
      untagged,
      new URLSearchParams('q=rhine&untaggedonly=true'),
      '/',
      allFilters,
    );
    expect(untaggedWithSearch.isActive).toBe(true);

    const recentHref = buildSmartFilterHref(recentWeek);
    const recentParams = paramsFromHref(recentHref);
    recentParams.set('q', 'rhine');
    expect(
      getSmartFilterSidebarState(recentWeek, recentParams, '/', allFilters).isActive,
    ).toBe(true);
  });

  it('prefers an exact query+structural smart filter match over a structural-only filter and clears filter-owned q on cancel', () => {
    const unread = smartFilterWithNewonly();
    const chineseUnread: SmartFilter = {
      ...unread,
      id: 4,
      name: '中文未读',
      query: 'language:chinese',
    };
    const allFilters = [unread, chineseUnread];

    const exactParams = new URLSearchParams('q=language%3Achinese&newonly=true&sortby=relevance');
    expect(getSmartFilterSidebarState(chineseUnread, exactParams, '/', allFilters).isActive).toBe(true);
    expect(getSmartFilterSidebarState(unread, exactParams, '/', allFilters).isActive).toBe(false);

    const cancelChinese = paramsFromHref(
      getSmartFilterSidebarState(chineseUnread, exactParams, '/', allFilters).href,
    );
    expect(cancelChinese.has('q')).toBe(false);
    expect(cancelChinese.has('newonly')).toBe(false);
    expect(cancelChinese.has('sortby')).toBe(false);

    const overriddenQueryParams = new URLSearchParams('q=naruto&newonly=true');
    expect(getSmartFilterSidebarState(chineseUnread, overriddenQueryParams, '/', allFilters).isActive).toBe(false);
    expect(getSmartFilterSidebarState(unread, overriddenQueryParams, '/', allFilters).isActive).toBe(true);
  });
});

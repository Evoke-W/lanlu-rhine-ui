import { afterEach, describe, expect, it } from 'vitest';
import {
  clearArchiveDetailParentStack,
  clearHomeMasonryPhase,
  clearHomeSnapshot,
  clearLibrarySnapshot,
  clearReaderOriginHomeCover,
  getHomeMasonryPhase,
  getLastLibraryUrl,
  getReaderOriginHomeCover,
  markReaderChainedRelated,
  popArchiveDetailParent,
  pushArchiveDetailParent,
  readLibrarySnapshot,
  resolveHomeReturnCoverId,
  saveHomeMasonryPhase,
  saveHomeSnapshot,
  saveLibrarySnapshot,
  setReaderOriginHomeCoverId,
  updateHomeScrollTop,
  updateHomeSnapshotProgress,
  updateLibraryScrollTop,
} from './home-state-cache';

describe('home-state-cache origin cover fallback & parent stack', () => {
  afterEach(() => {
    clearHomeSnapshot();
    clearLibrarySnapshot();
    clearHomeMasonryPhase();
    clearReaderOriginHomeCover();
    clearArchiveDetailParentStack();
  });

  it('returns fallbackId when no origin Home cover is recorded', () => {
    expect(resolveHomeReturnCoverId('arc_b')).toBe('arc_b');
  });

  it('preserves origin Home cover across Reader -> EndPage Related -> Detail -> Home', () => {
    setReaderOriginHomeCoverId('arc_a');
    markReaderChainedRelated();

    expect(getReaderOriginHomeCover()?.coverId).toBe('arc_a');
    expect(getReaderOriginHomeCover()?.chained).toBe(true);
    expect(resolveHomeReturnCoverId('arc_b')).toBe('arc_a');

    clearReaderOriginHomeCover();
    expect(resolveHomeReturnCoverId('arc_b')).toBe('arc_b');
  });

  it('returns origin Tankoubon cover id even without chained related jump', () => {
    setReaderOriginHomeCoverId('tank_1');
    expect(resolveHomeReturnCoverId('arc_child_1')).toBe('tank_1');
  });

  it('keeps parent detail stack separate from Home origin until cleared on return to Home', () => {
    setReaderOriginHomeCoverId('arc_a');
    pushArchiveDetailParent('arc_b', 'arc_a');
    pushArchiveDetailParent('arc_c', 'arc_b');

    expect(popArchiveDetailParent('arc_c')).toBe('arc_b');
    expect(resolveHomeReturnCoverId('arc_b')).toBe('arc_a');

    clearArchiveDetailParentStack();
    expect(popArchiveDetailParent('arc_b')).toBeNull();
  });

  it('persists Home masonry phase across Reader/Detail return and clears on top reset or snapshot clear', () => {
    saveHomeSnapshot({
      urlSearch: '',
      urlPath: '/',
      homeViewMode: 'masonry',
      searchQuery: '',
      sortBy: 'created_at',
      sortOrder: 'desc',
      newonly: false,
      untaggedonly: false,
      favoriteonly: false,
      dateFrom: '',
      dateTo: '',
      groupByTanks: true,
      categoryId: 'all',
      archives: [],
      totalPages: 1,
      totalRecords: 0,
      currentPage: 0,
      lastFetchedKey: 'k',
      categories: [],
      categoryRows: {},
      lastCategoryRowsKey: '',
      scrollTop: 4200,
    });

    saveHomeMasonryPhase({
      scopeKey: 'archive:arc_1',
      anchorIndex: 12,
      bottomFlush: true,
      columns: 5,
    });

    expect(getHomeMasonryPhase('archive:arc_1')).toMatchObject({
      scopeKey: 'archive:arc_1',
      anchorIndex: 12,
      bottomFlush: true,
      columns: 5,
    });
    expect(getHomeMasonryPhase('archive:other')).toBeNull();

    // Returning to top via scroll reset clears cached bottom-flush phase
    updateHomeScrollTop(0);
    expect(getHomeMasonryPhase('archive:arc_1')).toBeNull();

    // Clearing the home snapshot also clears cached masonry phase
    saveHomeMasonryPhase({
      scopeKey: 'archive:arc_1',
      anchorIndex: 0,
      bottomFlush: true,
      columns: 6,
    });
    clearHomeSnapshot();
    expect(getHomeMasonryPhase('archive:arc_1')).toBeNull();
  });

  it('preserves Library Favorites/History origin across Reader -> EndPage Related -> Detail -> INDEX return', () => {
    setReaderOriginHomeCoverId('arc_fav_1', {
      surface: 'library',
      returnUrl: '/library?tab=favorites',
    });
    markReaderChainedRelated();

    expect(getReaderOriginHomeCover()).toMatchObject({
      coverId: 'arc_fav_1',
      surface: 'library',
      returnUrl: '/library?tab=favorites',
      chained: true,
    });
    expect(resolveHomeReturnCoverId('arc_rec_2')).toBe('arc_fav_1');

    // Chained Detail(B) -> Detail(C) preserves parent stack separately from Library origin
    pushArchiveDetailParent('arc_rec_3', 'arc_rec_2');
    expect(popArchiveDetailParent('arc_rec_3')).toBe('arc_rec_2');
    expect(getReaderOriginHomeCover()?.surface).toBe('library');
    expect(resolveHomeReturnCoverId('arc_rec_2')).toBe('arc_fav_1');
  });

  it('persists Library snapshot, per-tab scroll position, and progress patches across returns', () => {
    saveLibrarySnapshot({
      urlPath: '/library?tab=history',
      activeTab: 'history',
      query: '',
      language: 'zh',
      favoriteItems: [],
      favoritesLoaded: true,
      historyArchives: [
        {
          arcid: 'arc_hist_1',
          title: 'History Sample',
          tags: '',
          isnew: true,
          pagecount: 30,
          progress: 2,
        } as never,
      ],
      historyLoadedLanguage: 'zh',
      scrollTopByTab: { favorites: 120, history: 640 },
    });

    expect(getLastLibraryUrl()).toBe('/library?tab=history');
    updateLibraryScrollTop('history', 880);
    updateHomeSnapshotProgress('arc_hist_1', 15);

    const snap = readLibrarySnapshot('zh');
    expect(snap?.scrollTopByTab.history).toBe(880);
    expect(snap?.historyArchives[0]?.progress).toBe(15);
    expect(snap?.historyArchives[0]?.isnew).toBe(false);
    expect(readLibrarySnapshot('en')).toBeNull();
  });
});

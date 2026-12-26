'use client';

import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import {
  Suspense,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import {
  BookOpen,
  Calendar,
  ChevronDown,
  Clock,
  Filter,
  Folder,
  FolderOpen,
  Globe,
  Search,
  Star,
  Tag,
} from 'lucide-react';
import { Collapsible, CollapsibleTrigger } from '@/components/ui/collapsible';
import { Skeleton } from '@/components/ui/skeleton';
import { SettingsNav } from '@/components/settings/SettingsNav';
import { useLanguage } from '@/contexts/LanguageContext';
import { CategoryService, type Category } from '@/lib/services/category-service';
import {
  getSmartFilterName,
  resolveSmartFilterDate,
  type SmartFilter,
  SmartFilterService,
} from '@/lib/services/smart-filter-service';
import {
  SourcePluginService,
  type SourcePluginSummary,
} from '@/lib/services/source-plugin-service';
import { buildCategoryHref, getSmartFilterSidebarState, isCategoryActive } from '@/lib/sidebar-navigation';
import { appEvents, AppEvents } from '@/lib/utils/events';
import { dispatchRhineDirectionalNavigation } from '@/components/navigation/RhineRouteTransition';
import { cn } from '@/lib/utils/utils';
import { logger } from '@/lib/utils/logger';

const ICON_MAP: Record<string, ComponentType<{ className?: string }>> = {
  BookOpen,
  Tag,
  Calendar,
  Clock,
  Star,
  Filter,
  Search,
};

const itemClassName =
  'group relative rhine-radius-card flex items-center gap-2.5 whitespace-nowrap border-b border-t px-3 py-2 text-sm font-semibold transition-[background-color,color,transform,box-shadow,border-radius] duration-[200ms] ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.985]';

const inactiveItemClassName =
  'rhine-glass-nav border-b-foreground/18 border-t-white/65 text-foreground/85 hover:translate-x-0.5 hover:text-foreground dark:border-t-white/10';

const activeItemClassName =
  'rhine-active-accent-card translate-x-1 border-b-foreground/90 border-t-foreground/90 bg-foreground text-background shadow-[0_5px_12px_-8px_var(--shadow)]';

function getSmartFilterIcon(iconName: string) {
  const Icon = ICON_MAP[iconName] || Filter;
  return <Icon className="h-4 w-4 shrink-0" />;
}

function SidebarSection({
  title,
  countText,
  children,
}: {
  title: string;
  countText?: string;
  children: ReactNode;
}) {
  return (
    <section className="space-y-1.5">
      <div className="flex h-8 items-center justify-between px-1 text-[11px] font-semibold tracking-[0.06em] text-muted-foreground">
        <strong className="font-semibold text-foreground/85">{title}</strong>
        {countText ? <span className="rhine-field text-[10px]">{countText}</span> : null}
      </div>
      <div className="space-y-1.5">{children}</div>
    </section>
  );
}

interface AppSidebarNavProps {
  mode: 'home' | 'settings';
  categories?: Category[];
  categoriesLoading?: boolean;
  activeCategoryId?: string;
  activeSmartFilterState?: {
    newonly: boolean;
    untaggedonly: boolean;
    dateFrom: string;
    dateTo: string;
    query: string;
  };
  onNavigate?: () => void;
  className?: string;
  /** 当为 true 时，组件内部会获取分类数据 */
  fetchCategories?: boolean;
}

function SidebarSkeleton({ lines = 4 }: { lines?: number }) {
  return (
    <div className="space-y-1">
      {Array.from({ length: lines }).map((_, index) => (
        <div key={index} className="flex items-center gap-3 rounded-lg px-3 py-2">
          <Skeleton className="h-4 w-4 rounded-sm" />
          <Skeleton className="h-4 flex-1" />
          <Skeleton className="h-4 w-8" />
        </div>
      ))}
    </div>
  );
}

function AppSidebarNavFallback({ mode, className }: Pick<AppSidebarNavProps, 'mode' | 'className'>) {
  return (
    <div className={cn('h-full overflow-y-auto bg-transparent', className)}>
      <div className="space-y-6 px-4 pb-4">
        {mode === 'home' && (
          <>
            <SidebarSection title="...">
              <SidebarSkeleton lines={5} />
            </SidebarSection>
            <SidebarSection title="...">
              <SidebarSkeleton lines={3} />
            </SidebarSection>
          </>
        )}
        {mode === 'settings' && (
          <SidebarSection title="...">
            <SidebarSkeleton lines={5} />
          </SidebarSection>
        )}
      </div>
    </div>
  );
}

function AppSidebarNavContent({
  mode,
  categories: externalCategories = [],
  categoriesLoading: externalCategoriesLoading = false,
  activeCategoryId: externalActiveCategoryId,
  activeSmartFilterState,
  onNavigate,
  className,
  fetchCategories = false,
}: AppSidebarNavProps) {
  const pathname = usePathname() ?? '';
  const searchParams = useSearchParams();
  const [liveWindowSearch, setLiveWindowSearch] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const syncFromWindow = () => {
      setLiveWindowSearch(window.location.search.replace(/^\?/, ''));
    };
    syncFromWindow();
    window.addEventListener('rhine-url-sync', syncFromWindow);
    window.addEventListener('popstate', syncFromWindow);
    return () => {
      window.removeEventListener('rhine-url-sync', syncFromWindow);
      window.removeEventListener('popstate', syncFromWindow);
    };
  }, [pathname, searchParams]);

  const effectiveSearchParams = useMemo(() => {
    const baseStr = liveWindowSearch !== null ? liveWindowSearch : searchParams?.toString() || '';
    const merged = new URLSearchParams(baseStr);
    if (activeSmartFilterState) {
      merged.delete('newonly');
      merged.delete('untaggedonly');
      merged.delete('date_from');
      merged.delete('date_to');
      merged.delete('q');
      if (activeSmartFilterState.newonly) merged.set('newonly', 'true');
      if (activeSmartFilterState.untaggedonly) merged.set('untaggedonly', 'true');
      if (activeSmartFilterState.dateFrom) merged.set('date_from', activeSmartFilterState.dateFrom);
      if (activeSmartFilterState.dateTo) merged.set('date_to', activeSmartFilterState.dateTo);
      if (activeSmartFilterState.query) merged.set('q', activeSmartFilterState.query);
    }
    return merged;
  }, [activeSmartFilterState, liveWindowSearch, searchParams]);
  const { t, language } = useLanguage();
  const [smartFilters, setSmartFilters] = useState<SmartFilter[]>([]);
  const [smartFiltersLoading, setSmartFiltersLoading] = useState(true);
  const [internalCategories, setInternalCategories] = useState<Category[]>([]);
  const [internalCategoriesLoading, setInternalCategoriesLoading] = useState(false);
  const [sourcePlugins, setSourcePlugins] = useState<SourcePluginSummary[]>([]);
  const [sourcePluginsLoading, setSourcePluginsLoading] = useState(true);
  const [sourcePluginsOpen, setSourcePluginsOpen] = useState(false);
  const [sourcePluginsExpanding, setSourcePluginsExpanding] = useState(false);
  const sourceExpandTimerRef = useRef<number | null>(null);

  const handleSourcePluginsOpenChange = (nextOpen: boolean) => {
    setSourcePluginsOpen(nextOpen);
    setSourcePluginsExpanding(true);
    if (sourceExpandTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(sourceExpandTimerRef.current);
    }
    if (typeof window !== 'undefined') {
      sourceExpandTimerRef.current = window.setTimeout(() => {
        sourceExpandTimerRef.current = null;
        setSourcePluginsExpanding(false);
      }, 280);
    }
  };

  useEffect(() => {
    return () => {
      if (sourceExpandTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(sourceExpandTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    const loadSourcePlugins = async () => {
      try {
        setSourcePluginsLoading(true);
        const plugins = await SourcePluginService.listSourcePlugins();
        if (cancelled) return;
        setSourcePlugins(plugins.filter((p) => p.enabled));
      } catch (error) {
        if (!cancelled) logger.apiError('load source plugins', error);
      } finally {
        if (!cancelled) setSourcePluginsLoading(false);
      }
    };

    void loadSourcePlugins();

    return () => {
      cancelled = true;
    };
  }, []);

  const enabledSourcePlugins = useMemo(
    () => sourcePlugins.filter((p) => p.enabled),
    [sourcePlugins]
  );

  // 使用外部传入的分类数据或内部获取的数据
  const categories = fetchCategories ? internalCategories : externalCategories;
  const categoriesLoading = fetchCategories ? internalCategoriesLoading : externalCategoriesLoading;

  useEffect(() => {
    let cancelled = false;

    const loadSmartFilters = async () => {
      try {
        setSmartFiltersLoading(true);
        const filters = await SmartFilterService.getPublicFilters();
        if (cancelled) return;
        setSmartFilters(
          filters
            .filter((filter) => filter.enabled !== false)
            .sort((left, right) => (left.sort_order_num ?? 0) - (right.sort_order_num ?? 0))
        );
      } catch (error) {
        if (!cancelled) logger.apiError('load public smart filters', error);
      } finally {
        if (!cancelled) setSmartFiltersLoading(false);
      }
    };

    void loadSmartFilters();

    return () => {
      cancelled = true;
    };
  }, []);

  // 如果需要内部获取分类数据
  useEffect(() => {
    if (!fetchCategories) return;

    let cancelled = false;

    const loadCategories = async () => {
      try {
        setInternalCategoriesLoading(true);
        const cats = await CategoryService.getAllCategories();
        if (cancelled) return;
        setInternalCategories(cats);
      } catch (error) {
        if (!cancelled) logger.apiError('load categories', error);
      } finally {
        if (!cancelled) setInternalCategoriesLoading(false);
      }
    };

    void loadCategories();

    return () => {
      cancelled = true;
    };
  }, [fetchCategories]);

  const enabledCategories = useMemo(
    () =>
      categories
        .filter((category) => category.enabled)
        .sort((left, right) => {
          if (left.sort_order !== right.sort_order) return left.sort_order - right.sort_order;
          return left.name.localeCompare(right.name);
        }),
    [categories]
  );

  const totalCategoryCount = useMemo(
    () => enabledCategories.reduce((total, category) => total + (category.archive_count || 0), 0),
    [enabledCategories]
  );

  const activeCategoryId =
    externalActiveCategoryId ?? (effectiveSearchParams.get('category_id') || 'all');
  const searchQuery = effectiveSearchParams.get('q') || '';
  const activeCategoryOrderIndex = useMemo(() => {
    if (activeCategoryId === 'all') return 0;
    const found = enabledCategories.findIndex((cat) => String(cat.catid) === String(activeCategoryId));
    return found >= 0 ? found + 1 : 0;
  }, [activeCategoryId, enabledCategories]);
  const activeSmartFilterOrderIndex = useMemo(() => {
    return smartFilters.findIndex((filter) =>
      getSmartFilterSidebarState(filter, effectiveSearchParams, pathname, smartFilters).isActive
    );
  }, [effectiveSearchParams, pathname, smartFilters]);

  return (
    <div className={cn('h-full overflow-y-auto bg-transparent', className)}>
      <div className="space-y-5 px-3 pb-4 pt-2">
        {mode === 'home' && (
          <>
            <SidebarSection
              title={t('home.categories')}
              countText={`NODES // ${String(enabledCategories.length + 1).padStart(2, '0')}`}
            >
              {(() => {
                const allActive = isCategoryActive({
                  pathname,
                  searchQuery,
                  activeCategoryId,
                  categoryId: 'all',
                  searchParams: effectiveSearchParams,
                });
                return (
                  <Link
                    href={buildCategoryHref('all', effectiveSearchParams)}
                    onClick={(event) => {
                      const href = buildCategoryHref('all', effectiveSearchParams);
                      if (pathname === '/' && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                        event.preventDefault();
                        if (!allActive) {
                          appEvents.emit(AppEvents.HOME_CATEGORY_SWITCH, {
                            categoryId: 'all',
                            direction: 0 < activeCategoryOrderIndex ? 'backward' : 'forward',
                          });
                        }
                      } else if (pathname.startsWith('/source') && dispatchRhineDirectionalNavigation(href, 'backward')) {
                        event.preventDefault();
                      }
                      onNavigate?.();
                    }}
                    className={cn(
                      itemClassName,
                      allActive ? activeItemClassName : inactiveItemClassName
                    )}
                  >
                    <span
                      className={cn(
                        'rhine-field w-6 shrink-0 text-[16px] font-normal leading-none tracking-[-0.06em] tabular-nums',
                        allActive ? 'text-rhine-accent' : 'text-muted-foreground/85'
                      )}
                    >
                      00
                    </span>
                    <FolderOpen className="h-4 w-4 shrink-0 opacity-80" />
                    <span className="flex-1 whitespace-nowrap text-[13px] font-bold">{t('settings.all')}</span>
                    <span
                      className={cn(
                        'rhine-field rhine-radius-chip shrink-0 border px-1.5 py-0.5 text-[10px] tabular-nums',
                        allActive
                          ? 'border-background/30 bg-background/12 text-background'
                          : 'border-foreground/16 bg-background/55 text-muted-foreground'
                      )}
                    >
                      {totalCategoryCount}
                    </span>
                  </Link>
                );
              })()}

              {categoriesLoading ? (
                <SidebarSkeleton lines={4} />
              ) : enabledCategories.length > 0 ? (
                enabledCategories.map((category, idx) => {
                  const catActive = isCategoryActive({
                    pathname,
                    searchQuery,
                    activeCategoryId,
                    categoryId: category.catid,
                    searchParams: effectiveSearchParams,
                  });
                  return (
                    <Link
                      key={category.catid}
                      href={buildCategoryHref(category.catid, effectiveSearchParams)}
                      onClick={(event) => {
                        const href = buildCategoryHref(category.catid, effectiveSearchParams);
                        if (pathname === '/' && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                          event.preventDefault();
                          if (!catActive) {
                            const targetIdx = idx + 1;
                            appEvents.emit(AppEvents.HOME_CATEGORY_SWITCH, {
                              categoryId: category.catid,
                              direction: targetIdx < activeCategoryOrderIndex ? 'backward' : 'forward',
                            });
                          }
                        } else if (pathname.startsWith('/source') && dispatchRhineDirectionalNavigation(href, 'backward')) {
                          event.preventDefault();
                        }
                        onNavigate?.();
                      }}
                      className={cn(
                        itemClassName,
                        catActive ? activeItemClassName : inactiveItemClassName
                      )}
                    >
                      <span
                        className={cn(
                          'rhine-field w-6 shrink-0 text-[16px] font-normal leading-none tracking-[-0.06em] tabular-nums',
                          catActive ? 'text-rhine-accent' : 'text-muted-foreground/85'
                        )}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <Folder className="h-4 w-4 shrink-0 opacity-80" />
                      <span className="flex-1 whitespace-nowrap text-[13px] font-bold">{category.name}</span>
                      <span
                        className={cn(
                          'rhine-field rhine-radius-chip shrink-0 border px-1.5 py-0.5 text-[10px] tabular-nums',
                          catActive
                            ? 'border-background/30 bg-background/12 text-background'
                            : 'border-foreground/16 bg-background/55 text-muted-foreground'
                        )}
                      >
                        {category.archive_count || 0}
                      </span>
                    </Link>
                  );
                })
              ) : (
                <div className="px-3 py-2 text-sm text-muted-foreground">{t('home.noCategories')}</div>
              )}
            </SidebarSection>

            <SidebarSection title={t('navigation.source')}>
              <Collapsible open={sourcePluginsOpen} onOpenChange={handleSourcePluginsOpenChange}>
                <CollapsibleTrigger asChild>
                  <button
                    type="button"
                    className={cn(
                      itemClassName,
                      'w-full',
                      pathname === '/source' ? activeItemClassName : inactiveItemClassName
                    )}
                  >
                    <Search className="h-4 w-4 shrink-0 opacity-80" />
                    <span className="min-w-0 flex-1 truncate text-left text-[13px] font-bold">
                      {t('source.browse')}
                    </span>
                    <ChevronDown
                      className={cn(
                        'h-4 w-4 shrink-0 transition-transform duration-[220ms] ease-[cubic-bezier(0.23,1,0.32,1)]',
                        sourcePluginsOpen && 'rotate-180'
                      )}
                    />
                  </button>
                </CollapsibleTrigger>
                {/* Apple-fluid height expand/collapse (grid-rows 0fr <-> 1fr ONLY — NEVER animate opacity on an ancestor
                    of `.rhine-glass-nav`, because opacity < 1 creates a W3C Backdrop Root that delays frosted glass!) */}
                <div
                  aria-hidden={!sourcePluginsOpen}
                  data-rhine-glass-expanding={sourcePluginsExpanding ? 'true' : undefined}
                  className={cn(
                    'grid overflow-hidden transition-[grid-template-rows,margin-top] duration-[260ms]',
                    sourcePluginsOpen ? 'mt-1.5 grid-rows-[1fr]' : 'pointer-events-none mt-0 grid-rows-[0fr]'
                  )}
                  style={{ transitionTimingFunction: 'cubic-bezier(0.32, 0.72, 0, 1)' }}
                >
                  <div className="min-h-0 overflow-hidden">
                    <div className="space-y-1.5 border-l border-foreground/20 pl-3">
                      <Link
                        href="/source"
                        onClick={(event) => {
                          if (!pathname.startsWith('/source') && dispatchRhineDirectionalNavigation('/source', 'forward')) {
                            event.preventDefault();
                          }
                          onNavigate?.();
                        }}
                        className={cn(
                          itemClassName,
                          pathname === '/source' ? activeItemClassName : inactiveItemClassName
                        )}
                      >
                        <Globe className="h-4 w-4 shrink-0 opacity-80" />
                        <span className="min-w-0 flex-1 truncate text-[13px]">{t('source.browse')}</span>
                      </Link>

                      {sourcePluginsLoading ? (
                        <SidebarSkeleton lines={3} />
                      ) : enabledSourcePlugins.length === 0 ? (
                        <div className="px-3 py-2 text-xs text-muted-foreground">
                          {t('source.empty')}
                        </div>
                      ) : (
                        enabledSourcePlugins.map((plugin) => {
                          const pluginHref = `/source?plugin=${encodeURIComponent(plugin.namespace)}`;
                          return (
                            <Link
                              key={plugin.namespace}
                              href={pluginHref}
                              onClick={(event) => {
                                if (!pathname.startsWith('/source') && dispatchRhineDirectionalNavigation(pluginHref, 'forward')) {
                                  event.preventDefault();
                                }
                                onNavigate?.();
                              }}
                              className={cn(itemClassName, inactiveItemClassName)}
                            >
                              <Globe className="h-4 w-4 shrink-0 opacity-80" />
                              <span className="min-w-0 flex-1 truncate text-[13px]">{plugin.name}</span>
                            </Link>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              </Collapsible>
            </SidebarSection>

            <SidebarSection
              title={t('search.smartCategory')}
              countText={smartFilters.length > 0 ? `FILTERS // ${String(smartFilters.length).padStart(2, '0')}` : undefined}
            >
              {smartFiltersLoading ? (
                <SidebarSkeleton lines={3} />
              ) : smartFilters.length > 0 ? (
                smartFilters.map((filter, idx) => {
                  const { href, isActive } = getSmartFilterSidebarState(
                    filter,
                    effectiveSearchParams,
                    pathname,
                    smartFilters
                  );

                  return (
                    <Link
                      key={filter.id}
                      href={href}
                      onClick={(event) => {
                        if (pathname === '/' && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
                          event.preventDefault();
                          if (isActive) {
                            const filterQuery = (filter.query || '').trim();
                            const currentQuery = (effectiveSearchParams.get('q') || '').trim();
                            const nextQuery = filterQuery && currentQuery === filterQuery ? '' : currentQuery;
                            appEvents.emit(AppEvents.HOME_SMART_FILTER_SWITCH, {
                              newonly: false,
                              untaggedonly: false,
                              dateFrom: '',
                              dateTo: '',
                              query: nextQuery,
                              label: '00 / CLEAR',
                              direction: 'backward',
                            });
                          } else {
                            const direction: 'forward' | 'backward' =
                              activeSmartFilterOrderIndex >= 0 && idx < activeSmartFilterOrderIndex
                                ? 'backward'
                                : 'forward';
                            appEvents.emit(AppEvents.HOME_SMART_FILTER_SWITCH, {
                              newonly: Boolean(filter.newonly),
                              untaggedonly: Boolean(filter.untaggedonly),
                              dateFrom: resolveSmartFilterDate(filter.date_from),
                              dateTo: resolveSmartFilterDate(filter.date_to),
                              query: (filter.query || '').trim(),
                              sortBy: filter.sort_by?.trim() && filter.sort_by !== '_default' ? filter.sort_by.trim() : undefined,
                              sortOrder: filter.sort_order?.trim() && filter.sort_order !== 'desc' ? filter.sort_order.trim() : undefined,
                              label: `${String(idx + 1).padStart(2, '0')} / FILTER`,
                              direction,
                            });
                          }
                        }
                        onNavigate?.();
                      }}
                      className={cn(
                        itemClassName,
                        isActive ? activeItemClassName : inactiveItemClassName
                      )}
                    >
                      <span
                        className={cn(
                          'rhine-field w-6 shrink-0 text-[15px] font-normal leading-none tracking-[-0.06em] tabular-nums',
                          isActive ? 'text-rhine-accent' : 'text-muted-foreground/85'
                        )}
                      >
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      {getSmartFilterIcon(filter.icon)}
                      <span className="flex-1 whitespace-nowrap text-[13px] font-bold">
                        {getSmartFilterName(filter, language)}
                      </span>
                    </Link>
                  );
                })
              ) : (
                <div className="px-3 py-2 text-sm text-muted-foreground">{t('common.noData')}</div>
              )}
            </SidebarSection>
          </>
        )}

        {mode === 'settings' && (
          <SidebarSection title={t('navigation.settings')}>
            <SettingsNav onNavigate={onNavigate} />
          </SidebarSection>
        )}
      </div>
    </div>
  );
}

export function AppSidebarNav(props: AppSidebarNavProps) {
  return (
    <Suspense fallback={<AppSidebarNavFallback mode={props.mode} className={props.className} />}>
      <AppSidebarNavContent {...props} />
    </Suspense>
  );
}

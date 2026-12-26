'use client';

import React, { useState, useEffect, Suspense } from 'react';
import { Button } from '@/components/ui/button';
import { SearchInput, type SearchInputHandle } from '@/components/ui/search-input';
import { Search } from 'lucide-react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { useLanguage } from '@/contexts/LanguageContext';
import { appEvents, AppEvents } from '@/lib/utils/events';

export type SearchBarHandle = {
  focus: () => void;
};

type SearchBarProps = {
  autoFocus?: boolean;
  onSubmitted?: () => void;
  compact?: boolean;
  submitButtonClassName?: string;
};

function SearchBarContent(
  { autoFocus, onSubmitted, compact = true, submitButtonClassName }: SearchBarProps,
  ref: React.Ref<SearchBarHandle>
) {
  const { t } = useLanguage();
  const pathname = usePathname() ?? '';
  const searchParams = useSearchParams();
  const router = useRouter();
  const [query, setQuery] = useState('');
  const searchInputRef = React.useRef<SearchInputHandle>(null);
  // 添加mounted状态以避免水合错误
  const [mounted, setMounted] = React.useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!mounted) return;
    const urlQuery =
      typeof window !== 'undefined' && pathname === '/'
        ? new URLSearchParams(window.location.search).get('q')
        : searchParams?.get('q');
    setQuery(urlQuery || '');
  }, [pathname, searchParams, mounted]);

  useEffect(() => {
    if (!mounted || typeof window === 'undefined') return;
    const syncFromWindow = () => {
      const params = new URLSearchParams(window.location.search);
      setQuery(params.get('q') || '');
    };
    const handleReset = () => {
      setQuery('');
    };
    window.addEventListener('rhine-url-sync', syncFromWindow);
    window.addEventListener('popstate', syncFromWindow);
    appEvents.on(AppEvents.SEARCH_RESET, handleReset);
    return () => {
      window.removeEventListener('rhine-url-sync', syncFromWindow);
      window.removeEventListener('popstate', syncFromWindow);
      appEvents.off(AppEvents.SEARCH_RESET, handleReset);
    };
  }, [mounted]);

  useEffect(() => {
    if (!mounted) return;
    if (!autoFocus) return;
    // Defer focus to after the component is in the tree.
    const id = window.setTimeout(() => searchInputRef.current?.focus?.(), 0);
    return () => window.clearTimeout(id);
  }, [autoFocus, mounted]);

  React.useImperativeHandle(
    ref,
    () => ({
      focus: () => searchInputRef.current?.focus?.(),
    }),
    []
  );

  const submitSearch = (rawValue?: string) => {
    if (!mounted) return;

    // 从 SearchInput 获取当前输入值；显式传入空字符串时允许清空搜索
    const currentInputValue =
      rawValue !== undefined
        ? rawValue
        : (searchInputRef.current?.getInputValue?.() ?? query);
    const searchQuery = currentInputValue.trim();

    if (pathname === '/') {
      appEvents.emit(AppEvents.HOME_SEARCH_SUBMIT, { query: searchQuery });
      onSubmitted?.();
      return;
    }

    const params = new URLSearchParams();
    if (searchQuery) {
      params.set('q', searchQuery);
    }

    const queryString = params.toString();
    router.push(queryString ? `/?${queryString}` : '/');

    onSubmitted?.();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    submitSearch();
  };

  return (
    <form onSubmit={handleSubmit} className="w-full">
      <div className="flex gap-2 items-center w-full">
        <div className="flex-1 min-w-0">
          <SearchInput
            ref={searchInputRef}
            placeholder={t('search.placeholder')}
            value={query}
            onChange={setQuery}
            onSuggestionSelected={(newValue) => submitSearch(newValue)}
            compact={compact}
            className="w-full"
          />
        </div>
        <Button
          type="submit"
          size="icon"
          onMouseDown={(e) => e.preventDefault()}
          className={
            submitButtonClassName
              ? `${compact ? 'h-8 w-8' : 'h-9 w-9'} shrink-0 rhine-radius-control ${submitButtonClassName}`
              : compact
                ? 'h-8 w-8 shrink-0 rhine-radius-control'
                : 'h-10 w-10 shrink-0 rhine-radius-control'
          }
        >
          <Search className="relative z-10 w-4 h-4" />
        </Button>
      </div>
    </form>
  );
}

const SearchBarContentWithRef = React.forwardRef<SearchBarHandle, SearchBarProps>(SearchBarContent);

export const SearchBar = React.forwardRef<SearchBarHandle, SearchBarProps>((props, ref) => {
  return (
    <Suspense fallback={
      <form className="w-full">
        <div className="flex gap-2 items-center w-full">
          <div className="h-[32px] min-w-0 flex-1 rounded-xs border border-input bg-card px-2 py-1 text-sm" />
          <Button type="button" size="icon" disabled className="h-[32px] w-[32px] shrink-0 rounded-xs">
            <Search className="w-4 h-4" />
          </Button>
        </div>
      </form>
    }>
      <SearchBarContentWithRef ref={ref} {...props} />
    </Suspense>
  );
});

SearchBar.displayName = 'SearchBar';

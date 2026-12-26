'use client';

import { useEffect, useState } from 'react';
import { ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { cn } from '@/lib/utils/utils';

interface PaginationProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  className?: string;
}

export function Pagination({
  currentPage,
  totalPages,
  onPageChange,
  className = '',
}: PaginationProps) {
  const { t } = useLanguage();
  const [maxVisiblePages, setMaxVisiblePages] = useState(5);

  useEffect(() => {
    const updateMaxVisiblePages = () => {
      setMaxVisiblePages(window.innerWidth < 768 ? 3 : 5);
    };

    updateMaxVisiblePages();
    window.addEventListener('resize', updateMaxVisiblePages);
    return () => window.removeEventListener('resize', updateMaxVisiblePages);
  }, []);

  if (totalPages <= 1) return null;

  let startPage = Math.max(0, currentPage - Math.floor(maxVisiblePages / 2));
  const endPage = Math.min(totalPages - 1, startPage + maxVisiblePages - 1);

  if (endPage - startPage < maxVisiblePages - 1) {
    startPage = Math.max(0, endPage - maxVisiblePages + 1);
  }

  const pages: number[] = [];
  for (let i = startPage; i <= endPage; i += 1) {
    pages.push(i);
  }

  const baseBtnClass =
    'rhine-radius-control rhine-press-wipe inline-flex h-8 min-w-8 items-center justify-center gap-1 border border-border/80 bg-card/75 px-2.5 font-mono text-xs font-semibold tabular-nums text-foreground/85 backdrop-blur-xs transition-[border-color,background-color,color,transform] duration-150 hover:border-rhine-accent/80 hover:bg-card hover:text-foreground disabled:pointer-events-none disabled:opacity-40';

  const activeBtnClass =
    'border-rhine-accent bg-rhine-accent text-[#111214] font-bold shadow-[0_0_0_1px_hsl(var(--rhine-accent)/0.38)] hover:border-rhine-accent hover:bg-rhine-accent hover:text-[#111214]';

  return (
    <nav
      aria-label="Pagination"
      data-testid="rhine-pagination"
      className={cn(
        'flex flex-wrap items-center justify-center gap-1.5 py-0 select-none',
        className
      )}
    >
      <button
        type="button"
        onClick={() => onPageChange(0)}
        disabled={currentPage === 0}
        className={cn(baseBtnClass, 'hidden sm:inline-flex px-2.5 tracking-wider uppercase')}
        title={t('common.firstPage')}
        aria-label={t('common.firstPage')}
      >
        <ChevronsLeft className="h-3.5 w-3.5" />
        <span className="hidden md:inline text-[11px]">{t('common.firstPage')}</span>
      </button>

      <button
        type="button"
        onClick={() => onPageChange(currentPage - 1)}
        disabled={currentPage === 0}
        className={cn(baseBtnClass, 'px-2.5 tracking-wider uppercase')}
        title={t('common.previous')}
        aria-label={t('common.previous')}
      >
        <ChevronLeft className="h-3.5 w-3.5" />
        <span className="hidden sm:inline text-[11px]">{t('common.previous')}</span>
      </button>

      {startPage > 0 && (
        <>
          <button
            type="button"
            onClick={() => onPageChange(0)}
            className={cn(baseBtnClass, currentPage === 0 && activeBtnClass)}
            aria-current={currentPage === 0 ? 'page' : undefined}
          >
            1
          </button>
          {startPage > 1 && (
            <span className="px-1 font-mono text-xs text-muted-foreground/80" aria-hidden="true">
              ···
            </span>
          )}
        </>
      )}

      {pages.map((page) => {
        const isCurrent = currentPage === page;
        return (
          <button
            key={page}
            type="button"
            onClick={() => onPageChange(page)}
            className={cn(baseBtnClass, isCurrent && activeBtnClass)}
            aria-current={isCurrent ? 'page' : undefined}
          >
            {page + 1}
          </button>
        );
      })}

      {endPage < totalPages - 1 && (
        <>
          {endPage < totalPages - 2 && (
            <span className="px-1 font-mono text-xs text-muted-foreground/80" aria-hidden="true">
              ···
            </span>
          )}
          <button
            type="button"
            onClick={() => onPageChange(totalPages - 1)}
            className={cn(baseBtnClass, currentPage === totalPages - 1 && activeBtnClass)}
            aria-current={currentPage === totalPages - 1 ? 'page' : undefined}
          >
            {totalPages}
          </button>
        </>
      )}

      <button
        type="button"
        onClick={() => onPageChange(currentPage + 1)}
        disabled={currentPage >= totalPages - 1}
        className={cn(baseBtnClass, 'px-2.5 tracking-wider uppercase')}
        title={t('common.next')}
        aria-label={t('common.next')}
      >
        <span className="hidden sm:inline text-[11px]">{t('common.next')}</span>
        <ChevronRight className="h-3.5 w-3.5" />
      </button>

      <button
        type="button"
        onClick={() => onPageChange(totalPages - 1)}
        disabled={currentPage >= totalPages - 1}
        className={cn(baseBtnClass, 'hidden sm:inline-flex px-2.5 tracking-wider uppercase')}
        title={t('common.lastPage')}
        aria-label={t('common.lastPage')}
      >
        <span className="hidden md:inline text-[11px]">{t('common.lastPage')}</span>
        <ChevronsRight className="h-3.5 w-3.5" />
      </button>
    </nav>
  );
}

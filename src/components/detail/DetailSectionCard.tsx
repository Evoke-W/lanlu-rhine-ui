'use client';

import { cn } from '@/lib/utils/utils';
import type { ReactNode } from 'react';

type DetailSectionCardProps = {
  title: ReactNode;
  subtitle?: ReactNode;
  children: ReactNode;
  variant?: 'transparent' | 'glass';
  className?: string;
  headerClassName?: string;
  titleClassName?: string;
};

export function DetailSectionCard({
  title,
  subtitle,
  children,
  variant = 'transparent',
  className,
  headerClassName,
  titleClassName,
}: DetailSectionCardProps) {
  const isGlass = variant === 'glass';

  return (
    <article
      className={cn(
        'rhine-section-enter',
        isGlass
          ? 'rhine-glass-card rhine-radius-card border border-border/85'
          : 'border-none bg-transparent shadow-none dark:bg-transparent',
        className
      )}
      style={{ ['--rhine-delay' as string]: '180ms' }}
    >
      <header
        className={cn(
          'relative flex items-start justify-between gap-3',
          isGlass ? 'mx-4 mt-4 pb-3' : 'pb-3',
          headerClassName
        )}
      >
        <div className="flex-1 min-w-0">
          <h2
            className={cn(
              'flex items-center gap-2 text-base font-bold tracking-tight lg:text-lg',
              titleClassName
            )}
          >
            <span aria-hidden="true" className="h-2 w-2 shrink-0 bg-rhine-accent" />
            <span className="truncate">{title}</span>
          </h2>
          {subtitle ? (
            <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
          ) : null}
        </div>
        <span aria-hidden="true" className="rhine-rule-draw pointer-events-none absolute inset-x-0 bottom-0 h-px bg-border/75" />
      </header>
      <div className={cn('pt-4', isGlass && 'px-4 pb-4')}>{children}</div>
    </article>
  );
}

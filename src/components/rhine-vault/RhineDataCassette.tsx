'use client';

import React, { useState, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/lib/utils/utils';

interface RhineDataCassetteProps {
  code: string;
  title: ReactNode;
  description?: ReactNode;
  statusBadge?: ReactNode;
  icon?: ReactNode;
  defaultOpen?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  children: ReactNode;
  className?: string;
}

/**
 * Expandable Rhine Lab Data Cassette drawer for Tier-2 settings sub-panels.
 */
export function RhineDataCassette({
  code,
  title,
  description,
  statusBadge,
  icon,
  defaultOpen = false,
  open: controlledOpen,
  onOpenChange,
  children,
  className,
}: RhineDataCassetteProps) {
  const [uncontrolledOpen, setUncontrolledOpen] = useState(defaultOpen);
  const isControlled = controlledOpen !== undefined;
  const isOpen = isControlled ? controlledOpen : uncontrolledOpen;

  const toggle = () => {
    const next = !isOpen;
    if (!isControlled) setUncontrolledOpen(next);
    onOpenChange?.(next);
  };

  return (
    <section
      data-cassette-open={isOpen ? 'true' : 'false'}
      className={cn(
        'rhine-glass-card rhine-radius-card relative overflow-hidden border transition-[border-color,box-shadow,border-radius] duration-200',
        isOpen
          ? 'border-rhine-accent/70 shadow-[0_14px_34px_-18px_var(--shadow)]'
          : 'border-border/80 hover:border-foreground/40',
        className
      )}
    >
      {/* Left tactical spine indicator */}
      <span
        aria-hidden="true"
        className={cn(
          'pointer-events-none absolute inset-y-0 left-0 w-[3px] transition-colors duration-200',
          isOpen ? 'bg-rhine-accent' : 'bg-border/70'
        )}
      />

      <button
        type="button"
        onClick={toggle}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-left transition-colors hover:bg-accent/35"
      >
        <div className="flex min-w-0 items-center gap-3 pl-1">
          <span className="rhine-chamfer-sm hidden sm:inline-flex shrink-0 bg-primary px-2 py-0.5 font-mono text-[10px] font-bold tracking-[0.14em] text-primary-foreground">
            {code}
          </span>
          {icon ? (
            <span className="rhine-radius-chip flex h-7 w-7 shrink-0 items-center justify-center border border-border/80 bg-background/70 text-foreground">
              {icon}
            </span>
          ) : null}
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold tracking-tight text-foreground">{title}</span>
              {statusBadge}
            </div>
            {description ? (
              <p className="mt-0.5 truncate text-xs text-muted-foreground">{description}</p>
            ) : null}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          <span className="hidden md:inline font-mono text-[10px] tracking-[0.12em] text-muted-foreground">
            {isOpen ? '收起' : '展开'}
          </span>
          <ChevronDown
            className={cn(
              'h-4 w-4 text-muted-foreground transition-transform duration-300',
              isOpen && 'rotate-180 text-foreground'
            )}
          />
        </div>
      </button>

      <div className="rhine-cassette-drawer" data-open={isOpen ? 'true' : 'false'}>
        <div>
          <div className="border-t border-border/75 px-4 py-4 sm:px-5">{children}</div>
        </div>
      </div>
    </section>
  );
}

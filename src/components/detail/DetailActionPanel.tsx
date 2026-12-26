'use client';

import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils/utils';
import type { ReactNode } from 'react';

export type DetailAction = {
  id: string;
  icon?: ReactNode;
  title: string;
  onClick?: () => void;
  disabled?: boolean;
  destructive?: boolean;
  className?: string;
  dialog?: ReactNode;
};

type DetailActionPanelProps = {
  primary: {
    label: ReactNode;
    icon?: ReactNode;
    onClick?: () => void;
    href?: string;
    disabled?: boolean;
    className?: string;
  };
  actions: DetailAction[];
  className?: string;
};

export function DetailActionPanel({
  primary,
  actions,
  className,
}: DetailActionPanelProps) {
  const primaryButton = (
    <Button
      size="sm"
      className={cn(
        'rhine-btn-sweep rhine-radius-control h-10 w-full gap-2 font-mono text-xs font-bold tracking-[0.12em] uppercase transition-transform duration-200 hover:-translate-y-0.5',
        primary.className
      )}
      disabled={primary.disabled}
      onClick={primary.onClick}
    >
      {primary.icon}
      {primary.label}
    </Button>
  );

  return (
    <div
      className={cn(
        'rhine-glass-card rhine-radius-card relative overflow-hidden border border-border/85 p-3.5',
        'flex flex-col gap-2.5',
        className
      )}
    >
      <span aria-hidden="true" className="rhine-rule-draw pointer-events-none absolute inset-x-0 top-0 h-[2px] bg-rhine-accent" />
      <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.14em] uppercase text-muted-foreground">
        <span>ACTION CONSOLE</span>
        <span aria-hidden="true" className="rhine-status-pulse h-1.5 w-1.5 bg-rhine-accent" />
      </div>

      {primary.href ? (
        <Link href={primary.href} className="w-full">
          {primaryButton}
        </Link>
      ) : (
        primaryButton
      )}

      <div className="grid grid-cols-4 place-items-center gap-2">
        {actions.map((action) =>
          action.dialog ? (
            <div key={action.id} className="contents">
              {action.dialog}
            </div>
          ) : (
            <Button
              key={action.id}
              type="button"
              variant="outline"
              size="icon"
              className={cn(
                'rhine-icon-square-btn aspect-square h-9 w-9 border-border/85 bg-background/60 transition-[border-color,transform,background-color] duration-200 hover:-translate-y-0.5 hover:border-foreground/50 dark:hover:border-rhine-accent/70',
                action.destructive && 'text-destructive hover:text-destructive',
                action.className
              )}
              title={action.title}
              disabled={action.disabled}
              onClick={action.onClick}
            >
              {action.icon}
            </Button>
          )
        )}
      </div>
    </div>
  );
}

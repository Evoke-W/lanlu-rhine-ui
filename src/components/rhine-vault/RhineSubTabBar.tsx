'use client';

import React from 'react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils/utils';

export interface RhineSubTabItem {
  id: string;
  label: string;
  icon?: React.ReactNode;
  badgeCount?: number | null;
}

interface RhineSubTabBarProps {
  items: RhineSubTabItem[];
  value: string;
  onChange: (nextId: string) => void;
  className?: string;
}

/**
 * Horizontally scrollable Rhine Lab chamfered sub-tab bar (modeled on TaskList filter bar).
 * Eliminates mobile grid compression and overflow across System, Plugins, Cron, Auth, and Tasks.
 */
export function RhineSubTabBar({ items, value, onChange, className }: RhineSubTabBarProps) {
  return (
    <div
      role="tablist"
      className={cn(
        'flex w-full items-center gap-1.5 overflow-x-auto pb-1 scrollbar-thin',
        className
      )}
    >
      {items.map((item) => {
        const active = item.id === value;
        return (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(item.id)}
            className={cn(
              'rhine-chamfer-sm inline-flex flex-none items-center gap-1.5 border px-3 py-1.5 text-xs font-semibold tracking-wide transition-colors whitespace-nowrap',
              active
                ? 'border-foreground bg-rhine-accent text-rhine-accent-foreground'
                : 'border-border/80 bg-card/85 text-muted-foreground hover:border-foreground/50 hover:bg-accent hover:text-foreground'
            )}
          >
            {item.icon ? <span className="shrink-0">{item.icon}</span> : null}
            <span>{item.label}</span>
            {typeof item.badgeCount === 'number' ? (
              <Badge
                variant="secondary"
                className={cn(
                  'rhine-radius-chip flex h-4.5 min-w-5 items-center justify-center px-1.5 font-mono text-[10px] tabular-nums',
                  active
                    ? 'bg-foreground text-background'
                    : 'bg-muted text-foreground'
                )}
              >
                {item.badgeCount}
              </Badge>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

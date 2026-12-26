'use client';

import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { RhineRollingNumber } from '@/components/rhine-ui/RhineRollingNumber';

interface StatsCardProps {
  title: string;
  value: number | string;
  icon: React.ReactNode;
  description?: string;
  loading?: boolean;
}

export function StatsCard({ title, value, icon, description, loading = false }: StatsCardProps) {
  if (loading) {
    return (
      <Card className="rounded-sm border-border/80 bg-card/85 backdrop-blur-sm">
        <CardContent className="p-5">
          <div className="flex items-center justify-between">
            <Skeleton className="h-4 w-4" />
            <Skeleton className="h-8 w-16" />
          </div>
          <Skeleton className="h-4 w-24 mt-2" />
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="rhine-glass-card rhine-radius-card group relative overflow-hidden border-border/85 transition-[border-color,box-shadow,transform,border-radius] duration-200 hover:-translate-y-0.5 hover:border-rhine-accent/70 hover:shadow-[0_12px_26px_-14px_var(--shadow)]">
      <span aria-hidden="true" className="absolute inset-x-0 top-0 h-[2px] origin-left scale-x-50 bg-rhine-accent transition-transform duration-300 group-hover:scale-x-100" />
      <CardContent className="p-5">
        <div className="flex items-center justify-between">
          <div className="rhine-chamfer-sm flex h-8 w-8 items-center justify-center border border-border/80 bg-background/70 text-foreground">
            {icon}
          </div>
          <div className="font-mono text-2xl font-bold tracking-tight tabular-nums">
            {typeof value === 'number' ? <RhineRollingNumber value={value} /> : value}
          </div>
        </div>
        <div className="mt-3 flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="truncate font-mono text-xs font-semibold tracking-wider uppercase text-muted-foreground">{title}</p>
            {description && <p className="text-xs text-muted-foreground mt-1">{description}</p>}
          </div>
          <span aria-hidden="true" className="h-1.5 w-1.5 shrink-0 bg-rhine-accent/75" />
        </div>
      </CardContent>
    </Card>
  );
}

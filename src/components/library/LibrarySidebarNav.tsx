'use client';

import { BookOpen, Heart, History } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Badge } from '@/components/ui/badge';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils/utils';

interface LibrarySidebarNavProps {
  favoriteCount: number;
  historyCountLabel: string;
}

const triggerClassName = cn(
  'rhine-glass-nav h-auto w-full justify-start border border-b-foreground/18 border-t-white/65 px-3 py-2.5 text-sm font-semibold shadow-none transition-[background-color,color,transform,border-radius] duration-[200ms] ease-[cubic-bezier(0.23,1,0.32,1)] dark:border-t-white/10',
  'text-foreground/85 hover:translate-x-0.5 hover:text-foreground',
  'data-[state=active]:translate-x-1 data-[state=active]:border-foreground/90 data-[state=active]:bg-foreground! data-[state=active]:text-background data-[state=active]:shadow-[0_5px_12px_-8px_var(--shadow)]'
);

export function LibrarySidebarNav({ favoriteCount, historyCountLabel }: LibrarySidebarNavProps) {
  const { t } = useLanguage();

  return (
    <div className="h-full overflow-y-auto bg-transparent">
      <div className="space-y-6 px-4 pb-4">
        <section className="space-y-2">
          <h2 className="rhine-mono-tag flex items-center gap-2 border-b border-border/60 px-3 pb-1.5 text-[11px] font-semibold text-muted-foreground">
            <span className="h-1.5 w-1.5 shrink-0 bg-rhine-accent" aria-hidden="true" />
            <span className="truncate">{t('library.title')}</span>
          </h2>
          <TabsList className="flex h-auto w-full flex-col items-stretch gap-1.5 border-0 bg-transparent p-0">
            <TabsTrigger value="favorites" data-rhine-library-nav="true" className={triggerClassName}>
              <div className="flex w-full items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Heart className="h-4 w-4" />
                  <span>{t('library.tabs.favorites')}</span>
                </div>
                <Badge variant="secondary" className="rhine-radius-chip shrink-0 font-mono tabular-nums">
                  {favoriteCount}
                </Badge>
              </div>
            </TabsTrigger>

            <TabsTrigger value="history" data-rhine-library-nav="true" className={triggerClassName}>
              <div className="flex w-full items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4" />
                  <span>{t('library.tabs.history')}</span>
                </div>
                <Badge variant="secondary" className="rhine-radius-chip shrink-0 font-mono tabular-nums">
                  {historyCountLabel}
                </Badge>
              </div>
            </TabsTrigger>
          </TabsList>
        </section>

        <section className="space-y-2">
          <h2 className="rhine-mono-tag flex items-center gap-2 border-b border-border/60 px-3 pb-1.5 text-[11px] font-semibold text-muted-foreground">
            <span className="h-1.5 w-1.5 shrink-0 bg-rhine-accent" aria-hidden="true" />
            <span className="truncate">{t('navigation.library')}</span>
          </h2>
          <div className="rhine-glass-card rhine-radius-card border border-border/80 px-3 py-3 text-sm text-muted-foreground">
            <div className="flex items-center gap-2 text-foreground">
              <BookOpen className="h-4 w-4" />
              <span>{t('library.title')}</span>
            </div>
            <p className="mt-2 leading-6">{t('favorites.noFavoritesHint')}</p>
          </div>
        </section>
      </div>
    </div>
  );
}

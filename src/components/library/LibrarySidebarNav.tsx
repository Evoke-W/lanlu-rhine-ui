'use client';

import { BookOpen, Heart, History } from 'lucide-react';
import { useLanguage } from '@/contexts/LanguageContext';
import { Badge } from '@/components/ui/badge';
import { TabsList, TabsTrigger } from '@/components/ui/tabs';
import { cn } from '@/lib/utils/utils';

interface LibrarySidebarNavProps {
  activeTab: 'favorites' | 'history';
  favoriteCount: number;
  historyCountLabel: string;
}

const baseTriggerClassName =
  'h-auto w-full justify-start border px-3 py-2.5 text-sm font-semibold shadow-none transition-[background-color,color,border-color,padding,box-shadow,border-radius] duration-[200ms] ease-[cubic-bezier(0.23,1,0.32,1)]';

const inactiveTriggerClassName =
  'rhine-glass-nav border-b-foreground/18 border-t-white/65 border-x-border/50 text-foreground/85 hover:text-foreground dark:border-t-white/10';

const activeTriggerClassName =
  'border-foreground/90 bg-foreground! text-background! shadow-[0_5px_12px_-8px_var(--shadow)]';

export function LibrarySidebarNav({ activeTab, favoriteCount, historyCountLabel }: LibrarySidebarNavProps) {
  const { t } = useLanguage();
  const isFavorites = activeTab === 'favorites';
  const isHistory = activeTab === 'history';

  return (
    <div className="h-full overflow-y-auto bg-transparent">
      <div className="space-y-6 px-4 pb-4">
        <section className="space-y-2">
          <h2 className="rhine-mono-tag flex items-center gap-2 border-b border-border/60 px-3 pb-1.5 text-[11px] font-semibold text-muted-foreground">
            <span className="h-1.5 w-1.5 shrink-0 bg-rhine-accent" aria-hidden="true" />
            <span className="truncate">{t('library.title')}</span>
          </h2>
          <TabsList className="flex h-auto min-h-0 w-full flex-col items-stretch gap-1.5 border-0 bg-transparent p-0">
            <TabsTrigger
              value="favorites"
              data-rhine-library-nav="true"
              className={cn(baseTriggerClassName, isFavorites ? activeTriggerClassName : inactiveTriggerClassName)}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Heart className="h-4 w-4 shrink-0" />
                  <span>{t('library.tabs.favorites')}</span>
                </div>
                <Badge
                  variant="secondary"
                  className={cn(
                    'rhine-radius-chip shrink-0 font-mono tabular-nums',
                    isFavorites && 'bg-background/18 text-background border-background/20'
                  )}
                >
                  {favoriteCount}
                </Badge>
              </div>
            </TabsTrigger>

            <TabsTrigger
              value="history"
              data-rhine-library-nav="true"
              className={cn(baseTriggerClassName, isHistory ? activeTriggerClassName : inactiveTriggerClassName)}
            >
              <div className="flex w-full items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <History className="h-4 w-4 shrink-0" />
                  <span>{t('library.tabs.history')}</span>
                </div>
                <Badge
                  variant="secondary"
                  className={cn(
                    'rhine-radius-chip shrink-0 font-mono tabular-nums',
                    isHistory && 'bg-background/18 text-background border-background/20'
                  )}
                >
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

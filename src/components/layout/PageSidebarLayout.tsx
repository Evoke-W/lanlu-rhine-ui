'use client';

import { useState, type ReactNode, type RefObject } from 'react';
import { ChevronLeft, Menu } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/contexts/LanguageContext';
import { playRhineSfx } from '@/lib/audio/rhine-sfx';
import { cn } from '@/lib/utils/utils';

interface PageSidebarLayoutProps {
  sidebar: ReactNode;
  children: ReactNode;
  sidebarClassName?: string;
  mainClassName?: string;
  contentClassName?: string;
  mainScrollRef?: RefObject<HTMLElement | null>;
  onMainScroll?: (scrollTop: number) => void;
}

export function PageSidebarLayout({
  sidebar,
  children,
  sidebarClassName,
  mainClassName,
  contentClassName,
  mainScrollRef,
  onMainScroll,
}: PageSidebarLayoutProps) {
  const { language } = useLanguage();
  const isZh = language === 'zh';
  const [sidebarOpen, setSidebarOpen] = useState(true);

  return (
    <div className="rhine-app-grid bg-background h-[calc(100dvh-var(--app-header-height,4rem))] overflow-hidden">
      <div className="flex h-full min-h-0">
        {/* Desktop Collapsible Rhine Terminal Left Rail: pure flex column so sidebar always scrolls cleanly */}
        <aside
          aria-hidden={!sidebarOpen}
          className={cn(
            'hidden h-full min-h-0 shrink-0 flex-col overflow-hidden transition-[width,opacity] duration-[280ms] lg:flex',
            sidebarOpen ? 'w-[276px] opacity-100' : 'pointer-events-none w-0 opacity-0',
            sidebarClassName
          )}
          style={{ transitionTimingFunction: 'cubic-bezier(0.32, 0.72, 0, 1)' }}
        >
          <div className="flex h-full min-h-0 w-[276px] flex-1 flex-col overflow-hidden">
            {/* Top Rhine Terminal Tab matching Settings "控制终端" */}
            <div className="rhine-console-tab-row mx-3 mt-3 flex shrink-0 items-end justify-between">
              <button
                type="button"
                data-sfx="none"
                onClick={() => {
                  playRhineSfx('panel-close');
                  setSidebarOpen(false);
                }}
                title={isZh ? '点击向左收回菜单变成“≡”' : 'Collapse sidebar left into ≡'}
                className="group rhine-radius-control inline-flex h-10 items-center gap-2 bg-foreground px-4 text-sm font-bold tracking-[0.04em] text-background transition-[background-color,color,transform,border-radius] duration-[150ms] ease-[cubic-bezier(0.23,1,0.32,1)] hover:bg-rhine-orange hover:text-[#111214] active:scale-[0.97]"
              >
                <span className="h-2 w-2 shrink-0 bg-rhine-accent group-hover:bg-[#111214]" aria-hidden="true" />
                <span>{isZh ? '档案导航' : 'ARCHIVE'}</span>
                <ChevronLeft className="ml-0.5 h-3.5 w-3.5 opacity-80 transition-transform duration-150 group-hover:-translate-x-0.5" />
              </button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{sidebar}</div>
          </div>
        </aside>

        <main
          ref={mainScrollRef}
          onScroll={onMainScroll ? (e) => onMainScroll(e.currentTarget.scrollTop) : undefined}
          className={cn(
            'relative flex-1 min-w-0 min-h-0 overflow-y-auto pb-[calc(env(safe-area-inset-bottom)+0.75rem)] lg:pb-2',
            mainClassName
          )}
        >
          {/* Floating compact "≡" restore button when left rail is collapsed on desktop */}
          {!sidebarOpen ? (
            <Button
              type="button"
              variant="outline"
              size="icon"
              data-sfx="none"
              onClick={() => {
                playRhineSfx('panel-open');
                setSidebarOpen(true);
              }}
              aria-label={isZh ? '展开左侧档案导航' : 'Expand archive navigation'}
              title={isZh ? '展开档案导航' : 'Expand Navigation'}
              className="rhine-glass-panel rhine-radius-control sticky left-3 top-3 z-30 hidden h-9 w-9 border-foreground/30 text-foreground shadow-sm hover:border-foreground hover:bg-foreground hover:text-background lg:inline-flex"
            >
              <Menu className="h-4 w-4" />
            </Button>
          ) : null}
          <div className={cn('px-4 pt-4 pb-2', contentClassName)}>{children}</div>
        </main>
      </div>
    </div>
  );
}

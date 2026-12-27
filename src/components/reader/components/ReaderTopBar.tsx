import { Button } from '@/components/ui/button';
import { ThemeButton } from '@/components/theme/theme-toggle';
import { RhineDecodeTitle } from '@/components/rhine-ui/RhineDecodeTitle';
import { ArrowLeft, FileText, Menu } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';

export function ReaderTopBar({
  showToolbar,
  enterDelayMs = 0,
  archiveTitle,
  onBack,
  onOpenArchiveDetail,
  onToggleSidebar,
  onToggleReadingMode,
  readingModeIcon,
  readingModeText,
  t,
}: {
  showToolbar: boolean;
  enterDelayMs?: number;
  archiveTitle: string;
  onBack: () => void;
  onOpenArchiveDetail?: () => void;
  onToggleSidebar: () => void;
  onToggleReadingMode: () => void;
  readingModeIcon: ReactNode;
  readingModeText: string;
  t: (key: string) => string;
}) {
  const barRef = useRef<HTMLDivElement | null>(null);
  const [glassTransitioning, setGlassTransitioning] = useState(false);

  useLayoutEffect(() => {
    setGlassTransitioning(true);
    const timer = window.setTimeout(() => {
      setGlassTransitioning(false);
    }, (showToolbar ? enterDelayMs + 420 : 340));
    return () => window.clearTimeout(timer);
  }, [showToolbar, enterDelayMs]);

  useEffect(() => {
    const el = barRef.current;
    if (!el) return;
    const stage = el.closest('.rhine-reader-stage') as HTMLElement | null;
    if (!stage) return;
    const syncHeight = () => {
      if (el.offsetHeight > 0) {
        stage.style.setProperty('--reader-topbar-h', `${el.offsetHeight}px`);
      }
    };
    syncHeight();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(syncHeight);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  return (
    <div
      ref={barRef}
      data-reader-overlay="true"
      data-rhine-glass-expanding={glassTransitioning ? 'true' : undefined}
      aria-hidden={!showToolbar}
      className={`
        rhine-glass-overlay rhine-glass-bar absolute inset-x-0 top-0 z-40
        border-b border-border/90
        ${showToolbar ? 'pointer-events-auto' : 'pointer-events-none'}
      `}
      style={{
        transform: showToolbar ? 'translate3d(0, 0, 0)' : 'translate3d(0, calc(-100% - 24px), 0)',
        transition: showToolbar
          ? `transform 380ms cubic-bezier(0.22, 1, 0.36, 1) ${enterDelayMs}ms`
          : 'transform 300ms cubic-bezier(0.32, 0.72, 0, 1)',
      }}
    >
      <div className="h-[2px] w-full bg-border/60">
        <div className="h-full w-20 bg-rhine-accent" />
      </div>
      <div className="p-2 sm:p-3 transition-[padding] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]">
        <div className="flex items-center justify-between gap-2">
          <div className="flex shrink-0 items-center gap-1 sm:gap-1.5 transition-[gap] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]">
            <Button
              variant="ghost"
              size="sm"
              className="rhine-radius-control h-8 gap-0 border border-border/80 bg-card/60 px-2 text-foreground hover:border-border hover:bg-accent hover:text-foreground pointer-events-auto relative z-50 sm:h-9 sm:px-3 transition-[height,padding,background-color,color,border-color,transform] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]"
              onClick={onBack}
              aria-label={t('reader.back')}
              title={t('reader.back')}
            >
              <ArrowLeft className="h-4 w-4 shrink-0" />
              <span className="rhine-pill-label-collapse">
                <span className="rhine-pill-label-inner">
                  <span className="inline-block pl-1.5 text-xs font-semibold tracking-[0.06em] uppercase">
                    {t('reader.back')}
                  </span>
                </span>
              </span>
            </Button>

            <ThemeButton className="rhine-radius-control h-8 w-8 sm:h-9 sm:w-9" />

            {onOpenArchiveDetail ? (
              <Button
                variant="ghost"
                size="icon"
                data-testid="reader-topbar-detail-btn"
                onClick={onOpenArchiveDetail}
                className="rhine-radius-control h-8 w-8 border border-transparent text-muted-foreground hover:border-border hover:bg-accent hover:text-foreground sm:h-9 sm:w-9 transition-[width,height,background-color,color,border-color,transform] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]"
                title={t('common.details')}
                aria-label={t('common.details')}
              >
                <FileText className="h-4 w-4 sm:h-[18px] sm:w-[18px]" />
              </Button>
            ) : null}

            <Button
              variant="ghost"
              size="icon"
              onClick={onToggleSidebar}
              className="rhine-radius-control h-8 w-8 border border-transparent text-muted-foreground hover:border-border hover:bg-accent hover:text-foreground sm:h-9 sm:w-9 transition-[width,height,background-color,color,border-color,transform] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]"
              title={t('reader.navigation')}
            >
              <Menu className="h-4 w-4 sm:h-5 sm:w-5" />
            </Button>
          </div>

          {archiveTitle && (
            <div className="flex items-center justify-center flex-1 min-w-0 px-2 sm:px-4 transition-[padding] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]">
              <h1
                className="rhine-field w-full max-w-full text-xs sm:text-sm font-bold text-foreground truncate text-center"
                title={archiveTitle}
              >
                <RhineDecodeTitle text={archiveTitle} duration={280} scrambleAll />
              </h1>
            </div>
          )}

          <Button
            variant="ghost"
            size="sm"
            onClick={onToggleReadingMode}
            className="rhine-radius-control h-8 shrink-0 gap-0 border border-border/80 bg-card/75 px-2 text-foreground hover:border-border hover:bg-accent hover:text-foreground sm:h-9 sm:px-3 transition-[height,padding,background-color,color,border-color,transform] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]"
            title={readingModeText}
            aria-label={readingModeText}
          >
            <span className="inline-flex shrink-0 items-center justify-center">{readingModeIcon}</span>
            <span className="rhine-pill-label-collapse">
              <span className="rhine-pill-label-inner">
                <span className="inline-block pl-1.5 text-xs font-semibold tracking-[0.06em] uppercase">
                  {readingModeText}
                </span>
              </span>
            </span>
          </Button>
        </div>
      </div>
    </div>
  );
}

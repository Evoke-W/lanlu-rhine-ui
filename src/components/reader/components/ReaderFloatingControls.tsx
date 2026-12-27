import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Slider } from '@/components/ui/slider';
import { RhineSpringRulerSlider } from '@/components/reader/components/RhineSpringRulerSlider';
import { cn } from '@/lib/utils/utils';
import {
  Heart,
  Download,
  Loader2,
  Pause,
  Play,
  Rewind,
  FastForward,
  ChevronLeft,
  ChevronRight,
  Volume2,
  VolumeX,
  SlidersHorizontal,
  Book,
  ListVideo,
  Captions,
  Music2,
  Check,
} from 'lucide-react';
import {
  ReaderSettingsSheet,
  type ReaderMediaSourceOption,
  type ReaderSettingButton,
} from '@/components/reader/components/ReaderSettingsSheet';
import type { ArchiveMetadata } from '@/types/archive';
import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import type React from 'react';

export type ReaderProgressLane = {
  id: string;
  kind: 'book' | 'video' | 'audio';
  icon: React.ComponentType<{ className?: string }>;
  label: string;
  value: number;
  min?: number;
  max: number;
  step?: number;
  valueText?: string;
  onChange: (value: number) => void;
  isPlaying?: boolean;
  isMuted?: boolean;
  volume?: number;
  /** 已缓冲比例（0~1） */
  buffered?: number;
  onTogglePlay?: () => void;
  onSeekRelative?: (deltaSeconds: number) => void;
  onToggleMute?: () => void;
  onVolumeChange?: (value: number) => void;
  sourceOptions?: ReaderMediaSourceOption[];
  activeSourceIndex?: number;
  onSourceChange?: (value: number) => void;
  subtitleOptions?: ReaderMediaSourceOption[];
  activeSubtitleIndexes?: number[];
  onSubtitleChange?: (value: number) => void;
  lyricsOptions?: ReaderMediaSourceOption[];
  activeLyricsIndexes?: number[];
  onLyricsChange?: (value: number) => void;
};

const morphTransition = 'transition-[width,height,padding,margin,gap,background-color,color,border-color,transform] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]';
const actionButtonClass = cn(
  'rounded-none h-8 w-8 sm:h-10 sm:w-10 p-0 active:scale-95 text-foreground hover:bg-rhine-accent hover:text-rhine-accent-foreground',
  morphTransition
);
const laneToggleButtonClass = cn(
  'rhine-chamfer-sm h-7 w-7 sm:h-9 sm:w-9 shrink-0 p-0 border border-border/80 bg-background/60 text-foreground hover:bg-accent hover:border-foreground',
  morphTransition
);
const activeLaneToggleButtonClass =
  'bg-rhine-accent text-rhine-accent-foreground border-foreground shadow-xs hover:bg-rhine-accent/90';
const inlineStepButtonClass = cn(
  'rounded-full h-6 w-6 sm:h-8 sm:w-8 shrink-0 p-0 text-foreground/80 hover:bg-transparent hover:border-transparent hover:shadow-none hover:text-foreground active:scale-95',
  morphTransition
);
const inlineMediaIconButtonClass = cn(
  'rounded-full h-7 w-7 sm:h-8 sm:w-8 shrink-0 p-0 text-foreground/80 hover:bg-transparent hover:border-transparent hover:shadow-none hover:text-foreground active:scale-95',
  morphTransition
);

function isMediaLane(
  lane: ReaderProgressLane | null | undefined
): lane is ReaderProgressLane & { kind: 'audio' | 'video' } {
  return lane?.kind === 'audio' || lane?.kind === 'video';
}

export function ReaderFloatingControls({
  showToolbar,
  enterDelayMs = 0,
  currentPage,
  totalPages,
  onChangePage,
  progressLanes,
  expandedLaneId,
  onToggleLane,
  settingsOpen,
  onSettingsOpenChange,
  archiveTitle,
  archiveMetadata,
  metadataTags,
  id,
  onNavigateToArchive,
  settingButtons,
  autoPlayMode,
  autoPlayInterval,
  onAutoPlayIntervalChange,
  preloadCount,
  onPreloadCountChange,
  isFavorited,
  onToggleFavorite,
  onDownloadCurrentPage,
  canDownloadCurrentPage = false,
  isDownloadingPage = false,
  t,
}: {
  showToolbar: boolean;
  enterDelayMs?: number;
  currentPage: number;
  totalPages: number;
  onChangePage: (page: number) => void;
  progressLanes: ReaderProgressLane[];
  expandedLaneId: string | null;
  onToggleLane: (laneId: string) => void;
  settingsOpen: boolean;
  onSettingsOpenChange: (open: boolean) => void;
  archiveTitle: string;
  archiveMetadata: ArchiveMetadata | null;
  metadataTags: string[];
  id: string | null;
  onNavigateToArchive: () => void;
  settingButtons: ReaderSettingButton[];
  autoPlayMode: boolean;
  autoPlayInterval: number;
  onAutoPlayIntervalChange: (seconds: number) => void;
  preloadCount: number;
  onPreloadCountChange: (count: number) => void;
  isFavorited: boolean;
  onToggleFavorite: (e?: React.MouseEvent) => void;
  onDownloadCurrentPage?: () => void;
  canDownloadCurrentPage?: boolean;
  isDownloadingPage?: boolean;
  t: (key: string) => string;
}) {
  const [isMobile, setIsMobile] = useState(false);
  const [mediaSheetOpen, setMediaSheetOpen] = useState(false);
  const [glassTransitioning, setGlassTransitioning] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mql = window.matchMedia('(max-width: 639px)');
    const onChange = (event: MediaQueryListEvent) => setIsMobile(event.matches);
    setIsMobile(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  // Suspend SVG chromatic dispersion during slide-in/out & breakpoint morph BEFORE browser paint
  // so pure GPU frosted blur renders on Frame 0 with zero transparent -> frosted pop-in delay.
  useLayoutEffect(() => {
    setGlassTransitioning(true);
    const timer = window.setTimeout(() => {
      setGlassTransitioning(false);
    }, showToolbar ? enterDelayMs + 420 : 340);
    return () => window.clearTimeout(timer);
  }, [showToolbar, enterDelayMs, isMobile]);

  const fallbackBookLane = useMemo<ReaderProgressLane>(
    () => ({
      id: 'book',
      kind: 'book',
      icon: Book,
      label: t('reader.navigation'),
      value: currentPage,
      min: 0,
      max: Math.max(0, totalPages - 1),
      step: 1,
      valueText: `${currentPage + 1}/${totalPages}`,
      onChange: (value: number) => onChangePage(Math.round(value)),
    }),
    [currentPage, totalPages, onChangePage, t]
  );
  const resolvedLanes = useMemo(
    () => (progressLanes.length > 0 ? progressLanes : [fallbackBookLane]),
    [progressLanes, fallbackBookLane]
  );
  const resolvedActiveLane = useMemo(
    () => resolvedLanes.find((lane) => lane.id === expandedLaneId) ?? resolvedLanes[0] ?? null,
    [expandedLaneId, resolvedLanes]
  );
  const isActiveMediaLane = isMediaLane(resolvedActiveLane);

  useEffect(() => {
    if (!isActiveMediaLane) {
      setMediaSheetOpen(false);
    }
  }, [isActiveMediaLane]);

  useEffect(() => {
    if (!isMobile) {
      setMediaSheetOpen(false);
    }
  }, [isMobile]);

  // Apply slide transform directly on each `.rhine-glass-overlay` pill at opacity: 1 (NEVER on an ancestor
  // wrapper and NEVER animating opacity), preventing Chromium Backdrop Root isolation and guaranteeing
  // instant frosted glass from Frame 0.
  const pillTransform = showToolbar
    ? 'translate3d(0, 0, 0)'
    : 'translate3d(0, calc(100% + env(safe-area-inset-bottom, 0px) + 64px), 0)';
  const pillTransformTransition = showToolbar
    ? `transform 380ms cubic-bezier(0.22, 1, 0.36, 1) ${enterDelayMs}ms`
    : 'transform 300ms cubic-bezier(0.32, 0.72, 0, 1)';
  const mainPillStyle: React.CSSProperties = {
    transform: pillTransform,
    transition: `${pillTransformTransition}, padding 300ms cubic-bezier(0.23, 1, 0.32, 1), border-radius 300ms cubic-bezier(0.23, 1, 0.32, 1)`,
  };
  const sidePillStyle: React.CSSProperties = {
    transform: pillTransform,
    transition: `${pillTransformTransition}, border-radius 300ms cubic-bezier(0.23, 1, 0.32, 1)`,
  };

  return (
    <>
      <div
        data-reader-overlay="true"
        data-rhine-glass-expanding={glassTransitioning ? 'true' : undefined}
        aria-hidden={!showToolbar}
        className="pointer-events-none absolute inset-x-0 bottom-0 z-50 flex justify-center px-3 pb-[calc(env(safe-area-inset-bottom,0px)+12px)] sm:px-4 sm:pb-[calc(env(safe-area-inset-bottom,0px)+32px)] transition-[padding] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]"
      >
        <div
          data-testid="reader-mobile-bottom-row"
          className={cn(
            'flex w-full items-center gap-1.5 sm:gap-3 transition-[max-width,gap] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]',
            isActiveMediaLane ? 'max-w-[780px]' : 'max-w-[630px]'
          )}
        >
          {resolvedActiveLane ? (
            <div
              data-testid="reader-progress-pill"
              className={cn(
                'rhine-glass-overlay rhine-glass-bar rhine-radius-panel relative min-w-0 flex-1 overflow-visible border border-border/90 border-t-2 border-t-rhine-accent px-1.5 py-1.5 sm:px-3.5 sm:py-2.5',
                showToolbar ? 'pointer-events-auto' : 'pointer-events-none'
              )}
              style={mainPillStyle}
            >
              <div className="relative z-10 flex min-w-0 items-center gap-1 sm:gap-2.5 transition-[gap] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]">
                {resolvedLanes.map((lane) => {
                  const Icon = lane.icon;
                  const isExpanded = resolvedActiveLane.id === lane.id;
                  const laneIsMedia = isMediaLane(lane);

                  return (
                    <div
                      key={lane.id}
                      className={cn(
                        'flex min-w-0 items-center gap-1 transition-[gap] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]',
                        isExpanded && 'flex-1'
                      )}
                    >
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => onToggleLane(lane.id)}
                        className={cn(
                          laneToggleButtonClass,
                          isExpanded && activeLaneToggleButtonClass
                        )}
                        title={lane.label}
                      >
                        <Icon className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                      </Button>

                      <div
                        className={cn(
                          'flex min-w-0 items-center gap-1 sm:gap-2 origin-left transition-[max-width,opacity,transform,gap] duration-250 ease-out',
                          isExpanded
                            ? 'flex-1 overflow-visible opacity-100 scale-100'
                            : 'max-w-0 overflow-hidden opacity-0 scale-95 pointer-events-none'
                        )}
                      >
                        {laneIsMedia ? (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={lane.onTogglePlay}
                              className={cn(inlineMediaIconButtonClass, 'text-foreground')}
                              title={lane.isPlaying ? 'Pause' : 'Play'}
                            >
                              {lane.isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                            </Button>

                            {/* Desktop-only seek controls: smoothly collapse on narrow widths */}
                            <div className="rhine-pill-label-collapse shrink-0">
                              <div className="rhine-pill-label-inner flex items-center gap-0.5">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => lane.onSeekRelative?.(-5)}
                                  className={inlineMediaIconButtonClass}
                                  title="Back 5s"
                                >
                                  <Rewind className="h-4 w-4" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => lane.onSeekRelative?.(5)}
                                  className={inlineMediaIconButtonClass}
                                  title="Forward 5s"
                                >
                                  <FastForward className="h-4 w-4" />
                                </Button>
                              </div>
                            </div>

                            <div className="flex min-w-0 flex-1 items-center">
                              <RhineSpringRulerSlider
                                value={lane.value}
                                min={lane.min ?? 0}
                                max={Math.max(lane.min ?? 0, lane.max)}
                                step={lane.step ?? 1}
                                bufferedPercent={lane.buffered}
                                onChange={(val) => lane.onChange(val)}
                                ariaLabel={lane.label}
                                className="w-full min-w-0 flex-1 px-1.5 sm:px-2.5"
                              />
                            </div>

                            <span className="rhine-field shrink-0 whitespace-nowrap text-right text-[11px] sm:text-xs font-bold tabular-nums text-foreground sm:min-w-[84px] sm:border-l sm:border-border/80 sm:pl-2 transition-[padding,font-size] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]">
                              {lane.valueText ??
                                `${String(Math.round(lane.value)).padStart(2, '0')} / ${String(Math.round(lane.max)).padStart(2, '0')}`}
                            </span>

                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={lane.onToggleMute}
                              className={inlineMediaIconButtonClass}
                              title={lane.isMuted ? 'Unmute' : 'Mute'}
                            >
                              {lane.isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                            </Button>

                            {/* Mobile-only sheet trigger: smoothly collapses on wide screens */}
                            <div className="inline-grid grid-cols-[1fr] sm:grid-cols-[0fr] opacity-100 sm:opacity-0 sm:pointer-events-none shrink-0 transition-[grid-template-columns,opacity] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]">
                              <div className="min-w-0 overflow-hidden">
                                <Button
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => setMediaSheetOpen(true)}
                                  className={inlineMediaIconButtonClass}
                                  title="More controls"
                                >
                                  <SlidersHorizontal className="h-4 w-4" />
                                </Button>
                              </div>
                            </div>

                            {/* Desktop-only volume + track popovers: smoothly collapse on narrow widths */}
                            <div className="rhine-pill-label-collapse shrink-0">
                              <div className="rhine-pill-label-inner">
                                <div className="flex items-center gap-1.5 pl-1">
                                <Slider
                                  value={[Math.max(0, Math.min(1, lane.volume ?? 1))]}
                                  onValueChange={(value) => lane.onVolumeChange?.(value[0])}
                                  max={1}
                                  min={0}
                                  step={0.01}
                                  className="w-20 h-2"
                                />
                                {lane.sourceOptions && lane.sourceOptions.length > 1 ? (
                                  <Popover>
                                    <PopoverTrigger asChild>
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        className={inlineMediaIconButtonClass}
                                        title="Switch source"
                                      >
                                        <ListVideo className="h-4 w-4" />
                                      </Button>
                                    </PopoverTrigger>
                                    <PopoverContent align="end" className="w-72 rounded-xl p-2">
                                      <div className="space-y-1">
                                        {lane.sourceOptions.map((option) => (
                                          <Button
                                            key={`${lane.id}-popover-source-${option.value}`}
                                            type="button"
                                            variant={lane.activeSourceIndex === option.value ? 'default' : 'ghost'}
                                            size="sm"
                                            className="w-full justify-start rounded-lg"
                                            onClick={() => lane.onSourceChange?.(option.value)}
                                          >
                                            <span className="truncate">{option.label}</span>
                                          </Button>
                                        ))}
                                      </div>
                                    </PopoverContent>
                                  </Popover>
                                ) : null}
                                {lane.subtitleOptions && lane.subtitleOptions.length > 0 ? (
                                  <Popover>
                                    <PopoverTrigger asChild>
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        className={cn(
                                          inlineMediaIconButtonClass,
                                          (lane.activeSubtitleIndexes?.length ?? 0) > 0
                                            ? 'text-foreground'
                                            : 'text-foreground/80'
                                        )}
                                        title="Switch subtitle"
                                      >
                                        <Captions className="h-4 w-4" />
                                      </Button>
                                    </PopoverTrigger>
                                    <PopoverContent align="end" className="w-72 rounded-xl p-2">
                                      <div className="space-y-1">
                                        {lane.subtitleOptions.map((option) => {
                                          const isSelected = (lane.activeSubtitleIndexes ?? []).includes(option.value);
                                          return (
                                            <Button
                                              key={`${lane.id}-popover-subtitle-${option.value}`}
                                              type="button"
                                              variant={isSelected ? 'default' : 'ghost'}
                                              size="sm"
                                              className="w-full justify-start rounded-lg"
                                              onClick={() => lane.onSubtitleChange?.(option.value)}
                                            >
                                              <Check
                                                className={cn(
                                                  'w-4 h-4 mr-2',
                                                  isSelected ? 'opacity-100' : 'opacity-0'
                                                )}
                                              />
                                              <span className="truncate">{option.label}</span>
                                            </Button>
                                          );
                                        })}
                                      </div>
                                    </PopoverContent>
                                  </Popover>
                                ) : null}
                                {lane.lyricsOptions && lane.lyricsOptions.length > 0 ? (
                                  <Popover>
                                    <PopoverTrigger asChild>
                                      <Button
                                        variant="ghost"
                                        size="sm"
                                        className={cn(
                                          inlineMediaIconButtonClass,
                                          (lane.activeLyricsIndexes?.length ?? 0) > 0
                                            ? 'text-foreground'
                                            : 'text-foreground/80'
                                        )}
                                        title="Switch lyrics"
                                      >
                                        <Music2 className="h-4 w-4" />
                                      </Button>
                                    </PopoverTrigger>
                                    <PopoverContent align="end" className="w-72 rounded-xl p-2">
                                      <div className="space-y-1">
                                        {lane.lyricsOptions.map((option) => {
                                          const isSelected = (lane.activeLyricsIndexes ?? []).includes(option.value);
                                          return (
                                            <Button
                                              key={`${lane.id}-popover-lyrics-${option.value}`}
                                              type="button"
                                              variant={isSelected ? 'default' : 'ghost'}
                                              size="sm"
                                              className="w-full justify-start rounded-lg"
                                              onClick={() => lane.onLyricsChange?.(option.value)}
                                            >
                                              <Check
                                                className={cn(
                                                  'w-4 h-4 mr-2',
                                                  isSelected ? 'opacity-100' : 'opacity-0'
                                                )}
                                              />
                                              <span className="truncate">{option.label}</span>
                                            </Button>
                                          );
                                        })}
                                      </div>
                                    </PopoverContent>
                                  </Popover>
                                ) : null}
                                </div>
                              </div>
                            </div>
                          </>
                        ) : (
                          <>
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => onChangePage(currentPage - 1)}
                              disabled={currentPage <= 0}
                              className={inlineStepButtonClass}
                              title={t('reader.prevPage')}
                            >
                              <ChevronLeft className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                            </Button>

                            <div className="relative flex min-w-0 flex-1 items-center">
                              <RhineSpringRulerSlider
                                value={lane.value}
                                min={lane.min ?? 0}
                                max={Math.max(lane.min ?? 0, lane.max)}
                                step={lane.step ?? 1}
                                onChange={(val) => lane.onChange(val)}
                                formatPreview={(val) =>
                                  `P.${String(Math.round(val) + 1).padStart(2, '0')}/${String(Math.max(1, totalPages)).padStart(2, '0')}`
                                }
                                ariaLabel={lane.label}
                                className="w-full min-w-0 flex-1 px-1.5 sm:px-2.5"
                              />
                            </div>

                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => onChangePage(currentPage + 1)}
                              disabled={currentPage + 1 >= totalPages}
                              className={inlineStepButtonClass}
                              title={t('reader.nextPage')}
                            >
                              <ChevronRight className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                            </Button>

                            <span className="rhine-field shrink-0 whitespace-nowrap text-right text-[11px] sm:text-xs font-bold tabular-nums text-foreground sm:min-w-[54px] sm:border-l sm:border-border/80 sm:pl-2 transition-[padding,font-size] duration-300 ease-[cubic-bezier(0.23,1,0.32,1)]">
                              {String(currentPage + 1).padStart(2, '0')}/
                              {String(Math.max(1, totalPages)).padStart(2, '0')}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : null}

          <div
            className={cn(
              'rhine-glass-overlay rhine-radius-control shrink-0 overflow-hidden border border-border/90 p-0',
              showToolbar ? 'pointer-events-auto' : 'pointer-events-none'
            )}
            style={sidePillStyle}
          >
            <ReaderSettingsSheet
              open={settingsOpen}
              onOpenChange={onSettingsOpenChange}
              archiveTitle={archiveTitle}
              archiveMetadata={archiveMetadata}
              metadataTags={metadataTags}
              id={id}
              onNavigateToArchive={onNavigateToArchive}
              settingButtons={settingButtons}
              autoPlayMode={autoPlayMode}
              autoPlayInterval={autoPlayInterval}
              onAutoPlayIntervalChange={onAutoPlayIntervalChange}
              preloadCount={preloadCount}
              onPreloadCountChange={onPreloadCountChange}
              mediaSourceOptions={isActiveMediaLane ? resolvedActiveLane.sourceOptions : undefined}
              activeMediaSourceIndex={isActiveMediaLane ? resolvedActiveLane.activeSourceIndex : undefined}
              onMediaSourceChange={isActiveMediaLane ? resolvedActiveLane.onSourceChange : undefined}
              subtitleOptions={isActiveMediaLane ? resolvedActiveLane.subtitleOptions : undefined}
              activeSubtitleIndexes={isActiveMediaLane ? resolvedActiveLane.activeSubtitleIndexes : undefined}
              onSubtitleChange={isActiveMediaLane ? resolvedActiveLane.onSubtitleChange : undefined}
              lyricsOptions={isActiveMediaLane ? resolvedActiveLane.lyricsOptions : undefined}
              activeLyricsIndexes={isActiveMediaLane ? resolvedActiveLane.activeLyricsIndexes : undefined}
              onLyricsChange={isActiveMediaLane ? resolvedActiveLane.onLyricsChange : undefined}
              t={t}
            />
          </div>

          {onDownloadCurrentPage ? (
            <div
              className={cn(
                'rhine-glass-overlay rounded-full shrink-0 overflow-hidden border border-border/90 p-0',
                showToolbar ? 'pointer-events-auto' : 'pointer-events-none'
              )}
              style={sidePillStyle}
            >
              <Button
                variant="ghost"
                size="sm"
                data-testid="reader-download-page-btn"
                onClick={onDownloadCurrentPage}
                disabled={!canDownloadCurrentPage || isDownloadingPage}
                className={actionButtonClass}
                title={t('reader.downloadPage')}
                aria-label={t('reader.downloadPage')}
              >
                {isDownloadingPage ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Download className="h-4 w-4" />
                )}
              </Button>
            </div>
          ) : null}

          <div
            className={cn(
              'rhine-glass-overlay rhine-radius-control shrink-0 overflow-hidden border border-border/90 p-0',
              showToolbar ? 'pointer-events-auto' : 'pointer-events-none'
            )}
            style={sidePillStyle}
          >
            <Button
              variant="ghost"
              size="sm"
              onClick={onToggleFavorite}
              aria-pressed={isFavorited}
              className={actionButtonClass}
              title={isFavorited ? t('common.unfavorite') : t('reader.favorite')}
            >
              <Heart
                className={`h-4 w-4 transition-transform duration-200 ${isFavorited ? 'scale-105' : ''}`}
                fill={isFavorited ? 'hsl(var(--rhine-accent))' : 'none'}
                stroke="currentColor"
                strokeWidth={2.1}
              />
            </Button>
          </div>
        </div>
      </div>

      <Sheet open={mediaSheetOpen} onOpenChange={setMediaSheetOpen}>
        <SheetContent
          side="bottom"
          className="flex flex-col rounded-t-2xl border-x-0 px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)] pt-3 sm:hidden"
          showCloseButton={false}
        >
          <div className="mx-auto mb-1 h-1.5 w-12 rounded-full bg-muted" />
          <SheetHeader className="space-y-1 text-left">
            <SheetTitle className="text-base">{resolvedActiveLane?.label ?? 'Media controls'}</SheetTitle>
          </SheetHeader>

          {isActiveMediaLane ? (
            <div className="mt-4 space-y-4">
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={resolvedActiveLane.onTogglePlay}
                  className="h-10 rounded-full px-4"
                >
                  {resolvedActiveLane.isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                  <span>{resolvedActiveLane.isPlaying ? 'Pause' : 'Play'}</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => resolvedActiveLane.onSeekRelative?.(-5)}
                  className="h-10 rounded-full px-4"
                >
                  <Rewind className="h-4 w-4" />
                  <span>-5s</span>
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => resolvedActiveLane.onSeekRelative?.(5)}
                  className="h-10 rounded-full px-4"
                >
                  <FastForward className="h-4 w-4" />
                  <span>+5s</span>
                </Button>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3 text-sm font-medium">
                  <span className="text-muted-foreground">Timeline</span>
                  <span className="tabular-nums text-foreground/90">{resolvedActiveLane.valueText}</span>
                </div>
                <Slider
                  value={[resolvedActiveLane.value]}
                  onValueChange={(value) => resolvedActiveLane.onChange(value[0])}
                  max={Math.max(resolvedActiveLane.min ?? 0, resolvedActiveLane.max)}
                  min={resolvedActiveLane.min ?? 0}
                  step={resolvedActiveLane.step ?? 1}
                  className="h-2"
                  bufferedPercent={resolvedActiveLane.buffered}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3 text-sm font-medium">
                  <span className="text-muted-foreground">Volume</span>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={resolvedActiveLane.onToggleMute}
                    className="h-9 rounded-full px-3 text-foreground/80"
                  >
                    {resolvedActiveLane.isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
                  </Button>
                </div>
                <Slider
                  value={[Math.max(0, Math.min(1, resolvedActiveLane.volume ?? 1))]}
                  onValueChange={(value) => resolvedActiveLane.onVolumeChange?.(value[0])}
                  max={1}
                  min={0}
                  step={0.01}
                  className="h-2"
                />
              </div>

              {resolvedActiveLane.subtitleOptions && resolvedActiveLane.subtitleOptions.length > 0 ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-3 text-sm font-medium">
                    <span className="text-muted-foreground">Subtitle</span>
                    <span className="text-xs text-muted-foreground">
                      {(resolvedActiveLane.activeSubtitleIndexes?.length ?? 0) > 0
                        ? `${resolvedActiveLane.activeSubtitleIndexes?.length || 0}/${resolvedActiveLane.subtitleOptions.length}`
                        : 'Off'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {resolvedActiveLane.subtitleOptions.map((option) => {
                      const isSelected = (resolvedActiveLane.activeSubtitleIndexes ?? []).includes(option.value);
                      return (
                        <Button
                          key={`media-subtitle-${option.value}`}
                          type="button"
                          variant={isSelected ? 'default' : 'outline'}
                          size="sm"
                          className="rounded-lg"
                          onClick={() => resolvedActiveLane.onSubtitleChange?.(option.value)}
                        >
                          <Check className={cn('w-3 h-3 mr-1', isSelected ? 'opacity-100' : 'opacity-0')} />
                          <span className="max-w-[14rem] truncate">{option.label}</span>
                        </Button>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {resolvedActiveLane.lyricsOptions && resolvedActiveLane.lyricsOptions.length > 0 ? (
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-3 text-sm font-medium">
                    <span className="text-muted-foreground">Lyrics</span>
                    <span className="text-xs text-muted-foreground">
                      {(resolvedActiveLane.activeLyricsIndexes?.length ?? 0) > 0
                        ? `${resolvedActiveLane.activeLyricsIndexes?.length || 0}/${resolvedActiveLane.lyricsOptions.length}`
                        : 'Off'}
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {resolvedActiveLane.lyricsOptions.map((option) => {
                      const isSelected = (resolvedActiveLane.activeLyricsIndexes ?? []).includes(option.value);
                      return (
                        <Button
                          key={`media-lyrics-${option.value}`}
                          type="button"
                          variant={isSelected ? 'default' : 'outline'}
                          size="sm"
                          className="rounded-lg"
                          onClick={() => resolvedActiveLane.onLyricsChange?.(option.value)}
                        >
                          <Check className={cn('w-3 h-3 mr-1', isSelected ? 'opacity-100' : 'opacity-0')} />
                          <span className="max-w-[14rem] truncate">{option.label}</span>
                        </Button>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </SheetContent>
      </Sheet>
    </>
  );
}

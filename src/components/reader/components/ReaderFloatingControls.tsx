import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Slider } from '@/components/ui/slider';
import { RhineSpringRulerSlider } from '@/components/reader/components/RhineSpringRulerSlider';
import { cn } from '@/lib/utils/utils';
import { Heart, Pause, Play, Rewind, FastForward, ChevronLeft, ChevronRight, Volume2, VolumeX, SlidersHorizontal, Book, ListVideo, Captions, Music2, Check } from 'lucide-react';
import { ReaderSettingsSheet, type ReaderMediaSourceOption, type ReaderSettingButton } from '@/components/reader/components/ReaderSettingsSheet';
import type { ArchiveMetadata } from '@/types/archive';
import { useEffect, useMemo, useState } from 'react';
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

const floatingSurfaceClass = 'rhine-glass-overlay rhine-radius-control border border-border/90';
const desktopIconButtonClass =
  'rounded-none h-10 w-10 p-0 transition-[background-color,color,transform] duration-150 ease-out active:scale-95 text-foreground hover:bg-rhine-accent hover:text-rhine-accent-foreground';
const mobileActionButtonClass =
  'rounded-none h-9 w-9 p-0 text-foreground hover:bg-rhine-accent hover:text-rhine-accent-foreground active:scale-95';
const laneToggleButtonClass =
  'rhine-chamfer-sm h-9 w-9 p-0 border border-border/80 bg-background/60 text-foreground transition-all duration-150 ease-out hover:bg-accent hover:border-foreground';
const mobileLaneToggleButtonClass =
  'rhine-chamfer-sm h-8 w-8 shrink-0 p-0 border border-border/80 bg-background/60 text-foreground transition-all duration-150 ease-out hover:bg-accent hover:border-foreground';
const mobileMediaButtonClass =
  'rhine-chamfer-sm h-7 w-7 shrink-0 p-0 text-foreground hover:bg-accent active:scale-95';
const mobileFloatingPanelClass =
  'rhine-glass-overlay rhine-radius-panel relative overflow-hidden border px-1.5 py-1.5 border-border/90';
const activeLaneToggleButtonClass =
  'bg-rhine-accent text-rhine-accent-foreground border-foreground shadow-xs hover:bg-rhine-accent/90';

function isMediaLane(
  lane: ReaderProgressLane | null | undefined
): lane is ReaderProgressLane & { kind: 'audio' | 'video' } {
  return lane?.kind === 'audio' || lane?.kind === 'video';
}

function MobileBookControls({
  currentPage,
  totalPages,
  onChangePage,
}: {
  currentPage: number;
  totalPages: number;
  onChangePage: (page: number) => void;
}) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1">
      <Button
        variant="ghost"
        size="sm"
        onClick={() => onChangePage(currentPage - 1)}
        disabled={currentPage <= 0}
        className={mobileMediaButtonClass}
        title="Previous page"
      >
        <ChevronLeft className="h-3.5 w-3.5" />
      </Button>
      <div className="relative flex min-w-0 flex-1 items-center">
        <RhineSpringRulerSlider
          value={currentPage}
          min={0}
          max={Math.max(0, totalPages - 1)}
          step={1}
          onChange={(val) => onChangePage(Math.round(val))}
          ariaLabel="Reading progress"
          className="w-full min-w-0 flex-1 px-1.5"
        />
      </div>
      <span className="rhine-field shrink-0 text-right text-[11px] font-bold tabular-nums text-foreground">
        {String(currentPage + 1).padStart(2, '0')}/{String(Math.max(1, totalPages)).padStart(2, '0')}
      </span>
      <Button
        variant="ghost"
        size="sm"
        onClick={() => onChangePage(currentPage + 1)}
        disabled={currentPage + 1 >= totalPages}
        className={mobileMediaButtonClass}
        title="Next page"
      >
        <ChevronRight className="h-3.5 w-3.5" />
      </Button>
    </div>
  );
}

function MobileMediaControls({
  lane,
  onOpenDetails,
}: {
  lane: ReaderProgressLane & { kind: 'audio' | 'video' };
  onOpenDetails: () => void;
}) {
  return (
    <div className="flex min-w-0 flex-1 items-center gap-1.5">
      <Button
        variant="ghost"
        size="sm"
        onClick={lane.onTogglePlay}
        className={mobileMediaButtonClass}
        title={lane.isPlaying ? 'Pause' : 'Play'}
      >
        {lane.isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
      </Button>

      <div className="flex min-w-0 flex-1 items-center gap-2">
        <Slider
          value={[lane.value]}
          onValueChange={(value) => lane.onChange(value[0])}
          max={Math.max(lane.min ?? 0, lane.max)}
          min={lane.min ?? 0}
          step={lane.step ?? 1}
          className="min-w-0 flex-1 h-2"
          bufferedPercent={lane.buffered}
        />
        <span className="min-w-[72px] text-right font-mono text-xs font-medium tabular-nums text-foreground/95">
          {lane.valueText ?? `${Math.round(lane.value)}/${Math.round(lane.max)}`}
        </span>
      </div>

      <Button
        variant="ghost"
        size="sm"
        onClick={lane.onToggleMute}
        className={mobileMediaButtonClass}
        title={lane.isMuted ? 'Unmute' : 'Mute'}
      >
        {lane.isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
      </Button>

      <Button
        variant="ghost"
        size="sm"
        onClick={onOpenDetails}
        className={mobileMediaButtonClass}
        title="More controls"
      >
        <SlidersHorizontal className="h-4 w-4" />
      </Button>
    </div>
  );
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
  t: (key: string) => string;
}) {
  const [isMobile, setIsMobile] = useState(false);
  const [mediaSheetOpen, setMediaSheetOpen] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mql = window.matchMedia('(max-width: 639px)');
    const onChange = (event: MediaQueryListEvent) => setIsMobile(event.matches);
    setIsMobile(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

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

  useEffect(() => {
    if (!isMediaLane(resolvedActiveLane)) {
      setMediaSheetOpen(false);
    }
  }, [resolvedActiveLane]);

  useEffect(() => {
    if (!isMobile) {
      setMediaSheetOpen(false);
    }
  }, [isMobile]);

  if (isMobile) {
    return (
      <>
        <div
          data-reader-overlay="true"
          className={cn(
            'absolute inset-x-3 z-50 will-change-transform',
            showToolbar ? 'pointer-events-auto' : 'pointer-events-none'
          )}
          style={{
            bottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)',
            transform: showToolbar
              ? 'translate3d(0, 0, 0) scale(1)'
              : 'translate3d(0, 36px, 0) scale(0.96)',
            opacity: showToolbar ? 1 : 0,
            transition: showToolbar
              ? `transform 380ms cubic-bezier(0.22, 1, 0.36, 1) ${enterDelayMs}ms, opacity 280ms cubic-bezier(0.22, 1, 0.36, 1) ${enterDelayMs}ms`
              : 'transform 300ms cubic-bezier(0.32, 0.72, 0, 1), opacity 220ms cubic-bezier(0.32, 0.72, 0, 1)',
          }}
        >
          <div className="relative mx-auto w-full max-w-[calc(100vw-24px)]">
            <div data-testid="reader-mobile-bottom-row" className="flex items-center gap-1.5">
              {resolvedActiveLane ? (
                <div className={cn(mobileFloatingPanelClass, 'min-w-0 flex-1')}>
                  <div aria-hidden className="pointer-events-none absolute inset-x-0 top-0 h-[1.5px] bg-rhine-accent/80" />
                  <div className="relative z-10 flex items-center gap-1 min-w-0">
                    {resolvedLanes.map((lane) => {
                      const Icon = lane.icon;
                      const isExpanded = resolvedActiveLane.id === lane.id;
                      return (
                        <div key={lane.id} className={cn("flex items-center gap-1 min-w-0", isExpanded && "flex-1")}>
                          <Button
                            variant="ghost"
                            size="sm"
                            onClick={() => onToggleLane(lane.id)}
                            className={cn(
                              mobileLaneToggleButtonClass,
                              isExpanded && activeLaneToggleButtonClass
                            )}
                            title={lane.label}
                          >
                            <Icon className="h-3.5 w-3.5" />
                          </Button>

                          <div
                            className={`
                              flex min-w-0 flex-1 items-center gap-1
                              transition-all duration-250 ease-out origin-left
                              ${isExpanded ? 'overflow-visible opacity-100 scale-100' : 'overflow-hidden max-w-0 opacity-0 scale-95'}
                            `}
                          >
                            {isExpanded &&
                              (isMediaLane(lane) ? (
                                <MobileMediaControls lane={lane} onOpenDetails={() => setMediaSheetOpen(true)} />
                              ) : (
                                <MobileBookControls
                                  currentPage={currentPage}
                                  totalPages={totalPages}
                                  onChangePage={onChangePage}
                                />
                              ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              <div className={cn(floatingSurfaceClass, 'shrink-0 overflow-hidden')}>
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
                  mediaSourceOptions={isMediaLane(resolvedActiveLane) ? resolvedActiveLane.sourceOptions : undefined}
                  activeMediaSourceIndex={isMediaLane(resolvedActiveLane) ? resolvedActiveLane.activeSourceIndex : undefined}
                  onMediaSourceChange={isMediaLane(resolvedActiveLane) ? resolvedActiveLane.onSourceChange : undefined}
                  subtitleOptions={isMediaLane(resolvedActiveLane) ? resolvedActiveLane.subtitleOptions : undefined}
                  activeSubtitleIndexes={isMediaLane(resolvedActiveLane) ? resolvedActiveLane.activeSubtitleIndexes : undefined}
                  onSubtitleChange={isMediaLane(resolvedActiveLane) ? resolvedActiveLane.onSubtitleChange : undefined}
                  lyricsOptions={isMediaLane(resolvedActiveLane) ? resolvedActiveLane.lyricsOptions : undefined}
                  activeLyricsIndexes={isMediaLane(resolvedActiveLane) ? resolvedActiveLane.activeLyricsIndexes : undefined}
                  onLyricsChange={isMediaLane(resolvedActiveLane) ? resolvedActiveLane.onLyricsChange : undefined}
                  t={t}
                />
              </div>

              <div className={cn(floatingSurfaceClass, 'shrink-0 overflow-hidden')}>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={onToggleFavorite}
                  aria-pressed={isFavorited}
                  className={mobileActionButtonClass}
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

            {isMediaLane(resolvedActiveLane) ? (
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
                            <Check className={cn("w-3 h-3 mr-1", isSelected ? "opacity-100" : "opacity-0")} />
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
                            <Check className={cn("w-3 h-3 mr-1", isSelected ? "opacity-100" : "opacity-0")} />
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

  return (
    <div
      data-reader-overlay="true"
      className={`
        absolute bottom-8 left-1/2 flex items-center gap-3 z-50
        will-change-transform will-change-opacity
        ${showToolbar ? 'pointer-events-auto' : 'pointer-events-none'}
      `}
      style={{
        transform: showToolbar
          ? 'translate3d(-50%, 0, 0) scale(1)'
          : 'translate3d(-50%, 36px, 0) scale(0.96)',
        opacity: showToolbar ? 1 : 0,
        transition: showToolbar
          ? `transform 380ms cubic-bezier(0.22, 1, 0.36, 1) ${enterDelayMs}ms, opacity 280ms cubic-bezier(0.22, 1, 0.36, 1) ${enterDelayMs}ms`
          : 'transform 300ms cubic-bezier(0.32, 0.72, 0, 1), opacity 220ms cubic-bezier(0.32, 0.72, 0, 1)',
      }}
    >
      {resolvedActiveLane ? (
        <div className="rhine-glass-overlay rhine-glass-bar rhine-radius-panel relative overflow-visible border border-border/90 border-t-2 border-t-rhine-accent px-3.5 py-2.5">
          <div className="flex items-center gap-2.5">
            {resolvedLanes.map((lane) => {
              const Icon = lane.icon;
              const isExpanded = resolvedActiveLane.id === lane.id;
              return (
                <div key={lane.id} className="flex items-center gap-1">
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
                    <Icon className="w-4 h-4" />
                  </Button>

                  <div
                    className={`
                      flex items-center gap-2
                      transition-all duration-250 ease-out origin-left
                      ${isExpanded ? 'overflow-visible max-w-[84vw] sm:max-w-[560px] opacity-100 scale-100' : 'overflow-hidden max-w-0 opacity-0 scale-95'}
                    `}
                  >
                    {lane.kind === 'video' || lane.kind === 'audio' ? (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={lane.onTogglePlay}
                          className="rounded-full h-8 w-8 p-0 text-foreground transition-all duration-150 ease-out hover:bg-transparent hover:border-transparent hover:shadow-none"
                          title={lane.isPlaying ? 'Pause' : 'Play'}
                        >
                          {lane.isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => lane.onSeekRelative?.(-5)}
                          className="rounded-full h-8 w-8 p-0 text-foreground/80 transition-all duration-150 ease-out hover:bg-transparent hover:border-transparent hover:shadow-none hover:text-foreground"
                          title="Back 5s"
                        >
                          <Rewind className="w-4 h-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => lane.onSeekRelative?.(5)}
                          className="rounded-full h-8 w-8 p-0 text-foreground/80 transition-all duration-150 ease-out hover:bg-transparent hover:border-transparent hover:shadow-none hover:text-foreground"
                          title="Forward 5s"
                        >
                          <FastForward className="w-4 h-4" />
                        </Button>
                      </>
                    ) : (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => onChangePage(currentPage - 1)}
                          disabled={currentPage <= 0}
                          className="rounded-full h-8 w-8 p-0 text-foreground/80 transition-all duration-150 ease-out hover:bg-transparent hover:border-transparent hover:shadow-none hover:text-foreground"
                          title="Previous page"
                        >
                          <ChevronLeft className="w-4 h-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={() => onChangePage(currentPage + 1)}
                          disabled={currentPage + 1 >= totalPages}
                          className="rounded-full h-8 w-8 p-0 text-foreground/80 transition-all duration-150 ease-out hover:bg-transparent hover:border-transparent hover:shadow-none hover:text-foreground"
                          title="Next page"
                        >
                          <ChevronRight className="w-4 h-4" />
                        </Button>
                      </>
                    )}

                    <div className="flex items-center">
                      <RhineSpringRulerSlider
                        value={lane.value}
                        min={lane.min ?? 0}
                        max={Math.max(lane.min ?? 0, lane.max)}
                        step={lane.step ?? 1}
                        bufferedPercent={lane.kind !== 'book' ? lane.buffered : undefined}
                        onChange={(val) => lane.onChange(val)}
                        formatPreview={
                          lane.kind === 'book'
                            ? (val) => `P.${String(Math.round(val) + 1).padStart(2, '0')}/${String(Math.max(1, totalPages)).padStart(2, '0')}`
                            : undefined
                        }
                        ariaLabel={lane.label}
                        className="w-40 sm:w-64"
                      />
                    </div>
                    <span
                      className={cn(
                        'rhine-field text-xs whitespace-nowrap font-bold text-foreground text-right tabular-nums border-l border-border/80 pl-2',
                        lane.kind === 'book' ? 'min-w-[60px]' : 'min-w-[88px]'
                      )}
                    >
                      {lane.valueText ?? `${String(Math.round(lane.value)).padStart(2, '0')} / ${String(Math.round(lane.max)).padStart(2, '0')}`}
                    </span>

                    {lane.kind === 'video' || lane.kind === 'audio' ? (
                      <>
                        <Button
                          variant="ghost"
                          size="sm"
                          onClick={lane.onToggleMute}
                          className="rounded-full h-8 w-8 p-0 text-foreground/80 transition-all duration-150 ease-out hover:bg-transparent hover:border-transparent hover:shadow-none hover:text-foreground"
                          title={lane.isMuted ? 'Unmute' : 'Mute'}
                        >
                          {lane.isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                        </Button>
                        <Slider
                          value={[Math.max(0, Math.min(1, lane.volume ?? 1))]}
                          onValueChange={(value) => lane.onVolumeChange?.(value[0])}
                          max={1}
                          min={0}
                          step={0.01}
                          className="w-16 sm:w-24 h-2"
                        />
                        {lane.sourceOptions && lane.sourceOptions.length > 1 ? (
                          <Popover>
                            <PopoverTrigger asChild>
                              <Button
                                variant="ghost"
                                size="sm"
                                className="rounded-full h-8 w-8 p-0 text-foreground/80 transition-all duration-150 ease-out hover:bg-transparent hover:border-transparent hover:shadow-none hover:text-foreground"
                                title="Switch source"
                              >
                                <ListVideo className="w-4 h-4" />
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
                                  "rounded-full h-8 w-8 p-0 transition-all duration-150 ease-out hover:bg-transparent hover:border-transparent hover:shadow-none hover:text-foreground",
                                  (lane.activeSubtitleIndexes?.length ?? 0) > 0 ? "text-foreground" : "text-foreground/80"
                                )}
                                title="Switch subtitle"
                              >
                                <Captions className="w-4 h-4" />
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
                                      <Check className={cn("w-4 h-4 mr-2", isSelected ? "opacity-100" : "opacity-0")} />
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
                                  "rounded-full h-8 w-8 p-0 transition-all duration-150 ease-out hover:bg-transparent hover:border-transparent hover:shadow-none hover:text-foreground",
                                  (lane.activeLyricsIndexes?.length ?? 0) > 0 ? "text-foreground" : "text-foreground/80"
                                )}
                                title="Switch lyrics"
                              >
                                <Music2 className="w-4 h-4" />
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
                                      <Check className={cn("w-4 h-4 mr-2", isSelected ? "opacity-100" : "opacity-0")} />
                                      <span className="truncate">{option.label}</span>
                                    </Button>
                                  );
                                })}
                              </div>
                            </PopoverContent>
                          </Popover>
                        ) : null}
                      </>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ) : null}

      <div className="rhine-glass-overlay rhine-radius-control overflow-hidden border border-border/90 p-0">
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
          mediaSourceOptions={isMediaLane(resolvedActiveLane) ? resolvedActiveLane.sourceOptions : undefined}
          activeMediaSourceIndex={isMediaLane(resolvedActiveLane) ? resolvedActiveLane.activeSourceIndex : undefined}
          onMediaSourceChange={isMediaLane(resolvedActiveLane) ? resolvedActiveLane.onSourceChange : undefined}
          subtitleOptions={isMediaLane(resolvedActiveLane) ? resolvedActiveLane.subtitleOptions : undefined}
          activeSubtitleIndexes={isMediaLane(resolvedActiveLane) ? resolvedActiveLane.activeSubtitleIndexes : undefined}
          onSubtitleChange={isMediaLane(resolvedActiveLane) ? resolvedActiveLane.onSubtitleChange : undefined}
          lyricsOptions={isMediaLane(resolvedActiveLane) ? resolvedActiveLane.lyricsOptions : undefined}
          activeLyricsIndexes={isMediaLane(resolvedActiveLane) ? resolvedActiveLane.activeLyricsIndexes : undefined}
          onLyricsChange={isMediaLane(resolvedActiveLane) ? resolvedActiveLane.onLyricsChange : undefined}
          t={t}
        />
      </div>

      <div className="rhine-glass-overlay rhine-radius-control overflow-hidden border border-border/90 p-0">
        <Button
          variant="ghost"
          size="sm"
          onClick={onToggleFavorite}
          aria-pressed={isFavorited}
          className={desktopIconButtonClass}
          title={isFavorited ? t('common.unfavorite') : t('reader.favorite')}
        >
          <Heart
            className={`w-4 h-4 transition-transform duration-200 ${isFavorited ? 'scale-105' : ''}`}
            fill={isFavorited ? 'hsl(var(--rhine-accent))' : 'none'}
            stroke="currentColor"
            strokeWidth={2.1}
          />
        </Button>
      </div>
    </div>
  );
}

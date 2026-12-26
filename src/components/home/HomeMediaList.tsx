'use client';

import { memo, useState, type MouseEvent, type ReactNode } from 'react';
import Image from 'next/image';
import { BookOpen, Check, Eye, Heart, Square } from 'lucide-react';
import { HomeMediaItemMenu } from '@/components/home/HomeMediaItemMenu';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useLanguage } from '@/contexts/LanguageContext';
import { useRhineAppearance } from '@/contexts/RhineAppearanceContext';
import { getArchiveAssetId, getCoverAssetId } from '@/lib/utils/archive-assets';
import { cn, formatArchiveSizeMb } from '@/lib/utils/utils';
import { parseTags, stripNamespace } from '@/lib/utils/tag-utils';
import type { Archive } from '@/types/archive';
import type { Tankoubon } from '@/types/tankoubon';

type HomeMediaListProps = {
  items: Array<Archive | Tankoubon>;
  selectionMode: boolean;
  selectedArchiveIds: Set<string>;
  selectedTankoubonIds: Set<string>;
  onRequestEnterSelection: () => void;
  onToggleArchiveSelect: (id: string, selected: boolean) => void;
  onToggleTankoubonSelect: (id: string, selected: boolean) => void;
};

type HomeMediaListItemProps = {
  description: string;
  detailPath: string;
  id: string;
  coverSrc: string;
  coverAlt: string;
  infoText: string;
  rawTags: string;
  title: string;
  thumbnailAssetId?: number;
  type: 'archive' | 'tankoubon';
  isFavorite: boolean;
  isNew?: boolean;
  progress?: number;
  renderBadges?: (state: { isNew: boolean }) => ReactNode;
  readerTargetId?: string;
  selectable: boolean;
  selectionMode: boolean;
  selected: boolean;
  onToggleSelected: (selected: boolean) => void;
  onRequestEnterSelection: () => void;
  index?: number;
};

function isTankoubonItem(item: Archive | Tankoubon): item is Tankoubon {
  return 'tankoubon_id' in item;
}

const HomeMediaListItem = memo(function HomeMediaListItem({
  description,
  id,
  coverSrc,
  coverAlt,
  infoText,
  rawTags,
  title,
  thumbnailAssetId,
  type,
  isFavorite,
  isNew = false,
  progress,
  renderBadges,
  readerTargetId,
  selectable,
  selectionMode,
  selected,
  onToggleSelected,
  onRequestEnterSelection,
}: HomeMediaListItemProps) {
  const { t } = useLanguage();
  const { coverCrop } = useRhineAppearance();
  const [landscapeSrc, setLandscapeSrc] = useState<string | null>(null);
  const isLandscapeCover = Boolean(coverSrc) && landscapeSrc === coverSrc;
  return (
    <HomeMediaItemMenu
      id={id}
      type={type}
      title={title}
      description={description}
      tags={rawTags}
      thumbnailAssetId={thumbnailAssetId}
      readerTargetId={readerTargetId}
      isFavorite={isFavorite}
      isNew={isNew}
      progress={progress}
      selectable={selectable}
      selectionMode={selectionMode}
      selected={selected}
      onToggleSelect={onToggleSelected}
      onRequestEnterSelection={onRequestEnterSelection}
    >
      {({
        displayDescription,
        displayTags,
        displayTitle,
        favoriteLoading,
        handleContextMenu,
        handleContextMenuCapture,
        isFavorite: nextIsFavorite,
        isNew: nextIsNew,
        navigateToReader,
        navigateToDetails,
        toggleFavorite,
        toggleSelected,
        touchTargetRef,
        coverRef,
        touchHandlers,
        consumeTouchClick,
      }) => {
        const tags = parseTags(displayTags).map(stripNamespace);
        const badges = renderBadges?.({ isNew: nextIsNew });

        return (
          <div ref={touchTargetRef} data-rhine-item-key={`${type}:${id}`}>
          <div
            className={cn(
              'rhine-glass-card rhine-radius-card group relative border border-border/80 border-l-[3px] border-l-transparent p-3 transition-[border-color,background-color,box-shadow,transform,border-radius] duration-200 hover:translate-x-1 hover:border-border hover:border-l-rhine-accent hover:shadow-[0_10px_24px_-14px_var(--shadow)] sm:p-4',
              selectionMode && !selected && 'opacity-80',
              selected && 'border-rhine-accent border-l-rhine-accent ring-1 ring-rhine-accent/35'
            )}
            role="button"
            tabIndex={0}
            onClick={() => {
              if (consumeTouchClick()) return;
              if (selectionMode && selectable) {
                toggleSelected(!selected);
                return;
              }
              navigateToReader();
            }}
            onKeyDown={(e) => {
              if (e.key !== 'Enter' && e.key !== ' ') return;
              e.preventDefault();
              if (selectionMode && selectable) {
                toggleSelected(!selected);
                return;
              }
              navigateToReader();
            }}
            onContextMenuCapture={handleContextMenuCapture}
            onContextMenu={handleContextMenu}
            onTouchStart={touchHandlers.onTouchStart}
            onTouchMove={touchHandlers.onTouchMove}
            onTouchEnd={touchHandlers.onTouchEnd}
            onTouchCancel={touchHandlers.onTouchCancel}
          >
            <div className="flex gap-3 sm:gap-4">
              <div
                ref={coverRef}
                data-rhine-card-cover={id}
                className="relative h-24 w-16 shrink-0 overflow-hidden rounded-[2px] border border-border/75 bg-muted sm:h-28 sm:w-20"
              >
                <div className="rhine-decrypt-sheen pointer-events-none absolute inset-0 z-10" aria-hidden="true" />
                <span aria-hidden="true" className="rhine-reticle-corner pointer-events-none absolute left-1 top-1 z-20 h-2 w-2 border-l border-t border-rhine-accent" />
                <span aria-hidden="true" className="rhine-reticle-corner pointer-events-none absolute bottom-1 right-1 z-20 h-2 w-2 border-b border-r border-rhine-accent" />
                {coverSrc ? (
                  <Image
                    src={coverSrc}
                    alt={coverAlt}
                    fill
                    className={cn('object-cover', coverCrop && isLandscapeCover && 'object-left')}
                    sizes="112px"
                    decoding="async"
                    onLoad={(event) => {
                      const img = event.currentTarget;
                      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                        setLandscapeSrc(img.naturalWidth > img.naturalHeight ? coverSrc : null);
                      }
                    }}
                  />
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center px-2 text-center font-mono text-[10px] text-muted-foreground">
                    {t('archive.noCover')}
                  </div>
                )}
              </div>

              <div className="min-w-0 flex-1 pr-10 sm:pr-28">
                <div className="flex items-start gap-2">
                  <h3 className="min-w-0 flex-1 font-semibold tracking-tight leading-tight line-clamp-2" title={displayTitle}>
                    {displayTitle}
                  </h3>
                  {badges ? <div className="hidden shrink-0 items-center gap-1 sm:flex">{badges}</div> : null}
                </div>

                <div className="mt-1 flex flex-wrap items-center gap-x-2 font-mono text-[11px] tabular-nums text-muted-foreground">
                  <span>{infoText}</span>
                  <span className="hidden sm:inline opacity-60">ID·{id.slice(0, 6).toUpperCase()}</span>
                </div>

                {displayDescription ? (
                  <p className="mt-2 text-sm text-muted-foreground line-clamp-2" title={displayDescription}>
                    {displayDescription}
                  </p>
                ) : null}

                {tags.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-1">
                    {tags.slice(0, 8).map((tag) => (
                      <Badge key={`${id}-${tag}`} variant="secondary" className="max-w-full rounded-[2px] font-mono text-[10px] sm:text-[11px]" title={tag}>
                        <span className="truncate">{tag}</span>
                      </Badge>
                    ))}
                  </div>
                ) : null}

                {badges ? <div className="mt-2 flex items-center gap-1 sm:hidden">{badges}</div> : null}
              </div>
            </div>

            <div className="absolute right-2.5 top-2.5 flex flex-col items-center gap-1 sm:right-3 sm:top-3 sm:flex-row sm:gap-1.5">
              {selectable ? (
                <Button
                  type="button"
                  variant={selected ? 'default' : 'secondary'}
                  size="icon"
                  className={cn(
                    'h-7 w-7 rounded-[2px] sm:h-8 sm:w-8',
                    selected && 'bg-rhine-accent text-[#111214] hover:bg-rhine-accent/90'
                  )}
                  aria-label={selected ? t('home.unselectItem') : t('home.selectItem')}
                  title={selected ? t('home.unselectItem') : t('home.selectItem')}
                  onClick={(event: MouseEvent<HTMLButtonElement>) => {
                    event.stopPropagation();
                    toggleSelected(!selected);
                  }}
                >
                  {selected ? <Check className="h-3.5 w-3.5 sm:h-4 sm:w-4" /> : <Square className="h-3.5 w-3.5 sm:h-4 sm:w-4" />}
                </Button>
              ) : null}

              <Button
                type="button"
                variant="secondary"
                size="icon"
                className="h-7 w-7 rounded-[2px] sm:h-8 sm:w-8"
                title={t('archive.details')}
                onClick={(event) => {
                  event.stopPropagation();
                  navigateToDetails();
                }}
              >
                <Eye className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </Button>

              <Button
                type="button"
                variant="secondary"
                size="icon"
                className={cn('h-7 w-7 rounded-[2px] sm:h-8 sm:w-8', nextIsFavorite && 'text-red-500')}
                title={nextIsFavorite ? t('common.unfavorite') : t('common.favorite')}
                disabled={favoriteLoading}
                onClick={(event: MouseEvent<HTMLButtonElement>) => {
                  event.stopPropagation();
                  void toggleFavorite();
                }}
              >
                {favoriteLoading ? <Spinner size="sm" /> : <Heart className={cn('h-3.5 w-3.5 sm:h-4 sm:w-4', nextIsFavorite && 'fill-current')} />}
              </Button>
            </div>
          </div>
          </div>
        );
      }}
    </HomeMediaItemMenu>
  );
});

const HomeArchiveListRow = memo(function HomeArchiveListRow({
  archive,
  index,
  selectionMode,
  selected,
  onRequestEnterSelection,
  onToggleArchiveSelect,
}: {
  archive: Archive;
  index: number;
  selectionMode: boolean;
  selected: boolean;
  onRequestEnterSelection: () => void;
  onToggleArchiveSelect: (id: string, selected: boolean) => void;
}) {
  const { t } = useLanguage();
  const progressText = archive.progress > 0 && archive.pagecount > 0
    ? ` • ${Math.round((archive.progress / archive.pagecount) * 100)}% ${t('common.read')}`
    : '';
  const sizeMbLabel = formatArchiveSizeMb(archive.size);
  const infoText = `${t('archive.pages').replace('{count}', String(archive.pagecount))}${progressText}${sizeMbLabel ? ` │ ${sizeMbLabel}` : ''}`;
  const coverAssetId = getArchiveAssetId(archive, 'cover');
  const coverSrc = coverAssetId ? `/api/assets/${coverAssetId}` : '';

  return (
    <HomeMediaListItem
      id={archive.arcid}
      index={index}
      type="archive"
      title={archive.title}
      description={archive.description}
      rawTags={archive.tags}
      coverSrc={coverSrc}
      coverAlt={archive.title}
      thumbnailAssetId={coverAssetId}
      detailPath={`/archive?id=${archive.arcid}`}
      readerTargetId={archive.arcid}
      infoText={infoText}
      renderBadges={({ isNew }) => (isNew ? <Badge className="rounded-[2px] border-0 bg-rhine-orange px-1.5 py-0.5 font-mono text-[10px] font-bold tracking-[0.12em] uppercase text-[#111214] hover:bg-rhine-orange">{t('archive.new')}</Badge> : undefined)}
      selectable
      selectionMode={selectionMode}
      selected={selected}
      isFavorite={Boolean(archive.isfavorite)}
      isNew={archive.isnew}
      progress={archive.progress}
      onToggleSelected={(nextSelected) => onToggleArchiveSelect(archive.arcid, nextSelected)}
      onRequestEnterSelection={onRequestEnterSelection}
    />
  );
});

const HomeTankoubonListRow = memo(function HomeTankoubonListRow({
  tankoubon,
  index,
  selectionMode,
  selected,
  onRequestEnterSelection,
  onToggleTankoubonSelect,
}: {
  tankoubon: Tankoubon;
  index: number;
  selectionMode: boolean;
  selected: boolean;
  onRequestEnterSelection: () => void;
  onToggleTankoubonSelect: (id: string, selected: boolean) => void;
}) {
  const { t } = useLanguage();
  const archiveCount = typeof tankoubon.archive_count === 'number' ? tankoubon.archive_count : 0;
  const pageCount = typeof tankoubon.pagecount === 'number' ? tankoubon.pagecount : 0;
  const infoParts = [
    `${archiveCount} ${t('tankoubon.archives')}`,
    t('tankoubon.totalPages').replace('{count}', String(pageCount)),
  ];
  const coverAssetId = getCoverAssetId(tankoubon);
  const firstArchiveId = typeof tankoubon.children?.[0] === 'string' ? tankoubon.children[0] : '';

  return (
    <HomeMediaListItem
      id={tankoubon.tankoubon_id}
      index={index}
      type="tankoubon"
      title={tankoubon.title}
      description={tankoubon.description}
      rawTags={tankoubon.tags}
      coverSrc={coverAssetId ? `/api/assets/${coverAssetId}` : ''}
      coverAlt={tankoubon.title}
      thumbnailAssetId={coverAssetId}
      detailPath={`/tankoubon?id=${tankoubon.tankoubon_id}`}
      readerTargetId={firstArchiveId || undefined}
      infoText={infoParts.join(' • ')}
      renderBadges={() => (
        <>
          <Badge className="rounded-[2px] bg-primary font-mono text-[10px] tracking-[0.08em] uppercase text-primary-foreground">
            <BookOpen className="mr-1 h-3 w-3" />
            {t('tankoubon.collection')}
          </Badge>
          <Badge variant="secondary" className="rounded-[2px] font-mono text-[10px] tabular-nums">{archiveCount}</Badge>
        </>
      )}
      selectable
      selectionMode={selectionMode}
      selected={selected}
      isFavorite={Boolean(tankoubon.isfavorite)}
      isNew={Boolean(tankoubon.isnew)}
      onToggleSelected={(nextSelected) => onToggleTankoubonSelect(tankoubon.tankoubon_id, nextSelected)}
      onRequestEnterSelection={onRequestEnterSelection}
    />
  );
});

export const HomeMediaList = memo(function HomeMediaList({
  items,
  selectionMode,
  selectedArchiveIds,
  selectedTankoubonIds,
  onRequestEnterSelection,
  onToggleArchiveSelect,
  onToggleTankoubonSelect,
}: HomeMediaListProps) {
  return (
    <div className="space-y-3">
      {items.map((item, index) => {
        if (isTankoubonItem(item)) {
          return (
            <HomeTankoubonListRow
              key={`tankoubon:${item.tankoubon_id}`}
              tankoubon={item}
              index={index}
              selectionMode={selectionMode}
              selected={selectedTankoubonIds.has(item.tankoubon_id)}
              onRequestEnterSelection={onRequestEnterSelection}
              onToggleTankoubonSelect={onToggleTankoubonSelect}
            />
          );
        }

        return (
          <HomeArchiveListRow
            key={`archive:${item.arcid}`}
            archive={item}
            index={index}
            selectionMode={selectionMode}
            selected={selectedArchiveIds.has(item.arcid)}
            onRequestEnterSelection={onRequestEnterSelection}
            onToggleArchiveSelect={onToggleArchiveSelect}
          />
        );
      })}
    </div>
  );
});

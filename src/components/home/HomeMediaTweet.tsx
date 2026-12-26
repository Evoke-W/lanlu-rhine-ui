'use client';

import type { MouseEvent } from 'react';
import { memo, useEffect, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { Check, Eye, Heart, Square } from 'lucide-react';
import { FeedPreviewPlaceholder } from '@/components/home/HomeFeedLoading';
import { HomeMediaItemMenu } from '@/components/home/HomeMediaItemMenu';
import { useArchivePreviewFeed } from '@/components/home/useArchivePreviewFeed';
import { Button } from '@/components/ui/button';
import { Spinner } from '@/components/ui/spinner';
import { useLanguage } from '@/contexts/LanguageContext';
import { useRhineAppearance } from '@/contexts/RhineAppearanceContext';
import { ArchiveService, type PageInfo } from '@/lib/services/archive-service';
import { getArchiveAssetId, getCoverAssetId } from '@/lib/utils/archive-assets';
import { buildExactTagSearchQuery, parseTags, stripNamespace } from '@/lib/utils/tag-utils';
import { cn, formatArchiveSizeMb } from '@/lib/utils/utils';
import type { Archive } from '@/types/archive';
import type { Tankoubon } from '@/types/tankoubon';

const TWEET_PREVIEW_LIMIT = 9;
const TWEET_MOBILE_PREVIEW_LIMIT = 4;
const TWEET_PREVIEW_SOURCE_SCAN_LIMIT = 24;
const TWEET_PREVIEW_FILE_PARAMS = {
  limit: TWEET_PREVIEW_SOURCE_SCAN_LIMIT,
  offset: 0,
  include_metadata: true,
} as const;

type HomeMediaTweetProps = {
  items: Array<Archive | Tankoubon>;
  selectionMode: boolean;
  selectedArchiveIds: Set<string>;
  selectedTankoubonIds: Set<string>;
  onRequestEnterSelection: () => void;
  onToggleArchiveSelect: (id: string, selected: boolean) => void;
  onToggleTankoubonSelect: (id: string, selected: boolean) => void;
};

type TweetTag = {
  canonical: string;
  label: string;
};

type TweetPreviewItem = {
  alt: string;
  id: string;
  src: string;
};

type TweetPreviewSource = {
  id: string;
  label: string;
  src: string;
};

type HomeMediaTweetCardProps = {
  description: string;
  detailPath: string;
  id: string;
  isFavorite: boolean;
  isNew?: boolean;
  progress?: number;
  rawTags: string;
  readerTargetId?: string;
  previewArchiveId?: string;
  contentMeta: string;
  selectionMode: boolean;
  selected: boolean;
  thumbnailAssetId?: number;
  title: string;
  type: 'archive' | 'tankoubon';
  previewPriority?: boolean;
  onToggleSelected: (selected: boolean) => void;
  onRequestEnterSelection: () => void;
};

function isTankoubonItem(item: Archive | Tankoubon): item is Tankoubon {
  return 'tankoubon_id' in item;
}

function extractAuthor(tags: string, fallback: string): string {
  const artistTag = parseTags(tags).find((tag) => tag.trim().toLowerCase().startsWith('artist:'));
  if (!artistTag) return fallback;
  const label = stripNamespace(artistTag).trim();
  return label || fallback;
}

function buildTweetTags(rawTags: string): TweetTag[] {
  return parseTags(rawTags)
    .filter((tag) => {
      const namespace = tag.split(':', 1)[0]?.trim().toLowerCase() || '';
      return namespace !== 'artist';
    })
    .slice(0, 10)
    .map((tag) => ({
      canonical: tag,
      label: `#${stripNamespace(tag).replace(/\s+/g, '')}`,
    }));
}

function getAuthorInitial(author: string): string {
  const trimmed = author.trim();
  if (!trimmed) return '?';
  return Array.from(trimmed)[0]?.toUpperCase() || '?';
}

function getPagePreviewSrc(page: PageInfo): string {
  const pageMetadata = ArchiveService.getPageDisplayMetadata(page);
  const pageUrl = ArchiveService.getResolvedPageUrl(page);
  if (pageMetadata?.thumb?.trim()) return pageMetadata.thumb.trim();
  if (page.type === 'image' && pageUrl.trim()) return pageUrl.trim();
  return '';
}

async function loadTweetPreviewSources(archiveId: string): Promise<TweetPreviewSource[]> {
  const result = await ArchiveService.getFiles(archiveId, TWEET_PREVIEW_FILE_PARAMS);
  return result.pages
    .map((page, index) => {
      const src = getPagePreviewSrc(page);
      if (!src) return null;
      return {
        id: `${archiveId}:${ArchiveService.getPagePrimaryKey(page) || index}`,
        label: page.title || '',
        src,
      };
    })
    .filter((item): item is TweetPreviewSource => item !== null)
    .slice(0, TWEET_PREVIEW_LIMIT);
}

const TweetPreviewTile = memo(function TweetPreviewTile({
  item,
  className,
  tileRef,
  cardCoverId,
  eager = false,
  cropLandscape = false,
}: {
  item: TweetPreviewItem;
  className?: string;
  tileRef?: React.RefObject<HTMLDivElement | null>;
  cardCoverId?: string;
  eager?: boolean;
  cropLandscape?: boolean;
}) {
  const [landscapeSrc, setLandscapeSrc] = useState<string | null>(null);
  const isLandscape = cropLandscape && landscapeSrc === item.src;
  return (
    <div
      ref={tileRef}
      data-rhine-card-cover={cardCoverId}
      className={cn('relative h-full w-full overflow-hidden bg-muted', className)}
    >
      <Image
        src={item.src}
        alt={item.alt}
        fill
        className={cn('object-cover', isLandscape && 'object-left')}
        sizes="(max-width: 768px) 50vw, 360px"
        decoding="async"
        loading={eager ? 'eager' : 'lazy'}
        unoptimized
        onLoad={(event) => {
          const img = event.currentTarget;
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            setLandscapeSrc(img.naturalWidth > img.naturalHeight ? item.src : null);
          }
        }}
      />
    </div>
  );
});

const TweetPreviewMedia = memo(function TweetPreviewMedia({
  emptyLabel,
  items,
  loading,
  ready,
  firstTileRef,
  cardCoverId,
  fallbackCoverSrc,
  priority = false,
}: {
  emptyLabel: string;
  items: TweetPreviewItem[];
  loading: boolean;
  ready: boolean;
  firstTileRef?: React.RefObject<HTMLDivElement | null>;
  cardCoverId?: string;
  fallbackCoverSrc?: string;
  priority?: boolean;
}) {
  const { coverCrop } = useRhineAppearance();
  const [fallbackLandscapeSrc, setFallbackLandscapeSrc] = useState<string | null>(null);
  const [singleLandscapeSrc, setSingleLandscapeSrc] = useState<string | null>(null);
  const cropFallback = coverCrop && Boolean(fallbackCoverSrc) && fallbackLandscapeSrc === fallbackCoverSrc;
  const singleSrc = items.length === 1 ? items[0]?.src : '';
  const cropSingle = coverCrop && Boolean(singleSrc) && singleLandscapeSrc === singleSrc;

  if (!ready && loading) {
    if (fallbackCoverSrc) {
      return (
        <div
          ref={firstTileRef}
          data-rhine-card-cover={cardCoverId}
          className={cn(
            'relative overflow-hidden bg-muted',
            cropFallback ? 'aspect-3/4 w-full max-w-[320px]' : 'aspect-16/10 w-full'
          )}
        >
          <Image
            src={fallbackCoverSrc}
            alt={emptyLabel}
            fill
            className={cn('object-cover opacity-80', cropFallback && 'object-left')}
            sizes="(max-width: 768px) 100vw, 720px"
            decoding="async"
            loading={priority ? 'eager' : 'lazy'}
            unoptimized
            onLoad={(event) => {
              const img = event.currentTarget;
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                setFallbackLandscapeSrc(img.naturalWidth > img.naturalHeight ? fallbackCoverSrc : null);
              }
            }}
          />
          <div className="pointer-events-none absolute bottom-2 right-2 rounded-[2px] bg-black/55 px-2 py-0.5 font-mono text-[10px] text-white/85 backdrop-blur-xs">
            <Spinner size="sm" />
          </div>
        </div>
      );
    }
    return <FeedPreviewPlaceholder className="aspect-16/10 w-full rounded-none" label={emptyLabel} />;
  }

  if (items.length === 0) {
    return (
      <div
        ref={firstTileRef}
        data-rhine-card-cover={cardCoverId}
        className={cn(
          'relative flex items-center justify-center overflow-hidden bg-muted px-4 text-center text-sm text-muted-foreground',
          cropFallback ? 'aspect-3/4 w-full max-w-[320px]' : 'aspect-16/10'
        )}
      >
        {fallbackCoverSrc ? (
          <Image
            src={fallbackCoverSrc}
            alt={emptyLabel}
            fill
            className={cn('object-cover', cropFallback && 'object-left')}
            sizes="(max-width: 768px) 100vw, 720px"
            decoding="async"
            loading={priority ? 'eager' : 'lazy'}
            unoptimized
            onLoad={(event) => {
              const img = event.currentTarget;
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                setFallbackLandscapeSrc(img.naturalWidth > img.naturalHeight ? fallbackCoverSrc : null);
              }
            }}
          />
        ) : loading ? (
          <Spinner size="sm" />
        ) : (
          emptyLabel
        )}
      </div>
    );
  }

  if (items.length === 1) {
    return (
      <div
        className={cn(
          'feed-media-fade bg-border',
          cropSingle ? 'aspect-3/4 w-full max-w-[320px]' : 'aspect-16/10'
        )}
      >
        <div
          ref={firstTileRef}
          data-rhine-card-cover={cardCoverId}
          className="relative h-full w-full overflow-hidden bg-muted"
        >
          <Image
            src={items[0].src}
            alt={items[0].alt}
            fill
            className={cn('object-cover', cropSingle && 'object-left')}
            sizes="(max-width: 768px) 100vw, 720px"
            decoding="async"
            loading={priority ? 'eager' : 'lazy'}
            unoptimized
            onLoad={(event) => {
              const img = event.currentTarget;
              if (img.naturalWidth > 0 && img.naturalHeight > 0) {
                setSingleLandscapeSrc(img.naturalWidth > img.naturalHeight ? items[0].src : null);
              }
            }}
          />
        </div>
      </div>
    );
  }

  if (items.length === 2) {
    return (
      <div className="feed-media-fade grid aspect-16/10 grid-cols-2 gap-px bg-border">
        {items.map((item, idx) => (
          <TweetPreviewTile
            key={item.id}
            item={item}
            tileRef={idx === 0 ? firstTileRef : undefined}
            cardCoverId={idx === 0 ? cardCoverId : undefined}
            eager={priority && idx === 0}
            cropLandscape={coverCrop && idx === 0}
          />
        ))}
      </div>
    );
  }

  if (items.length === 3) {
    return (
      <div className="feed-media-fade grid aspect-16/10 grid-cols-2 grid-rows-2 gap-px bg-border">
        <TweetPreviewTile item={items[0]} className="row-span-2" tileRef={firstTileRef} cardCoverId={cardCoverId} eager={priority} cropLandscape={coverCrop} />
        <TweetPreviewTile item={items[1]} />
        <TweetPreviewTile item={items[2]} />
      </div>
    );
  }

  return (
    items.length === 4 ? (
      <div className="feed-media-fade grid aspect-16/10 grid-cols-2 grid-rows-2 gap-px bg-border">
        {items.map((item, idx) => (
          <TweetPreviewTile
            key={item.id}
            item={item}
            tileRef={idx === 0 ? firstTileRef : undefined}
            cardCoverId={idx === 0 ? cardCoverId : undefined}
            cropLandscape={coverCrop && idx === 0}
            eager={priority && idx === 0}
          />
        ))}
      </div>
    ) : items.length <= 6 ? (
      <div className="feed-media-fade grid aspect-3/2 grid-cols-3 grid-rows-2 gap-px bg-border">
        {items.map((item, idx) => (
          <TweetPreviewTile
            key={item.id}
            item={item}
            tileRef={idx === 0 ? firstTileRef : undefined}
            cardCoverId={idx === 0 ? cardCoverId : undefined}
            eager={priority && idx === 0}
          />
        ))}
      </div>
    ) : (
      <div className="feed-media-fade grid aspect-square grid-cols-3 grid-rows-3 gap-px bg-border">
        {items.slice(0, TWEET_PREVIEW_LIMIT).map((item, idx) => (
          <TweetPreviewTile
            key={item.id}
            item={item}
            tileRef={idx === 0 ? firstTileRef : undefined}
            cardCoverId={idx === 0 ? cardCoverId : undefined}
            eager={priority && idx === 0}
          />
        ))}
      </div>
    )
  );
});

function HomeMediaTweetCard({
  description,
  id,
  isFavorite,
  isNew = false,
  progress,
  rawTags,
  readerTargetId,
  previewArchiveId,
  contentMeta,
  selectionMode,
  selected,
  thumbnailAssetId,
  title,
  type,
  previewPriority = false,
  onToggleSelected,
  onRequestEnterSelection,
}: HomeMediaTweetCardProps) {
  const { t } = useLanguage();
  const [contentExpanded, setContentExpanded] = useState(false);
  const [isNarrowMobile, setIsNarrowMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );
  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const mq = window.matchMedia('(max-width: 767px)');
    const sync = () => setIsNarrowMobile(mq.matches);
    sync();
    mq.addEventListener?.('change', sync);
    return () => mq.removeEventListener?.('change', sync);
  }, []);
  const maxPreviewTiles = isNarrowMobile ? TWEET_MOBILE_PREVIEW_LIMIT : TWEET_PREVIEW_LIMIT;
  const fallbackCoverSrc = thumbnailAssetId ? ArchiveService.getAssetUrl(thumbnailAssetId) || '' : '';
  const {
    items: previewSources,
    loading: previewLoading,
    ready: previewReady,
    targetRef: previewRef,
  } = useArchivePreviewFeed<TweetPreviewSource, HTMLButtonElement>({
    archiveId: previewArchiveId,
    eager: previewPriority,
    enabled: Boolean(previewArchiveId),
    loaderKey: 'tweet-preview',
    loadItems: loadTweetPreviewSources,
  });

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
      selectable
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
        navigateToReader,
        navigateToDetails,
        toggleFavorite,
        toggleSelected,
        touchTargetRef,
        coverRef,
        touchHandlers,
        consumeTouchClick,
      }) => {
        const author = extractAuthor(displayTags, type === 'archive' ? t('home.unknownArtist') : t('tankoubon.collection'));
        const tags = buildTweetTags(displayTags);
        const contentText = [displayTitle.trim(), displayDescription.trim()].filter(Boolean).join('\n\n');
        const canToggleContent = contentText.length > 180 || contentText.includes('\n');
        const previewItems: TweetPreviewItem[] = previewSources.slice(0, maxPreviewTiles).map((item, index) => ({
          alt: item.label || `${displayTitle || author} ${index + 1}`,
          id: item.id,
          src: item.src,
        }));

        return (
          <div ref={touchTargetRef} data-rhine-item-key={`${type}:${id}`}>
          <article
            className={cn(
              'rhine-glass-card rhine-radius-card group relative overflow-hidden border border-border/85 border-t-2 border-t-transparent px-4 py-4 transition-[border-color,background-color,box-shadow,border-radius] hover:border-t-rhine-accent hover:shadow-[0_12px_28px_-14px_var(--shadow)] sm:px-5',
              selected && 'border-rhine-accent border-t-rhine-accent ring-1 ring-rhine-accent/35'
            )}
            onContextMenuCapture={handleContextMenuCapture}
            onContextMenu={handleContextMenu}
            onTouchStart={touchHandlers.onTouchStart}
            onTouchMove={touchHandlers.onTouchMove}
            onTouchEnd={touchHandlers.onTouchEnd}
            onTouchCancel={touchHandlers.onTouchCancel}
          >
            <div className="flex items-start gap-3">
              <div className="rhine-radius-control flex h-10 w-10 shrink-0 items-center justify-center border border-border bg-primary font-mono text-sm font-bold text-primary-foreground">
                {getAuthorInitial(author)}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-bold tracking-tight text-foreground">{author}</div>
                    <div className="font-mono text-[11px] tabular-nums text-muted-foreground">{contentMeta}</div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 rounded-[2px] text-muted-foreground"
                      title={t('archive.details')}
                      onClick={(event) => {
                        event.stopPropagation();
                        navigateToDetails();
                      }}
                    >
                      <Eye className="h-4 w-4" />
                    </Button>

                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className={cn('h-8 w-8 rounded-[2px] text-muted-foreground', nextIsFavorite && 'text-red-500')}
                      title={nextIsFavorite ? t('common.unfavorite') : t('common.favorite')}
                      disabled={favoriteLoading}
                      onClick={(event: MouseEvent<HTMLButtonElement>) => {
                        event.stopPropagation();
                        void toggleFavorite();
                      }}
                    >
                      {favoriteLoading ? <Spinner size="sm" /> : <Heart className={cn('h-4 w-4', nextIsFavorite && 'fill-current')} />}
                    </Button>

                    <Button
                      type="button"
                      variant={selected ? 'default' : 'ghost'}
                      size="icon"
                      className={cn(
                        'h-8 w-8 rounded-[2px]',
                        selected && 'bg-rhine-accent text-[#111214] hover:bg-rhine-accent/90'
                      )}
                      aria-label={selected ? t('home.unselectItem') : t('home.selectItem')}
                      title={selected ? t('home.unselectItem') : t('home.selectItem')}
                      onClick={(event: MouseEvent<HTMLButtonElement>) => {
                        event.stopPropagation();
                        toggleSelected(!selected);
                      }}
                    >
                      {selected ? <Check className="h-4 w-4" /> : <Square className="h-4 w-4" />}
                    </Button>
                  </div>
                </div>

                {contentText ? (
                  <div className="mt-3">
                    <div
                      className={cn(
                        'whitespace-pre-wrap wrap-break-word text-[15px] leading-6 text-foreground',
                        !contentExpanded && canToggleContent && 'line-clamp-5'
                      )}
                    >
                      {contentText}
                    </div>
                    {canToggleContent ? (
                      <button
                        type="button"
                        className="mt-2 font-mono text-xs font-semibold uppercase tracking-wider text-foreground underline decoration-rhine-accent underline-offset-4 transition-colors hover:text-rhine-orange dark:hover:text-rhine-accent"
                        onClick={(event) => {
                          event.stopPropagation();
                          setContentExpanded((current) => !current);
                        }}
                      >
                        {contentExpanded ? t('common.collapse') : t('common.expand')}
                      </button>
                    ) : null}
                  </div>
                ) : null}

                {tags.length > 0 ? (
                  <div className="mt-3 flex flex-wrap gap-x-2.5 gap-y-1 font-mono text-xs">
                    {tags.map((tag) => {
                      const exactQuery = buildExactTagSearchQuery(tag.canonical);
                      const href = exactQuery ? `/?q=${encodeURIComponent(exactQuery)}` : '/';
                      return (
                        <Link
                          key={`${id}-${tag.canonical}`}
                          href={href}
                          prefetch={false}
                          className="font-medium text-muted-foreground transition-colors hover:text-foreground hover:underline hover:decoration-rhine-accent hover:underline-offset-4"
                        >
                          {tag.label}
                        </Link>
                      );
                    })}
                  </div>
                ) : null}

                <button
                  type="button"
                  ref={previewRef}
                  className="rhine-radius-control group/preview relative mt-4 block w-full overflow-hidden border border-border/80 bg-muted/40 text-left transition hover:border-rhine-accent hover:bg-muted/55"
                  onClick={() => {
                    if (consumeTouchClick()) return;
                    if (selectionMode) {
                      toggleSelected(!selected);
                      return;
                    }
                    navigateToReader();
                  }}
                >
                  <div className="rhine-decrypt-sheen pointer-events-none absolute inset-0 z-10" aria-hidden="true" />
                  <span aria-hidden="true" className="rhine-reticle-corner pointer-events-none absolute left-1.5 top-1.5 z-20 h-2.5 w-2.5 border-l-2 border-t-2 border-rhine-accent" />
                  <span aria-hidden="true" className="rhine-reticle-corner pointer-events-none absolute right-1.5 top-1.5 z-20 h-2.5 w-2.5 border-r-2 border-t-2 border-rhine-accent" />
                  <TweetPreviewMedia
                    items={previewItems}
                    loading={previewLoading}
                    ready={previewReady}
                    emptyLabel={displayTitle || author}
                    firstTileRef={coverRef}
                    cardCoverId={id}
                    fallbackCoverSrc={fallbackCoverSrc}
                    priority={previewPriority}
                  />
                  <div className="flex items-center justify-between gap-3 border-t border-border/70 px-3.5 py-2.5">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-foreground">{displayTitle || author}</div>
                      <div className="truncate font-mono text-[11px] tabular-nums text-muted-foreground">{contentMeta}</div>
                    </div>
                    <span className="shrink-0 font-mono text-xs font-bold tracking-wider uppercase text-foreground underline decoration-rhine-accent decoration-2 underline-offset-4">
                      {t('archive.startReading')}
                    </span>
                  </div>
                </button>
              </div>
            </div>
          </article>
          </div>
        );
      }}
    </HomeMediaItemMenu>
  );
}

const HomeArchiveTweetRow = memo(function HomeArchiveTweetRow({
  archive,
  selectionMode,
  selected,
  onRequestEnterSelection,
  onToggleArchiveSelect,
  previewPriority,
}: {
  archive: Archive;
  selectionMode: boolean;
  selected: boolean;
  onRequestEnterSelection: () => void;
  onToggleArchiveSelect: (id: string, selected: boolean) => void;
  previewPriority: boolean;
}) {
  const { t } = useLanguage();
  const sizeMbLabel = formatArchiveSizeMb(archive.size);
  const contentMeta = `${t('archive.pages').replace('{count}', String(archive.pagecount))}${archive.progress > 0 && archive.pagecount > 0 ? ` · ${Math.round((archive.progress / archive.pagecount) * 100)}% ${t('common.read')}` : ''}${sizeMbLabel ? ` │ ${sizeMbLabel}` : ''}`;
  const coverAssetId = getArchiveAssetId(archive, 'cover');

  return (
    <HomeMediaTweetCard
      id={archive.arcid}
      type="archive"
      title={archive.title}
      description={archive.description}
      rawTags={archive.tags}
      detailPath={`/archive?id=${archive.arcid}`}
      readerTargetId={archive.arcid}
      previewArchiveId={archive.arcid}
      contentMeta={contentMeta}
      selectionMode={selectionMode}
      selected={selected}
      isFavorite={Boolean(archive.isfavorite)}
      isNew={archive.isnew}
      progress={archive.progress}
      thumbnailAssetId={coverAssetId}
      previewPriority={previewPriority}
      onToggleSelected={(nextSelected) => onToggleArchiveSelect(archive.arcid, nextSelected)}
      onRequestEnterSelection={onRequestEnterSelection}
    />
  );
});

const HomeTankoubonTweetRow = memo(function HomeTankoubonTweetRow({
  tankoubon,
  selectionMode,
  selected,
  onRequestEnterSelection,
  onToggleTankoubonSelect,
  previewPriority,
}: {
  tankoubon: Tankoubon;
  selectionMode: boolean;
  selected: boolean;
  onRequestEnterSelection: () => void;
  onToggleTankoubonSelect: (id: string, selected: boolean) => void;
  previewPriority: boolean;
}) {
  const { t } = useLanguage();
  const firstArchiveId = typeof tankoubon.children?.[0] === 'string' ? tankoubon.children[0] : '';
  const pageCount = typeof tankoubon.pagecount === 'number' ? tankoubon.pagecount : 0;
  const archiveCount = typeof tankoubon.archive_count === 'number' ? tankoubon.archive_count : 0;
  const coverAssetId = getCoverAssetId(tankoubon);
  return (
    <HomeMediaTweetCard
      id={tankoubon.tankoubon_id}
      type="tankoubon"
      title={tankoubon.title}
      description={tankoubon.description}
      rawTags={tankoubon.tags}
      detailPath={`/tankoubon?id=${tankoubon.tankoubon_id}`}
      readerTargetId={firstArchiveId || undefined}
      previewArchiveId={firstArchiveId || undefined}
      contentMeta={`${archiveCount} ${t('tankoubon.archives')} · ${t('tankoubon.totalPages').replace('{count}', String(pageCount))}`}
      selectionMode={selectionMode}
      selected={selected}
      isFavorite={Boolean(tankoubon.isfavorite)}
      isNew={Boolean(tankoubon.isnew)}
      thumbnailAssetId={coverAssetId}
      previewPriority={previewPriority}
      onToggleSelected={(nextSelected) => onToggleTankoubonSelect(tankoubon.tankoubon_id, nextSelected)}
      onRequestEnterSelection={onRequestEnterSelection}
    />
  );
});

export const HomeMediaTweet = memo(function HomeMediaTweet({
  items,
  selectionMode,
  selectedArchiveIds,
  selectedTankoubonIds,
  onRequestEnterSelection,
  onToggleArchiveSelect,
  onToggleTankoubonSelect,
}: HomeMediaTweetProps) {
  return (
    <div className="space-y-4">
      {items.map((item, index) => {
        if (isTankoubonItem(item)) {
          return (
            <HomeTankoubonTweetRow
              key={`tankoubon:${item.tankoubon_id}`}
              tankoubon={item}
              previewPriority={index < 2}
              selectionMode={selectionMode}
              selected={selectedTankoubonIds.has(item.tankoubon_id)}
              onRequestEnterSelection={onRequestEnterSelection}
              onToggleTankoubonSelect={onToggleTankoubonSelect}
            />
          );
        }

        return (
            <HomeArchiveTweetRow
              key={`archive:${item.arcid}`}
              archive={item}
              previewPriority={index < 2}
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

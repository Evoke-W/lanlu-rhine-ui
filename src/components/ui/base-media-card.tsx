"use client"

import * as React from 'react'
import Image from 'next/image'
import { usePathname, useRouter } from 'next/navigation'
import { Check, Eye, Heart, Square } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { BaseMediaCardEditController } from '@/components/ui/base-media-card-edit-controller'
import { MediaCardActions } from '@/components/ui/media-card-actions'
import type { BaseMediaCardProps } from '@/components/ui/base-media-card.types'
import { useLanguage } from '@/contexts/LanguageContext'
import { useRhineAppearance } from '@/contexts/RhineAppearanceContext'
import { useBaseMediaCardController } from '@/hooks/use-base-media-card-controller'
import { useRecommendationTracker } from '@/hooks/use-recommendation-tracker'
import { useRhine3DTouch } from '@/hooks/use-rhine-3d-touch'
import { armRouteCoverFlight, type CoverFlightRect } from '@/lib/utils/cover-flight'
import { setArchiveDetailReturnUrl, setReaderOriginHomeCoverId } from '@/lib/utils/home-state-cache'
import { ArchiveService } from '@/lib/services/archive-service'
import { buildReaderPath } from '@/lib/utils/reader'
import { cn, formatArchiveSizeMb } from '@/lib/utils/utils'
import { parseTags, stripNamespace } from '@/lib/utils/tag-utils'

export type { BaseMediaCardProps } from '@/components/ui/base-media-card.types'

export function BaseMediaCard({
  id,
  title,
  thumbnailId,
  thumbnailAssetId,
  thumbnailUrl,
  tags,
  summary,
  pagecount,
  progress = 0,
  fileSize,
  isnew = false,
  isfavorite = false,
  type,
  index = 0,
  badge,
  extraBadge,
  detailsLabel,
  pagesLabel,
  detailPath: detailPathOverride,
  readerPath: readerPathOverride,
  priority = false,
  eagerImage = false,
  hideMetaOnMobile = false,
  disableContentVisibility = false,
  disableEntranceAnimation = false,
  coverHeight,
  surfaceClassName,
  onDownload,
  canDownload,
  disableFavorite = false,
  disableEdit = false,
  disableDelete = false,
  disableReadStatus = false,
  onFavoriteToggle,
  selectable = false,
  selectionMode = false,
  selected = false,
  onToggleSelect,
  onRequestEnterSelection,
  extraMenuItems,
  onCoverAspectRatioChange,
  recommendationContext,
  onRecommendationOpenReader,
  onRecommendationOpenDetails,
  onRecommendationFavorite,
}: BaseMediaCardProps) {
  const imageSrc =
    thumbnailUrl && thumbnailUrl.trim().length > 0
      ? thumbnailUrl
      : ArchiveService.getAssetUrl(thumbnailAssetId)
  const hasImage = imageSrc.trim().length > 0

  const router = useRouter()
  const pathname = usePathname()
  const { t } = useLanguage()
  const { coverCrop } = useRhineAppearance()
  const isHomeCoverCrop = coverCrop && pathname === '/'
  const { trackOpenDetails, trackOpenReader, trackFavorite } = useRecommendationTracker({
    id,
    type,
    recommendationContext,
    onOpenReader: onRecommendationOpenReader,
    onOpenDetails: onRecommendationOpenDetails,
    onFavorite: onRecommendationFavorite,
  })
  const {
    canDelete,
    canEdit,
    coverNaturalAspectRatio,
    effectiveCoverAspectRatio,
    shouldCropLandscapeCover,
    deleting,
    displaySummary,
    displayTags,
    displayTitle,
    editOpen,
    favoriteLoading,
    handleContextMenu,
    handleDelete,
    handleDownload,
    handleEditSaved,
    handleImageError,
    handleImageLoad,
    handleOpenEdit,
    handleToggleReadStatus,
    imageError,
    imageLoaded,
    isFavorite,
    isNew,
    isNewStatusLoading,
    markImageLoaded,
    menuOpen,
    menuPosition,
    previewOpen,
    readStatusText,
    setEditOpen,
    setMenuOpen,
    setMenuPosition,
    setPreviewOpen,
    toggleFavorite,
    toggleSelected,
  } = useBaseMediaCardController({
    cropLandscapeToPortrait: isHomeCoverCrop,
    hasImage,
    id,
    imageSrc,
    isfavorite,
    isnew,
    onCoverAspectRatioChange,
    onFavoriteToggle,
    onRequestEnterSelection,
    onToggleSelect,
    selectable,
    selected,
    selectionMode,
    summary,
    t,
    tags,
    title,
    trackFavorite,
    type,
  })

  const allTags = React.useMemo(() => parseTags(displayTags), [displayTags])
  const displayAllTags = React.useMemo(() => allTags.map(stripNamespace), [allTags])
  const maxHoverTags = React.useMemo(() => (displaySummary ? 5 : 8), [displaySummary])
  const hoverTags = React.useMemo(() => {
    return allTags
      .filter((tag) => {
        const stripped = stripNamespace(tag).toLowerCase()
        return !stripped.includes('source') && !tag.toLowerCase().includes('source')
      })
      .slice(0, maxHoverTags)
  }, [allTags, maxHoverTags])
  const hoverTitleParts = React.useMemo(() => {
    return [
      displayAllTags.length > 0 ? `${t('archive.tags')}: ${displayAllTags.join(', ')}` : '',
      displaySummary ? `${t('archive.summary')}: ${displaySummary}` : '',
    ].filter(Boolean)
  }, [displayAllTags, displaySummary, t])

  const shouldEntranceAnimate = !disableEntranceAnimation && index < 24
  const animationDelay = shouldEntranceAnimate ? Math.min(index * 50, 500) : 0
  const detailPath = detailPathOverride || (type === 'archive' ? `/archive?id=${id}` : `/tankoubon?id=${id}`)
  const readerTargetId = type === 'archive' ? id : thumbnailId
  const readerPath = readerPathOverride || (readerTargetId
    ? buildReaderPath(readerTargetId, type === 'archive' ? progress : undefined, type !== 'archive' ? id : undefined)
    : detailPath)
  const progressPercent = pagecount > 0 ? Math.round((progress / pagecount) * 100) : 0
  const sizeMbLabel = formatArchiveSizeMb(fileSize)
  const [touchInputEnabled, setTouchInputEnabled] = React.useState(false)
  const effectiveCanDelete = !disableDelete && canDelete
  const effectiveCanEdit = !disableEdit && canEdit
  const effectiveCanToggleFavorite = !disableFavorite && Boolean(onFavoriteToggle)
  const effectiveCanDownload = canDownload ?? (type === 'archive' || Boolean(onDownload))

  React.useEffect(() => {
    if (typeof window === 'undefined') return
    const mediaQuery = window.matchMedia?.('(pointer: coarse)')
    const update = () => {
      setTouchInputEnabled(Boolean(mediaQuery?.matches || navigator.maxTouchPoints > 0))
    }
    update()
    mediaQuery?.addEventListener?.('change', update)
    return () => mediaQuery?.removeEventListener?.('change', update)
  }, [])

  const armFlightFromCover = React.useCallback((target: 'reader' | 'archive') => {
    const coverEl = coverBoxRef.current
    if (!coverEl || !hasImage || imageError || !imageSrc) return
    const r = coverEl.getBoundingClientRect()
    if (r.width < 8 || r.height < 8) return
    const nestedImg = coverEl.querySelector('img') as HTMLImageElement | null
    const naturalAspect =
      nestedImg && nestedImg.naturalWidth > 0 && nestedImg.naturalHeight > 0
        ? nestedImg.naturalWidth / nestedImg.naturalHeight
        : coverNaturalAspectRatio
    armRouteCoverFlight({
      target,
      id: target === 'reader' ? (readerTargetId || id) : id,
      src: nestedImg?.currentSrc || imageSrc,
      fromRect: { left: r.left, top: r.top, width: r.width, height: r.height },
      fromRadius: '4px',
      fromNaturalAspect: naturalAspect,
      direction: 'open',
    })
  }, [coverNaturalAspectRatio, hasImage, id, imageError, imageSrc, readerTargetId])

  const navigateToReader = React.useCallback(() => {
    if (typeof window !== 'undefined') {
      const currentPath = window.location.pathname || '/';
      if (currentPath === '/') {
        setReaderOriginHomeCoverId(id);
      } else if (currentPath.startsWith('/library')) {
        setReaderOriginHomeCoverId(id, {
          surface: 'library',
          returnUrl: `${currentPath}${window.location.search || ''}`,
        });
      }
    }
    armFlightFromCover('reader')
    trackOpenReader()
    router.push(readerPath)
  }, [armFlightFromCover, id, readerPath, router, trackOpenReader])

  const navigateToDetails = React.useCallback(() => {
    if (typeof window !== 'undefined') {
      const currentPath = window.location.pathname || '/';
      if (currentPath === '/') {
        setReaderOriginHomeCoverId(id);
      } else if (currentPath.startsWith('/library')) {
        setReaderOriginHomeCoverId(id, {
          surface: 'library',
          returnUrl: `${currentPath}${window.location.search || ''}`,
        });
      } else if (type === 'archive' && !currentPath.startsWith('/archive')) {
        setArchiveDetailReturnUrl(id, `${currentPath}${window.location.search || ''}`);
      }
    }
    if (type === 'archive') {
      armFlightFromCover('archive')
    }
    trackOpenDetails()
    router.push(detailPath)
  }, [armFlightFromCover, detailPath, id, router, trackOpenDetails, type])

  const specimenCode = id ? `#${String(id).slice(0, 5).toUpperCase()}` : '';
  const cardSurfaceRef = React.useRef<HTMLDivElement | null>(null);
  const coverBoxRef = React.useRef<HTMLDivElement | null>(null);

  React.useLayoutEffect(() => {
    if (!hasImage || imageError || imageLoaded) return;
    const img = coverBoxRef.current?.querySelector('img');
    if (img && img.complete && img.naturalWidth > 0) {
      markImageLoaded(img.naturalWidth, img.naturalHeight);
    }
  }, [hasImage, imageError, imageLoaded, imageSrc, markImageLoaded]);
  const [coverFlightSource, setCoverFlightSource] = React.useState<{
    src: string;
    rect: CoverFlightRect;
    element?: HTMLElement | null;
    menuRect?: CoverFlightRect | null;
  } | null>(null);

  const [menuMounted, setMenuMounted] = React.useState(false);
  const [menuMorphSource, setMenuMorphSource] = React.useState<{
    src?: string;
    rect: CoverFlightRect;
    element?: HTMLElement | null;
  } | null>(null);

  // 移动端 3D-Touch 长按触发右键菜单（从浮起封面动态形变过渡到菜单卡片）
  const handleLongPressMenu = React.useCallback((pos: { x: number; y: number; rect?: CoverFlightRect }) => {
    if (selectionMode) return
    setPreviewOpen(false)
    setMenuPosition({ x: pos.x, y: pos.y })
    const coverEl = coverBoxRef.current
    const fallbackRect = coverEl?.getBoundingClientRect()
    const morphRect = pos.rect ?? (fallbackRect ? { left: fallbackRect.left, top: fallbackRect.top, width: fallbackRect.width, height: fallbackRect.height } : null)
    if (morphRect && morphRect.width > 8 && morphRect.height > 8) {
      setMenuMorphSource({
        src: hasImage && !imageError ? imageSrc : undefined,
        rect: morphRect,
        element: coverEl ?? cardSurfaceRef.current,
      })
    } else {
      setMenuMorphSource(null)
    }
    setMenuMounted(true)
    setMenuOpen(true)
  }, [hasImage, imageError, imageSrc, selectionMode, setMenuOpen, setMenuPosition, setPreviewOpen])

  const { touchHandlers: rhine3DTouchHandlers, consumeClick: consume3DTouchClick } = useRhine3DTouch({
    targetRef: cardSurfaceRef,
    onTrigger: handleLongPressMenu,
    disabled: selectionMode || !touchInputEnabled,
    thresholdMs: 380,
  })

  // 菜单打开状态变化处理
  const handleMenuOpenChange = React.useCallback((open: boolean) => {
    if (open) setMenuMounted(true)
    setMenuOpen(open)
    if (open) {
      setPreviewOpen(false)
    }
  }, [setMenuOpen, setPreviewOpen])

  const handleOpenEditWithFlight = React.useCallback((menuRect?: CoverFlightRect) => {
    const coverEl = coverBoxRef.current
    if (coverEl && hasImage && !imageError) {
      const r = coverEl.getBoundingClientRect()
      if (r.width > 8 && r.height > 8) {
        setCoverFlightSource({
          src: imageSrc,
          rect: { left: r.left, top: r.top, width: r.width, height: r.height },
          element: coverEl,
          menuRect: menuRect ?? null,
        })
      } else if (menuRect) {
        setCoverFlightSource({ src: '', rect: menuRect, menuRect })
      } else {
        setCoverFlightSource(null)
      }
    } else if (menuRect) {
      setCoverFlightSource({ src: '', rect: menuRect, menuRect })
    } else {
      setCoverFlightSource(null)
    }
    handleOpenEdit()
  }, [handleOpenEdit, hasImage, imageError, imageSrc])

  const handleCardMouseMove = React.useCallback(
    (event: React.MouseEvent<HTMLDivElement>) => {
      if (touchInputEnabled || !cardSurfaceRef.current) return;
      const rect = event.currentTarget.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const nx = (event.clientX - rect.left) / rect.width - 0.5;
      const ny = (event.clientY - rect.top) / rect.height - 0.5;
      const el = cardSurfaceRef.current;
      el.style.setProperty('--rx', `${(-ny * 6).toFixed(2)}deg`);
      el.style.setProperty('--ry', `${(nx * 7).toFixed(2)}deg`);
      el.style.setProperty('--ty', '-3px');
      el.style.setProperty('--gx', `${((nx + 0.5) * 100).toFixed(1)}%`);
      el.style.setProperty('--gy', `${((ny + 0.5) * 100).toFixed(1)}%`);
    },
    [touchInputEnabled]
  );

  const handleCardMouseLeave = React.useCallback(() => {
    if (!cardSurfaceRef.current) return;
    const el = cardSurfaceRef.current;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
    el.style.setProperty('--ty', '0px');
  }, []);

  return (
    <>
      {(menuOpen || menuMounted) ? (
        <MediaCardActions
          canDelete={effectiveCanDelete}
          canDownload={effectiveCanDownload}
          canEdit={effectiveCanEdit}
          canToggleFavorite={effectiveCanToggleFavorite}
          deleting={deleting}
          favoriteLoading={favoriteLoading}
          isFavorite={isFavorite}
          isNew={isNew}
          isNewStatusLoading={isNewStatusLoading}
          menuOpen={menuOpen}
          menuPosition={menuPosition}
          menuMorphSource={menuMorphSource}
          onDelete={handleDelete}
          onDownload={onDownload || handleDownload}
          onOpenChange={handleMenuOpenChange}
          onOpenEdit={handleOpenEditWithFlight}
          onToggleFavorite={toggleFavorite}
          onToggleReadStatus={disableReadStatus ? async () => {} : handleToggleReadStatus}
          onUseMultiSelect={() => toggleSelected(true)}
          onStartReading={navigateToReader}
          readStatusText={readStatusText}
          readerTargetId={readerTargetId}
          extraMenuItems={extraMenuItems}
          selectable={selectable}
          selectionMode={selectionMode}
          showDeleteAction={!disableDelete}
          showEditAction={!disableEdit}
          showFavoriteAction={!disableFavorite}
          showReadStatusAction={!disableReadStatus}
          t={t}
          type={type}
        />
      ) : null}

      <div
        data-rhine-card-entrance="true"
        className={[
          'group cursor-pointer motion-reduce:animate-none',
          shouldEntranceAnimate ? 'motion-safe:animate-archive-card-in' : '',
        ].filter(Boolean).join(' ')}
        style={{
          animationDelay: shouldEntranceAnimate ? `${animationDelay}ms` : undefined,
          ...(disableContentVisibility
            ? {}
            : {
                contentVisibility: 'auto',
                containIntrinsicSize: '220px 420px',
              }),
        }}
        title={hoverTitleParts.length > 0 ? `${displayTitle}\n${hoverTitleParts.join('\n')}` : displayTitle}
        onClick={(event) => {
          if (consume3DTouchClick()) {
            event.preventDefault()
            return
          }
          // 关闭预览浮层
          setPreviewOpen(false)

          if (selectionMode && selectable) {
            event.preventDefault()
            toggleSelected()
            return
          }
          navigateToReader()
        }}
        onContextMenuCapture={(event) => {
          event.preventDefault()
        }}
        onContextMenu={(event) => {
          setMenuMorphSource(null)
          setMenuMounted(true)
          handleContextMenu(event)
        }}
        onTouchStart={touchInputEnabled ? rhine3DTouchHandlers.onTouchStart : undefined}
        onTouchEnd={touchInputEnabled ? rhine3DTouchHandlers.onTouchEnd : undefined}
        onTouchMove={touchInputEnabled ? rhine3DTouchHandlers.onTouchMove : undefined}
        onTouchCancel={touchInputEnabled ? rhine3DTouchHandlers.onTouchCancel : undefined}
        onMouseMove={!touchInputEnabled ? handleCardMouseMove : undefined}
        onMouseLeave={!touchInputEnabled ? handleCardMouseLeave : undefined}
      >
        <div ref={cardSurfaceRef} className="rhine-card-3d">
          <Card
            data-rhine-gallery-square="true"
            className={cn(
              'overflow-hidden rounded-none border border-border/85 bg-card/90 transition-[border-color,box-shadow] duration-200 group-hover:border-foreground/55 dark:group-hover:border-rhine-accent/70 group-hover:shadow-[0_14px_30px_-14px_var(--shadow)]',
              selected && 'border-rhine-accent ring-2 ring-rhine-accent/60',
              surfaceClassName
            )}
          >
            <div
              ref={coverBoxRef}
              data-rhine-card-cover={id}
              className="bg-muted relative group overflow-hidden"
              style={coverHeight != null ? { height: `${coverHeight}px` } : { aspectRatio: String(effectiveCoverAspectRatio) }}
            >
              {/* Top Rhine optical registration rail, tactical shutter vignette & 4 corner targeting brackets */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 z-30 h-[2px] origin-left scale-x-0 bg-rhine-accent transition-transform duration-200 ease-out group-hover:scale-x-100"
              />
              <span
                aria-hidden="true"
                className="pointer-events-none absolute right-0 top-0 z-30 h-0 w-0 border-r-[18px] border-t-[18px] border-r-rhine-accent border-t-transparent opacity-0 transition-opacity duration-200 group-hover:opacity-100"
              />
              <div aria-hidden="true" className="rhine-card-glint pointer-events-none absolute inset-0 z-15" />
              <span aria-hidden="true" className="rhine-reticle-corner pointer-events-none absolute left-2 top-2 z-30 h-3 w-3 border-l-2 border-t-2 border-rhine-accent" />
              <span aria-hidden="true" className="rhine-reticle-corner pointer-events-none absolute right-2 top-2 z-30 h-3 w-3 border-r-2 border-t-2 border-rhine-accent" />
              <span aria-hidden="true" className="rhine-reticle-corner pointer-events-none absolute bottom-2 left-2 z-30 h-3 w-3 border-b-2 border-l-2 border-rhine-accent" />
              <span aria-hidden="true" className="rhine-reticle-corner pointer-events-none absolute bottom-2 right-2 z-30 h-3 w-3 border-b-2 border-r-2 border-rhine-accent" />

            {!imageError && hasImage ? (
              <Image
                src={imageSrc}
                alt={displayTitle}
                fill
                className={cn(
                  'object-cover select-none transition-[opacity,transform] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-105',
                  imageLoaded ? 'opacity-100' : 'opacity-0',
                  shouldCropLandscapeCover && 'object-left'
                )}
                priority={priority}
                loading={priority ? undefined : eagerImage ? 'eager' : undefined}
                sizes="(max-width: 640px) 50vw, (max-width: 768px) 33vw, (max-width: 1024px) 25vw, (max-width: 1280px) 20vw, 16vw"
                decoding="async"
                draggable={false}
                style={{
                  WebkitTouchCallout: 'none',
                  WebkitUserSelect: 'none',
                  userSelect: 'none',
                }}
                onLoad={handleImageLoad}
                onContextMenu={(event) => event.preventDefault()}
                onDragStart={(event) => event.preventDefault()}
                onError={handleImageError}
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center">
                <span className="text-muted-foreground">{t('archive.noCover')}</span>
              </div>
            )}

            {selectionMode && !selected && (
              <div className="absolute inset-0 z-1 bg-black/45 pointer-events-none" />
            )}

            {badge && (
              <div
                className={[
                  'absolute top-2 z-30 transition-[left]',
                  selectable ? (selectionMode || selected ? 'left-10' : 'left-2 md:group-hover:left-10') : 'left-2',
                ].join(' ')}
              >
                {badge}
              </div>
            )}

            {selectable && (
              <div
                className={[
                  'absolute top-2 left-2 z-40 transition-all',
                  selectionMode || selected
                    ? 'opacity-100 translate-y-0 pointer-events-auto'
                    : 'opacity-0 -translate-y-1 pointer-events-none md:group-hover:opacity-100 md:group-hover:translate-y-0 md:group-hover:pointer-events-auto',
                ].join(' ')}
              >
                <button
                  type="button"
                  className={[
                    'inline-flex h-7 w-7 items-center justify-center rounded-[2px] border transition-colors',
                    selected
                      ? 'bg-rhine-accent text-[#111214] border-rhine-accent shadow-xs'
                      : 'bg-[#111214]/70 text-[#f4f3f0] border-white/35 hover:bg-[#111214]/90',
                  ].join(' ')}
                  onClick={(event) => {
                    event.stopPropagation()
                    toggleSelected()
                  }}
                  aria-label={selected ? t('home.unselectItem') : t('home.selectItem')}
                  title={selected ? t('home.unselectItem') : t('home.selectItem')}
                >
                  {selected ? <Check className="h-4 w-4" /> : <Square className="h-4 w-4" />}
                </button>
              </div>
            )}

            {isNew && (
              <Badge className="rhine-chamfer-sm absolute top-2 right-2 z-30 border-0 bg-rhine-orange px-2 py-0.5 font-mono text-[10px] font-bold tracking-[0.12em] uppercase text-[#111214] hover:bg-rhine-orange">
                {t('archive.new')}
              </Badge>
            )}

            {extraBadge && <div className="absolute bottom-2.5 right-2 z-30">{extraBadge}</div>}

            {progress > 0 && pagecount > 0 && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 h-[3px] bg-black/45">
                <div
                  className="h-full bg-rhine-accent transition-[width] duration-300"
                  style={{ width: `${Math.min(100, Math.max(0, progressPercent))}%` }}
                />
              </div>
            )}

            <div
              className={[
                'absolute bottom-3 left-2.5 z-20 items-center gap-1.5',
                'flex',
                'opacity-0 translate-y-1 transition-all',
                'group-hover:opacity-100 group-hover:translate-y-0',
                previewOpen ? 'opacity-100 translate-y-0' : '',
              ].join(' ')}
              onClick={(event) => event.stopPropagation()}
            >
              <Button
                size="icon"
                variant="secondary"
                className="rhine-chamfer-sm h-8 w-8 border border-white/25 bg-[#111214]/75 text-[#f4f3f0] hover:border-rhine-accent hover:bg-rhine-accent hover:text-[#111214]"
                aria-label={detailsLabel || t('archive.details')}
                title={detailsLabel || t('archive.details')}
                onClick={navigateToDetails}
              >
                <Eye className="h-4 w-4" />
              </Button>
              {!disableFavorite && (
                <Button
                  type="button"
                  size="icon"
                  variant="secondary"
                  className={[
                    'rhine-chamfer-sm h-8 w-8 border border-white/25 bg-[#111214]/75 text-[#f4f3f0] hover:border-rhine-accent hover:bg-rhine-accent hover:text-[#111214]',
                    isFavorite ? 'text-red-400' : '',
                  ].filter(Boolean).join(' ')}
                  aria-label={isFavorite ? t('common.unfavorite') : t('common.favorite')}
                  title={isFavorite ? t('common.unfavorite') : t('common.favorite')}
                  disabled={favoriteLoading || !effectiveCanToggleFavorite}
                  onClick={async (event) => {
                    event.stopPropagation()
                    await toggleFavorite()
                  }}
                >
                  <Heart className={`h-4 w-4 ${isFavorite ? 'fill-current' : ''}`} />
                </Button>
              )}
            </div>

            <div
              className={[
                'pointer-events-none absolute inset-0 z-10 flex items-end bg-linear-to-t from-[#0b0b0c]/88 via-[#0b0b0c]/42 to-transparent transition-opacity',
                'opacity-0 group-hover:opacity-100',
                previewOpen ? 'opacity-100' : '',
              ].join(' ')}
            >
              {(allTags.length > 0 || displaySummary) && (
                <div className="w-full p-2.5 pb-12 space-y-2">
                  {allTags.length > 0 && (
                    <div
                      className={[
                        'flex flex-wrap gap-1 overflow-hidden',
                        displaySummary ? 'max-h-[48px]' : 'max-h-[72px]',
                      ].join(' ')}
                    >
                      {hoverTags.map((tag, tagIdx) => (
                        <span
                          key={tag}
                          className={[
                            'rounded-[2px] border border-white/20 bg-black/60 px-1.5 py-0.5 font-mono text-[10px] text-[#f4f3f0] transition-[transform,opacity] duration-200',
                            previewOpen
                              ? 'translate-y-0 opacity-100'
                              : 'translate-y-1 opacity-0 group-hover:translate-y-0 group-hover:opacity-100',
                          ].join(' ')}
                          style={{ transitionDelay: `${Math.min(tagIdx * 24, 160)}ms` }}
                        >
                          {stripNamespace(tag)}
                        </span>
                      ))}
                      {allTags.length > hoverTags.length && (
                        <span className="rounded-[2px] border border-white/20 bg-black/55 px-1.5 py-0.5 font-mono text-[10px] text-[#f4f3f0]">
                          +{allTags.length - hoverTags.length}
                        </span>
                      )}
                    </div>
                  )}
                  {displaySummary && (
                    <div className="text-[11px] leading-snug text-white/90 line-clamp-3">{displaySummary}</div>
                  )}
                </div>
              )}
            </div>
          </div>
          </Card>
        </div>

        <div className="pt-2.5">
          <div className="mb-1 flex items-center gap-1.5">
            <span
              aria-hidden="true"
              className="h-1 w-1 shrink-0 bg-muted-foreground/45 transition-colors group-hover:bg-rhine-accent"
            />
            <button
              type="button"
              className="block w-full truncate text-left text-[13.5px] font-semibold tracking-tight transition-colors group-hover:text-foreground hover:underline hover:decoration-rhine-accent hover:underline-offset-4"
              title={displayTitle}
              aria-label={displayTitle}
              onClick={(event) => {
                event.stopPropagation()
                navigateToDetails()
              }}
            >
              {displayTitle}
            </button>
          </div>
          <div
            className={[
              'flex items-center justify-between gap-2 font-mono text-[11px] tabular-nums text-muted-foreground',
              hideMetaOnMobile ? 'hidden sm:flex' : '',
              'mt-1',
            ].join(' ')}
          >
            <span className="truncate">
              {pagesLabel || t('archive.pages').replace('{count}', String(pagecount))}
              {progress > 0 && pagecount > 0 && (
                <span className="text-foreground font-medium"> • {progressPercent}%</span>
              )}
              {sizeMbLabel && (
                <>
                  <span aria-hidden="true" className="mx-1 opacity-40">│</span>
                  <span>{sizeMbLabel}</span>
                </>
              )}
            </span>
            {specimenCode ? (
              <span className="hidden sm:inline shrink-0 text-[10px] tracking-wider opacity-60 transition-colors group-hover:text-rhine-accent group-hover:opacity-100">
                {specimenCode}
              </span>
            ) : null}
          </div>
        </div>
      </div>

      {editOpen ? (
        <BaseMediaCardEditController
          id={id}
          initialSummary={displaySummary}
          initialTags={displayTags}
          initialTitle={displayTitle}
          onOpenChange={setEditOpen}
          onSaved={handleEditSaved}
          thumbnailAssetId={thumbnailAssetId}
          type={type}
          coverFlightSource={coverFlightSource}
        />
      ) : null}
    </>
  )
}

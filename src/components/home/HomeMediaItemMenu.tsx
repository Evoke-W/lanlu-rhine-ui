'use client';

import type { MouseEvent as ReactMouseEvent, ReactNode, RefObject, TouchEvent as ReactTouchEvent } from 'react';
import { useCallback, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  BookOpen,
  CheckCircle,
  Download,
  Edit,
  Heart,
  RotateCcw,
  Square,
  Trash2,
} from 'lucide-react';
import { RhineContextPopover, type RhineContextPopoverItem } from '@/components/ui/rhine-context-popover';
import { BaseMediaCardEditController } from '@/components/ui/base-media-card-edit-controller';
import { useAuth } from '@/contexts/AuthContext';
import { useConfirmContext } from '@/contexts/ConfirmProvider';
import { useLanguage } from '@/contexts/LanguageContext';
import { useToast } from '@/hooks/use-toast';
import { useRhine3DTouch } from '@/hooks/use-rhine-3d-touch';
import { armRouteCoverFlight, type CoverFlightRect } from '@/lib/utils/cover-flight';
import { setReaderOriginHomeCoverId } from '@/lib/utils/home-state-cache';
import { ArchiveService } from '@/lib/services/archive-service';
import { FavoriteService } from '@/lib/services/favorite-service';
import { TankoubonService } from '@/lib/services/tankoubon-service';
import { appEvents, AppEvents } from '@/lib/utils/events';
import { logger } from '@/lib/utils/logger';
import { buildReaderPath } from '@/lib/utils/reader';

type HomeMediaItemType = 'archive' | 'tankoubon';

type RenderState = {
  displayDescription: string;
  displayTags: string;
  displayTitle: string;
  favoriteLoading: boolean;
  handleContextMenu: (event: ReactMouseEvent<HTMLElement>) => void;
  handleContextMenuCapture: (event: ReactMouseEvent<HTMLElement>) => void;
  isFavorite: boolean;
  isNew: boolean;
  navigateToReader: () => void;
  navigateToDetails: () => void;
  toggleFavorite: () => Promise<void>;
  toggleSelected: (nextSelected?: boolean) => void;
  touchTargetRef: RefObject<HTMLDivElement | null>;
  coverRef: RefObject<HTMLDivElement | null>;
  touchHandlers: {
    onTouchStart: (event: ReactTouchEvent) => void;
    onTouchMove: (event: ReactTouchEvent) => void;
    onTouchEnd: () => void;
    onTouchCancel: () => void;
  };
  consumeTouchClick: () => boolean;
};

type SyncedValue<T> = {
  source: T;
  value: T;
} | null;

type Props = {
  children: (state: RenderState) => ReactNode;
  description: string;
  id: string;
  isFavorite?: boolean;
  isNew?: boolean;
  progress?: number;
  readerTargetId?: string;
  selectable?: boolean;
  selected?: boolean;
  selectionMode?: boolean;
  tags: string;
  thumbnailAssetId?: number;
  title: string;
  type: HomeMediaItemType;
  onRequestEnterSelection?: () => void;
  onToggleSelect?: (selected: boolean) => void;
};

function resolveSyncedValue<T>(state: SyncedValue<T>, source: T): T {
  return state !== null && Object.is(state.source, source) ? state.value : source;
}

export function HomeMediaItemMenu({
  children,
  description,
  id,
  isFavorite: initialFavorite = false,
  isNew: initialIsNew = false,
  progress,
  readerTargetId,
  selectable = false,
  selected = false,
  selectionMode = false,
  tags,
  thumbnailAssetId,
  title,
  type,
  onRequestEnterSelection,
  onToggleSelect,
}: Props) {
  const router = useRouter();
  const { t } = useLanguage();
  const { isAuthenticated, user } = useAuth();
  const { error: showError } = useToast();
  const { confirm } = useConfirmContext();
  const baseDescription = description || '';
  const baseTags = tags || '';
  const baseFavorite = Boolean(initialFavorite);
  const baseIsNew = Boolean(initialIsNew);

  const [menuOpen, setMenuOpen] = useState(false);
  const [menuPosition, setMenuPosition] = useState({ x: 0, y: 0 });
  const [displayTitleState, setDisplayTitleState] = useState<SyncedValue<string>>(null);
  const [displayDescriptionState, setDisplayDescriptionState] = useState<SyncedValue<string>>(null);
  const [displayTagsState, setDisplayTagsState] = useState<SyncedValue<string>>(null);
  const [favoriteState, setFavoriteState] = useState<SyncedValue<boolean>>(null);
  const [isNewState, setIsNewState] = useState<SyncedValue<boolean>>(null);
  const [favoriteLoading, setFavoriteLoading] = useState(false);
  const [isNewStatusLoading, setIsNewStatusLoading] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [coverFlightSource, setCoverFlightSource] = useState<{
    src: string;
    rect: CoverFlightRect;
    element?: HTMLElement | null;
    menuRect?: CoverFlightRect | null;
  } | null>(null);
  const [menuMorphSource, setMenuMorphSource] = useState<{
    src?: string;
    rect: CoverFlightRect;
    element?: HTMLElement | null;
  } | null>(null);
  const touchTargetRef = useRef<HTMLDivElement | null>(null);
  const coverRef = useRef<HTMLDivElement | null>(null);

  const { touchHandlers, consumeClick: consumeTouchClick } = useRhine3DTouch({
    targetRef: touchTargetRef,
    disabled: selectionMode,
    thresholdMs: 380,
    onTrigger: (pos) => {
      if (selectionMode) return;
      setMenuPosition({ x: pos.x, y: pos.y });
      const coverEl = coverRef.current ?? touchTargetRef.current;
      const liveRect = coverEl?.getBoundingClientRect();
      const morphRect = pos.rect ?? (liveRect ? { left: liveRect.left, top: liveRect.top, width: liveRect.width, height: liveRect.height } : null);
      if (morphRect && morphRect.width > 8 && morphRect.height > 8) {
        setMenuMorphSource({
          src: ArchiveService.getAssetUrl(thumbnailAssetId) || undefined,
          rect: morphRect,
          element: coverEl,
        });
      } else {
        setMenuMorphSource(null);
      }
      setMenuOpen(true);
    },
  });

  const isAdmin = user?.isAdmin === true;
  const canEdit = isAuthenticated;
  const canDelete = type === 'archive' ? isAdmin : isAuthenticated;
  const detailPath = type === 'archive' ? `/archive?id=${id}` : `/tankoubon?id=${id}`;
  const readerPath = readerTargetId
    ? buildReaderPath(readerTargetId, type === 'archive' ? progress : undefined, type !== 'archive' ? id : undefined)
    : detailPath;
  const menuActionDisabled = deleting;
  const displayTitle = resolveSyncedValue(displayTitleState, title);
  const displayDescription = resolveSyncedValue(displayDescriptionState, baseDescription);
  const displayTags = resolveSyncedValue(displayTagsState, baseTags);
  const isFavorite = resolveSyncedValue(favoriteState, baseFavorite);
  const isNew = resolveSyncedValue(isNewState, baseIsNew);

  const emitRefresh = useCallback(() => {
    appEvents.emit(AppEvents.ARCHIVES_REFRESH);
  }, []);

  const resolveCoverMetrics = useCallback(() => {
    const coverEl = coverRef.current;
    const nestedImg = coverEl?.querySelector('img') as HTMLImageElement | null;
    const fallbackSrc = thumbnailAssetId ? `/api/assets/${thumbnailAssetId}` : '';
    const resolvedSrc = nestedImg?.currentSrc || nestedImg?.getAttribute('src') || fallbackSrc;
    const naturalAspect =
      nestedImg && nestedImg.naturalWidth > 0 && nestedImg.naturalHeight > 0
        ? nestedImg.naturalWidth / nestedImg.naturalHeight
        : undefined;
    const rect = coverEl?.getBoundingClientRect();
    return { coverEl, resolvedSrc, naturalAspect, rect };
  }, [thumbnailAssetId]);

  const navigateToReader = useCallback(() => {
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
    const { resolvedSrc, naturalAspect, rect } = resolveCoverMetrics();
    if (rect && resolvedSrc && rect.width >= 8 && rect.height >= 8) {
      armRouteCoverFlight({
        target: 'reader',
        id: readerTargetId || id,
        src: resolvedSrc,
        fromRect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
        fromRadius: '2px',
        fromNaturalAspect: naturalAspect,
        direction: 'open',
      });
    }
    router.push(readerPath);
  }, [id, readerPath, readerTargetId, resolveCoverMetrics, router]);

  const navigateToDetails = useCallback(() => {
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
    if (type === 'archive') {
      const { resolvedSrc, naturalAspect, rect } = resolveCoverMetrics();
      if (rect && resolvedSrc && rect.width >= 8 && rect.height >= 8) {
        armRouteCoverFlight({
          target: 'archive',
          id,
          src: resolvedSrc,
          fromRect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
          fromRadius: '2px',
          fromNaturalAspect: naturalAspect,
          direction: 'open',
        });
      }
    }
    router.push(detailPath);
  }, [detailPath, id, resolveCoverMetrics, router, type]);

  const toggleSelected = useCallback((nextSelected?: boolean) => {
    if (!selectable || !onToggleSelect) return;
    const value = typeof nextSelected === 'boolean' ? nextSelected : !selected;
    if (value && !selectionMode) onRequestEnterSelection?.();
    onToggleSelect(value);
  }, [onRequestEnterSelection, onToggleSelect, selectable, selected, selectionMode]);

  const toggleFavorite = useCallback(async () => {
    if (favoriteLoading) return;
    setFavoriteLoading(true);
    try {
      const success = type === 'archive'
        ? await FavoriteService.setFavorite('archive', id, !isFavorite)
        : await FavoriteService.setFavorite('tankoubon', id, !isFavorite);
      if (success) {
        setFavoriteState({ source: baseFavorite, value: !isFavorite });
      }
    } catch (error) {
      logger.operationFailed('toggle favorite from home menu', error, { id, type });
    } finally {
      setFavoriteLoading(false);
    }
  }, [baseFavorite, favoriteLoading, id, isFavorite, type]);

  const handleContextMenuCapture = useCallback((event: ReactMouseEvent<HTMLElement>) => {
    event.preventDefault();
  }, []);

  const handleContextMenu = useCallback((event: ReactMouseEvent<HTMLElement>) => {
    event.preventDefault();
    event.stopPropagation();
    if (selectionMode) return;
    setMenuMorphSource(null);
    setMenuPosition({ x: event.clientX, y: event.clientY });
    setMenuOpen(true);
  }, [selectionMode]);

  const handleDownload = useCallback(() => {
    if (type !== 'archive') return;
    void ArchiveService.downloadArchive(id);
  }, [id, type]);

  const handleToggleReadStatus = useCallback(async () => {
    if (type !== 'archive' || isNewStatusLoading) return;
    setIsNewStatusLoading(true);
    try {
      if (isNew) {
        await ArchiveService.clearIsNew(id);
      } else {
        await ArchiveService.setIsNew(id);
      }
      setIsNewState({ source: baseIsNew, value: !isNew });
      emitRefresh();
    } catch (error) {
      logger.operationFailed('toggle archive read status from home menu', error, { id });
      showError(isNew ? t('archive.markAsReadFailed') : t('archive.markAsNewFailed'));
    } finally {
      setIsNewStatusLoading(false);
    }
  }, [baseIsNew, emitRefresh, id, isNew, isNewStatusLoading, showError, t, type]);

  const handleOpenEdit = useCallback((menuRect?: CoverFlightRect) => {
    if (!canEdit) {
      showError(t('library.loginRequired'));
      return;
    }
    const { coverEl, resolvedSrc, rect } = resolveCoverMetrics();
    const coverSrc = resolvedSrc || ArchiveService.getAssetUrl(thumbnailAssetId);
    if (coverEl && coverSrc && rect && rect.width > 8 && rect.height > 8) {
      setCoverFlightSource({
        src: coverSrc,
        rect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
        element: coverEl,
        menuRect: menuRect ?? null,
      });
    } else if (menuRect) {
      setCoverFlightSource({ src: '', rect: menuRect, menuRect });
    } else {
      setCoverFlightSource(null);
    }
    setEditOpen(true);
  }, [canEdit, resolveCoverMetrics, showError, t, thumbnailAssetId]);

  // Optimistically update the card display after the shared edit controller saves.
  // The controller itself handles metadata fetching, uploads, saving and emits
  // ARCHIVES_REFRESH, so here we only mirror the saved values onto the card.
  const handleEditSaved = useCallback(
    (next: { summary: string; tags: string; title: string }) => {
      if (next.title) setDisplayTitleState({ source: title, value: next.title });
      setDisplayDescriptionState({ source: baseDescription, value: next.summary });
      setDisplayTagsState({ source: baseTags, value: next.tags });
    },
    [baseDescription, baseTags, title]
  );

  const handleDelete = useCallback(async () => {
    if (!canDelete) {
      showError(type === 'archive' ? t('common.accessDenied') : t('library.loginRequired'));
      return;
    }
    if (deleting) return;

    const confirmed = await confirm({
      title: type === 'archive' ? t('common.delete') : t('tankoubon.deleteConfirmTitle'),
      description: type === 'archive'
        ? `${t('common.delete')} ${t('archive.archiveLabel')}: "${displayTitle}"`
        : t('tankoubon.deleteConfirmMessage'),
      confirmText: t('common.delete'),
      cancelText: t('common.cancel'),
      variant: 'destructive',
    });
    if (!confirmed) return;

    setDeleting(true);
    try {
      if (type === 'archive') {
        await ArchiveService.deleteArchive(id);
      } else {
        await TankoubonService.deleteTankoubon(id);
      }
      appEvents.emit(AppEvents.ARCHIVE_ITEM_MUTATED, {
        id,
        type,
        action: 'deleted' as const,
      });
      if (typeof window !== 'undefined' && window.location.pathname !== '/') {
        emitRefresh();
      }
    } catch (error) {
      logger.operationFailed('delete from home menu', error, { id, type });
      showError(t('common.error'));
    } finally {
      setDeleting(false);
    }
  }, [canDelete, confirm, deleting, displayTitle, emitRefresh, id, showError, t, type]);

  const readStatusLabel = isNew ? t('archive.markAsRead') : t('archive.markAsNew');

  const popoverItems: RhineContextPopoverItem[] = [
    ...(selectable && !selectionMode
      ? [
          {
            id: 'use-multi-select',
            label: t('home.useMultiSelect'),
            icon: Square,
            onSelect: () => toggleSelected(true),
          },
        ]
      : []),
    {
      id: 'start-reading',
      label: t('archive.startReading'),
      icon: BookOpen,
      disabled: !readerTargetId,
      onSelect: navigateToReader,
    },
    ...(type === 'archive'
      ? [
          {
            id: 'download',
            label: t('archive.download'),
            icon: Download,
            onSelect: handleDownload,
          },
          {
            id: 'toggle-read-status',
            label: isNewStatusLoading ? t('common.loading') : readStatusLabel,
            icon: isNew ? CheckCircle : RotateCcw,
            disabled: menuActionDisabled || isNewStatusLoading,
            onSelect: handleToggleReadStatus,
          },
        ]
      : []),
    {
      id: 'toggle-favorite',
      label: favoriteLoading ? t('common.loading') : isFavorite ? t('common.unfavorite') : t('common.favorite'),
      icon: Heart,
      iconClassName: isFavorite ? 'fill-current text-red-500' : undefined,
      disabled: menuActionDisabled || favoriteLoading,
      onSelect: toggleFavorite,
    },
    {
      id: 'edit',
      label: t('common.edit'),
      icon: Edit,
      disabled: menuActionDisabled || !canEdit,
      morphHandoff: true,
      onSelect: (menuRect) => handleOpenEdit(menuRect),
    },
    {
      id: 'delete',
      label: deleting ? t('common.loading') : t('common.delete'),
      icon: Trash2,
      danger: true,
      disabled: menuActionDisabled || !canDelete,
      onSelect: handleDelete,
    },
  ];

  return (
    <>
      <RhineContextPopover
        open={menuOpen}
        onOpenChange={setMenuOpen}
        position={menuPosition}
        items={popoverItems}
        morphSource={menuMorphSource}
      />

      {children({
        displayDescription,
        displayTags,
        displayTitle,
        favoriteLoading,
        handleContextMenu,
        handleContextMenuCapture,
        isFavorite,
        isNew,
        navigateToReader,
        navigateToDetails,
        toggleFavorite,
        toggleSelected,
        touchTargetRef,
        coverRef,
        touchHandlers,
        consumeTouchClick,
      })}

      {editOpen ? (
        <BaseMediaCardEditController
          id={id}
          type={type}
          initialTitle={displayTitle}
          initialSummary={displayDescription}
          initialTags={displayTags}
          thumbnailAssetId={thumbnailAssetId}
          onOpenChange={setEditOpen}
          onSaved={handleEditSaved}
          coverFlightSource={coverFlightSource}
        />
      ) : null}
    </>
  );
}

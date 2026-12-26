'use client';

import Link from 'next/link';
import { ChevronDown, ChevronRight, FileText, Film, Folder, ImageIcon, List, Music } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import { CardContent } from '@/components/ui/card';
import { Spinner } from '@/components/ui/spinner';
import type { ArchiveMetadata } from '@/types/archive';
import { ArchiveService, type PageInfo } from '@/lib/services/archive-service';
import { MasonryThumbnailGrid } from '@/components/ui/masonry-thumbnail-grid';
import { MemoizedImage } from '@/components/reader/components/MemoizedMedia';
import { RhineMobius2DLogo } from '@/components/rhine-ui/RhineMobiusLogos';
import { RhineLiquidSegmentedControl } from '@/components/settings/RhineLiquidPresetBar';
import { armRouteCoverFlight } from '@/lib/utils/cover-flight';
import { saveArchiveDetailScroll } from '@/lib/utils/home-state-cache';
import { useLocalStorage } from '@/hooks/common-hooks';
import { getPageReleaseAt } from '@/lib/utils/tv-media';
import { formatDate } from '@/lib/utils/utils';

type ArchivePreviewViewMode = 'thumbnails' | 'list' | 'tree';

const ARCHIVE_PREVIEW_VIEW_MODE_STORAGE_KEY = 'archive_preview_view_mode';

function isArchivePreviewViewMode(value: unknown): value is ArchivePreviewViewMode {
  return value === 'thumbnails' || value === 'list' || value === 'tree';
}

function getPageDisplayTitle(page: PageInfo, pageIndex: number, t: (key: string) => string, archivetype: string): string {
  const customTitle = ArchiveService.getPageDisplayTitle(page);
  if (customTitle) return customTitle;
  if (archivetype === 'epub') {
    return `${t('archive.chapter')} ${pageIndex + 1}`;
  }
  return t('reader.pageAlt').replace('{page}', String(pageIndex + 1));
}

function getPageDisplayDescription(page: PageInfo): string {
  const releaseAt = getPageReleaseAt(page);
  const description = ArchiveService.getPageDisplayMetadata(page)?.description?.trim() || '';
  if (!releaseAt) return description;
  const formattedReleaseAt = formatDate(releaseAt);
  return description ? `${formattedReleaseAt} · ${description}` : formattedReleaseAt;
}

function getPagePathSegments(path: string): string[] {
  return String(path || '')
    .split('/')
    .map((segment) => segment.trim())
    .filter(Boolean);
}

type FileTreeFileNode = {
  kind: 'file';
  id: string;
  name: string;
  pageIndex: number;
  pageType: PageInfo['type'];
};

type FileTreeFolderNode = {
  kind: 'folder';
  id: string;
  name: string;
  children: FileTreeNode[];
};

type FileTreeNode = FileTreeFolderNode | FileTreeFileNode;

type MutableFileTreeFolderNode = {
  id: string;
  name: string;
  folders: Map<string, MutableFileTreeFolderNode>;
  files: FileTreeFileNode[];
};

const WARM_LIST_THUMB_LIMIT = 400;
const warmListThumbSrcCache = new Set<string>();

function markWarmListThumbSrc(src: string): void {
  if (!src || warmListThumbSrcCache.has(src)) return;
  warmListThumbSrcCache.add(src);
  while (warmListThumbSrcCache.size > WARM_LIST_THUMB_LIMIT) {
    const oldest = warmListThumbSrcCache.values().next().value;
    if (oldest === undefined) break;
    warmListThumbSrcCache.delete(oldest);
  }
}

function ArchiveListThumbImage({ src, alt, pageIndex }: { src: string; alt: string; pageIndex: number }) {
  const isWarm = warmListThumbSrcCache.has(src);
  const [loadedSrc, setLoadedSrc] = useState<string | null>(() => (isWarm ? src : null));
  const [settledOutSrc, setSettledOutSrc] = useState<string | null>(() => (isWarm ? src : null));
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const imgLoaded = loadedSrc === src || warmListThumbSrcCache.has(src);
  const logoSettledOut = settledOutSrc === src || warmListThumbSrcCache.has(src);

  useLayoutEffect(() => {
    const img = wrapRef.current?.querySelector('img');
    if (img && img.complete && img.naturalWidth > 0) {
      markWarmListThumbSrc(src);
      setLoadedSrc(src);
      setSettledOutSrc(src);
    }
  }, [src]);

  useEffect(() => {
    if (!imgLoaded || logoSettledOut) return;
    const timer = window.setTimeout(() => setSettledOutSrc(src), 220);
    return () => window.clearTimeout(timer);
  }, [imgLoaded, logoSettledOut, src]);

  return (
    <div
      ref={wrapRef}
      data-rhine-detail-page-thumb={pageIndex}
      className="relative h-24 w-16 shrink-0 overflow-hidden rounded-[2px] border border-border/75 bg-muted"
    >
      {!logoSettledOut ? (
        <div
          aria-hidden="true"
          className={`pointer-events-none absolute inset-0 z-[1] flex items-center justify-center transition-[opacity,transform] duration-[220ms] ease-out ${
            imgLoaded ? 'opacity-0 -translate-y-1 scale-95' : 'opacity-100 translate-y-0 scale-100'
          }`}
        >
          <RhineMobius2DLogo width={44} surface="auto" accent="orange" active={!imgLoaded} />
        </div>
      ) : null}
      <MemoizedImage
        src={src}
        alt={alt}
        className={`h-full w-full object-cover transition-opacity duration-[220ms] ${
          imgLoaded ? 'opacity-100' : 'opacity-0'
        }`}
        decoding="async"
        loading="lazy"
        draggable={false}
        onLoad={() => {
          markWarmListThumbSrc(src);
          setLoadedSrc(src);
        }}
        onError={() => setLoadedSrc(src)}
      />
    </div>
  );
}

type Props = {
  metadata: ArchiveMetadata;
  t: (key: string) => string;
  previewLoading: boolean;
  previewError: string | null;
  pages: PageInfo[];
  initialPreviewScrollTop?: number;
};

export function ArchivePreviewCard({
  metadata,
  t,
  previewLoading,
  previewError,
  pages,
  initialPreviewScrollTop,
}: Props) {
  const [storedPreviewViewMode, setStoredPreviewViewMode] = useLocalStorage<ArchivePreviewViewMode>(
    ARCHIVE_PREVIEW_VIEW_MODE_STORAGE_KEY,
    'thumbnails'
  );
  const previewViewMode = isArchivePreviewViewMode(storedPreviewViewMode) ? storedPreviewViewMode : 'thumbnails';
  const treeScrollRef = useRef<HTMLDivElement | null>(null);
  const listScrollRef = useRef<HTMLDivElement | null>(null);
  const restoredListScrollRef = useRef<string | null>(null);
  const [expandedFolderIds, setExpandedFolderIds] = useState<Set<string>>(new Set());

  useLayoutEffect(() => {
    if (previewViewMode !== 'list') return;
    const el = listScrollRef.current;
    if (!el || typeof initialPreviewScrollTop !== 'number' || initialPreviewScrollTop <= 0) return;
    if (restoredListScrollRef.current === metadata.arcid) return;
    restoredListScrollRef.current = metadata.arcid;
    // Never overwrite a scrollTop already normalized by ArchiveDetailContent's return layout
    if (el.scrollTop === 0) {
      el.scrollTop = initialPreviewScrollTop;
    }
  }, [initialPreviewScrollTop, metadata.arcid, pages.length, previewViewMode]);

  useEffect(() => {
    if (storedPreviewViewMode !== previewViewMode) {
      setStoredPreviewViewMode(previewViewMode);
    }
  }, [previewViewMode, setStoredPreviewViewMode, storedPreviewViewMode]);

  const setPreviewViewMode = useCallback((nextMode: ArchivePreviewViewMode) => {
    setStoredPreviewViewMode(nextMode);
  }, [setStoredPreviewViewMode]);

  const fileTree = useMemo(() => {
    const root: MutableFileTreeFolderNode = {
      id: '',
      name: '',
      folders: new Map(),
      files: [],
    };
    const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

    pages.forEach((page, pageIndex) => {
      const pathSegments = getPagePathSegments(ArchiveService.getPagePath(page));
      const fallbackName = getPageDisplayTitle(page, pageIndex, t, String(metadata.archivetype || ''));
      const segments = pathSegments.length > 0 ? [...pathSegments] : [fallbackName];
      const fileName = segments[segments.length - 1] || fallbackName;
      const folderSegments = segments.slice(0, -1);

      let folder = root;
      let folderPath = '';

      folderSegments.forEach((segment) => {
        const folderId = folderPath ? `${folderPath}/${segment}` : segment;
        let next = folder.folders.get(segment);
        if (!next) {
          next = {
            id: folderId,
            name: segment,
            folders: new Map(),
            files: [],
          };
          folder.folders.set(segment, next);
        }
        folder = next;
        folderPath = folderId;
      });

      const fileIdBase = folderPath ? `${folderPath}/${fileName}` : fileName;
      folder.files.push({
        kind: 'file',
        id: `${fileIdBase}#${pageIndex}`,
        name: fileName,
        pageIndex,
        pageType: page.type,
      });
    });

    const convertTree = (folder: MutableFileTreeFolderNode): FileTreeNode[] => {
      const folders = [...folder.folders.values()]
        .sort((a, b) => collator.compare(a.name, b.name))
        .map<FileTreeFolderNode>((child) => ({
          kind: 'folder',
          id: child.id,
          name: child.name,
          children: convertTree(child),
        }));
      const files = [...folder.files].sort((a, b) => collator.compare(a.name, b.name));
      return [...folders, ...files];
    };

    return { nodes: convertTree(root) };
  }, [metadata.archivetype, pages, t]);

  useEffect(() => {
    const validFolderIds = new Set<string>();
    const walk = (nodes: FileTreeNode[]) => {
      nodes.forEach((node) => {
        if (node.kind === 'folder') {
          validFolderIds.add(node.id);
          walk(node.children);
        }
      });
    };
    walk(fileTree.nodes);

    setExpandedFolderIds((prev) => {
      const next = new Set<string>();
      prev.forEach((folderId) => {
        if (validFolderIds.has(folderId)) next.add(folderId);
      });

      if (next.size === 0) {
        fileTree.nodes.forEach((node) => {
          if (node.kind === 'folder') next.add(node.id);
        });
      }

      if (next.size === prev.size) {
        let identical = true;
        prev.forEach((folderId) => {
          if (!next.has(folderId)) identical = false;
        });
        if (identical) return prev;
      }

      return next;
    });
  }, [fileTree]);

  const toggleFolder = useCallback((folderId: string) => {
    setExpandedFolderIds((prev) => {
      const next = new Set(prev);
      if (next.has(folderId)) {
        next.delete(folderId);
      } else {
        next.add(folderId);
      }
      return next;
    });
  }, []);

  function renderFileTreeNode(node: FileTreeNode, depth: number): React.ReactNode {
    if (node.kind === 'folder') {
      const isExpanded = expandedFolderIds.has(node.id);
      return (
        <div key={node.id}>
          <button
            type="button"
            onClick={() => toggleFolder(node.id)}
            className="flex h-7 w-full items-center gap-1 rounded-[2px] text-left text-xs transition-colors hover:bg-muted/70"
            style={{ paddingLeft: `${6 + (depth * 14)}px` }}
            title={node.name}
          >
            {isExpanded ? (
              <ChevronDown className="h-3 w-3 shrink-0 text-muted-foreground" />
            ) : (
              <ChevronRight className="h-3 w-3 shrink-0 text-muted-foreground" />
            )}
            <Folder className="h-3.5 w-3.5 shrink-0 text-primary/80" />
            <span className="truncate">{node.name}</span>
          </button>
          {isExpanded ? (
            <div>
              {node.children.map((child) => renderFileTreeNode(child, depth + 1))}
            </div>
          ) : null}
        </div>
      );
    }

    const pageIcon = node.pageType === 'video'
      ? <Film className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      : node.pageType === 'audio'
        ? <Music className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
        : node.pageType === 'html'
          ? <FileText className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
          : <ImageIcon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />;

    return (
      <Link
        key={node.id}
        href={`/reader?id=${metadata.arcid}&page=${node.pageIndex + 1}`}
        onClick={() => {
          if (typeof window !== 'undefined') {
            saveArchiveDetailScroll(metadata.arcid, {
              scrollY: window.scrollY,
              previewViewMode: 'tree',
            });
          }
        }}
        className="flex h-7 w-full items-center gap-1.5 rounded-[2px] text-left text-xs transition-colors hover:bg-muted/70"
        style={{ paddingLeft: `${6 + (depth * 14)}px` }}
        title={node.name}
      >
        {pageIcon}
        <span className="min-w-0 flex-1 truncate">{node.name}</span>
        <span className="shrink-0 pr-1 font-mono text-[10px] tabular-nums text-muted-foreground">{node.pageIndex + 1}</span>
      </Link>
    );
  }

  const renderPageListItem = useCallback((page: PageInfo, index: number) => {
    const displayTitle = getPageDisplayTitle(page, index, t, String(metadata.archivetype || ''));
    const description = getPageDisplayDescription(page);
    const metadataThumb = ArchiveService.getPageDisplayMetadata(page)?.thumb?.trim() || '';
    const pageUrl = ArchiveService.getResolvedPageUrl(page);
    const thumbSrc = metadataThumb || (page.type === 'image' ? pageUrl : '');
    const pagePathSegments = getPagePathSegments(ArchiveService.getPagePath(page));
    const fileName = pagePathSegments[pagePathSegments.length - 1] || '';
    const subtitle = fileName && fileName !== displayTitle ? fileName : '';
    const pageIcon = page.type === 'video'
      ? <Film className="w-4 h-4 text-muted-foreground shrink-0" />
      : page.type === 'audio'
        ? <Music className="w-4 h-4 text-muted-foreground shrink-0" />
        : page.type === 'html'
          ? <FileText className="w-4 h-4 text-muted-foreground shrink-0" />
          : <ImageIcon className="w-4 h-4 text-muted-foreground shrink-0" />;

    return (
      <Link
        key={index}
        href={`/reader?id=${metadata.arcid}&page=${index + 1}`}
        onClick={(e) => {
          if (typeof window !== 'undefined') {
            saveArchiveDetailScroll(metadata.arcid, {
              scrollY: window.scrollY,
              clickedPageIndex: index,
              previewScrollTop: listScrollRef.current?.scrollTop ?? 0,
              previewViewMode: 'list',
            });
          }
          const imgEl = e.currentTarget.querySelector('img') as HTMLImageElement | null;
          const imgRect = imgEl && imgEl.naturalWidth > 0 ? imgEl.getBoundingClientRect() : null;
          const mediaBox = e.currentTarget.querySelector('[data-rhine-detail-page-thumb]') || e.currentTarget;
          const rect = imgRect && imgRect.width >= 8 && imgRect.height >= 8 ? imgRect : mediaBox.getBoundingClientRect();
          const src = imgEl?.currentSrc || thumbSrc;
          if (src && rect.width >= 8 && rect.height >= 8) {
            const naturalAspect =
              imgEl && imgEl.naturalWidth > 0 && imgEl.naturalHeight > 0
                ? imgEl.naturalWidth / imgEl.naturalHeight
                : undefined;
            armRouteCoverFlight({
              target: 'reader',
              id: metadata.arcid,
              src,
              fromRect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
              fromRadius: '2px',
              fromNaturalAspect: naturalAspect,
              direction: 'open',
            });
          }
        }}
        className="relative rounded-sm border border-transparent p-3 sm:p-3.5 flex items-start gap-3 sm:gap-4 cursor-pointer transition-[border-color,background-color] hover:border-border/85 hover:bg-card/75"
      >
        {thumbSrc ? (
          <ArchiveListThumbImage src={thumbSrc} alt={displayTitle} pageIndex={index} />
        ) : (
          <span
            data-rhine-detail-page-thumb={index}
            className="flex h-24 w-16 shrink-0 items-center justify-center rounded-[2px] border border-border/75 bg-muted text-muted-foreground"
          >
            {pageIcon}
          </span>
        )}

        <div className="min-w-0 flex-1">
          <h3 className="font-semibold leading-tight line-clamp-2 hover:text-primary transition-colors" title={displayTitle}>
            {displayTitle}
          </h3>
          <div className="mt-1 font-mono text-[11px] tabular-nums text-muted-foreground">
            {t('reader.pageAlt').replace('{page}', String(index + 1))}
          </div>

          {description ? (
            <p className="mt-2 text-sm text-muted-foreground line-clamp-2" title={description}>
              {description}
            </p>
          ) : subtitle ? (
            <p className="mt-2 text-sm text-muted-foreground line-clamp-2" title={subtitle}>
              {subtitle}
            </p>
          ) : null}
        </div>

        <span className="shrink-0 mt-1 opacity-60">{pageIcon}</span>
      </Link>
    );
  }, [metadata.arcid, metadata.archivetype, t]);

  return (
    <div className="min-w-0 overflow-hidden">
      {/* View mode toggles positioned inline */}
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-border/70 pb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <span aria-hidden="true" className="h-2 w-2 shrink-0 bg-rhine-accent" />
          <span className="font-mono text-xs font-semibold tracking-[0.12em] uppercase text-foreground truncate">{t('archive.paginationInfo')}</span>
          <span className="font-mono text-[11px] tabular-nums text-muted-foreground">({pages.length})</span>
        </div>
        <RhineLiquidSegmentedControl<ArchivePreviewViewMode>
          className="rhine-glass-panel rhine-icon-chip-btn shrink-0 p-0.5"
          buttonClassName="rhine-icon-chip-btn h-7 w-7"
          pillClassName="rhine-icon-chip-btn"
          value={previewViewMode}
          onSelect={setPreviewViewMode}
          items={[
            {
              value: 'thumbnails',
              title: t('archive.switchToThumbnailsView'),
              ariaLabel: t('archive.switchToThumbnailsView'),
              content: <ImageIcon className="h-3.5 w-3.5" />,
            },
            {
              value: 'list',
              title: t('archive.switchToListView'),
              ariaLabel: t('archive.switchToListView'),
              content: <List className="h-3.5 w-3.5" />,
            },
            {
              value: 'tree',
              title: t('archive.switchToTreeView'),
              ariaLabel: t('archive.switchToTreeView'),
              content: <Folder className="h-3.5 w-3.5" />,
            },
          ]}
        />
      </div>

      <CardContent className="!p-0 space-y-4 min-w-0">
        {previewLoading ? (
          <div className="flex h-[500px] lg:h-[max(500px,calc(var(--detail-side-height,560px)-48px))] items-center justify-center">
            <Spinner size="md" />
          </div>
        ) : previewError ? (
          <div className="flex items-center justify-center py-0">
            <p className="text-red-500">{previewError}</p>
          </div>
        ) : pages.length === 0 ? (
          <div className="flex items-center justify-center py-0">
            <p className="text-muted-foreground">{t('archive.noPreviewPages')}</p>
          </div>
        ) : (
          <div className="space-y-4 min-w-0">
            {previewViewMode === 'thumbnails' ? (
              <MasonryThumbnailGrid
                pages={pages}
                archiveId={metadata.arcid}
                initialScrollTop={initialPreviewScrollTop}
                isLink={true}
                t={t}
                className="h-[500px] lg:h-[max(500px,calc(var(--detail-side-height,560px)-48px))]"
                contentClassName="p-0"
              />
            ) : previewViewMode === 'tree' ? (
              <div
                ref={treeScrollRef}
                className="max-h-[500px] lg:max-h-[max(500px,calc(var(--detail-side-height,560px)-48px))] space-y-0.5 overflow-y-auto pr-1"
              >
                {fileTree.nodes.length > 0 ? (
                  <div className="space-y-0.5">
                    {fileTree.nodes.map((node) => renderFileTreeNode(node, 0))}
                  </div>
                ) : (
                  <p className="py-3 text-xs text-muted-foreground">{t('reader.fileTreeEmpty')}</p>
                )}
              </div>
            ) : (
              <div
                ref={listScrollRef}
                data-rhine-detail-preview-scroll="true"
                className="relative max-h-[500px] lg:max-h-[max(500px,calc(var(--detail-side-height,560px)-48px))] space-y-1 overflow-y-auto pr-1 [scrollbar-gutter:stable] [overflow-anchor:none]"
              >
                {pages.map((page, index) => renderPageListItem(page, index))}
              </div>
            )}
          </div>
        )}
      </CardContent>
    </div>
  );
}

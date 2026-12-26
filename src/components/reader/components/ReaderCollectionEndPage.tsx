'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRef } from 'react';
import { Button } from '@/components/ui/button';
import { ArchiveService } from '@/lib/services/archive-service';
import type { CoverFlightRect } from '@/lib/utils/cover-flight';

export type EndPageCoverFlightTrigger = {
  fromRect: CoverFlightRect;
  src: string;
  naturalAspect?: number;
};

export function ReaderCollectionEndPage({
  enabled,
  mode = 'overlay',
  sidebarOpen = false,
  sidebarTransitionEnabled = false,
  finishedId,
  finishedTitle,
  finishedCoverAssetId,
  nextId,
  nextTitle,
  nextCoverAssetId,
  nextMode = 'chapter',
  onOpenNextDetails,
  onOpenNextReader,
  t,
}: {
  enabled: boolean;
  mode?: 'overlay' | 'inline';
  sidebarOpen?: boolean;
  sidebarTransitionEnabled?: boolean;
  finishedId: string | null;
  finishedTitle: string;
  finishedCoverAssetId?: number;
  nextId: string | null;
  nextTitle: string | null;
  nextCoverAssetId?: number;
  nextMode?: 'chapter' | 'related';
  onOpenNextDetails?: (coverFlight?: EndPageCoverFlightTrigger) => void;
  onOpenNextReader?: (coverFlight?: EndPageCoverFlightTrigger) => void;
  t: (key: string) => string;
}) {
  const nextCoverRef = useRef<HTMLDivElement | null>(null);

  if (!enabled) return null;

  const finishedCoverUrl = ArchiveService.getAssetUrl(finishedCoverAssetId);
  const nextCoverUrl = ArchiveService.getAssetUrl(nextCoverAssetId);

  const captureNextCover = (): EndPageCoverFlightTrigger | undefined => {
    const el = nextCoverRef.current;
    if (!el || !nextCoverUrl) return undefined;
    const rect = el.getBoundingClientRect();
    if (rect.width < 12 || rect.height < 12) return undefined;
    const img = el.querySelector('img');
    const naturalAspect =
      img && img.naturalWidth > 0 && img.naturalHeight > 0
        ? img.naturalWidth / img.naturalHeight
        : undefined;
    return {
      fromRect: { left: rect.left, top: rect.top, width: rect.width, height: rect.height },
      src: nextCoverUrl,
      naturalAspect,
    };
  };
  const finishedHeading = finishedTitle || '';
  const nextHeading = nextTitle
    ? (nextMode === 'related'
        ? t('reader.relatedNext').replace('{title}', nextTitle)
        : t('reader.nextChapter').replace('{title}', nextTitle))
    : t('reader.noNextChapter').replace('{title}', finishedTitle || '');
  const nextLabel = nextMode === 'related' ? t('reader.relatedNextLabel') : t('reader.nextChapterLabel');

  return (
    <div
      className={
        mode === 'overlay'
          ? `absolute inset-0 flex items-center justify-center bg-background text-foreground ${
              sidebarTransitionEnabled ? 'transition-[padding-left] duration-250 ease-out' : ''
            } ${sidebarOpen ? 'pl-0 md:pl-[280px] lg:pl-[320px]' : 'pl-0'}`
          : 'w-full flex items-center justify-center bg-background text-foreground'
      }
    >
      <div className="w-full max-w-2xl px-6 py-8">
        <div className="rhine-glass-overlay rhine-radius-dialog border border-border shadow-lg overflow-hidden">
          <div className="p-5 sm:p-6">
            <div className="text-base sm:text-lg font-semibold leading-snug line-clamp-2">
              {t('reader.finishedReading').replace('{title}', finishedTitle || '')}
            </div>

            <div className="mt-5 grid grid-cols-2 gap-4 sm:gap-6 items-start">
              <div className="flex flex-col">
                <div className="min-h-13">
                  <div className="text-xs text-muted-foreground">{t('common.details')}</div>
                  <div className="mt-1 text-sm font-medium leading-snug line-clamp-2">{finishedHeading}</div>
                </div>

                <Link
                  href={finishedId ? `/archive?id=${finishedId}` : '#'}
                  prefetch={false}
                  className={finishedId ? 'block mt-2' : 'block mt-2 pointer-events-none opacity-60'}
                >
                  <div className="relative aspect-3/4 rounded-lg bg-muted overflow-hidden">
                    {finishedCoverUrl ? (
                      <Image
                        src={finishedCoverUrl}
                        alt={finishedTitle}
                        fill
                        sizes="(max-width: 640px) 45vw, 320px"
                        className="object-cover"
                        decoding="async"
                      />
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">
                        {t('archive.noCover')}
                      </div>
                    )}
                  </div>
                </Link>

                {finishedId ? (
                  <div className="mt-3">
                    <Button asChild variant="outline" size="sm" className="w-full">
                      <Link href={`/archive?id=${finishedId}`} prefetch={false}>
                        {t('common.details')}
                      </Link>
                    </Button>
                  </div>
                ) : null}
              </div>

              <div className="flex flex-col">
                <div className="min-h-13">
                  <div className="text-xs text-muted-foreground">{nextLabel}</div>
                  <div className="mt-1 text-sm font-medium leading-snug line-clamp-2">{nextHeading}</div>
                </div>

                <Link
                  href={nextId ? `/archive?id=${nextId}` : '#'}
                  prefetch={false}
                  className={nextId ? 'block mt-2' : 'block mt-2 pointer-events-none opacity-60'}
                  onClick={nextId ? () => onOpenNextDetails?.(captureNextCover()) : undefined}
                >
                  <div ref={nextCoverRef} className="relative aspect-3/4 rounded-lg bg-muted overflow-hidden">
                    {nextCoverUrl ? (
                      <Image
                        src={nextCoverUrl}
                        alt={nextTitle || ''}
                        fill
                        sizes="(max-width: 640px) 45vw, 320px"
                        className="object-cover"
                        decoding="async"
                      />
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center text-xs text-muted-foreground">
                        {t('archive.noCover')}
                      </div>
                    )}
                  </div>
                </Link>

                <div className="mt-3 flex gap-2">
                  {nextId ? (
                    <Button asChild variant="outline" size="sm" className="flex-1">
                      <Link
                        href={`/archive?id=${nextId}`}
                        prefetch={false}
                        onClick={() => onOpenNextDetails?.(captureNextCover())}
                      >
                        {t('common.details')}
                      </Link>
                    </Button>
                  ) : null}
                  {nextId ? (
                    <Button asChild size="sm" className="flex-1">
                      <Link
                        href={`/reader?id=${nextId}&page=1`}
                        prefetch={false}
                        onClick={() => onOpenNextReader?.(captureNextCover())}
                      >
                        {t('common.read')}
                      </Link>
                    </Button>
                  ) : null}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

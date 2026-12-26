'use client';

import { Image as ImageIcon } from 'lucide-react';
import { RawImage } from '@/components/ui/raw-image';
import { cn } from '@/lib/utils/utils';

type Props = {
  t: (key: string) => string;
  title?: string;
  disabled?: boolean;
  coverAssetId: string;
  onCoverAssetIdChange?: (next: string) => void;
  backdropAssetId: string;
  onBackdropAssetIdChange?: (next: string) => void;
  clearlogoAssetId: string;
  onClearlogoAssetIdChange?: (next: string) => void;
  coverValue?: string;
  backdropValue?: string;
  clearlogoValue?: string;
  onUploadCover?: () => void;
  onUploadBackdrop?: () => void;
  onUploadClearlogo?: () => void;
  uploadingCover?: boolean;
  uploadingBackdrop?: boolean;
  uploadingClearlogo?: boolean;
  coverSlotHidden?: boolean;
};

function parseAssetId(raw: string): number {
  const n = Number.parseInt(String(raw || '').trim(), 10);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.trunc(n);
}

function resolvePreviewUrl(rawValue: string | undefined, rawAssetId: string): string {
  const value = String(rawValue || '').trim();
  if (value) {
    if (/^\d+$/.test(value)) {
      return `/api/assets/${value}`;
    }
    if (value.startsWith('/') || /^https?:\/\//i.test(value)) {
      return value;
    }
  }

  const assetId = parseAssetId(rawAssetId);
  return assetId > 0 ? `/api/assets/${assetId}` : '';
}

export function MetadataAssetsEditor({
  t,
  title = '',
  coverAssetId,
  backdropAssetId,
  clearlogoAssetId,
  coverValue = '',
  backdropValue = '',
  clearlogoValue = '',
  coverSlotHidden = false,
}: Props) {
  const coverPreviewUrl = resolvePreviewUrl(coverValue, coverAssetId);
  const explicitBackdropUrl = resolvePreviewUrl(backdropValue, backdropAssetId);
  const effectiveBackdropUrl = explicitBackdropUrl || coverPreviewUrl;
  const isDerivedFromCover = !explicitBackdropUrl && Boolean(coverPreviewUrl);
  const clearlogoPreviewUrl = resolvePreviewUrl(clearlogoValue, clearlogoAssetId);
  const clearlogoPlaceholder = String(title || '').trim() || t('archive.titleField');

  return (
    <div
      className="relative mt-1 overflow-hidden rounded-2xl border border-border/45 bg-card"
      style={{ clipPath: 'inset(0 round 1rem)' }}
    >
      <div className="relative h-32 sm:h-36">
        {/* Crisp rounded-rectangle backdrop with light frosted blur (no backdrop-filter corner bleed) */}
        <div className="pointer-events-none absolute inset-0 overflow-hidden rounded-2xl">
          {effectiveBackdropUrl ? (
            <RawImage
              src={effectiveBackdropUrl}
              alt={t('archive.assetBackdropLabel')}
              className={cn(
                'h-full w-full scale-[1.06] object-cover object-center blur-[3px] brightness-[1.03] saturate-[0.98]',
                isDerivedFromCover && 'scale-[1.08]'
              )}
            />
          ) : (
            <div
              className="h-full w-full bg-muted/65"
              style={{
                backgroundImage:
                  'radial-gradient(120% 90% at 100% 0%, rgba(148,163,184,0.22), transparent 55%), radial-gradient(120% 90% at 0% 100%, rgba(100,116,139,0.16), transparent 55%)',
              }}
            />
          )}

          {/* Light frosted acrylic veil so artwork stays clear and readable */}
          <div className="absolute inset-0 bg-card/26 dark:bg-card/36" />

          {/* Subtle Rhine dot-matrix grid & architectural contour lines */}
          <div aria-hidden="true" className="rhine-edit-dot-matrix absolute inset-0 opacity-55 dark:opacity-45" />
          <div aria-hidden="true" className="rhine-edit-contour-overlay absolute inset-0 opacity-18 dark:opacity-22" />

          {/* Progressive downward fade melting gently toward the Title field */}
          <div
            aria-hidden="true"
            className="absolute inset-0"
            style={{
              background:
                'linear-gradient(to bottom, transparent 0%, hsl(var(--card) / 0.12) 42%, hsl(var(--card) / 0.62) 82%, hsl(var(--card) / 0.92) 100%)',
            }}
          />
        </div>

        {/* Top-left Cover Thumbnail Slot (shared-element landing target sits strictly on the inner image box so the 2px white border never causes a post-landing size jump) */}
        <div className="absolute left-3.5 bottom-3 z-10">
          <div className="h-24 w-[68px] sm:h-28 sm:w-20 rounded-xl border-2 border-white/85 dark:border-white/40 bg-muted/40 shadow-lg overflow-hidden">
            <div
              data-rhine-edit-cover-slot="true"
              className={cn(
                'h-full w-full overflow-hidden rounded-[10px] flex items-center justify-center',
                coverSlotHidden ? 'opacity-0' : 'opacity-100'
              )}
            >
              {coverPreviewUrl ? (
                <RawImage
                  src={coverPreviewUrl}
                  alt={t('archive.assetCoverLabel')}
                  className="h-full w-full object-cover"
                />
              ) : (
                <ImageIcon className="h-8 w-8 text-muted-foreground/80" />
              )}
            </div>
          </div>
        </div>

        {/* Clearlogo / Title Display (auto-wraps cleanly without ellipsis truncation) */}
        <div className="absolute left-24 sm:left-28 right-4 top-3 bottom-3 z-10 px-2 flex items-center justify-start overflow-y-auto rounded-md">
          {clearlogoPreviewUrl ? (
            <RawImage
              src={clearlogoPreviewUrl}
              alt={t('archive.assetClearlogoLabel')}
              className="max-h-16 sm:max-h-20 max-w-full object-contain"
            />
          ) : (
            <span className="w-full whitespace-normal break-words text-left text-sm sm:text-[15px] font-bold leading-snug tracking-tight text-foreground drop-shadow-[0_1px_8px_hsl(var(--card))]">
              {clearlogoPlaceholder}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

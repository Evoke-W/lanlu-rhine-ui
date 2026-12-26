'use client';

import Image from 'next/image';
import { useCallback, useRef, type ReactNode } from 'react';
import { RhineDecodeTitle } from '@/components/rhine-ui/RhineDecodeTitle';
import { cn } from '@/lib/utils/utils';

type DetailHeroLayoutProps = {
  cover: ReactNode;
  coverContainerRef?: React.RefObject<HTMLDivElement | null>;
  coverHidden?: boolean;
  /** Skip legacy horizontal clip-path reveal when the cover arrives via shared-element flight */
  skipCoverDecrypt?: boolean;
  /** Skip entrance slide/fade when returning via cover-flight so geometry stays 0.0px locked */
  disableEntrance?: boolean;
  badges?: ReactNode;
  title: ReactNode;
  meta?: ReactNode;
  description?: ReactNode;
  tags?: ReactNode;
  actions?: ReactNode;
  /** URL for the clearlogo shown above the title (prototype pattern) */
  clearlogoUrl?: string;
  clearlogoAlt?: string;
  className?: string;
};

export function DetailHeroLayout({
  cover,
  coverContainerRef,
  coverHidden = false,
  skipCoverDecrypt = false,
  disableEntrance = false,
  badges,
  title,
  meta,
  description,
  tags,
  actions,
  clearlogoUrl,
  clearlogoAlt,
  className,
}: DetailHeroLayoutProps) {
  const coverTiltRef = useRef<HTMLDivElement | null>(null);

  const handleCoverMove = useCallback((event: React.MouseEvent<HTMLDivElement>) => {
    const el = coverTiltRef.current;
    if (!el) return;
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const nx = (event.clientX - rect.left) / rect.width - 0.5;
    const ny = (event.clientY - rect.top) / rect.height - 0.5;
    el.style.setProperty('--rx', `${(-ny * 5).toFixed(2)}deg`);
    el.style.setProperty('--ry', `${(nx * 6).toFixed(2)}deg`);
    el.style.setProperty('--ty', '-2px');
    el.style.setProperty('--gx', `${((nx + 0.5) * 100).toFixed(1)}%`);
    el.style.setProperty('--gy', `${((ny + 0.5) * 100).toFixed(1)}%`);
  }, []);

  const handleCoverLeave = useCallback(() => {
    const el = coverTiltRef.current;
    if (!el) return;
    el.style.setProperty('--rx', '0deg');
    el.style.setProperty('--ry', '0deg');
    el.style.setProperty('--ty', '0px');
  }, []);

  const bodyContent = (
    <>
      {badges ? (
        <div
          className={cn(!disableEntrance && 'rhine-section-enter', 'flex flex-wrap items-center gap-2')}
          style={disableEntrance ? undefined : { ['--rhine-delay' as string]: '80ms' }}
        >
          {badges}
        </div>
      ) : null}

      {clearlogoUrl ? (
        <Image
          src={clearlogoUrl}
          alt={clearlogoAlt || (typeof title === 'string' ? title : '') || ''}
          width={360}
          height={72}
          className={cn(!disableEntrance && 'rhine-section-enter', 'mt-4 mb-1 max-h-[72px] w-auto max-w-[min(360px,100%)] object-contain object-left drop-shadow-[0_14px_22px_rgba(0,0,0,0.42)]')}
          style={disableEntrance ? undefined : { ['--rhine-delay' as string]: '100ms' }}
          unoptimized
        />
      ) : null}

      <h1
        className={cn(!disableEntrance && 'rhine-section-enter', 'mt-3 text-2xl font-bold tracking-tight wrap-break-word sm:text-3xl lg:text-4xl')}
        style={disableEntrance ? undefined : { ['--rhine-delay' as string]: '40ms' }}
      >
        <span className="rhine-title-wipe">
          {typeof title === 'string' ? (
            <RhineDecodeTitle text={title} duration={720} delayMs={120} scrambleAll />
          ) : (
            title
          )}
        </span>
      </h1>

      {meta ? (
        <div className={cn(!disableEntrance && 'rhine-section-enter', 'mt-2')} style={disableEntrance ? undefined : { ['--rhine-delay' as string]: '90ms' }}>
          {meta}
        </div>
      ) : null}
      {description || tags ? (
        <div className="mt-4 hidden sm:block">
          {description ? (
            <p
              className={cn(!disableEntrance && 'rhine-section-enter', 'border-l-2 border-rhine-accent/80 pl-3 text-sm leading-relaxed text-muted-foreground max-w-3xl line-clamp-3')}
              style={disableEntrance ? undefined : { ['--rhine-delay' as string]: '120ms' }}
            >
              {description}
            </p>
          ) : null}
          {tags ? (
            <div className={cn(!disableEntrance && 'rhine-section-enter', 'mt-3')} style={disableEntrance ? undefined : { ['--rhine-delay' as string]: '80ms' }}>
              {tags}
            </div>
          ) : null}
        </div>
      ) : null}
    </>
  );

  return (
    <section className={cn('detail-hero-grid', className)}>
      <div
        ref={(node) => {
          coverTiltRef.current = node;
        }}
        onMouseMove={handleCoverMove}
        onMouseLeave={handleCoverLeave}
        className={cn(
          'rhine-card-3d group relative aspect-[2/3] w-full overflow-hidden rounded-sm border border-border/85 bg-card p-1 shadow-[0_18px_40px_-16px_var(--shadow)]',
          coverHidden ? 'opacity-0 transition-none' : 'opacity-100 transition-opacity duration-150',
          !skipCoverDecrypt && 'rhine-cover-decrypt'
        )}
      >
        <span aria-hidden="true" className="pointer-events-none absolute left-0 top-0 z-20 h-2 w-2 bg-rhine-accent" />
        <span aria-hidden="true" className="rhine-reticle-corner pointer-events-none absolute left-1.5 top-1.5 z-20 h-3 w-3 border-l-2 border-t-2 border-rhine-accent" />
        <span aria-hidden="true" className="rhine-reticle-corner pointer-events-none absolute right-1.5 top-1.5 z-20 h-3 w-3 border-r-2 border-t-2 border-rhine-accent" />
        <span aria-hidden="true" className="rhine-reticle-corner pointer-events-none absolute bottom-1.5 left-1.5 z-20 h-3 w-3 border-b-2 border-l-2 border-rhine-accent" />
        <span aria-hidden="true" className="rhine-reticle-corner pointer-events-none absolute bottom-1.5 right-1.5 z-20 h-3 w-3 border-b-2 border-r-2 border-rhine-accent" />

        {/* Measure shared-element cover flight strictly on the inner borderless image box (excludes outer border + p-1) */}
        <div
          ref={(node) => {
            if (coverContainerRef) {
              coverContainerRef.current = node;
            }
          }}
          style={coverHidden ? { visibility: 'hidden', opacity: 0 } : undefined}
          className="relative h-full w-full overflow-hidden rounded-[2px] bg-muted"
        >
          {cover}
          <div aria-hidden="true" className="rhine-card-glint pointer-events-none absolute inset-0 z-10" />
          <span aria-hidden="true" className="rhine-cover-calibration-scan pointer-events-none absolute inset-x-0 z-20" />
        </div>
      </div>

      <div className="min-w-0 pb-1">{bodyContent}</div>

      {actions ? (
        <aside
          className={cn(!disableEntrance && 'rhine-section-enter', 'self-center')}
          style={disableEntrance ? undefined : { ['--rhine-delay' as string]: '220ms' }}
        >
          {actions}
        </aside>
      ) : null}

      {/* Mobile: summary and tags span full width */}
      <div className="col-span-full sm:hidden">
        {description ? (
          <p className="border-l-2 border-rhine-accent/80 pl-3 text-sm leading-relaxed text-muted-foreground max-w-3xl line-clamp-3">{description}</p>
        ) : null}
        {tags ? <div className="mt-3">{tags}</div> : null}
      </div>
    </section>
  );
}

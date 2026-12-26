'use client';

import * as React from 'react';
import { createPortal } from 'react-dom';
import type { LucideIcon } from 'lucide-react';
import type { CoverFlightRect } from '@/lib/utils/cover-flight';
import { playRhineSfx } from '@/lib/audio/rhine-sfx';
import { cn } from '@/lib/utils/utils';

export interface RhineContextPopoverItem {
  id: string;
  label: string;
  icon?: LucideIcon;
  iconClassName?: string;
  disabled?: boolean;
  danger?: boolean;
  /** When true, selecting this item skips shrink-to-orb close so a morph ghost can seamlessly take over. */
  morphHandoff?: boolean;
  onSelect: (menuRect?: CoverFlightRect) => void | Promise<void>;
}

export interface RhineContextMorphSource {
  src?: string;
  rect: CoverFlightRect;
  element?: HTMLElement | null;
}

interface RhineContextPopoverProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  position: { x: number; y: number };
  items: RhineContextPopoverItem[];
  morphSource?: RhineContextMorphSource | null;
}

const VIEWPORT_MARGIN = 10;
const CLOSE_DURATION_MS = 160;

/**
 * Unified floating context menu for BOTH desktop right-click and mobile long-press:
 * - Expands from a small circular orb via slow-to-fast nonlinear curve into a rounded-2xl card
 * - Collapses back into a small circular orb and fades out cleanly on dismiss
 * - Transparent click-catcher backdrop prevents dark->bright->dark flash when opening Edit Dialog
 * - Auto-widths strictly to the longest single-line option (`w-max`), single-row icon + centered label, dividers between items
 */
export function RhineContextPopover({
  open,
  onOpenChange,
  position,
  items,
}: RhineContextPopoverProps) {
  const [exiting, setExiting] = React.useState(false);
  const [closingAnim, setClosingAnim] = React.useState(false);
  const wasOpenRef = React.useRef(false);
  const skipCloseAnimRef = React.useRef(false);
  const [coords, setCoords] = React.useState<{ left: number; top: number; origin: string }>({
    left: position.x,
    top: position.y,
    origin: 'top left',
  });
  const menuRef = React.useRef<HTMLDivElement | null>(null);
  const present = open || exiting;

  React.useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      playRhineSfx('panel-open');
      const raf = window.requestAnimationFrame(() => {
        setExiting(false);
        setClosingAnim(false);
      });
      return () => window.cancelAnimationFrame(raf);
    }

    if (!wasOpenRef.current) return;
    wasOpenRef.current = false;
    if (skipCloseAnimRef.current) {
      skipCloseAnimRef.current = false;
      const rafInstant = window.requestAnimationFrame(() => {
        setExiting(false);
        setClosingAnim(false);
      });
      return () => window.cancelAnimationFrame(rafInstant);
    }
    playRhineSfx('panel-close');
    const rafClose = window.requestAnimationFrame(() => {
      setExiting(true);
      setClosingAnim(true);
    });
    const timer = window.setTimeout(() => {
      setExiting(false);
      setClosingAnim(false);
    }, CLOSE_DURATION_MS);
    return () => {
      window.cancelAnimationFrame(rafClose);
      window.clearTimeout(timer);
    };
  }, [open]);

  React.useLayoutEffect(() => {
    if (!present || !menuRef.current || typeof window === 'undefined') return;
    const rect = menuRef.current.getBoundingClientRect();
    const width = menuRef.current.offsetWidth || rect.width;
    const height = menuRef.current.offsetHeight || rect.height;
    const vw = window.innerWidth;
    const vh = window.innerHeight;

    const preferredLeft = position.x + 8;
    const fitsRight = preferredLeft + width + VIEWPORT_MARGIN <= vw;
    let left = fitsRight ? preferredLeft : position.x - width - 8;
    left = Math.max(VIEWPORT_MARGIN, Math.min(vw - width - VIEWPORT_MARGIN, left));

    const preferredTop = position.y + 6;
    const fitsBelow = preferredTop + height + VIEWPORT_MARGIN <= vh;
    let top = fitsBelow ? preferredTop : position.y - height - 6;
    top = Math.max(VIEWPORT_MARGIN, Math.min(vh - height - VIEWPORT_MARGIN, top));

    const originX = fitsRight ? 'left' : 'right';
    const originY = fitsBelow ? 'top' : 'bottom';
    setCoords({ left, top, origin: `${originY} ${originX}` });
  }, [items.length, open, position.x, position.y, present]);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onOpenChange, open]);

  if (!present || typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-testid="rhine-context-popover-backdrop"
      className={cn(
        'fixed inset-0 z-[95] bg-transparent',
        closingAnim && 'pointer-events-none'
      )}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) {
          event.preventDefault();
          onOpenChange(false);
        }
      }}
      onContextMenu={(event) => {
        event.preventDefault();
        onOpenChange(false);
      }}
    >
      <div
        ref={menuRef}
        role="menu"
        data-testid="rhine-context-popover"
        data-state={closingAnim ? 'closed' : 'open'}
        style={{
          left: `${coords.left}px`,
          top: `${coords.top}px`,
          transformOrigin: coords.origin,
        }}
        className={cn(
          'rhine-glass-overlay rhine-radius-panel fixed w-max max-w-[min(86vw,300px)] overflow-hidden border border-border/90 border-t-2 border-t-rhine-accent text-popover-foreground will-change-transform motion-reduce:animate-none',
          closingAnim ? 'rhine-orb-close' : 'rhine-orb-open'
        )}
      >
        <div className="flex flex-col divide-y divide-border/75 py-0.5">
          {items.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                role="menuitem"
                disabled={item.disabled}
                onClick={() => {
                  const r = menuRef.current?.getBoundingClientRect();
                  const menuRect =
                    r && r.width > 8 && r.height > 8
                      ? { left: r.left, top: r.top, width: r.width, height: r.height }
                      : undefined;
                  if (item.morphHandoff) {
                    skipCloseAnimRef.current = true;
                  }
                  onOpenChange(false);
                  void item.onSelect(menuRect);
                }}
                className={cn(
                  'grid w-full grid-cols-[16px_1fr_16px] items-center gap-2.5 whitespace-nowrap px-3.5 py-2.5 text-center text-sm font-medium outline-hidden transition-[color,background-color,transform] duration-[130ms] ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.97]',
                  item.danger
                    ? 'text-destructive hover:bg-destructive/10 active:bg-destructive/15'
                    : 'text-popover-foreground hover:bg-accent active:bg-accent/90',
                  item.disabled && 'pointer-events-none opacity-45'
                )}
              >
                {Icon ? (
                  <Icon className={cn('h-4 w-4 shrink-0', item.iconClassName)} />
                ) : (
                  <span className="h-4 w-4 shrink-0" aria-hidden="true" />
                )}
                <span className="leading-none">{item.label}</span>
                <span className="h-4 w-4 shrink-0" aria-hidden="true" />
              </button>
            );
          })}
        </div>
      </div>
    </div>,
    document.body
  );
}

interface RhineFilterPopoverProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  anchorRect: { left: number; top: number; width: number; height: number } | null;
  title: string;
  children: React.ReactNode;
}

/**
 * Floating Orb-to-Card Filter Popover anchored directly to the Filter icon button:
 * - Desktop (>=768px): centered directly beneath the Filter icon
 * - Mobile (<768px): anchored snugly beside/below the Filter icon inside viewport
 * - Auto-width sized to longest row (`w-max`), matching Orb-to-Card expand & collapse animations
 */
export function RhineFilterPopover({
  open,
  onOpenChange,
  anchorRect,
  title,
  children,
}: RhineFilterPopoverProps) {
  const [exiting, setExiting] = React.useState(false);
  const [closingAnim, setClosingAnim] = React.useState(false);
  const wasOpenRef = React.useRef(false);
  const panelRef = React.useRef<HTMLDivElement | null>(null);
  const [coords, setCoords] = React.useState<{ left: number; top: number; origin: string }>({
    left: 16,
    top: 64,
    origin: 'top center',
  });
  const present = open || exiting;

  React.useEffect(() => {
    if (open) {
      wasOpenRef.current = true;
      playRhineSfx('panel-open');
      const raf = window.requestAnimationFrame(() => {
        setExiting(false);
        setClosingAnim(false);
      });
      return () => window.cancelAnimationFrame(raf);
    }

    if (!wasOpenRef.current) return;
    wasOpenRef.current = false;
    playRhineSfx('panel-close');
    const rafClose = window.requestAnimationFrame(() => {
      setExiting(true);
      setClosingAnim(true);
    });
    const timer = window.setTimeout(() => {
      setExiting(false);
      setClosingAnim(false);
    }, CLOSE_DURATION_MS);
    return () => {
      window.cancelAnimationFrame(rafClose);
      window.clearTimeout(timer);
    };
  }, [open]);

  React.useLayoutEffect(() => {
    if (!present || !panelRef.current || typeof window === 'undefined') return;
    const node = panelRef.current;

    const updatePosition = () => {
      const width = node.offsetWidth || 220;
      const height = node.offsetHeight || 300;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const isDesktop = vw >= 768;

      let left: number;
      let top: number;
      let origin: string;

      if (anchorRect && anchorRect.width > 0) {
        if (isDesktop) {
          left = anchorRect.left + anchorRect.width / 2 - width / 2;
          left = Math.max(VIEWPORT_MARGIN, Math.min(vw - width - VIEWPORT_MARGIN, left));
          top = anchorRect.top + anchorRect.height + 8;
          if (top + height + VIEWPORT_MARGIN > vh) {
            top = Math.max(VIEWPORT_MARGIN, vh - height - VIEWPORT_MARGIN);
          }
          origin = 'top center';
        } else {
          // Mobile: anchor directly next to / right-aligned with the Filter icon and strictly clamped inside viewport
          left = anchorRect.left + anchorRect.width - width;
          left = Math.max(VIEWPORT_MARGIN, Math.min(vw - width - VIEWPORT_MARGIN, left));
          top = anchorRect.top + anchorRect.height + 8;
          if (top + height + VIEWPORT_MARGIN > vh) {
            top = Math.max(VIEWPORT_MARGIN, vh - height - VIEWPORT_MARGIN);
          }
          origin = 'top right';
        }
      } else {
        left = Math.max(VIEWPORT_MARGIN, (vw - width) / 2);
        top = 64;
        origin = 'top center';
      }

      setCoords({ left, top, origin });
    };

    updatePosition();
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updatePosition) : null;
    ro?.observe(node);
    window.addEventListener('resize', updatePosition);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', updatePosition);
    };
  }, [anchorRect, open, present]);

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        onOpenChange(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onOpenChange, open]);

  if (!present || typeof document === 'undefined') return null;

  return createPortal(
    <div
      data-testid="rhine-filter-popover-backdrop"
      className={cn(
        'fixed inset-0 z-[60] bg-transparent',
        closingAnim && 'pointer-events-none'
      )}
      onPointerDown={(event) => {
        if (event.target === event.currentTarget) {
          event.preventDefault();
          onOpenChange(false);
        }
      }}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-label={title}
        data-testid="rhine-filter-popover"
        data-state={closingAnim ? 'closed' : 'open'}
        style={{
          left: `${coords.left}px`,
          top: `${coords.top}px`,
          transformOrigin: coords.origin,
        }}
        className={cn(
          'rhine-glass-overlay rhine-radius-panel fixed w-max max-w-[calc(100vw-20px)] max-h-[calc(100dvh-84px)] overflow-y-auto overflow-x-hidden border border-border/90 border-t-2 border-t-rhine-accent text-popover-foreground will-change-transform motion-reduce:animate-none',
          closingAnim ? 'rhine-orb-close' : 'rhine-orb-open'
        )}
        onPointerDown={(e) => e.stopPropagation()}
      >
        <div className="border-b border-border/75 px-4 py-2.5">
          <h2 className="whitespace-nowrap text-sm font-bold tracking-tight text-foreground">{title}</h2>
        </div>
        <div className="px-4 py-3">{children}</div>
      </div>
    </div>,
    document.body
  );
}

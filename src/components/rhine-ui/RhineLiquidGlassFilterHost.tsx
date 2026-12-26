'use client';

interface RhineLiquidGlassFilterHostProps {
  /** Horizontal RGB chromatic dispersion split in px (0 = disabled, up to ~4px) */
  dispersionPx: number;
  enabled: boolean;
}

/**
 * Pure global RGB Chromatic Dispersion SVG filter (`#rhine-glass-dispersion-filter`).
 *
 * Key optical invariants:
 * - Uses pure `<feOffset>` + `<feColorMatrix>` + `<feBlend mode="screen">` — ZERO `<feDisplacementMap>`
 *   PNG stretching and ZERO corner-radius wedge chopping on context menus, popovers, or large panels!
 * - Keeps `alpha = 1` (`0 0 0 1 0`) on ALL three R, G, B channel matrices so Chromium/Skia
 *   premultiplied alpha NEVER zeroes Green/Blue (zero red-screen bug, zero purple tile bug).
 * - Pre-warmed at `opacity: 1` (1x1px at top-left under the 2px header hairline — NEVER `opacity < 1`,
 *   which creates a Backdrop Root and prevents Chromium from compiling the filter ahead of time!).
 */
export function RhineLiquidGlassFilterHost({
  dispersionPx,
  enabled,
}: RhineLiquidGlassFilterHostProps) {
  const safeOffset = Number(Math.max(0, Math.min(4.5, dispersionPx)).toFixed(2));
  if (!enabled || safeOffset < 0.2) {
    return null;
  }

  return (
    <>
      <svg
        aria-hidden="true"
        width="0"
        height="0"
        style={{ position: 'fixed', width: 0, height: 0, pointerEvents: 'none', overflow: 'hidden' }}
      >
        <defs>
          <filter
            id="rhine-glass-dispersion-filter"
            x="0%"
            y="0%"
            width="100%"
            height="100%"
            filterUnits="objectBoundingBox"
            colorInterpolationFilters="sRGB"
          >
            <feOffset in="SourceGraphic" dx={safeOffset} dy="0" result="offR" />
            <feColorMatrix
              in="offR"
              type="matrix"
              values="1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0"
              result="chanR"
            />
            <feColorMatrix
              in="SourceGraphic"
              type="matrix"
              values="0 0 0 0 0  0 1 0 0 0  0 0 0 0 0  0 0 0 1 0"
              result="chanG"
            />
            <feOffset in="SourceGraphic" dx={-safeOffset} dy="0" result="offB" />
            <feColorMatrix
              in="offB"
              type="matrix"
              values="0 0 0 0 0  0 0 0 0 0  0 0 1 0 0  0 0 0 1 0"
              result="chanB"
            />
            <feBlend in="chanR" in2="chanG" mode="screen" result="rg" />
            <feBlend in="rg" in2="chanB" mode="screen" />
          </filter>
        </defs>
      </svg>
      {/* 1x1px opacity:1 GPU pre-warm sentinel so Chromium compiles #rhine-glass-dispersion-filter + backdrop-filter
          immediately on boot without triggering a Backdrop Root */}
      <div
        aria-hidden="true"
        className="rhine-glass-card pointer-events-none fixed left-0 top-0 h-px w-px"
        style={{ zIndex: 60 }}
      />
    </>
  );
}

'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { playRhineSfx } from '@/lib/audio/rhine-sfx';
import { cn } from '@/lib/utils/utils';

export interface RhineElevationRulerSliderProps {
  value: number;
  min?: number;
  max?: number;
  detentValue?: number;
  detentLabel?: string;
  detentTitle?: string;
  minLabel: string;
  maxLabel: string;
  compactMinLabel?: string;
  compactMaxLabel?: string;
  ariaLabel: string;
  testId?: string;
  /** Seed shifts the YHMX topographic cross-section strata so each slider has its own organic elevation profile */
  contourSeed?: number;
  onChange: (nextValue: number) => void;
}

const VIEW_W = 640;
const BASELINE_Y = 44;
const TICK_COUNT = 32;
const COMPACT_SLIDER_WIDTH_PX = 440;

function deriveCompactLabel(label: string): string {
  const trimmed = label.trim();
  const token = trimmed.split(/\s+/)[0];
  return token || trimmed;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

/**
 * Generates YHMX `A — A′` cross-section strata curves inspired by `YHMX-3.0.1/src/architecture/plot.js` (`sectionCut`):
 * layered topographic ridge profiles with a foreground horizon line, muted contour strata,
 * a subtle cyan survey datum trace, and a warm accent telemetry curve.
 */
function buildElevationStrata(seed: number) {
  const layers: Array<{
    id: string;
    d: string;
    tone: 'ink-strong' | 'ink' | 'cyan' | 'accent';
    opacity: number;
    strokeWidth: number;
  }> = [];

  const samples = 72;
  for (let i = 8; i >= 0; i--) {
    const pts: string[] = [];
    const layerPhase = seed * 1.37 + i * 0.62;
    const ridgeCenterA = 0.22 + ((seed * 0.19) % 0.18);
    const ridgeCenterB = 0.62 + ((seed * 0.13) % 0.22);

    for (let j = 0; j <= samples; j++) {
      const t = j / samples;
      const x = Number((t * VIEW_W).toFixed(1));
      // Smooth plateau + alpine rise toward the right end matching YHMX Fig 6 silhouette
      const bumpA = Math.exp(-Math.pow((t - ridgeCenterA) / 0.055, 2)) * (i >= 5 ? 9.5 : 2.5);
      const terrace =
        t > 0.48
          ? Math.min(1, (t - 0.48) / 0.12) * (i >= 6 ? 18 : i >= 3 ? 8.5 : 3)
          : 0;
      const peakB = Math.exp(-Math.pow((t - ridgeCenterB) / 0.14, 2)) * (i >= 4 ? 7.5 : 2.5);
      const wave =
        Math.sin(t * Math.PI * (5.5 + i * 0.45) + layerPhase) * (0.9 + i * 0.26) +
        Math.cos(t * Math.PI * 11 + layerPhase * 1.4) * (0.45 + i * 0.12);

      const height = Math.max(0.5, (i === 0 ? 0.8 : 2.1 + i * 1.65) + (bumpA + terrace + peakB) * (0.32 + i * 0.085) + wave);
      const y = Number(clamp(BASELINE_Y - 2 - height, 4, BASELINE_Y - 1.5).toFixed(1));
      pts.push(j === 0 ? `M${x},${y}` : `L${x},${y}`);
    }

    const tone =
      i === 0
        ? 'ink-strong'
        : i === 2
          ? 'cyan'
          : i === 4
            ? 'accent'
            : 'ink';

    layers.push({
      id: `strata-${seed}-${i}`,
      d: pts.join(''),
      tone,
      opacity: i === 0 ? 0.84 : i === 4 ? 0.82 : i === 2 ? 0.58 : 0.22 + (i % 2) * 0.08,
      strokeWidth: i === 0 ? 2.1 : i === 4 ? 1.55 : i === 2 ? 1.2 : i % 2 === 0 ? 1.15 : 0.85,
    });
  }
  return layers;
}

export function RhineElevationRulerSlider({
  value,
  min = 0,
  max = 100,
  detentValue,
  detentLabel,
  detentTitle,
  minLabel,
  maxLabel,
  compactMinLabel,
  compactMaxLabel,
  ariaLabel,
  testId,
  contourSeed = 1,
  onChange,
}: RhineElevationRulerSliderProps) {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const [measuredWidth, setMeasuredWidth] = useState<number | null>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const syncWidth = () => {
      const w = el.clientWidth;
      if (w > 0) {
        setMeasuredWidth((prev) => (prev === w ? prev : w));
      }
    };
    syncWidth();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(syncWidth);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const shortMinLabel = compactMinLabel ?? deriveCompactLabel(minLabel);
  const shortMaxLabel = compactMaxLabel ?? deriveCompactLabel(maxLabel);
  const isCompact = measuredWidth !== null && measuredWidth < COMPACT_SLIDER_WIDTH_PX;

  const ratio = clamp((value - min) / Math.max(1, max - min), 0, 1);
  const pct = ratio * 100;
  const detentPct =
    typeof detentValue === 'number'
      ? clamp(((detentValue - min) / Math.max(1, max - min)) * 100, 0, 100)
      : null;

  const strata = useMemo(() => buildElevationStrata(contourSeed), [contourSeed]);
  const ticks = useMemo(() => Array.from({ length: TICK_COUNT + 1 }, (_, i) => i), []);

  const commitFromClientX = useCallback(
    (clientX: number) => {
      const el = trackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const rawRatio = clamp((clientX - rect.left) / rect.width, 0, 1);
      const rawVal = Math.round(min + rawRatio * (max - min));
      const snapped =
        typeof detentValue === 'number' && Math.abs(rawVal - detentValue) <= 3
          ? detentValue
          : rawVal;
      if (snapped === detentValue && value !== detentValue) {
        playRhineSfx('click', { volume: 0.36 });
      }
      if (snapped !== value) {
        onChange(snapped);
      }
    },
    [detentValue, max, min, onChange, value]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    commitFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    commitFromClientX(e.clientX);
  };

  const handlePointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    setDragging(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 5 : 1;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
      e.preventDefault();
      onChange(clamp(value - step, min, max));
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
      e.preventDefault();
      onChange(clamp(value + step, min, max));
    } else if (e.key === 'Home') {
      e.preventDefault();
      onChange(min);
    } else if (e.key === 'End') {
      e.preventDefault();
      onChange(max);
    }
  };

  const isAtDetent = typeof detentValue === 'number' && value === detentValue;
  const detentLabelShiftClass =
    detentPct !== null && detentPct <= 24
      ? isCompact
        ? 'translate-x-[26%]'
        : measuredWidth === null
          ? 'translate-x-[26%] sm:translate-x-0'
          : ''
      : detentPct !== null && detentPct >= 76
        ? isCompact
          ? '-translate-x-[28%]'
          : measuredWidth === null
            ? '-translate-x-[28%] sm:translate-x-0'
            : ''
        : '';

  return (
    <div ref={rootRef} className="select-none pt-1">
      {/* YHMX A — A' Elevation Cross-Section Ruler Track */}
      <div className="flex items-end gap-2">
        <span
          aria-hidden="true"
          className="rhine-field pb-[5px] text-[12px] font-bold leading-none text-foreground/85"
        >
          A
        </span>

        <div
          ref={trackRef}
          role="slider"
          tabIndex={0}
          aria-label={ariaLabel}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={value}
          data-testid={testId}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onKeyDown={handleKeyDown}
          className={cn(
            'group relative h-[54px] flex-1 cursor-ew-resize touch-none outline-none focus-visible:ring-2 focus-visible:ring-rhine-accent/60'
          )}
        >
          {/* Topographic Elevation Contour Waves + Graduated Ruler Ticks */}
          <svg
            viewBox={`0 0 ${VIEW_W} 56`}
            preserveAspectRatio="none"
            aria-hidden="true"
            className="pointer-events-none h-full w-full overflow-visible"
          >
            {/* Subtle horizontal datum & elevation strata */}
            {strata.map((layer) => (
              <path
                key={layer.id}
                d={layer.d}
                fill="none"
                stroke={
                  layer.tone === 'accent'
                    ? 'hsl(var(--rhine-orange))'
                    : layer.tone === 'cyan'
                      ? '#2fb8c6'
                      : 'currentColor'
                }
                strokeOpacity={layer.opacity}
                strokeWidth={layer.strokeWidth}
                vectorEffect="non-scaling-stroke"
              />
            ))}

            {/* Ruler baseline */}
            <line
              x1={0}
              y1={BASELINE_Y}
              x2={VIEW_W}
              y2={BASELINE_Y}
              stroke="currentColor"
              strokeOpacity={0.35}
              strokeWidth={1.2}
              vectorEffect="non-scaling-stroke"
            />

            {/* Active progress accent rail along baseline */}
            <line
              x1={0}
              y1={BASELINE_Y}
              x2={(pct / 100) * VIEW_W}
              y2={BASELINE_Y}
              stroke="hsl(var(--rhine-accent))"
              strokeWidth={2.4}
              vectorEffect="non-scaling-stroke"
            />

            {/* Graduated ruler ticks below baseline (matching YHMX 32-tick cadence, every 5th major) */}
            {ticks.map((idx) => {
              const x = (idx / TICK_COUNT) * VIEW_W;
              const isMajor = idx % 5 === 0 || idx === TICK_COUNT;
              return (
                <line
                  key={idx}
                  x1={x}
                  y1={BASELINE_Y}
                  x2={x}
                  y2={BASELINE_Y + (isMajor ? 10 : 5)}
                  stroke="currentColor"
                  strokeOpacity={isMajor ? 0.56 : 0.34}
                  strokeWidth={isMajor ? 1.35 : 1}
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}
          </svg>

          {/* Detent Notch Tick on Ruler */}
          {detentPct !== null ? (
            <span
              aria-hidden="true"
              className={cn(
                'pointer-events-none absolute top-[38px] h-[14px] w-[2px] -translate-x-1/2 transition-colors',
                isAtDetent ? 'bg-rhine-accent' : 'bg-foreground/45'
              )}
              style={{ left: `${detentPct}%` }}
            />
          ) : null}

          {/* Vertical Elevation Hairline + Elevated Downward Pentagon Pointer */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 -translate-x-1/2"
            style={{
              left: `${pct}%`,
              transition: dragging ? 'none' : 'left 140ms cubic-bezier(0.23, 1, 0.32, 1)',
            }}
          >
            {/* Full-height section cut hairline matching YHMX vertical cursor */}
            <span className="absolute left-1/2 top-[11px] bottom-[2px] w-[1.5px] -translate-x-1/2 bg-foreground/90 dark:bg-foreground/95" />
            {/* Elevated downward pentagon pointer sitting cleanly above the elevation profile */}
            <svg
              width="12"
              height="13"
              viewBox="0 0 12 13"
              className={cn(
                'absolute left-1/2 -top-[2px] -translate-x-1/2 drop-shadow-[0_2px_4px_rgba(0,0,0,0.28)] transition-transform duration-150',
                dragging ? 'scale-115' : 'group-hover:scale-110'
              )}
            >
              <path
                d="M1 1 H11 V7.5 L6 12.2 L1 7.5 Z"
                fill="hsl(var(--rhine-accent))"
                stroke="hsl(var(--foreground))"
                strokeWidth="1.25"
                strokeLinejoin="miter"
              />
            </svg>
          </div>
        </div>

        <span
          aria-hidden="true"
          className="rhine-field pb-[5px] text-[12px] font-bold leading-none text-foreground/85"
        >
          A′
        </span>
      </div>

      {/* Bottom Endpoints + Interactive Magnetic Detent Pin */}
      <div className="pointer-events-none relative mt-1 h-5 font-mono text-[10px] text-muted-foreground">
        <span
          className={cn(
            'absolute top-0 leading-none whitespace-nowrap',
            measuredWidth === null ? 'left-0 sm:left-5' : isCompact ? 'left-0' : 'left-5'
          )}
        >
          {measuredWidth === null ? (
            <>
              <span className="hidden sm:inline">{minLabel}</span>
              <span className="sm:hidden">{shortMinLabel}</span>
            </>
          ) : isCompact ? (
            shortMinLabel
          ) : (
            minLabel
          )}
        </span>
        {detentPct !== null && detentLabel ? (
          <button
            type="button"
            onClick={() => {
              if (typeof detentValue === 'number') {
                playRhineSfx('click', { volume: 0.4 });
                onChange(detentValue);
              }
            }}
            className="pointer-events-auto absolute top-0 -translate-x-1/2 flex flex-col items-center hover:text-foreground transition-colors"
            style={{ left: `calc(20px + (100% - 40px) * ${detentPct / 100})` }}
            title={detentTitle}
          >
            <span
              aria-hidden="true"
              className={cn(
                'mb-0.5 h-1.5 w-1.5 rotate-45 border',
                isAtDetent
                  ? 'border-foreground bg-rhine-accent'
                  : 'border-foreground/50 bg-background'
              )}
            />
            <span
              className={cn(
                'whitespace-nowrap leading-none',
                detentLabelShiftClass,
                isAtDetent && 'font-bold text-foreground'
              )}
            >
              {detentLabel}
            </span>
          </button>
        ) : null}
        <span
          className={cn(
            'absolute top-0 leading-none whitespace-nowrap',
            measuredWidth === null ? 'right-0 sm:right-5' : isCompact ? 'right-0' : 'right-5'
          )}
        >
          {measuredWidth === null ? (
            <>
              <span className="hidden sm:inline">{maxLabel}</span>
              <span className="sm:hidden">{shortMaxLabel}</span>
            </>
          ) : isCompact ? (
            shortMaxLabel
          ) : (
            maxLabel
          )}
        </span>
      </div>
    </div>
  );
}

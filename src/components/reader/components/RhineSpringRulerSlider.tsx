'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clampValue, createSpringRunner, RhineSpring } from '@/lib/motion/rhine-spring';
import { prefersReducedMotion } from '@/lib/utils/view-transition';
import { playRhineSfx } from '@/lib/audio/rhine-sfx';
import { cn } from '@/lib/utils/utils';

interface RhineSpringRulerSliderProps {
  value: number;
  min?: number;
  max: number;
  step?: number;
  bufferedPercent?: number;
  onChange: (value: number) => void;
  formatPreview?: (value: number) => string;
  ariaLabel?: string;
  className?: string;
}

const TICK_SEGMENTS = 32;

/**
 * YHMX-inspired Rhine Lab ruler progress bar:
 * - Start & end diamond endpoints only (no intermediate dots)
 * - Graduated SVG ruler ticks with sinusoidal opacity taper
 * - Spring-driven draggable diamond cursor with velocity-coupled tilt (`--lean`)
 */
export function RhineSpringRulerSlider({
  value,
  min = 0,
  max,
  step = 1,
  bufferedPercent,
  onChange,
  formatPreview,
  ariaLabel = 'Progress',
  className,
}: RhineSpringRulerSliderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const thumbRef = useRef<HTMLSpanElement | null>(null);
  const fillRef = useRef<HTMLSpanElement | null>(null);

  const span = Math.max(step || 1, max - min);
  const normalizedTarget = max <= min ? 0 : clampValue((value - min) / span, 0, 1);

  const springRef = useRef<RhineSpring | null>(null);
  if (springRef.current == null) {
    springRef.current = new RhineSpring(normalizedTarget, 3.25, 0.56, 0.00035);
  }
  const dragRef = useRef<{ pointerId: number; left: number; width: number; lastEmitted: number } | null>(null);
  const [adjusting, setAdjusting] = useState(false);

  const ticks = useMemo(() => {
    const items: Array<{ x: number; y1: number; y2: number; opacity: number }> = [];
    for (let k = 1; k < TICK_SEGMENTS; k++) {
      const ratio = k / TICK_SEGMENTS;
      const strength = Math.pow(Math.sin(Math.PI * ratio), 1.15) * 0.56 + 0.12;
      const isCenter = k === TICK_SEGMENTS / 2;
      const isMajor = k % 4 === 0;
      const y1 = isCenter ? 0 : isMajor ? 1.1 : 2.1;
      const y2 = isCenter ? 8 : isMajor ? 6.9 : 5.9;
      items.push({ x: k, y1, y2, opacity: Number(strength.toFixed(2)) });
    }
    return items;
  }, []);

  const paintSpring = useCallback(() => {
    const spring = springRef.current;
    if (!spring) return;
    const pct = clampValue(spring.value, 0, 1) * 100;
    const leanDeg = clampValue(spring.velocity * 14, -22, 22);
    if (thumbRef.current) {
      thumbRef.current.style.left = `${pct.toFixed(3)}%`;
      thumbRef.current.style.setProperty('--rhine-ruler-lean', `${leanDeg.toFixed(2)}deg`);
    }
    if (fillRef.current) {
      fillRef.current.style.width = `${pct.toFixed(3)}%`;
    }
  }, []);

  const runnerRef = useRef<ReturnType<typeof createSpringRunner> | null>(null);

  useEffect(() => {
    runnerRef.current = createSpringRunner((dt) => {
      const spring = springRef.current;
      if (!spring) return false;
      spring.step(dt);
      paintSpring();
      return spring.moving;
    });
    paintSpring();
    return () => {
      runnerRef.current?.stop();
    };
  }, [paintSpring]);

  useEffect(() => {
    const spring = springRef.current;
    if (!spring || dragRef.current) return;
    spring.hz = 3.25;
    spring.damping = 0.56;
    spring.target = normalizedTarget;
    if (prefersReducedMotion()) {
      spring.snap(normalizedTarget);
      paintSpring();
    } else {
      runnerRef.current?.();
    }
  }, [normalizedTarget, paintSpring]);

  const quantizeValue = useCallback(
    (ratio: number) => {
      if (max <= min) return min;
      const raw = min + clampValue(ratio, 0, 1) * (max - min);
      const snapped = step > 0 ? Math.round((raw - min) / step) * step + min : raw;
      return clampValue(snapped, min, max);
    },
    [max, min, step]
  );

  const handleSlide = useCallback(
    (clientX: number) => {
      const drag = dragRef.current;
      const spring = springRef.current;
      if (!drag || !spring || drag.width <= 0) return;

      const ratio = clampValue((clientX - drag.left) / drag.width, 0, 1);
      spring.target = ratio;
      if (prefersReducedMotion()) {
        spring.snap(ratio);
        paintSpring();
      } else {
        runnerRef.current?.();
      }

      const nextVal = quantizeValue(ratio);
      void formatPreview;

      if (nextVal !== drag.lastEmitted) {
        drag.lastEmitted = nextVal;
        onChange(nextVal);
      }
    },
    [formatPreview, onChange, paintSpring, quantizeValue]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !e.isPrimary) return;
    const track = trackRef.current;
    const spring = springRef.current;
    if (!track || !spring) return;

    e.stopPropagation();
    const rect = track.getBoundingClientRect();
    dragRef.current = {
      pointerId: e.pointerId,
      left: rect.left,
      width: rect.width,
      lastEmitted: value,
    };
    spring.hz = 8.4;
    spring.damping = 0.72;
    setAdjusting(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    playRhineSfx('click', { volume: 0.35 });
    handleSlide(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    e.stopPropagation();
    handleSlide(e.clientX);
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
    const emitted = dragRef.current.lastEmitted;
    dragRef.current = null;
    setAdjusting(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    const spring = springRef.current;
    if (spring) {
      spring.hz = 3.25;
      spring.damping = 0.56;
      const snappedRatio = max <= min ? 0 : clampValue((emitted - min) / (max - min), 0, 1);
      spring.target = snappedRatio;
      if (prefersReducedMotion()) {
        spring.snap(snappedRatio);
        paintSpring();
      } else {
        runnerRef.current?.();
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (max <= min) return;
    let next: number | null = null;
    if (e.key === 'Home') next = min;
    else if (e.key === 'End') next = max;
    else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') next = clampValue(value + step, min, max);
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') next = clampValue(value - step, min, max);
    if (next === null) return;
    e.preventDefault();
    e.stopPropagation();
    if (next !== value) {
      onChange(next);
    }
  };

  return (
    <div
      role="slider"
      tabIndex={0}
      aria-label={ariaLabel}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      data-sfx="none"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishDrag}
      onPointerCancel={finishDrag}
      onLostPointerCapture={finishDrag}
      onKeyDown={handleKeyDown}
      className={cn(
        'group/ruler relative flex h-8 select-none items-end pb-1 px-2.5 touch-none cursor-ew-resize outline-none focus-visible:ring-1 focus-visible:ring-rhine-accent',
        className
      )}
    >
      <div ref={trackRef} className="relative flex h-4 w-full items-center">
        {/* Base 1px technical rail */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 top-1/2 h-[1.5px] -translate-y-1/2 bg-foreground/22"
        />

        {/* Optional media buffer bar */}
        {typeof bufferedPercent === 'number' && bufferedPercent > 0 ? (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute left-0 top-1/2 h-[2px] -translate-y-1/2 bg-foreground/30"
            style={{ width: `${clampValue(bufferedPercent, 0, 100)}%` }}
          />
        ) : null}

        {/* Active progress segment */}
        <span
          ref={fillRef}
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-1/2 h-[2px] -translate-y-1/2 bg-rhine-accent"
          style={{ width: `${normalizedTarget * 100}%` }}
        />

        {/* Graduated YHMX-style SVG ticks */}
        <svg
          aria-hidden="true"
          viewBox={`0 0 ${TICK_SEGMENTS} 8`}
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-x-0 top-1/2 h-[9px] w-full -translate-y-1/2 text-foreground/75"
        >
          {ticks.map((tick) => (
            <line
              key={tick.x}
              x1={tick.x}
              y1={tick.y1}
              x2={tick.x}
              y2={tick.y2}
              stroke="currentColor"
              strokeWidth="1"
              vectorEffect="non-scaling-stroke"
              opacity={tick.opacity}
            />
          ))}
        </svg>

        {/* Start diamond endpoint ONLY */}
        <i
          aria-hidden="true"
          className="pointer-events-none absolute left-0 top-1/2 z-[1] h-[8px] w-[8px] -translate-x-1/2 -translate-y-1/2 rotate-45 border-[1.5px] border-foreground/75 bg-card"
        />

        {/* End diamond endpoint ONLY */}
        <i
          aria-hidden="true"
          className="pointer-events-none absolute right-0 top-1/2 z-[1] h-[8px] w-[8px] translate-x-1/2 -translate-y-1/2 rotate-45 border-[1.5px] border-foreground/75 bg-card"
        />

        {/* Elevated downward-pointing pentagon/shield pointer whose tip aligns cleanly above start, tick, and end endpoints */}
        <span
          ref={thumbRef}
          aria-hidden="true"
          data-testid="rhine-ruler-pointer"
          className={cn(
            'pointer-events-none absolute bottom-[calc(50%+3.5px)] z-[3] flex items-end justify-center transition-transform duration-150 ease-out drop-shadow-[0_1.5px_2px_rgba(0,0,0,0.28)]',
            adjusting
              ? 'h-[17px] w-[14px]'
              : 'h-[15px] w-[12px] group-hover/ruler:h-[16px] group-hover/ruler:w-[13px]'
          )}
          style={{
            left: `${normalizedTarget * 100}%`,
            transformOrigin: '50% 100%',
            transform: 'translateX(-50%) rotate(var(--rhine-ruler-lean, 0deg))',
          }}
        >
          <svg
            viewBox="0 0 14 17"
            className="h-full w-full overflow-visible"
            aria-hidden="true"
          >
            <path
              d="M1.5 1.5 H12.5 V10 L7 15.5 L1.5 10 Z"
              fill="hsl(var(--rhine-accent))"
              stroke="hsl(var(--foreground))"
              strokeWidth="1.9"
              strokeLinejoin="miter"
            />
          </svg>
        </span>
      </div>
    </div>
  );
}

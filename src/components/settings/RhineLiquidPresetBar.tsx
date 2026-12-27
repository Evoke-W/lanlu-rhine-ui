'use client';

import React, { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { playRhineSfx } from '@/lib/audio/rhine-sfx';
import { cn } from '@/lib/utils/utils';

export interface RhineLiquidPresetOption {
  readonly value: number;
  readonly zh: string;
  readonly en: string;
}

export interface RhineLiquidSegmentItem<T extends string> {
  readonly value: T;
  readonly content: ReactNode;
  readonly title?: string;
  readonly ariaLabel?: string;
}

interface RhineLiquidSegmentedControlProps<T extends string> {
  items: readonly RhineLiquidSegmentItem<T>[];
  value: T;
  onSelect: (value: T) => void;
  className?: string;
  buttonClassName?: string;
  pillClassName?: string;
  testId?: string;
  layoutKey?: string | number;
}

/**
 * Reusable Apple iOS 26/27 Liquid Glass layered translucent segmented control:
 * - Renders a floating layered frosted/specular glass droplet (NOT a heavy solid black box)
 * - Volume-preserving droplet elongation (`scaleX` / `scaleY`) on Apple's `.bouncy` curve during slide
 */
export function RhineLiquidSegmentedControl<T extends string>({
  items,
  value,
  onSelect,
  className,
  buttonClassName,
  pillClassName,
  testId,
  layoutKey,
}: RhineLiquidSegmentedControlProps<T>) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const buttonRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const pillRef = useRef<HTMLDivElement | null>(null);
  const prevRectRef = useRef<{ left: number; top: number; width: number; height: number } | null>(null);

  const activeIndex = items.findIndex((item) => item.value === value);
  const [pillRect, setPillRect] = useState<{
    left: number;
    top: number;
    width: number;
    height: number;
    visible: boolean;
  }>({ left: 0, top: 0, width: 0, height: 0, visible: false });

  useLayoutEffect(() => {
    const syncRect = (animateStretch: boolean) => {
      if (activeIndex < 0) {
        setPillRect((prev) => (prev.visible ? { ...prev, visible: false } : prev));
        return;
      }
      const btn = buttonRefs.current[activeIndex];
      const container = containerRef.current;
      if (!btn || !container) return;

      const next = {
        left: btn.offsetLeft,
        top: btn.offsetTop,
        width: btn.offsetWidth,
        height: btn.offsetHeight,
      };
      const prev = prevRectRef.current;
      prevRectRef.current = next;

      setPillRect({ ...next, visible: true });

      if (
        animateStretch &&
        prev &&
        pillRef.current &&
        typeof pillRef.current.animate === 'function' &&
        !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      ) {
        const dx = Math.abs(next.left - prev.left);
        const dy = Math.abs(next.top - prev.top);
        if (dx > 4 || dy > 4) {
          const stretchX = dx >= dy ? Math.min(1.24, 1.07 + dx / 420) : 0.93;
          const stretchY = dx >= dy ? Math.max(0.84, 1 / Math.sqrt(stretchX)) : 1.14;
          pillRef.current.getAnimations().forEach((anim) => anim.cancel());
          pillRef.current.animate(
            [
              { transform: 'scaleX(1) scaleY(1)', filter: 'brightness(1)' },
              {
                transform: `scaleX(${stretchX.toFixed(3)}) scaleY(${stretchY.toFixed(3)})`,
                filter: 'brightness(1.12)',
                offset: 0.36,
              },
              {
                transform: 'scaleX(0.96) scaleY(1.04)',
                filter: 'brightness(1.03)',
                offset: 0.72,
              },
              { transform: 'scaleX(1) scaleY(1)', filter: 'brightness(1)' },
            ],
            {
              duration: 400,
              easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            }
          );
        }
      }
    };

    syncRect(true);

    const container = containerRef.current;
    if (!container || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(() => syncRect(false));
    ro.observe(container);
    return () => ro.disconnect();
  }, [activeIndex, items.length, layoutKey]);

  return (
    <div
      ref={containerRef}
      data-testid={testId}
      className={cn(
        'rhine-radius-control relative inline-flex items-center gap-0.5 border border-foreground/14 bg-foreground/[0.05] p-1 backdrop-blur-xs dark:border-white/14 dark:bg-white/[0.06]',
        className
      )}
    >
      {/* Shared Apple Liquid Glass optical refracting droplet (NO painted gel overlay — real computed SDF lens + 45deg rim specular!) */}
      <div
        ref={pillRef}
        aria-hidden="true"
        className={cn(
          'rhine-liquid-pill rhine-radius-chip pointer-events-none absolute z-0 will-change-[left,top,width,transform,opacity]',
          pillClassName
        )}
        style={{
          left: `${pillRect.left}px`,
          top: `${pillRect.top}px`,
          width: `${pillRect.width}px`,
          height: `${pillRect.height}px`,
          opacity: pillRect.visible ? 1 : 0,
          transition:
            'left 390ms cubic-bezier(0.32, 1.24, 0.48, 1), top 360ms cubic-bezier(0.32, 1.24, 0.48, 1), width 390ms cubic-bezier(0.32, 1.24, 0.48, 1), height 340ms cubic-bezier(0.32, 1.24, 0.48, 1), opacity 180ms ease',
        }}
      />

      {items.map((item, idx) => {
        const active = value === item.value;
        return (
          <button
            key={item.value}
            ref={(el) => {
              buttonRefs.current[idx] = el;
            }}
            type="button"
            title={item.title}
            aria-label={item.ariaLabel}
            aria-pressed={active}
            onClick={() => {
              playRhineSfx('click', { volume: 0.34 });
              onSelect(item.value);
            }}
            className={cn(
              'rhine-radius-chip relative z-10 inline-flex items-center justify-center transition-[color,transform] duration-[220ms] ease-[cubic-bezier(0.23,1,0.32,1)] active:scale-[0.95]',
              active ? 'text-foreground font-semibold' : 'text-muted-foreground hover:text-foreground',
              buttonClassName
            )}
          >
            {item.content}
          </button>
        );
      })}
    </div>
  );
}

interface RhineLiquidPresetBarProps {
  options: readonly RhineLiquidPresetOption[];
  value: number;
  isZh: boolean;
  onSelect: (value: number) => void;
  className?: string;
  buttonClassName?: string;
  testId?: string;
}

export function RhineLiquidPresetBar({
  options,
  value,
  isZh,
  onSelect,
  className,
  buttonClassName,
  testId = 'rhine-liquid-preset-bar',
}: RhineLiquidPresetBarProps) {
  return (
    <RhineLiquidSegmentedControl
      testId={testId}
      className={cn('flex-wrap gap-1', className)}
      buttonClassName={cn('px-2.5 py-1 text-[11px] font-medium', buttonClassName)}
      layoutKey={`${isZh ? 'zh' : 'en'}-${options.length}`}
      value={String(value)}
      onSelect={(next) => onSelect(Number(next))}
      items={options.map((preset) => ({
        value: String(preset.value),
        content: isZh ? preset.zh : preset.en,
      }))}
    />
  );
}

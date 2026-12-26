'use client';

import React, { useEffect, useRef, useState } from 'react';

interface RhineRollingNumberProps {
  value: number;
  duration?: number;
  animateOnMount?: boolean;
  suffix?: string;
  className?: string;
}

/**
 * Rolling integer telemetry counter modeled on LBEILC/RhineLabUI's 460ms Rolling Number spec.
 */
export function RhineRollingNumber({
  value,
  duration = 460,
  animateOnMount = true,
  suffix = '',
  className,
}: RhineRollingNumberProps) {
  const safeValue = Number.isFinite(value) ? Math.round(value) : 0;
  const [animated, setAnimated] = useState<number | null>(null);
  const prevRef = useRef<number | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const from = prevRef.current === null ? (animateOnMount ? 0 : safeValue) : prevRef.current;
    prevRef.current = safeValue;

    let rafId = 0;
    if (reducedMotion || duration <= 0 || from === safeValue) {
      rafId = window.requestAnimationFrame(() => setAnimated(null));
      return () => {
        if (rafId) window.cancelAnimationFrame(rafId);
      };
    }

    const start = performance.now();

    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      const next = Math.round(from + (safeValue - from) * eased);
      setAnimated(t < 1 ? next : null);
      if (t < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [animateOnMount, duration, safeValue]);

  return (
    <span className={className}>
      {(animated ?? safeValue).toLocaleString()}
      {suffix}
    </span>
  );
}

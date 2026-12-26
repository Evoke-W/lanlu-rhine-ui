'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { RefObject, TouchEvent as ReactTouchEvent } from 'react';

interface UseRhine3DTouchOptions {
  /** Ref to the card/row DOM node that receives the Apple 3D-Touch pop-out lift & scale. */
  targetRef: RefObject<HTMLElement | null>;
  /** Called once hold threshold is reached, including the live lifted bounding rect for card->menu morph. */
  onTrigger: (pos: { x: number; y: number; rect?: { left: number; top: number; width: number; height: number } }) => void;
  /** Disable 3D-Touch (e.g. during multi-selection mode). */
  disabled?: boolean;
  /** Hold threshold in ms (Apple 3D/Haptic Touch feels decisive around 380ms). */
  thresholdMs?: number;
  /** Finger movement tolerance in px before cancelling (preserves native scrolling). */
  moveTolerancePx?: number;
}

/**
 * Apple 3D-Touch progressive long-press gesture hook:
 * 1. While pressing (0 -> thresholdMs): subtle fast-to-slow scale swell (1 -> 1.036, easeOutQuart)
 *    with soft elevation shadow, updating directly on the DOM node at 60fps (0 React re-renders).
 * 2. On reaching threshold: crisp fast-to-slow pop impulse into the context menu + haptic tick,
 *    suppressing the trailing synthetic tap click so releasing finger won't open the reader.
 */
export function useRhine3DTouch({
  targetRef,
  onTrigger,
  disabled = false,
  thresholdMs = 380,
  moveTolerancePx = 10,
}: UseRhine3DTouchOptions) {
  const rafRef = useRef<number | null>(null);
  const resetTimerRef = useRef<number | null>(null);
  const startPosRef = useRef<{ x: number; y: number } | null>(null);
  const startTimeRef = useRef(0);
  const triggeredAtRef = useRef(0);
  const activeRef = useRef(false);
  const onTriggerRef = useRef(onTrigger);

  useEffect(() => {
    onTriggerRef.current = onTrigger;
  }, [onTrigger]);

  const resetVisuals = useCallback(
    (animate: boolean) => {
      const el = targetRef.current;
      if (!el) return;
      if (animate) {
        el.style.transition =
          'transform 260ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 260ms cubic-bezier(0.16, 1, 0.3, 1)';
      } else {
        el.style.transition = '';
      }
      el.style.transform = '';
      el.style.boxShadow = '';
      el.style.zIndex = '';
      el.style.position = '';
      el.style.willChange = '';
      if (animate) {
        if (resetTimerRef.current !== null) {
          window.clearTimeout(resetTimerRef.current);
        }
        resetTimerRef.current = window.setTimeout(() => {
          if (targetRef.current) {
            targetRef.current.style.transition = '';
          }
          resetTimerRef.current = null;
        }, 280);
      }
    },
    [targetRef]
  );

  const cancel = useCallback(
    (animate = true) => {
      activeRef.current = false;
      startPosRef.current = null;
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      resetVisuals(animate);
    },
    [resetVisuals]
  );

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
      }
      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
      }
    };
  }, []);

  const onTouchStart = useCallback(
    (event: ReactTouchEvent) => {
      if (disabled || event.touches.length !== 1) return;
      const touch = event.touches[0];
      if (!touch) return;

      if (resetTimerRef.current !== null) {
        window.clearTimeout(resetTimerRef.current);
        resetTimerRef.current = null;
      }
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }

      const startX = touch.clientX;
      const startY = touch.clientY;
      startPosRef.current = { x: startX, y: startY };
      startTimeRef.current = performance.now();
      activeRef.current = true;

      const el = targetRef.current;
      if (el) {
        el.style.transition = 'transform 160ms cubic-bezier(0.2, 0.8, 0.2, 1)';
        el.style.willChange = 'transform';
        el.style.transform = 'scale(0.985)';
      }

      const tick = (now: number) => {
        if (!activeRef.current) return;
        const elapsed = now - startTimeRef.current;
        if (elapsed >= thresholdMs) {
          activeRef.current = false;
          rafRef.current = null;
          triggeredAtRef.current = performance.now();

          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            try {
              navigator.vibrate(14);
            } catch {
              // Ignore vibration blocks
            }
          }

          resetVisuals(true);
          onTriggerRef.current({ x: startX, y: startY });
          return;
        }

        rafRef.current = window.requestAnimationFrame(tick);
      };

      rafRef.current = window.requestAnimationFrame(tick);
    },
    [disabled, resetVisuals, targetRef, thresholdMs]
  );

  const onTouchMove = useCallback(
    (event: ReactTouchEvent) => {
      if (!activeRef.current || !startPosRef.current) return;
      const touch = event.touches[0];
      if (!touch) {
        cancel(true);
        return;
      }
      const dx = touch.clientX - startPosRef.current.x;
      const dy = touch.clientY - startPosRef.current.y;
      if (dx * dx + dy * dy > moveTolerancePx * moveTolerancePx) {
        cancel(true);
      }
    },
    [cancel, moveTolerancePx]
  );

  const onTouchEnd = useCallback(() => {
    if (activeRef.current) {
      cancel(true);
    }
  }, [cancel]);

  const onTouchCancel = useCallback(() => {
    cancel(true);
  }, [cancel]);

  /** Call at the top of onClick; returns true if this tap is the trailing release of a 3D-Touch trigger. */
  const consumeClick = useCallback(() => {
    if (triggeredAtRef.current > 0 && performance.now() - triggeredAtRef.current < 480) {
      triggeredAtRef.current = 0;
      return true;
    }
    return false;
  }, []);

  return {
    touchHandlers: {
      onTouchStart,
      onTouchMove,
      onTouchEnd,
      onTouchCancel,
    },
    consumeClick,
    cancel,
  };
}

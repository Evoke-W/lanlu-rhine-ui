'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export function useReaderToolbarAutoHide({
  autoHideEnabled,
  delayMs = 3000,
  edgeThreshold = 80,
}: {
  autoHideEnabled: boolean;
  delayMs?: number;
  edgeThreshold?: number;
}) {
  const [showToolbar, setShowToolbar] = useState(true);
  const autoHideTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mouseMoveHandlerRef = useRef<((e: MouseEvent) => void) | null>(null);
  const prevAutoHideEnabledRef = useRef<boolean>(autoHideEnabled);

  const clearAutoHideTimers = useCallback(() => {
    if (autoHideTimeoutRef.current) {
      clearTimeout(autoHideTimeoutRef.current);
      autoHideTimeoutRef.current = null;
    }
  }, []);

  const scheduleAutoHide = useCallback(() => {
    if (!autoHideEnabled) return;
    if (autoHideTimeoutRef.current) {
      clearTimeout(autoHideTimeoutRef.current);
    }
    autoHideTimeoutRef.current = setTimeout(() => {
      setShowToolbar(false);
    }, delayMs);
  }, [autoHideEnabled, delayMs]);

  const hideToolbar = useCallback(() => {
    setShowToolbar(false);
    clearAutoHideTimers();
  }, [clearAutoHideTimers]);

  const showToolbarAndSchedule = useCallback(() => {
    setShowToolbar(true);
    if (autoHideEnabled) {
      scheduleAutoHide();
    } else {
      clearAutoHideTimers();
    }
  }, [autoHideEnabled, scheduleAutoHide, clearAutoHideTimers]);

  const toggleToolbar = useCallback(() => {
    setShowToolbar((prev) => {
      const next = !prev;
      if (next && autoHideEnabled) {
        scheduleAutoHide();
      } else {
        clearAutoHideTimers();
      }
      return next;
    });
  }, [autoHideEnabled, scheduleAutoHide, clearAutoHideTimers]);

  useEffect(() => {
    clearAutoHideTimers();

    if (!autoHideEnabled) {
      if (prevAutoHideEnabledRef.current) {
        setShowToolbar(true);
      }
      prevAutoHideEnabledRef.current = false;
      return;
    }

    prevAutoHideEnabledRef.current = true;
    if (showToolbar) {
      scheduleAutoHide();
    }

    return () => {
      clearAutoHideTimers();
    };
  }, [autoHideEnabled, showToolbar, scheduleAutoHide, clearAutoHideTimers]);

  // 鼠标靠近顶部或底部边缘时自动显示工具栏，悬停在边缘区域时持续保持显示
  useEffect(() => {
    if (!autoHideEnabled || typeof window === 'undefined') return;

    const handleMouseMove = (e: MouseEvent) => {
      const windowHeight = window.innerHeight;
      const mouseY = e.clientY;
      const targetEl = e.target instanceof Element ? e.target : null;
      const overSidebar = Boolean(targetEl?.closest('[data-reader-sidebar="true"]'));

      // Hovering near the top while browsing inside the left page-preview sidebar must NOT pop open the top toolbar
      const hitTopEdge = mouseY <= edgeThreshold && !overSidebar;
      const hitBottomEdge = mouseY >= windowHeight - edgeThreshold;

      if (hitTopEdge || hitBottomEdge) {
        if (!showToolbar) {
          showToolbarAndSchedule();
        } else {
          scheduleAutoHide();
        }
      }
    };

    mouseMoveHandlerRef.current = handleMouseMove;
    document.addEventListener('mousemove', handleMouseMove);

    return () => {
      if (mouseMoveHandlerRef.current) {
        document.removeEventListener('mousemove', mouseMoveHandlerRef.current);
      }
    };
  }, [autoHideEnabled, showToolbar, edgeThreshold, showToolbarAndSchedule, scheduleAutoHide]);

  return { showToolbar, setShowToolbar, hideToolbar, toggleToolbar } as const;
}


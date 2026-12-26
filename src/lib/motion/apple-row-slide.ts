'use client';

import { prefersReducedMotion } from '@/lib/utils/view-transition';

export type AppleRowSlideDirection = 'forward' | 'backward';

const ROW_GAP_BUCKET_PX = 48;
const MAX_ANIMATED_ROWS = 10;

// Accelerating cascade cadence per user spec:
// Row 0 = 0, Row 1 = +0.5u, Row 2 = +0.4u, Row 3 = +0.3u, Row 4+ = +0.22u (lower rows start tighter & finish faster)
const STAGGER_STEPS = [0, 0.5, 0.4, 0.3, 0.22, 0.18, 0.16, 0.14, 0.12, 0.1];

function computeRowDelayMs(rowIndex: number, unitMs: number): number {
  let sum = 0;
  for (let i = 1; i <= rowIndex; i += 1) {
    sum += STAGGER_STEPS[Math.min(i, STAGGER_STEPS.length - 1)] * unitMs;
  }
  return Math.round(sum);
}

/**
 * Collects currently visible horizontal rows inside the Home gallery container
 * (never touching the left sidebar or header).
 */
export function collectVisibleGalleryRows(container: HTMLElement | null): HTMLElement[][] {
  if (!container || typeof window === 'undefined') return [];

  // Category-rows view: animate each top-level section row (Discover + each category row) cleanly as one unit
  const sectionUnits = Array.from(
    container.querySelectorAll<HTMLElement>('[data-rhine-row-unit="true"]')
  );
  const vh = window.innerHeight || 900;

  if (sectionUnits.length > 0) {
    const visibleSections = sectionUnits.filter((el) => {
      const r = el.getBoundingClientRect();
      return r.height > 8 && r.bottom > -120 && r.top < vh + 220;
    });
    return visibleSections.slice(0, MAX_ANIMATED_ROWS).map((el) => [el]);
  }

  // Feed modes (masonry / list / tweet / channel): bucket visible [data-rhine-item-key] elements by visual row
  const itemNodes = Array.from(
    container.querySelectorAll<HTMLElement>('[data-rhine-item-key]')
  );
  if (itemNodes.length === 0) return [];

  const rows: Array<{ top: number; nodes: HTMLElement[] }> = [];
  for (const el of itemNodes) {
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8 || r.bottom <= -100 || r.top >= vh + 200) {
      continue;
    }
    const existing = rows.find((row) => Math.abs(row.top - r.top) <= ROW_GAP_BUCKET_PX);
    if (existing) {
      existing.nodes.push(el);
    } else {
      rows.push({ top: r.top, nodes: [el] });
    }
  }

  rows.sort((a, b) => a.top - b.top);
  return rows.slice(0, MAX_ANIMATED_ROWS).map((row) => row.nodes);
}

export function cancelGalleryRowAnimations(container: HTMLElement | null): void {
  if (!container) return;
  const targets = container.querySelectorAll<HTMLElement>(
    '[data-rhine-row-unit="true"], [data-rhine-item-key], [data-rhine-item-key] .rhine-glass-card, [data-rhine-item-key] .rhine-glass-panel'
  );
  targets.forEach((el) => {
    if (typeof el.getAnimations === 'function') {
      el.getAnimations().forEach((anim) => anim.cancel());
    }
    el.style.removeProperty('opacity');
    el.style.removeProperty('transform');
    el.style.removeProperty('transition');
  });
}

/**
 * Exits visible rows row-by-row with accelerating Apple deceleration (`0.5u -> 0.4u -> 0.3u`).
 * - forward (switching right): slides cleanly LEFT & fades to alpha 0
 * - backward (switching left): slides cleanly RIGHT & fades to alpha 0
 */
export function animateGalleryRowsExit(
  container: HTMLElement | null,
  direction: AppleRowSlideDirection
): Promise<void> {
  if (!container || prefersReducedMotion() || typeof Element === 'undefined') {
    return Promise.resolve();
  }
  const rows = collectVisibleGalleryRows(container);
  if (rows.length === 0) return Promise.resolve();

  const unitMs = 64;
  const shiftPx = direction === 'forward' ? -46 : 46;
  const animations: Animation[] = [];

  rows.forEach((nodes, rowIdx) => {
    const delay = computeRowDelayMs(rowIdx, unitMs);
    // Lower rows move faster & crisper
    const duration = Math.max(115, 175 - rowIdx * 14);
    for (const el of nodes) {
      if (typeof el.animate !== 'function') continue;
      el.getAnimations().forEach((a) => a.cancel());
      const anim = el.animate(
        [
          { transform: 'translate3d(0, 0, 0)', opacity: 1 },
          { transform: `translate3d(${shiftPx}px, 0, 0)`, opacity: 0 },
        ],
        {
          duration,
          delay,
          easing: 'cubic-bezier(0.32, 0.72, 0, 1)',
          fill: 'forwards',
        }
      );
      animations.push(anim);
    }
  });

  if (animations.length === 0) return Promise.resolve();

  return new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      resolve();
    };
    const maxTotal = computeRowDelayMs(rows.length - 1, unitMs) + 185;
    const safety = window.setTimeout(done, Math.min(340, maxTotal + 24));
    Promise.allSettled(animations.map((a) => a.finished)).then(() => {
      window.clearTimeout(safety);
      done();
    });
  });
}

function findGlassBackdropTarget(el: HTMLElement): HTMLElement | null {
  if (el.classList.contains('rhine-glass-card') || el.classList.contains('rhine-glass-panel')) {
    return el;
  }
  return el.querySelector<HTMLElement>('.rhine-glass-card, .rhine-glass-panel');
}

/**
 * Enters newly mounted rows row-by-row with accelerating Apple spring-out (`0.5u -> 0.4u -> 0.3u`).
 * Runs SYNCHRONOUSLY inside useLayoutEffect (before browser paint) with `fill: 'both'` so
 * Frame 0 is ALREADY positioned off-axis — eliminating the 1-frame pop-in flicker!
 *
 * CRITICAL (W3C Backdrop Root / Chromium compositing):
 * 1) Any element with `opacity < 1` establishes a Backdrop Root and disables `backdrop-filter`.
 * 2) Placing `transform` on a PARENT wrapper around `.rhine-glass-card` isolates the compositor
 *    layer in Chromium so the child's `backdrop-filter` + SVG dispersion stalls until `transform`
 *    is removed (~500ms later!).
 * Therefore, for glass rows (List / Tweet / Channel), we NEVER transform the parent wrapper:
 * we transform the `.rhine-glass-card` element ITSELF at `opacity: 1` and clear its inline
 * styles immediately on `transitionend` so `backdrop-filter` is active from Frame 0!
 */
export function animateGalleryRowsEnter(
  container: HTMLElement | null,
  direction: AppleRowSlideDirection
): Promise<void> {
  if (!container || prefersReducedMotion() || typeof Element === 'undefined') {
    return Promise.resolve();
  }
  const rows = collectVisibleGalleryRows(container);
  if (rows.length === 0) return Promise.resolve();

  const unitMs = 66;
  const fromPx = direction === 'forward' ? 56 : -56;
  const animations: Animation[] = [];
  const cssGlassRows: Array<{ el: HTMLElement; delay: number; duration: number; finished: boolean }> = [];

  rows.forEach((nodes, rowIdx) => {
    const delay = computeRowDelayMs(rowIdx, unitMs);
    const duration = Math.max(195, 280 - rowIdx * 14);
    for (const el of nodes) {
      if (typeof el.animate !== 'function') continue;
      el.getAnimations().forEach((a) => a.cancel());
      const glassTarget = findGlassBackdropTarget(el);
      if (glassTarget) {
        glassTarget.getAnimations().forEach((a) => a.cancel());
        // Keep the parent wrapper 100% transform-free so Chromium never creates an ancestor
        // compositor boundary above `.rhine-glass-card`'s `backdrop-filter`.
        el.style.removeProperty('transition');
        el.style.removeProperty('transform');
        glassTarget.style.transition = 'none';
        glassTarget.style.transform = `translate3d(${fromPx}px, 0, 0)`;
        cssGlassRows.push({ el: glassTarget, delay, duration, finished: false });
      } else {
        const anim = el.animate(
          [
            { transform: `translate3d(${fromPx}px, 0, 0)`, opacity: 0 },
            { transform: 'translate3d(0, 0, 0)', opacity: 1 },
          ],
          {
            duration,
            delay,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
            fill: 'both',
          }
        );
        animations.push(anim);
      }
    }
  });

  if (animations.length === 0 && cssGlassRows.length === 0) return Promise.resolve();

  return new Promise<void>((resolve) => {
    let settled = false;
    const cleanupListeners: Array<() => void> = [];
    const done = () => {
      if (settled) return;
      settled = true;
      cleanupListeners.forEach((fn) => fn());
      animations.forEach((a) => {
        try {
          a.cancel();
        } catch {
          // ignore
        }
      });
      for (const entry of cssGlassRows) {
        if (entry.el.isConnected) {
          entry.el.style.removeProperty('transition');
          entry.el.style.removeProperty('transform');
        }
      }
      resolve();
    };

    const maxTotal = computeRowDelayMs(rows.length - 1, unitMs) + 310;
    const safety = window.setTimeout(done, Math.min(560, maxTotal + 40));

    if (cssGlassRows.length > 0) {
      for (const entry of cssGlassRows) {
        const onEnd = (ev: TransitionEvent) => {
          if (ev.target !== entry.el || ev.propertyName !== 'transform') return;
          entry.finished = true;
          entry.el.removeEventListener('transitionend', onEnd);
          if (entry.el.isConnected) {
            entry.el.style.removeProperty('transition');
            entry.el.style.removeProperty('transform');
          }
          if (animations.length === 0 && cssGlassRows.every((r) => r.finished)) {
            window.clearTimeout(safety);
            done();
          }
        };
        entry.el.addEventListener('transitionend', onEnd);
        cleanupListeners.push(() => entry.el.removeEventListener('transitionend', onEnd));
      }

      // Force Frame 0 style commit & wait 2 animation frames so Chromium finishes GPU rasterizing
      // backdrop-filter across all newly mounted glass cards BEFORE starting the horizontal glide!
      void container.offsetWidth;
      window.requestAnimationFrame(() => {
        window.requestAnimationFrame(() => {
          for (const { el, delay, duration } of cssGlassRows) {
            if (!el.isConnected) continue;
            el.style.transition = `transform ${duration}ms cubic-bezier(0.22, 1, 0.36, 1) ${delay}ms`;
            el.style.transform = 'translate3d(0, 0, 0)';
          }
        });
      });
    }

    if (animations.length > 0 && cssGlassRows.length === 0) {
      Promise.allSettled(animations.map((a) => a.finished)).then(() => {
        window.clearTimeout(safety);
        done();
      });
    }
  });
}

'use client';

export interface CoverFlightRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface CoverFlightOptions {
  src: string;
  fromRect: CoverFlightRect;
  toRect: CoverFlightRect;
  /** Optional live destination element; if async modal content shifts vertically mid-flight,
   *  the flying card dynamically tracks the live rect so landing error stays strictly 0.0px. */
  targetElement?: HTMLElement | null;
  fromRadius?: string;
  toRadius?: string;
  naturalAspect?: number;
  durationMs?: number;
  fadeTail?: boolean;
  onComplete?: () => void;
}

export interface MorphGhostOptions {
  src?: string;
  fromRect: CoverFlightRect;
  toRect: CoverFlightRect;
  fromRadius?: string;
  toRadius?: string;
  durationMs?: number;
  startOpacity?: number;
}

// Emil Kowalski / Apple iOS fluid sheet & Photos shared-element curve (--ease-drawer)
const APPLE_FLUID_CURVE = 'cubic-bezier(0.32, 0.72, 0, 1)';
// Strong ease-out curve (--ease-out) for crisp progressive thumbnail-to-original crossfade
const PROGRESSIVE_DISSOLVE_CURVE = 'cubic-bezier(0.23, 1, 0.32, 1)';

let activeFlightCount = 0;

function setFlightActiveFlag(delta: 1 | -1) {
  if (typeof document === 'undefined') return;
  activeFlightCount = Math.max(0, activeFlightCount + delta);
  if (activeFlightCount > 0) {
    document.documentElement.dataset.rhineFlightActive = 'true';
  } else {
    delete document.documentElement.dataset.rhineFlightActive;
  }
}

function parseRadiusPx(value?: string, fallback = 4): number {
  if (!value) return fallback;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : fallback;
}

/**
 * Computes exact natural-aspect FLIP geometry so BOTH the clipped outer box AND the inner
 * `object-fit: cover` image zoom match 100.0% at t=0 and t=1 — eliminating inner image
 * zoom-jumps when bridging cropped containers (e.g. Detail 2:3 / Channel / Tweet) <-> Masonry.
 */
function computeOpticalCoverFlightGeometry({
  fromRect,
  toRect,
  fromRadPx,
  toRadPx,
  naturalAspect,
}: {
  fromRect: CoverFlightRect;
  toRect: CoverFlightRect;
  fromRadPx: number;
  toRadPx: number;
  naturalAspect?: number;
}) {
  const fromAspect = fromRect.width / Math.max(1, fromRect.height);
  const toAspect = toRect.width / Math.max(1, toRect.height);
  const hasNat =
    typeof naturalAspect === 'number' &&
    Number.isFinite(naturalAspect) &&
    naturalAspect > 0.1 &&
    naturalAspect < 10;
  const effectiveAspect = hasNat
    ? naturalAspect
    : toRect.width * toRect.height >= fromRect.width * fromRect.height
      ? toAspect
      : fromAspect;

  const fromImgW = Math.max(fromRect.width, fromRect.height * effectiveAspect);
  const toImgW = Math.max(toRect.width, toRect.height * effectiveAspect);

  const anchorAtTo = toImgW >= fromImgW;
  const hostW = Math.max(fromImgW, toImgW);
  const hostH = hostW / effectiveAspect;

  const anchorCenterX = anchorAtTo
    ? toRect.left + toRect.width / 2
    : fromRect.left + fromRect.width / 2;
  const anchorCenterY = anchorAtTo
    ? toRect.top + toRect.height / 2
    : fromRect.top + fromRect.height / 2;

  const hostLeft = anchorCenterX - hostW / 2;
  const hostTop = anchorCenterY - hostH / 2;

  const u1 = fromImgW / hostW;
  const u2 = toImgW / hostW;

  const dx1 = fromRect.left + fromRect.width / 2 - anchorCenterX;
  const dy1 = fromRect.top + fromRect.height / 2 - anchorCenterY;
  const dx2 = toRect.left + toRect.width / 2 - anchorCenterX;
  const dy2 = toRect.top + toRect.height / 2 - anchorCenterY;

  const insetX1 = Math.max(0, (hostW - fromRect.width / u1) / 2);
  const insetY1 = Math.max(0, (hostH - fromRect.height / u1) / 2);
  const insetX2 = Math.max(0, (hostW - toRect.width / u2) / 2);
  const insetY2 = Math.max(0, (hostH - toRect.height / u2) / 2);

  const rad1 = fromRadPx / Math.max(0.05, u1);
  const rad2 = toRadPx / Math.max(0.05, u2);

  return {
    hostLeft,
    hostTop,
    hostW,
    hostH,
    startTransform: `translate3d(${dx1.toFixed(2)}px, ${dy1.toFixed(2)}px, 0) scale(${u1.toFixed(4)})`,
    endTransform: `translate3d(${dx2.toFixed(2)}px, ${dy2.toFixed(2)}px, 0) scale(${u2.toFixed(4)})`,
    startClip: `inset(${insetY1.toFixed(2)}px ${insetX1.toFixed(2)}px ${insetY1.toFixed(2)}px ${insetX1.toFixed(2)}px round ${rad1.toFixed(2)}px)`,
    endClip: `inset(${insetY2.toFixed(2)}px ${insetX2.toFixed(2)}px ${insetY2.toFixed(2)}px ${insetX2.toFixed(2)}px round ${rad2.toFixed(2)}px)`,
  };
}

/**
 * Pure GPU FLIP shared-element cover flight with Apple Photos uniform-scale + clip-path
 * crop-to-natural morphing (zero aspect distortion when bridging cropped tiles <-> natural covers).
 * Animates ONLY compositor `transform` + `clip-path` + `opacity` (zero per-frame layout reflow).
 */
export function runCoverFlight({
  src,
  fromRect,
  toRect,
  targetElement = null,
  fromRadius = '6px',
  toRadius = '10px',
  naturalAspect,
  durationMs = 400,
  fadeTail = false,
  onComplete,
}: CoverFlightOptions): () => void {
  if (typeof document === 'undefined' || !src) {
    onComplete?.();
    return () => {};
  }

  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  if (
    reducedMotion ||
    fromRect.width < 4 ||
    fromRect.height < 4 ||
    toRect.width < 4 ||
    toRect.height < 4
  ) {
    onComplete?.();
    return () => {};
  }

  const img = document.createElement('img');
  img.src = src;
  img.alt = '';
  img.decoding = 'sync';
  img.loading = 'eager';
  img.style.width = '100%';
  img.style.height = '100%';
  img.style.objectFit = 'cover';
  img.style.display = 'block';

  const resolvedNaturalAspect =
    naturalAspect ??
    (img.naturalWidth > 0 && img.naturalHeight > 0
      ? img.naturalWidth / img.naturalHeight
      : undefined);

  const {
    hostLeft,
    hostTop,
    hostW,
    hostH,
    startTransform,
    endTransform,
    startClip,
    endClip,
  } = computeOpticalCoverFlightGeometry({
    fromRect,
    toRect,
    fromRadPx: parseRadiusPx(fromRadius, 6),
    toRadPx: parseRadiusPx(toRadius, 10),
    naturalAspect: resolvedNaturalAspect,
  });

  const host = document.createElement('div');
  host.setAttribute('data-rhine-cover-flight', 'true');
  host.style.position = 'fixed';
  host.style.left = `${hostLeft}px`;
  host.style.top = `${hostTop}px`;
  host.style.width = `${hostW}px`;
  host.style.height = `${hostH}px`;
  host.style.transformOrigin = 'center center';
  host.style.transform = startTransform;
  host.style.clipPath = startClip;
  host.style.overflow = 'hidden';
  host.style.pointerEvents = 'none';
  host.style.zIndex = '120';
  host.style.boxShadow = '0 20px 44px -10px rgba(0, 0, 0, 0.44)';
  host.style.willChange = 'transform, clip-path, opacity';
  host.style.opacity = '1';

  host.appendChild(img);
  document.body.appendChild(host);
  setFlightActiveFlag(1);

  let cleaned = false;
  let moveAnim: Animation | null = null;
  let fadeAnim: Animation | null = null;
  let safetyTimer: number | null = null;
  let trackRaf = 0;
  let lastToLeft = toRect.left;
  let lastToTop = toRect.top;
  let lastToW = toRect.width;
  let lastToH = toRect.height;

  const cleanup = () => {
    if (cleaned) return;
    cleaned = true;
    setFlightActiveFlag(-1);
    if (trackRaf) window.cancelAnimationFrame(trackRaf);
    if (safetyTimer !== null) window.clearTimeout(safetyTimer);
    try {
      moveAnim?.cancel();
      fadeAnim?.cancel();
    } catch {
      // Ignore Web Animations cancel errors on detached nodes
    }
    host.remove();
  };

  if (typeof host.animate !== 'function') {
    onComplete?.();
    cleanup();
    return cleanup;
  }

  // Pure GPU compositor animation (transform + clip-path ONLY — never animate box-shadow!)
  moveAnim = host.animate(
    [
      { transform: startTransform, clipPath: startClip },
      { transform: endTransform, clipPath: endClip },
    ],
    {
      duration: durationMs,
      easing: APPLE_FLUID_CURVE,
      fill: 'forwards',
    }
  );

  // Live destination tracking: if an async dialog/plugin list shifts the target element mid-flight,
  // smoothly retarget the WAAPI endpoint so the cover lands at exact 0.0px alignment!
  if (targetElement) {
    const syncLiveTarget = () => {
      if (cleaned || !moveAnim || moveAnim.playState === 'finished') return;
      if (targetElement.isConnected) {
        const live = targetElement.getBoundingClientRect();
        if (
          live.width > 10 &&
          live.height > 10 &&
          (Math.abs(live.left - lastToLeft) > 0.75 ||
            Math.abs(live.top - lastToTop) > 0.75 ||
            Math.abs(live.width - lastToW) > 0.75 ||
            Math.abs(live.height - lastToH) > 0.75)
        ) {
          lastToLeft = live.left;
          lastToTop = live.top;
          lastToW = live.width;
          lastToH = live.height;
          const updated = computeOpticalCoverFlightGeometry({
            fromRect,
            toRect: { left: live.left, top: live.top, width: live.width, height: live.height },
            fromRadPx: parseRadiusPx(fromRadius, 6),
            toRadPx: parseRadiusPx(toRadius, 10),
            naturalAspect: resolvedNaturalAspect,
          });
          host.style.left = `${updated.hostLeft}px`;
          host.style.top = `${updated.hostTop}px`;
          host.style.width = `${updated.hostW}px`;
          host.style.height = `${updated.hostH}px`;
          const effect = moveAnim.effect as KeyframeEffect | null;
          if (effect && typeof effect.setKeyframes === 'function') {
            effect.setKeyframes([
              { transform: updated.startTransform, clipPath: updated.startClip },
              { transform: updated.endTransform, clipPath: updated.endClip },
            ]);
          }
        }
      }
      trackRaf = window.requestAnimationFrame(syncLiveTarget);
    };
    trackRaf = window.requestAnimationFrame(syncLiveTarget);
  }

  // Compositor-synced handoff: wait until WAAPI transform reaches exact 100.0% landing, then ease-out dissolve
  void moveAnim.finished
    .then(() => {
      if (cleaned) return;
      onComplete?.();
      fadeAnim = host.animate(
        [{ opacity: 1 }, { opacity: 0 }],
        {
          duration: fadeTail ? 115 : 95,
          easing: 'ease-out',
          fill: 'forwards',
        }
      );
      return fadeAnim.finished;
    })
    .then(() => {
      cleanup();
    })
    .catch(() => {
      if (!cleaned) {
        onComplete?.();
        cleanup();
      }
    });

  safetyTimer = window.setTimeout(() => {
    if (!cleaned) {
      onComplete?.();
      cleanup();
    }
  }, durationMs + 500);

  return cleanup;
}

/**
 * Pure GPU FLIP morphing ghost bridging Apple 3D-Touch lifted gallery cover <-> context menu popover.
 * Rapidly expands/morphs from `fromRect` to `toRect` while fading smoothly away so the target relays seamlessly.
 */
export type RouteCoverFlightTarget = 'reader' | 'archive' | 'home' | 'library';

export interface RouteCoverFlightPayload {
  target: RouteCoverFlightTarget;
  id?: string;
  src: string;
  /** Optional full-resolution image URL to seamlessly crossfade onto the flying card mid-flight */
  highResSrc?: string;
  fromRect: CoverFlightRect;
  fromRadius?: string;
  /** Natural image aspect ratio (width / height) when source tile is cropped (e.g. Tweet 1:1 / Channel) */
  fromNaturalAspect?: number;
  /** 'open' uncrops cropped tile -> natural target; 'return' shrinks & crops full page -> Home tile */
  direction?: 'open' | 'return';
}

interface ActiveRouteCoverFlight extends RouteCoverFlightPayload {
  host: HTMLDivElement;
  highResImg?: HTMLImageElement | null;
  highResSrcApplied?: string;
  cleanupTimer: number;
  tailTimer?: number;
  launched: boolean;
  waitForReady: boolean;
  ready: boolean;
  inTail: boolean;
  moveFinished: boolean;
  moveAnimCancelled?: boolean;
  dissolving: boolean;
  flightFlagActive: boolean;
  parked: boolean;
  currentLandedRect?: CoverFlightRect;
  fadeDurationMs: number;
  moveAnim?: Animation | null;
  fadeAnim?: Animation | null;
  trackRaf?: number;
  onComplete?: () => void;
}

let activeRouteFlight: ActiveRouteCoverFlight | null = null;

function releaseFlightActiveFlag(flight: ActiveRouteCoverFlight) {
  if (!flight.flightFlagActive) return;
  flight.flightFlagActive = false;
  setFlightActiveFlag(-1);
}

function disposeActiveRouteFlight() {
  if (!activeRouteFlight) return;
  if (activeRouteFlight.trackRaf) {
    window.cancelAnimationFrame(activeRouteFlight.trackRaf);
  }
  window.clearTimeout(activeRouteFlight.cleanupTimer);
  if (activeRouteFlight.tailTimer !== undefined) {
    window.clearTimeout(activeRouteFlight.tailTimer);
  }
  try {
    activeRouteFlight.moveAnim?.cancel();
    activeRouteFlight.fadeAnim?.cancel();
  } catch {
    // Ignore Web Animations cancel errors on detached nodes
  }
  releaseFlightActiveFlag(activeRouteFlight);
  activeRouteFlight.host.remove();
  activeRouteFlight = null;
}

function mountHostForTarget(host: HTMLDivElement, target: RouteCoverFlightTarget, id?: string) {
  if (typeof document === 'undefined') return;
  if (target === 'reader') {
    // `.rhine-reader-stage` uses `isolation: isolate`, so mounting `host` INSIDE `.rhine-reader-stage`
    // guarantees it paints strictly BELOW ReaderTopBar (z-40) & ReaderFloatingControls (z-50).
    // Sidebar thumbnail jumps sit at z-35 (above ReaderSidebar z-30, still below top/bottom bars).
    const readerStage = document.querySelector<HTMLElement>('.rhine-reader-stage');
    if (readerStage && host.parentElement !== readerStage) {
      readerStage.appendChild(host);
    }
    host.style.zIndex = id === 'sidebar-thumb-jump' ? '35' : '15';
  } else {
    if (host.parentElement !== document.body) {
      document.body.appendChild(host);
    }
    // Keep Home <-> Archive flights strictly below the sticky top Header (z-50) while above page content (z-10/z-20)
    host.style.zIndex = '35';
  }
}

function triggerActiveFlightDissolve(flight: ActiveRouteCoverFlight, exactRect?: CoverFlightRect) {
  if (flight.dissolving) return;
  flight.dissolving = true;
  if (flight.trackRaf) {
    window.cancelAnimationFrame(flight.trackRaf);
    flight.trackRaf = 0;
  }
  window.clearTimeout(flight.cleanupTimer);
  const { host, target, id } = flight;
  // When the upscaled thumbnail stayed parked waiting for a slow NAS/network full-res image,
  // use a smooth progressive-sharpening dissolve (~240ms) rather than a snappy 90ms cut.
  const effectiveFadeDurationMs =
    flight.parked ? Math.max(flight.fadeDurationMs, 240) : flight.fadeDurationMs;

  mountHostForTarget(host, target, id);
  if (flight.moveFinished && exactRect && exactRect.width > 40 && exactRect.height > 40) {
    const refRect = flight.currentLandedRect ?? flight.fromRect;
    const hostImg = host.querySelector('img');
    const thumbAspect =
      flight.fromNaturalAspect && flight.fromNaturalAspect > 0.1 && flight.fromNaturalAspect < 10
        ? flight.fromNaturalAspect
        : hostImg && hostImg.naturalWidth > 0 && hostImg.naturalHeight > 0
          ? hostImg.naturalWidth / hostImg.naturalHeight
          : refRect.width / Math.max(1, refRect.height);
    const exactAspect = exactRect.width / Math.max(1, exactRect.height);
    const aspectDelta = Math.abs(thumbAspect - exactAspect) / Math.max(0.1, exactAspect);

    // Align pixel-for-pixel onto the decoded original when aspect ratios match (same cover/page);
    // avoid snapping/stretching if a custom cover has a wildly different aspect ratio from page 1.
    if (aspectDelta <= 0.14) {
      try {
        flight.moveAnim?.cancel();
        flight.moveAnimCancelled = true;
      } catch {
        // Ignore cancel errors
      }
      host.style.left = `${exactRect.left}px`;
      host.style.top = `${exactRect.top}px`;
      host.style.width = `${exactRect.width}px`;
      host.style.height = `${exactRect.height}px`;
      host.style.transform = 'translate3d(0, 0, 0) scale(1)';
      host.style.clipPath = 'inset(0px 0px 0px 0px round 2px)';
    }
  }
  flight.onComplete?.();
  if (typeof host.animate === 'function') {
    const fadeAnim = host.animate(
      [{ opacity: 1 }, { opacity: 0 }],
      {
        duration: effectiveFadeDurationMs,
        easing: PROGRESSIVE_DISSOLVE_CURVE,
        fill: 'forwards',
      }
    );
    flight.fadeAnim = fadeAnim;
    void fadeAnim.finished
      .then(() => {
        if (activeRouteFlight && activeRouteFlight.host === host) {
          disposeActiveRouteFlight();
        } else {
          host.remove();
        }
      })
      .catch(() => {
        if (activeRouteFlight && activeRouteFlight.host === host) {
          disposeActiveRouteFlight();
        } else {
          host.remove();
        }
      });
    flight.cleanupTimer = window.setTimeout(() => {
      if (activeRouteFlight && activeRouteFlight.host === host) {
        disposeActiveRouteFlight();
      } else {
        host.remove();
      }
    }, effectiveFadeDurationMs + 160);
    return;
  }
  host.style.opacity = '0';
  flight.cleanupTimer = window.setTimeout(() => {
    if (activeRouteFlight && activeRouteFlight.host === host) {
      disposeActiveRouteFlight();
    } else {
      host.remove();
    }
  }, effectiveFadeDurationMs + 30);
}

/**
 * Cleanly dissolves or immediately disposes an active route cover flight (e.g. on route unmount,
 * permanent load failure, or when the user navigates away from the initial target page).
 */
export function cancelActiveRouteCoverFlight(
  target?: RouteCoverFlightTarget,
  options?: { immediate?: boolean }
): void {
  const flight = activeRouteFlight;
  if (!flight) return;
  if (target && flight.target !== target) return;
  if (options?.immediate) {
    disposeActiveRouteFlight();
    return;
  }
  if (!flight.inTail) {
    flight.inTail = true;
  }
  triggerActiveFlightDissolve(flight);
}

export function hasPendingRouteCoverFlight(target?: RouteCoverFlightTarget): boolean {
  if (!activeRouteFlight || activeRouteFlight.launched) return false;
  return target ? activeRouteFlight.target === target : true;
}

export function getPendingRouteCoverFlightMeta(): {
  target: RouteCoverFlightTarget;
  id?: string;
  direction?: 'open' | 'return';
} | null {
  if (!activeRouteFlight || activeRouteFlight.launched) return null;
  return {
    target: activeRouteFlight.target,
    id: activeRouteFlight.id,
    direction: activeRouteFlight.direction,
  };
}

export function hasActiveRouteCoverFlight(target?: RouteCoverFlightTarget): boolean {
  if (!activeRouteFlight) return false;
  return target ? activeRouteFlight.target === target : true;
}

/**
 * Signals that the real high-res target image underneath has finished decoding.
 * - If still mid-flight: marks ready so it alpha-melts seamlessly during deceleration tail.
 * - If already landed and waiting: immediately alpha-dissolves into the sharp real page.
 */
export function notifyRouteCoverFlightReady(
  target: RouteCoverFlightTarget,
  exactRect?: CoverFlightRect
): void {
  const flight = activeRouteFlight;
  if (!flight || flight.target !== target || flight.dissolving) return;
  flight.ready = true;
  if (target === 'reader') {
    mountHostForTarget(flight.host, 'reader', flight.id);
  }
  if (flight.inTail) {
    triggerActiveFlightDissolve(flight, exactRect);
  }
}

function attachHighResOverlayToFlight(flight: ActiveRouteCoverFlight, highResSrc: string) {
  if (!highResSrc || highResSrc === flight.src || flight.highResSrcApplied === highResSrc) return;
  flight.highResSrcApplied = highResSrc;

  const hiImg = document.createElement('img');
  hiImg.alt = '';
  hiImg.decoding = 'async';
  hiImg.loading = 'eager';
  hiImg.style.position = 'absolute';
  hiImg.style.inset = '0';
  hiImg.style.width = '100%';
  hiImg.style.height = '100%';
  hiImg.style.objectFit = 'cover';
  hiImg.style.display = 'block';
  hiImg.style.opacity = '0';
  hiImg.style.transition = 'opacity 140ms cubic-bezier(0.22, 1, 0.36, 1)';
  hiImg.style.pointerEvents = 'none';

  const reveal = () => {
    // Once landed and waiting for a slow image, let the real underlying <img> reveal via a single
    // smooth dissolve of `flight.host` instead of competing with an internal hiImg fade-in.
    if (!activeRouteFlight || activeRouteFlight.host !== flight.host || flight.dissolving || flight.moveFinished) {
      return;
    }
    window.requestAnimationFrame(() => {
      if (!activeRouteFlight || activeRouteFlight.host !== flight.host || flight.dissolving || flight.moveFinished) {
        return;
      }
      hiImg.style.opacity = '1';
    });
  };

  hiImg.onload = () => {
    if (typeof hiImg.decode === 'function') {
      hiImg.decode().then(reveal, reveal);
    } else {
      reveal();
    }
  };
  hiImg.src = highResSrc;
  flight.host.appendChild(hiImg);
  flight.highResImg = hiImg;
  if (hiImg.complete && hiImg.naturalWidth > 0) {
    reveal();
  }
}

/**
 * Upgrades an in-flight cover card from its low-res thumbnail to the crisp full-resolution
 * original image mid-flight so the decelerating final half is already crystal sharp.
 */
export function upgradeActiveRouteCoverFlightImage(
  target: RouteCoverFlightTarget,
  highResSrc?: string | null
): void {
  const flight = activeRouteFlight;
  if (!flight || flight.target !== target || flight.dissolving || !highResSrc) return;
  attachHighResOverlayToFlight(flight, highResSrc);
}

/**
 * Arms a persistent GPU floating cover right before navigating between Home, `/reader`, and `/archive`.
 */
export function armRouteCoverFlight({
  target,
  id,
  src,
  highResSrc,
  fromRect,
  fromRadius = '4px',
  fromNaturalAspect,
  direction = target === 'home' || target === 'library' ? 'return' : 'open',
}: RouteCoverFlightPayload): void {
  if (typeof document === 'undefined' || typeof window === 'undefined' || !src) return;
  const reducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (reducedMotion || fromRect.width < 8 || fromRect.height < 8) return;

  disposeActiveRouteFlight();

  const host = document.createElement('div');
  host.setAttribute('data-rhine-route-cover-flight', target);
  host.style.position = 'fixed';
  host.style.left = `${fromRect.left}px`;
  host.style.top = `${fromRect.top}px`;
  host.style.width = `${fromRect.width}px`;
  host.style.height = `${fromRect.height}px`;
  host.style.transformOrigin = 'center center';
  host.style.transform = 'translate3d(0, 0, 0) scale(1)';
  host.style.clipPath = `inset(0px 0px 0px 0px round ${parseRadiusPx(fromRadius, 4)}px)`;
  host.style.overflow = 'hidden';
  host.style.pointerEvents = 'none';
  // Keep reader flight below reader bars (z-15 inside .rhine-reader-stage) and Home/Archive flights below Header (z-35 < z-50)
  host.style.zIndex = target === 'reader' ? '15' : '35';
  host.style.boxShadow = '0 18px 42px -12px rgba(0, 0, 0, 0.38)';
  host.style.willChange = 'transform, clip-path, opacity';
  host.style.opacity = '1';

  const img = document.createElement('img');
  img.src = src;
  img.alt = '';
  img.decoding = 'sync';
  img.loading = 'eager';
  img.style.position = 'absolute';
  img.style.inset = '0';
  img.style.width = '100%';
  img.style.height = '100%';
  img.style.objectFit = 'cover';
  img.style.display = 'block';
  host.appendChild(img);
  document.body.appendChild(host);
  setFlightActiveFlag(1);

  const cleanupTimer = window.setTimeout(() => {
    if (!activeRouteFlight || activeRouteFlight.host !== host) return;
    host.style.transition = 'opacity 180ms ease-out';
    host.style.opacity = '0';
    window.setTimeout(() => {
      if (activeRouteFlight && activeRouteFlight.host === host) {
        disposeActiveRouteFlight();
      } else {
        host.remove();
      }
    }, 190);
  }, 4000);

  activeRouteFlight = {
    target,
    id,
    src,
    highResSrc,
    fromRect,
    fromRadius,
    fromNaturalAspect,
    direction,
    host,
    cleanupTimer,
    launched: false,
    waitForReady: false,
    ready: false,
    inTail: false,
    moveFinished: false,
    dissolving: false,
    flightFlagActive: true,
    parked: false,
    fadeDurationMs: 220,
  };

  if (highResSrc) {
    attachHighResOverlayToFlight(activeRouteFlight, highResSrc);
  }
}

/**
 * Claims and completes an armed cross-route cover flight onto the destination rect using
 * Apple Photos uniform-scale + clip-path crop morphing.
 */
export function completeRouteCoverFlight({
  target,
  id,
  resolveToRect,
  resolveLiveToRect,
  toRadius = '4px',
  durationMs = 400,
  fadeTail = false,
  waitForReady = false,
  waitTimeoutMs = 4000,
  adaptiveTail = false,
  revealOnLand = false,
  onMidpointReveal,
  onComplete,
}: {
  target: RouteCoverFlightTarget;
  id?: string | null;
  resolveToRect: (fromRect: CoverFlightRect, fromNaturalAspect?: number) => CoverFlightRect | null;
  /** Optional live destination rect getter polled via rAF mid-flight (and while parked waiting for
   *  slow media) so async image/scroll/toolbar/sidebar layout settles stay 0.0px aligned. */
  resolveLiveToRect?: () => CoverFlightRect | null;
  toRadius?: string;
  durationMs?: number;
  fadeTail?: boolean;
  waitForReady?: boolean;
  /** Safety timeout (ms) while parked waiting for `notifyRouteCoverFlightReady` (e.g. 30000ms for NAS HDD spin-up). */
  waitTimeoutMs?: number;
  adaptiveTail?: boolean;
  /** When true, keeps the target stage hidden during the entire 0%->100% flight and reveals underneath ONLY at landing */
  revealOnLand?: boolean;
  onMidpointReveal?: () => void;
  onComplete?: () => void;
}): boolean {
  if (!activeRouteFlight || activeRouteFlight.launched) {
    onComplete?.();
    return false;
  }
  if (activeRouteFlight.target !== target) {
    onComplete?.();
    return false;
  }
  if (
    (target === 'archive' || target === 'home' || target === 'library') &&
    activeRouteFlight.id &&
    id &&
    activeRouteFlight.id !== id
  ) {
    onComplete?.();
    return false;
  }

  const flight = activeRouteFlight;
  const toRect = resolveToRect(flight.fromRect, flight.fromNaturalAspect);
  if (!toRect || toRect.width < 8 || toRect.height < 8) {
    disposeActiveRouteFlight();
    onComplete?.();
    return false;
  }

  flight.launched = true;
  flight.waitForReady = waitForReady;
  flight.currentLandedRect = toRect;
  flight.fadeDurationMs = revealOnLand ? 110 : adaptiveTail ? 200 : fadeTail ? 125 : 115;
  flight.onComplete = onComplete;
  window.clearTimeout(flight.cleanupTimer);

  const { host, fromRect } = flight;
  // Reparent reader flight inside `.rhine-reader-stage` so ReaderTopBar & ReaderFloatingControls stay strictly on top
  mountHostForTarget(host, target, flight.id);

  const hostImg = host.querySelector('img');
  const resolvedNaturalAspect =
    flight.fromNaturalAspect ??
    (hostImg && hostImg.naturalWidth > 0 && hostImg.naturalHeight > 0
      ? hostImg.naturalWidth / hostImg.naturalHeight
      : undefined);

  const {
    hostLeft,
    hostTop,
    hostW,
    hostH,
    startTransform,
    endTransform,
    startClip,
    endClip,
  } = computeOpticalCoverFlightGeometry({
    fromRect,
    toRect,
    fromRadPx: parseRadiusPx(flight.fromRadius, 4),
    toRadPx: parseRadiusPx(toRadius, 4),
    naturalAspect: resolvedNaturalAspect,
  });

  host.style.transition = 'none';
  host.style.left = `${hostLeft}px`;
  host.style.top = `${hostTop}px`;
  host.style.width = `${hostW}px`;
  host.style.height = `${hostH}px`;
  host.style.transformOrigin = 'center center';
  host.style.transform = endTransform;
  host.style.clipPath = endClip;

  if (typeof host.animate !== 'function') {
    onComplete?.();
    disposeActiveRouteFlight();
    return true;
  }

  // Pure GPU compositor WAAPI animation (transform + clip-path ONLY — zero box-shadow paint per frame!):
  // guarantees exact 100.0% pixel landing BEFORE opacity crossfade begins, at locked 60/120fps.
  const moveAnim = host.animate(
    [
      { transform: startTransform, clipPath: startClip },
      { transform: endTransform, clipPath: endClip },
    ],
    {
      duration: durationMs,
      easing: APPLE_FLUID_CURVE,
      fill: 'forwards',
    }
  );
  flight.moveAnim = moveAnim;

  // Optional live destination tracking: retargets WAAPI endpoint seamlessly mid-flight AND keeps a
  // parked thumbnail aligned with toolbar/sidebar/window layout changes while waiting on slow media.
  if (resolveLiveToRect) {
    let lastLeft = toRect.left;
    let lastTop = toRect.top;
    let lastW = toRect.width;
    let lastH = toRect.height;
    const syncLive = () => {
      if (
        !activeRouteFlight ||
        activeRouteFlight.host !== host ||
        flight.dissolving ||
        (flight.moveFinished && !flight.waitForReady)
      ) {
        return;
      }
      if (target === 'reader' && !host.isConnected) {
        mountHostForTarget(host, target, flight.id);
      }
      const live = resolveLiveToRect();
      if (
        live &&
        live.width > 8 &&
        live.height > 8 &&
        (Math.abs(live.left - lastLeft) > 0.75 ||
          Math.abs(live.top - lastTop) > 0.75 ||
          Math.abs(live.width - lastW) > 0.75 ||
          Math.abs(live.height - lastH) > 0.75)
      ) {
        lastLeft = live.left;
        lastTop = live.top;
        lastW = live.width;
        lastH = live.height;
        flight.currentLandedRect = live;
        const updated = computeOpticalCoverFlightGeometry({
          fromRect,
          toRect: live,
          fromRadPx: parseRadiusPx(flight.fromRadius, 4),
          toRadPx: parseRadiusPx(toRadius, 4),
          naturalAspect: resolvedNaturalAspect,
        });
        if (flight.moveFinished && !flight.moveAnimCancelled) {
          try {
            moveAnim.cancel();
            flight.moveAnimCancelled = true;
          } catch {
            // Ignore cancel errors
          }
        }
        host.style.left = `${updated.hostLeft}px`;
        host.style.top = `${updated.hostTop}px`;
        host.style.width = `${updated.hostW}px`;
        host.style.height = `${updated.hostH}px`;
        host.style.transform = updated.endTransform;
        host.style.clipPath = updated.endClip;
        if (!flight.moveFinished) {
          const effect = moveAnim.effect as KeyframeEffect | null;
          if (effect && typeof effect.setKeyframes === 'function') {
            effect.setKeyframes([
              { transform: updated.startTransform, clipPath: updated.startClip },
              { transform: updated.endTransform, clipPath: updated.endClip },
            ]);
          }
        }
      }
      flight.trackRaf = window.requestAnimationFrame(syncLive);
    };
    flight.trackRaf = window.requestAnimationFrame(syncLive);
  }

  if (waitForReady) {
    if (adaptiveTail && !revealOnLand) {
      // Adaptive deceleration tail (starts at 58% of flight):
      // Swaps the target underneath behind the opaque card, then if the real image is already
      // decoded it softly alpha-melts while finishing the glide; otherwise holds at 100% until ready.
      flight.tailTimer = window.setTimeout(() => {
        if (!activeRouteFlight || activeRouteFlight.host !== host || flight.dissolving) return;
        flight.inTail = true;
        onMidpointReveal?.();
        if (flight.ready) {
          triggerActiveFlightDissolve(flight);
        }
      }, Math.round(durationMs * 0.58));
    }

    void moveAnim.finished
      .then(() => {
        if (!activeRouteFlight || activeRouteFlight.host !== host || flight.dissolving) return;
        flight.moveFinished = true;
        // Release the GPU flight-pause flag once stationary so glass surfaces render normally while waiting
        releaseFlightActiveFlag(flight);
        if (!flight.inTail) {
          flight.inTail = true;
          onMidpointReveal?.();
        }
        if (flight.ready) {
          // Give the revealed underlying real image 2 frames to commit & composite at opacity:1 before dissolving
          const liveAtLand = resolveLiveToRect?.() ?? undefined;
          window.requestAnimationFrame(() => {
            if (!activeRouteFlight || activeRouteFlight.host !== host || flight.dissolving) return;
            window.requestAnimationFrame(() => {
              if (!activeRouteFlight || activeRouteFlight.host !== host || flight.dissolving) return;
              triggerActiveFlightDissolve(flight, liveAtLand);
            });
          });
        } else {
          // Stay parked at the landed reader image position until the real full-res image finishes decoding
          flight.parked = true;
        }
      })
      .catch(() => {
        if (activeRouteFlight && activeRouteFlight.host === host && !flight.moveAnimCancelled) {
          flight.moveFinished = true;
          releaseFlightActiveFlag(flight);
          if (!flight.inTail) {
            flight.inTail = true;
            onMidpointReveal?.();
          }
          triggerActiveFlightDissolve(flight);
        }
      });

    // Safety cap so a dead/hung network never leaves the parked thumbnail stuck forever,
    // while giving NAS HDD spin-ups (5-15s+) ample time when configured via waitTimeoutMs.
    const effectiveWaitTimeout = Math.max(durationMs + 500, waitTimeoutMs);
    flight.cleanupTimer = window.setTimeout(() => {
      if (!activeRouteFlight || activeRouteFlight.host !== host) return;
      if (!flight.inTail) {
        flight.inTail = true;
        onMidpointReveal?.();
      }
      triggerActiveFlightDissolve(flight);
    }, effectiveWaitTimeout);
    return true;
  }

  void moveAnim.finished
    .then(() => {
      if (!activeRouteFlight || activeRouteFlight.host !== host || flight.dissolving) return;
      triggerActiveFlightDissolve(flight);
    })
    .catch(() => {
      if (activeRouteFlight && activeRouteFlight.host === host) {
        triggerActiveFlightDissolve(flight);
      }
    });

  // Safety cap in case tab is backgrounded mid-flight
  flight.cleanupTimer = window.setTimeout(() => {
    if (activeRouteFlight && activeRouteFlight.host === host) {
      triggerActiveFlightDissolve(flight);
    }
  }, durationMs + 500);

  return true;
}

export function runMorphGhostFlight({
  src,
  fromRect,
  toRect,
  fromRadius = '10px',
  toRadius = '16px',
  durationMs = 280,
  startOpacity = 0.88,
}: MorphGhostOptions): () => void {
  if (typeof document === 'undefined') return () => {};
  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (
    reducedMotion ||
    fromRect.width < 4 ||
    fromRect.height < 4 ||
    toRect.width < 4 ||
    toRect.height < 4
  ) {
    return () => {};
  }

  const dx = fromRect.left - toRect.left;
  const dy = fromRect.top - toRect.top;
  const sx = fromRect.width / toRect.width;
  const sy = fromRect.height / toRect.height;

  const host = document.createElement('div');
  host.setAttribute('data-rhine-morph-ghost', 'true');
  host.style.position = 'fixed';
  host.style.left = `${toRect.left}px`;
  host.style.top = `${toRect.top}px`;
  host.style.width = `${toRect.width}px`;
  host.style.height = `${toRect.height}px`;
  host.style.transformOrigin = '0 0';
  host.style.transform = `translate3d(${dx.toFixed(2)}px, ${dy.toFixed(2)}px, 0) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`;
  host.style.borderRadius = fromRadius;
  host.style.overflow = 'hidden';
  host.style.pointerEvents = 'none';
  host.style.zIndex = '98';
  host.style.opacity = String(startOpacity);
  host.style.background = 'hsl(var(--popover) / 0.88)';
  host.style.border = '1px solid hsl(var(--border) / 0.85)';
  host.style.boxShadow = '0 22px 48px -12px rgba(0, 0, 0, 0.42)';
  host.style.backdropFilter = 'blur(14px)';
  host.style.willChange = 'transform, opacity, border-radius';

  if (src) {
    const img = document.createElement('img');
    img.src = src;
    img.alt = '';
    img.decoding = 'sync';
    img.style.width = '100%';
    img.style.height = '100%';
    img.style.objectFit = 'cover';
    img.style.opacity = '0.78';
    img.style.display = 'block';
    host.appendChild(img);
  }

  document.body.appendChild(host);
  void host.offsetWidth;

  const curve = 'cubic-bezier(0.06, 0.9, 0.14, 1)';
  host.style.transition = [
    `transform ${durationMs}ms ${curve}`,
    `border-radius ${durationMs}ms ${curve}`,
    `opacity ${Math.round(durationMs * 0.85)}ms cubic-bezier(0.22, 1, 0.36, 1) ${Math.round(durationMs * 0.15)}ms`,
  ].join(', ');

  host.style.transform = 'translate3d(0, 0, 0) scale(1, 1)';
  host.style.borderRadius = toRadius;
  host.style.opacity = '0';

  const timer = window.setTimeout(() => {
    host.remove();
  }, durationMs + 40);

  return () => {
    window.clearTimeout(timer);
    host.remove();
  };
}

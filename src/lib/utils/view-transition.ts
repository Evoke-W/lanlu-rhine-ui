export interface NativeViewTransition {
  finished: Promise<void>;
  ready: Promise<void>;
  updateCallbackDone: Promise<void>;
  skipTransition: () => void;
}

type DocumentWithVT = Document & {
  startViewTransition?: (callback: () => Promise<void> | void) => NativeViewTransition;
};

let activeTransition: NativeViewTransition | null = null;
let activeScope: 'gallery' | 'archive-list' | 'random-row' | 'route' | 'theme' | null = null;
let safetyCleanupTimer: number | null = null;
let lastThemeTransitionAt = 0;

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function clearSafetyTimer() {
  if (safetyCleanupTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(safetyCleanupTimer);
    safetyCleanupTimer = null;
  }
}

function setScopedVtNamesDisabled(disabled: boolean) {
  if (typeof document === 'undefined') return;
  const nodes = document.querySelectorAll<HTMLElement>('[data-rhine-vt]');
  nodes.forEach((node) => {
    if (disabled) {
      node.style.viewTransitionName = 'none';
    } else {
      node.style.removeProperty('view-transition-name');
    }
  });
}

let activeRidgeHost: HTMLDivElement | null = null;
let activeRidgeSpec: {
  scope: 'gallery' | 'archive-list' | 'random-row' | 'route-forward' | 'route-backward' | 'route';
  direction: 'forward' | 'backward';
  heights: number[];
  bandScale: number;
} | null = null;
let activeWipeCleanupTimer: number | null = null;

export function disposeRhineRidgeCurtain(): void {
  if (activeWipeCleanupTimer !== null && typeof window !== 'undefined') {
    window.clearTimeout(activeWipeCleanupTimer);
    activeWipeCleanupTimer = null;
  }
  if (activeRidgeHost) {
    activeRidgeHost.remove();
    activeRidgeHost = null;
  }
  activeRidgeSpec = null;
}

/**
 * Generates a deterministic 101-point topographic ridge profile matching YHMX `gates.js` (`ridgeGate`),
 * varying smoothly across variants so every transition carries a crisp mountain-contour silhouette.
 */
function sampleRidgeProfile(seed: number, scale: number): number[] {
  const raw: number[] = [];
  for (let i = 0; i <= 100; i++) {
    const x = i / 100;
    const h =
      0.46 * Math.sin(x * Math.PI * 1.65 + seed * 1.1) +
      0.28 * Math.cos(x * Math.PI * 3.7 - seed * 0.7) +
      0.16 * Math.sin(x * Math.PI * 7.2 + seed * 2.3) +
      0.08 * Math.cos(x * Math.PI * 13.5 + seed * 0.4) +
      0.22 * (x - 0.35);
    raw.push(h);
  }
  const min = Math.min(...raw);
  const max = Math.max(...raw);
  const span = max - min || 1;
  return raw.map((v) => +((0.5 - (v - min) / span) * 14.2 * scale).toFixed(3));
}

function resolveVtPseudoName(
  scope: 'gallery' | 'archive-list' | 'random-row' | 'route-forward' | 'route-backward' | 'route'
): string | null {
  if (scope === 'gallery') return 'rhine-gallery';
  if (scope === 'archive-list') return 'rhine-archive-list';
  if (scope === 'random-row') return 'rhine-random-row';
  if (scope === 'route-forward' || scope === 'route-backward') return 'rhine-route-stage';
  return 'root';
}

/**
 * Mounts the YHMX `ridgeGate` topographic curtain directly inside the DOM BEFORE `startViewTransition`
 * captures the new snapshot, giving it its own `view-transition-name: rhine-ridge-curtain` with
 * `z-index: 9999`. Because `::view-transition` paints ABOVE all DOM/popover layers in Chrome's
 * Top Layer, participating natively in the ViewTransition tree guarantees the ridge curtain ALWAYS
 * paints STRICTLY ON TOP OF every manga cover & UI card with zero seam exposure!
 */
export function prepareRhineRidgeCurtain({
  scope,
  direction = 'forward',
  label,
}: {
  scope: 'gallery' | 'archive-list' | 'random-row' | 'route-forward' | 'route-backward' | 'route';
  direction?: 'forward' | 'backward';
  label?: string;
}): void {
  if (typeof document === 'undefined' || typeof window === 'undefined' || prefersReducedMotion()) {
    return;
  }

  disposeRhineRidgeCurtain();

  const selector =
    scope === 'gallery'
      ? "[data-rhine-vt='gallery']"
      : scope === 'archive-list'
        ? "[data-rhine-vt='archive-list']"
        : scope === 'random-row'
          ? "[data-rhine-vt='random-row']"
          : "[data-rhine-vt='route-stage']";

  const targetEl = document.querySelector<HTMLElement>(selector);
  const rawRect = targetEl?.getBoundingClientRect();
  const headerHeight =
    Number.parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--app-header-height')) || 64;

  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const rect =
    rawRect && rawRect.width >= 80 && rawRect.height >= 80
      ? {
          left: Math.max(0, rawRect.left),
          top: Math.max(headerHeight, rawRect.top),
          width: Math.min(vw, rawRect.right) - Math.max(0, rawRect.left),
          height: Math.min(vh, rawRect.bottom) - Math.max(headerHeight, rawRect.top),
        }
      : {
          left: 0,
          top: headerHeight,
          width: vw,
          height: Math.max(160, vh - headerHeight),
        };

  if (rect.width < 60 || rect.height < 60) return;

  const isDark = document.documentElement.classList.contains('dark');
  const accentColor = isDark ? '#ff7b00' : '#b9e432';
  const trenchColor = '#161b20';
  const tickColor = '#161a1f';
  const isCompactHeight = rect.height < 340;
  const seed =
    scope === 'random-row'
      ? 2.4
      : scope === 'route-forward'
        ? 1.3
        : scope === 'route-backward'
          ? 3.1
          : 0.7;
  const scale = Math.min(1, (rect.width / Math.max(120, rect.height)) * (isCompactHeight ? 0.52 : 1.0));
  const heights = sampleRidgeProfile(seed, scale);
  const bandScale = isCompactHeight ? 1.35 : 1;

  // Draw the entire ridge + contours centered at y = 500 (50% of the snapshot box) so NONE of the
  // upper/lower contour waves are clipped when Chrome captures `::view-transition-new(rhine-ridge-curtain)`.
  const centerY = 500;
  const pathAt = (offset: number) =>
    'M' + heights.map((v, i) => `${i * 10},${(centerY + offset + v * 10).toFixed(1)}`).join('L');
  const trenchAt = (offset: number, bandH: number) =>
    pathAt(offset) +
    'L' +
    heights
      .map((v, i) => `${i * 10},${(centerY + offset + v * 10 + bandH).toFixed(1)}`)
      .reverse()
      .join('L') +
    'Z';

  const upperContours = Array.from({ length: 11 }, (_, i) => {
    const stroke =
      i === 0
        ? '#0ea3ad'
        : i === 2
          ? isDark
            ? '#ff7b00'
            : '#ef5545'
          : i < 7
            ? isDark
              ? '#e5e7eb'
              : '#14191c'
            : isDark
              ? '#9ca3af'
              : '#f8f8f2';
    const w = i % 5 === 0 ? 2.4 : 1;
    const op = (0.36 + i * 0.048).toFixed(2);
    return `<path d="${pathAt((-96 + i * 7.6) * bandScale)}" vector-effect="non-scaling-stroke" fill="none" stroke="${stroke}" stroke-width="${w}" opacity="${op}"/>`;
  }).join('');

  const lowerContours = Array.from({ length: 9 }, (_, i) => {
    const stroke =
      i === 0
        ? isDark
          ? '#ff7b00'
          : '#e84934'
        : i === 1
          ? '#29b5ba'
          : isDark
            ? '#d1d5db'
            : '#15191e';
    const w = i % 4 === 0 ? 2.6 : 1;
    const op = (0.76 - i * 0.06).toFixed(2);
    return `<path d="${pathAt((58 + i * 7.4) * bandScale)}" vector-effect="non-scaling-stroke" fill="none" stroke="${stroke}" stroke-width="${w}" opacity="${op}"/>`;
  }).join('');

  const ticks = heights
    .map(
      (v, i) =>
        `<path d="M${i * 10} ${(centerY + v * 10 + 10 * bandScale).toFixed(1)}v${(i % 10 === 0 ? 26 : 9) * bandScale}" vector-effect="non-scaling-stroke" stroke="${tickColor}" stroke-width="1.2"/>`
    )
    .join('');

  const displayLabel =
    label ||
    (scope === 'random-row'
      ? '00 / DISCOVER'
      : scope === 'archive-list'
        ? 'SORT / INDEX'
        : scope === 'route-forward'
          ? '02 / SOURCE'
          : scope === 'route-backward'
            ? '01 / INDEX'
            : '01 / MATRIX');
  const subLabel =
    scope === 'random-row'
      ? 'SYNTHESIZE'
      : scope === 'route-forward'
        ? 'EXTERNAL FEED'
        : 'RHINE MATRIX';

  const svg =
    `<svg viewBox="0 0 1000 1000" preserveAspectRatio="none">` +
    `<path d="${trenchAt(-38 * bandScale, 92 * bandScale)}" fill="${trenchColor}"/>` +
    `<path d="${trenchAt(-22 * bandScale, 54 * bandScale)}" fill="${accentColor}"/>` +
    upperContours +
    lowerContours +
    `<path d="${pathAt(-8 * bandScale)}" vector-effect="non-scaling-stroke" fill="none" stroke="${tickColor}" stroke-width="2" stroke-dasharray="1.5 6"/>` +
    ticks +
    `</svg>`;

  const host = document.createElement('div');
  host.className = 'rhine-ridge-vt-host';
  host.setAttribute('aria-hidden', 'true');
  host.style.position = 'fixed';
  host.style.left = `${rect.left.toFixed(1)}px`;
  host.style.top = `${rect.top.toFixed(1)}px`;
  host.style.width = `${rect.width.toFixed(1)}px`;
  host.style.height = `${rect.height.toFixed(1)}px`;
  host.style.overflow = 'hidden';
  host.style.pointerEvents = 'none';
  host.style.zIndex = '9999';
  host.style.viewTransitionName = 'rhine-ridge-curtain';

  const gate = document.createElement('div');
  gate.className = 'rhine-ridge-gate';
  gate.style.setProperty('--rhine-ridge-accent', accentColor);
  gate.innerHTML =
    svg +
    `<strong style="--summit:${(50 + heights[23]).toFixed(2)}%">${displayLabel}</strong>` +
    (!isCompactHeight ? `<b style="--summit:${(50 + heights[76]).toFixed(2)}%">${subLabel}</b>` : '');
  host.appendChild(gate);
  document.body.appendChild(host);

  activeRidgeHost = host;
  activeRidgeSpec = { scope, direction, heights, bandScale };
}

/**
 * Animates the mounted `rhine-ridge-curtain` ViewTransition pseudo-element together with the
 * complementary `::view-transition-new(...)` and `::view-transition-old(...)` ridge polygons
 * on the EXACT same compositor clock.
 * Travel spans ±78% (centerline 128% <-> -28%) so ALL contour waves enter from completely
 * off-edge and clear completely past the opposite edge BEFORE t=1 (zero stutter/pop-out).
 */
export function launchRhineDiagonalWipeBand({
  scope,
  direction = 'forward',
  durationMs = 420,
}: {
  scope: 'gallery' | 'archive-list' | 'random-row' | 'route-forward' | 'route-backward' | 'route';
  direction?: 'forward' | 'backward';
  label?: string;
  durationMs?: number;
}): void {
  if (typeof document === 'undefined' || typeof window === 'undefined' || prefersReducedMotion()) {
    return;
  }

  const spec = activeRidgeSpec;
  if (!spec || !activeRidgeHost) return;

  const { heights, bandScale } = spec;
  const isBackward = direction === 'backward';
  // Ridge is drawn at y=50% inside the snapshot box; ±78% moves centerline from 128% -> -28%
  // (clearing every upper/lower contour line completely past 0% / 100% before t=1!)
  const startOffset = isBackward ? -78 : 78;
  const endOffset = isBackward ? 78 : -78;
  const startCenterY = 50 + startOffset;
  const endCenterY = 50 + endOffset;
  const foldEasing = 'cubic-bezier(0.39, 0.065, 0.33, 0.973)';
  const bandCenterOffsetPct = 0.8 * bandScale;

  const buildNewPolygon = (yPct: number) => {
    const ridgePts = heights.map((v, i) => `${i}% ${(yPct + v + bandCenterOffsetPct).toFixed(2)}%`).join(',');
    const revPts = heights
      .map((v, i) => `${i}% ${(yPct + v + bandCenterOffsetPct).toFixed(2)}%`)
      .reverse()
      .join(',');
    return isBackward
      ? `polygon(0% 0%,100% 0%,${revPts},0% 0%)`
      : `polygon(0% 100%,${ridgePts},100% 100%)`;
  };
  const buildOldPolygon = (yPct: number) => {
    const ridgePts = heights.map((v, i) => `${i}% ${(yPct + v + bandCenterOffsetPct).toFixed(2)}%`).join(',');
    const revPts = heights
      .map((v, i) => `${i}% ${(yPct + v + bandCenterOffsetPct).toFixed(2)}%`)
      .reverse()
      .join(',');
    return isBackward
      ? `polygon(0% 100%,${ridgePts},100% 100%)`
      : `polygon(0% 0%,100% 0%,${revPts},0% 0%)`;
  };

  const vtName = resolveVtPseudoName(scope);
  if (typeof document.documentElement.animate === 'function') {
    try {
      document.documentElement.animate(
        {
          transform: [
            `translate3d(0, ${startOffset}%, 0)`,
            `translate3d(0, ${endOffset}%, 0)`,
          ],
        },
        {
          duration: durationMs,
          easing: foldEasing,
          fill: 'forwards',
          pseudoElement: '::view-transition-new(rhine-ridge-curtain)',
        }
      );
      if (vtName) {
        document.documentElement.animate(
          {
            clipPath: [buildNewPolygon(startCenterY), buildNewPolygon(endCenterY)],
          },
          {
            duration: durationMs,
            easing: foldEasing,
            fill: 'forwards',
            pseudoElement: `::view-transition-new(${vtName})`,
          }
        );
        document.documentElement.animate(
          {
            clipPath: [buildOldPolygon(startCenterY), buildOldPolygon(endCenterY)],
          },
          {
            duration: durationMs,
            easing: foldEasing,
            fill: 'forwards',
            pseudoElement: `::view-transition-old(${vtName})`,
          }
        );
      }
    } catch {
      // Fallback safely if WAAPI pseudoElement animation is unavailable
    }
  }

  activeWipeCleanupTimer = window.setTimeout(() => {
    disposeRhineRidgeCurtain();
  }, durationMs + 80);
}

/**
 * Hardware GPU View Transition wrapper modeled on `endfield-ui-skill-main` + YHMX `machineGate`.
 * IMPORTANT: `update` MUST run synchronously (e.g. `flushSync`) — never `await requestAnimationFrame`
 * inside `startViewTransition`, as Blink suppresses rendering frames until `update` returns.
 */
export function runRhineShutterTransition(
  scope: 'gallery' | 'archive-list' | 'random-row' | 'route',
  update: () => void,
  options?: { label?: string; direction?: 'forward' | 'backward' }
): Promise<void> {
  if (typeof document === 'undefined') {
    update();
    return Promise.resolve();
  }

  // Never let a background gallery/row shutter hijack an active or just-finished circular theme transition.
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  if ((activeTransition && activeScope === 'theme') || now - lastThemeTransitionAt < 950) {
    update();
    return Promise.resolve();
  }

  const doc = document as DocumentWithVT;
  if (typeof doc.startViewTransition !== 'function' || prefersReducedMotion()) {
    update();
    return Promise.resolve();
  }

  clearSafetyTimer();

  if (activeTransition) {
    try {
      activeTransition.skipTransition();
    } catch {
      // Ignore already-settled transitions
    }
    activeTransition = null;
    activeScope = null;
  }

  const root = document.documentElement;
  root.dataset.rhineVtScope = scope;
  // Permanently mark the gallery container as settled once a ridge wipe runs so CSS entrance animations
  // (.rhine-section-enter / .feed-card-enter) NEVER restart from translateY(18px) when vt.finished clears data-rhine-vt-scope.
  if (scope === 'gallery' || scope === 'archive-list') {
    const galleryEl = document.querySelector<HTMLElement>("[data-rhine-vt='gallery']");
    if (galleryEl) {
      galleryEl.dataset.rhineVtSettled = 'true';
    }
  }

  let vt: NativeViewTransition;
  try {
    vt = doc.startViewTransition(async () => {
      update();
      // Mount the ridge curtain inside the new DOM so Chrome captures it as `::view-transition-new(rhine-ridge-curtain)`
      // stacked at z-index: 9999 strictly ABOVE all gallery/card snapshots!
      prepareRhineRidgeCurtain({
        scope,
        direction: options?.direction ?? 'forward',
        label: options?.label,
      });
      // Blink suppresses requestAnimationFrame inside startViewTransition callbacks,
      // so yield one macrotask via setTimeout (NOT rAF) to let virtualized layouts settle
      // before Chrome captures the incoming snapshot and launches the ridge curtain.
      await new Promise<void>((resolve) => window.setTimeout(resolve, 28));
    });
  } catch {
    disposeRhineRidgeCurtain();
    delete root.dataset.rhineVtScope;
    update();
    return Promise.resolve();
  }

  activeTransition = vt;
  activeScope = scope;

  if (typeof window !== 'undefined') {
    safetyCleanupTimer = window.setTimeout(() => {
      if (activeTransition === vt) {
        disposeRhineRidgeCurtain();
        activeTransition = null;
        activeScope = null;
        delete root.dataset.rhineVtScope;
      }
      safetyCleanupTimer = null;
    }, 900);
  }

  vt.ready
    .then(() => {
      if (activeTransition !== vt) return;
      launchRhineDiagonalWipeBand({
        scope,
        direction: options?.direction ?? 'forward',
        label: options?.label,
        durationMs: scope === 'random-row' ? 360 : 420,
      });
    })
    .catch(() => {});
  vt.updateCallbackDone.catch(() => {});
  return vt.finished
    .catch(() => {})
    .finally(() => {
      if (activeTransition === vt) {
        disposeRhineRidgeCurtain();
        clearSafetyTimer();
        activeTransition = null;
        activeScope = null;
        delete root.dataset.rhineVtScope;
      }
    });
}

/**
 * Circular expanding theme wipe anchored on the Theme Toggle button.
 * Shares the same transition lock as `runRhineShutterTransition` so tweet/channel mode
 * shutters can NEVER overwrite `data-rhine-vt-scope="theme"` or hijack a theme toggle.
 */
export function runRhineThemeTransition(
  origin: { x: number; y: number; radius: number },
  update: () => void
): Promise<void> {
  if (typeof document === 'undefined' || typeof window === 'undefined') {
    update();
    return Promise.resolve();
  }

  const doc = document as DocumentWithVT;
  if (typeof doc.startViewTransition !== 'function' || prefersReducedMotion()) {
    update();
    return Promise.resolve();
  }

  clearSafetyTimer();

  if (activeTransition) {
    try {
      activeTransition.skipTransition();
    } catch {
      // Ignore already-settled transitions
    }
    activeTransition = null;
    activeScope = null;
  }

  const root = document.documentElement;
  const cx = `${origin.x.toFixed(1)}px`;
  const cy = `${origin.y.toFixed(1)}px`;
  const maxR = `${Math.ceil(origin.radius)}px`;

  lastThemeTransitionAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  root.style.setProperty('--rhine-theme-x', cx);
  root.style.setProperty('--rhine-theme-y', cy);
  root.style.setProperty('--rhine-theme-r', maxR);
  root.dataset.rhineVtScope = 'theme';
  // Explicitly clear inline view-transition-name on gallery/row containers and flush style
  // before Blink captures the old snapshot so a lingering gallery shutter can NEVER capture or play.
  setScopedVtNamesDisabled(true);
  void root.offsetWidth;

  let vt: NativeViewTransition;
  try {
    vt = doc.startViewTransition(() => {
      update();
    });
  } catch {
    setScopedVtNamesDisabled(false);
    delete root.dataset.rhineVtScope;
    update();
    return Promise.resolve();
  }

  activeTransition = vt;
  activeScope = 'theme';

  // Generous fallback timeout only for stuck browser frames; normal cleanup runs in vt.finished.
  safetyCleanupTimer = window.setTimeout(() => {
    if (activeTransition === vt) {
      activeTransition = null;
      activeScope = null;
      setScopedVtNamesDisabled(false);
      delete root.dataset.rhineVtScope;
    }
    safetyCleanupTimer = null;
  }, 2800);

  // Drive the circular wipe via WAAPI strictly after snapshot capture (`vt.ready`)
  // so heavy tweet/channel image decoding never cuts off or distorts the circular expansion.
  vt.ready
    .then(() => {
      if (activeTransition !== vt || activeScope !== 'theme') return;
      try {
        root.animate(
          {
            clipPath: [`circle(0px at ${cx} ${cy})`, `circle(${maxR} at ${cx} ${cy})`],
          },
          {
            duration: 480,
            easing: 'cubic-bezier(0.23, 1, 0.32, 1)',
            fill: 'forwards',
            pseudoElement: '::view-transition-new(root)',
          }
        );
      } catch {
        // Fallback: instant theme switch already committed
      }
    })
    .catch(() => {});

  vt.updateCallbackDone.catch(() => {});
  return vt.finished
    .catch(() => {})
    .finally(() => {
      if (activeTransition === vt) {
        clearSafetyTimer();
        activeTransition = null;
        activeScope = null;
        setScopedVtNamesDisabled(false);
        delete root.dataset.rhineVtScope;
      }
    });
}

'use client';

import React, { useEffect, useRef, useState } from 'react';
import { prefersReducedMotion } from '@/lib/utils/view-transition';
import { RHINE_RING_ASPECT, RHINE_RING_FIBER } from './rhine-ring-fiber';
import { cn } from '@/lib/utils/utils';

const TAU = Math.PI * 2;
const INF_W = 2 * 2.42 + 0.6;
const GAP_LEN = 0.44;
const GAP_SPEED = 0.42; // Slightly livelier than 29s lap so motion reads immediately on badges & loaders

/**
 * Exact arc-length-parameterized Möbius ∞ centreline from RhinE 2.4.4 `emblem.js`:
 * Two unit circles centered at ±1.42 joined by tangent diagonals (`u = π` front `\`, `u = 0` back `/`).
 */
const INF_PATH: ReadonlyArray<readonly [number, number]> = (() => {
  const R = 1;
  const Cx = 1.42;
  const th = Math.asin(R / Cx);
  const t = Math.sqrt(Cx * Cx - R * R);
  const ct = Math.cos(th);
  const st = Math.sin(th);
  const sw = Math.PI + 2 * th;
  type Seg =
    | readonly ['L', number, number, number, number]
    | readonly ['A', number, number, number, number];
  const pieces: Seg[] = [
    ['L', 0, 0, t * ct, t * st],
    ['A', Cx, 0, Math.PI / 2 + th, -sw],
    ['L', t * ct, -t * st, 0, 0],
    ['L', 0, 0, -t * ct, t * st],
    ['A', -Cx, 0, Math.PI / 2 - th, sw],
    ['L', -t * ct, -t * st, 0, 0],
  ];
  const lengths = pieces.map((p) => (p[0] === 'L' ? t : R * Math.abs(p[4])));
  const totalLen = lengths.reduce((a, b) => a + b, 0);
  const N = 720;
  const out: Array<[number, number]> = [];
  for (let i = 0; i < N; i++) {
    let s = (i / N) * totalLen;
    let k = 0;
    while (s > lengths[k] && k < 5) {
      s -= lengths[k++];
    }
    const p = pieces[k];
    const f = s / lengths[k];
    if (p[0] === 'L') {
      out.push([p[1] + (p[3] - p[1]) * f, -(p[2] + (p[4] - p[2]) * f)]);
    } else {
      out.push([p[1] + R * Math.cos(p[3] + p[4] * f), -(p[2] + R * Math.sin(p[3] + p[4] * f))]);
    }
  }
  return out;
})();

function sampleInf2D(u: number, cx: number, cy: number, w: number): [number, number] {
  const k = w / INF_W;
  const n = INF_PATH.length;
  const x = ((((u / TAU) % 1) + 1) % 1) * n;
  const i = Math.floor(x) % n;
  const j = (i + 1) % n;
  const f = x - Math.floor(x);
  return [
    cx + k * (INF_PATH[i][0] * (1 - f) + INF_PATH[j][0] * f),
    cy + k * (INF_PATH[i][1] * (1 - f) + INF_PATH[j][1] * f),
  ];
}

// Single shared rAF loop so multiple sidebar thumbnails + ID badge share 1 animation tick
type TickListener = (nowSec: number, dt: number) => void;
const tickListeners = new Set<TickListener>();
let sharedRafId = 0;
let sharedPrevMs = 0;

function runSharedLoop(nowMs: number) {
  if (tickListeners.size === 0) {
    sharedRafId = 0;
    sharedPrevMs = 0;
    return;
  }
  const dt = sharedPrevMs ? Math.min(0.05, Math.max(0.004, (nowMs - sharedPrevMs) / 1000)) : 1 / 60;
  sharedPrevMs = nowMs;
  const nowSec = nowMs / 1000;
  tickListeners.forEach((fn) => fn(nowSec, dt));
  sharedRafId = window.requestAnimationFrame(runSharedLoop);
}

function subscribeSharedLoop(listener: TickListener): () => void {
  tickListeners.add(listener);
  if (!sharedRafId && typeof window !== 'undefined') {
    sharedPrevMs = 0;
    sharedRafId = window.requestAnimationFrame(runSharedLoop);
  }
  return () => {
    tickListeners.delete(listener);
    if (tickListeners.size === 0 && sharedRafId) {
      window.cancelAnimationFrame(sharedRafId);
      sharedRafId = 0;
      sharedPrevMs = 0;
    }
  };
}

function isDocumentDark(): boolean {
  if (typeof document === 'undefined') return true;
  return document.documentElement.classList.contains('dark');
}

interface PulseSpec {
  phaseOffset: number;
  speed: number;
  len: number;
  alpha: number;
}

const DEFAULT_PULSES: readonly PulseSpec[] = [
  { phaseOffset: 0.08, speed: 0.145, len: 0.13, alpha: 0.96 },
  { phaseOffset: 0.44, speed: 0.112, len: 0.10, alpha: 0.84 },
  { phaseOffset: 0.76, speed: 0.168, len: 0.085, alpha: 0.92 },
];

export interface RhineMobius2DLogoProps {
  width?: number;
  /** 'obsidian' = dark badge/card surface, 'paper' = light paper surface, 'auto' = follow theme */
  surface?: 'obsidian' | 'paper' | 'auto';
  /** Optional pulse/marker accent override (defaults to Rhine orange #ff6a00 on dark/paper or theme accent) */
  accent?: 'orange' | 'theme';
  active?: boolean;
  className?: string;
}

/**
 * Continuously animated 2D Rhine Lab Möbius ∞ ring directly ported from RhinE 2.4.4 `ring.js` (`ring2D` + `ringPulses`):
 * - Thick dark/ink band with recessed centerline channel & clean over/under center crossing
 * - Continuously travelling open gap capped by glowing square end markers
 * - Luminous energy pulses with bright cores racing along the channel
 */
export function RhineMobius2DLogo({
  width = 124,
  surface = 'obsidian',
  accent = 'orange',
  active = true,
  className,
}: RhineMobius2DLogoProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const height = Math.round(width * 0.56);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));

    const drawFrame = (tSec: number) => {
      const darkTheme = isDocumentDark();
      const useObsidian = surface === 'obsidian' || (surface === 'auto' && darkTheme);

      // Colors calibrated for strong visual pop on both dark badge/thumb cards & light paper cards
      const bandColor = useObsidian ? '#2a2f37' : '#1e1f22';
      const bandRimColor = useObsidian ? 'rgba(246,245,242,0.22)' : 'rgba(20,22,26,0.12)';
      const bgCutColor = useObsidian ? '#121519' : '#f4f3ef';
      const channelColor = useObsidian ? 'rgba(246,245,242,0.34)' : '#eceae4';
      const accentHex =
        accent === 'orange'
          ? '#ff6e14'
          : darkTheme
            ? '#ff7b00'
            : '#a8d820';
      const glowRgba = (a: number) =>
        accent === 'orange'
          ? `rgba(255, 118, 24, ${a.toFixed(3)})`
          : darkTheme
            ? `rgba(255, 123, 0, ${a.toFixed(3)})`
            : `rgba(185, 228, 50, ${a.toFixed(3)})`;
      const coreRgba = (a: number) => `rgba(255, 246, 232, ${a.toFixed(3)})`;

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);

      const cx = width / 2;
      const cy = height / 2;
      const drawW = width * 0.86;
      // Calibrated to RhinE 2.4.4 Fig 2 proportions: slim hairline channel, crisp small end-cap squares,
      // delicate glowing pulse trails, and pinpoint head dots.
      const sw = Math.max(3.6, (drawW * 0.58) / INF_W);
      const chanW = Math.max(0.65, sw * 0.072);
      const markSize = Math.max(2.1, sw * 0.25);
      const cutRadius = sw * 0.66;
      const gapU = (((tSec * GAP_SPEED) % TAU) + TAU) % TAU;
      const inGap = (u: number) => (((u - gapU) % TAU) + TAU) % TAU < GAP_LEN;
      const isFront = (u: number) => Math.abs((((u % TAU) + TAU) % TAU) - Math.PI) < 0.47;

      const strokeArc = (u0: number, u1: number, color: string, lineWidth: number) => {
        let parts: Array<[number, number]> = [[u0, u1]];
        for (const g of [gapU - TAU, gapU, gapU + TAU]) {
          const g1 = g + GAP_LEN;
          parts = parts.flatMap(([a, b]) => {
            if (g1 <= a || g >= b) return [[a, b] as [number, number]];
            const next: Array<[number, number]> = [];
            if (g - a > 1e-4) next.push([a, g]);
            if (b - g1 > 1e-4) next.push([g1, b]);
            return next;
          });
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = lineWidth;
        ctx.lineCap = 'butt';
        ctx.lineJoin = 'round';
        for (const [a, b] of parts) {
          const steps = Math.max(4, Math.ceil(((b - a) / TAU) * 140));
          ctx.beginPath();
          for (let k = 0; k <= steps; k++) {
            const [px, py] = sampleInf2D(a + ((b - a) * k) / steps, cx, cy, drawW);
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.stroke();
        }
      };

      const drawMark = (u: number) => {
        const [mx, my] = sampleInf2D(u, cx, cy, drawW);
        ctx.fillStyle = accentHex;
        ctx.fillRect(mx - markSize / 2, my - markSize / 2, markSize, markSize);
      };

      // Subtle outer rim so dark track reads cleanly on dark obsidian badge/thumbnails
      if (useObsidian) {
        strokeArc(0, TAU + 0.04, bandRimColor, sw + 1.8);
      }
      // Full loop band + recessed center channel
      strokeArc(0, TAU + 0.04, bandColor, sw);
      strokeArc(0, TAU + 0.04, channelColor, chanW);

      const ends = [gapU, gapU + GAP_LEN];
      for (const u of ends) {
        if (!isFront(u)) drawMark(u);
      }

      // Clean over-under crossing at center: punch gap on back branch, redraw front `\` branch
      strokeArc(Math.PI - 0.36, Math.PI + 0.36, bgCutColor, sw + Math.max(4, sw * 0.42));
      if (useObsidian) {
        strokeArc(Math.PI - 0.44, Math.PI + 0.44, bandRimColor, sw + 1.8);
      }
      strokeArc(Math.PI - 0.44, Math.PI + 0.44, bandColor, sw);
      strokeArc(Math.PI - 0.44, Math.PI + 0.44, channelColor, chanW);
      for (const u of ends) {
        if (isFront(u)) drawMark(u);
      }

      // Luminous pulses racing along the center channel
      const samplePulse = (pNorm: number): [number, number, boolean] => {
        const u = pNorm * TAU;
        const uu = ((u % TAU) + TAU) % TAU;
        const [px, py] = sampleInf2D(uu, cx, cy, drawW);
        const under = (uu < 0.47 || uu > TAU - 0.47) && Math.hypot(px - cx, py - cy) < cutRadius;
        return [px, py, !(under || inGap(uu))];
      };

      const glowW = Math.max(1.75, sw * 0.23);
      const coreW = Math.max(0.72, sw * 0.088);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      for (const spec of DEFAULT_PULSES) {
        const head = (spec.phaseOffset + tSec * spec.speed) % 1;
        const segments = 10;
        const samplesPerSeg = 4;
        for (let seg = 0; seg < segments; seg++) {
          const frac = (seg + 0.5) / segments;
          const a = spec.alpha * Math.pow(1 - frac, 1.45);
          if (a < 0.04) continue;
          const p0 = head - (seg / segments) * spec.len;
          const p1 = head - ((seg + 1) / segments) * spec.len;
          const pts: Array<[number, number]> = [];
          const flush = () => {
            if (pts.length >= 2) {
              ctx.beginPath();
              for (let i = 0; i < pts.length; i++) {
                if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]);
                else ctx.lineTo(pts[i][0], pts[i][1]);
              }
              ctx.strokeStyle = glowRgba(a * 0.85);
              ctx.lineWidth = glowW;
              ctx.stroke();
              ctx.strokeStyle = coreRgba(Math.min(1, a * 1.25));
              ctx.lineWidth = coreW;
              ctx.stroke();
            }
            pts.length = 0;
          };
          for (let s = 0; s <= samplesPerSeg; s++) {
            const p = ((p0 + ((p1 - p0) * s) / samplesPerSeg) % 1 + 1) % 1;
            const [px, py, vis] = samplePulse(p);
            if (!vis) {
              flush();
              continue;
            }
            pts.push([px, py]);
          }
          flush();
        }
        // Pinpoint glowing pulse head dot matching Fig 2 scale
        const [hx, hy, hvis] = samplePulse(head);
        if (hvis) {
          const r = Math.max(1.15, sw * 0.145);
          ctx.fillStyle = glowRgba(Math.min(1, spec.alpha));
          ctx.beginPath();
          ctx.arc(hx, hy, r, 0, TAU);
          ctx.fill();
          ctx.fillStyle = coreRgba(1);
          ctx.beginPath();
          ctx.arc(hx, hy, r * 0.5, 0, TAU);
          ctx.fill();
        }
      }
    };

    if (!active || prefersReducedMotion()) {
      drawFrame(1.4);
      return;
    }

    drawFrame(performance.now() / 1000);
    return subscribeSharedLoop((nowSec) => {
      // Skip 2D draws when page is hidden or element is inside a hidden keep-alive Settings panel
      if (document.hidden || canvas.offsetParent === null) return;
      drawFrame(nowSec);
    });
  }, [accent, active, height, surface, width]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={cn('block shrink-0 pointer-events-none', className)}
      style={{ width: `${width}px`, height: `${height}px` }}
    />
  );
}

export interface RhineMobius3DLoaderProps {
  width?: number;
  variant?: 'night' | 'day' | 'auto';
  active?: boolean;
  className?: string;
}

/**
 * 3D Blender-rendered Rhine Lab Möbius ring with flowing internal light pulses along the exported
 * recessed fiber inlay (directly ported from RhinE 2.4.4 `ring-day.png`/`ring-night.png` + `ring.json`).
 */
export function RhineMobius3DLoader({
  width = 58,
  variant = 'night',
  active = true,
  className,
}: RhineMobius3DLoaderProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [darkTheme, setDarkTheme] = useState<boolean>(() =>
    typeof document !== 'undefined' ? isDocumentDark() : true
  );
  const height = Math.round(width / RHINE_RING_ASPECT);

  useEffect(() => {
    if (variant !== 'auto' || typeof document === 'undefined') return;
    const sync = () => setDarkTheme(isDocumentDark());
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, [variant]);

  const resolvedVariant = variant === 'auto' ? (darkTheme ? 'night' : 'day') : variant;
  const imgSrc = resolvedVariant === 'day' ? '/rhine-ring/ring-day.png' : '/rhine-ring/ring-night.png';

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dprCap = Number(document.documentElement.dataset.rhineDprCap || '2') || 2;
    const dpr = Math.min(dprCap, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(width * dpr));
    canvas.height = Math.max(1, Math.round(height * dpr));

    if (!active) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }

    const N = RHINE_RING_FIBER.length;

    const drawPulses = (tSec: number) => {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, width, height);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Proportionally matched to the razor-thin recessed filament inside the 3D Möbius ring
      const glowW = Math.max(1.25, width * 0.021);
      const coreW = Math.max(0.62, width * 0.0095);
      const isDayStill = resolvedVariant === 'day';
      const glowRgb = isDayStill ? '255, 122, 16' : '255, 168, 56';

      for (const spec of DEFAULT_PULSES) {
        const headIdx = Math.floor(((spec.phaseOffset + tSec * spec.speed * 1.15) % 1) * N);
        const tailLen = Math.max(6, Math.floor(spec.len * 1.35 * N));
        const chunks = 8;

        for (let c = 0; c < chunks; c++) {
          const j0 = Math.floor((c * tailLen) / chunks);
          const j1 = Math.floor(((c + 1) * tailLen) / chunks) + 1;
          const a = spec.alpha * Math.pow(1 - (j0 + j1) / (2 * tailLen), 1.45);
          if (a < 0.05) continue;

          const pts: Array<[number, number]> = [];
          const flush = () => {
            if (pts.length >= 2) {
              ctx.beginPath();
              for (let i = 0; i < pts.length; i++) {
                if (i === 0) ctx.moveTo(pts[i][0], pts[i][1]);
                else ctx.lineTo(pts[i][0], pts[i][1]);
              }
              ctx.strokeStyle = `rgba(${glowRgb}, ${(a * 0.82).toFixed(3)})`;
              ctx.lineWidth = glowW;
              ctx.stroke();
              ctx.strokeStyle = `rgba(255, 248, 236, ${Math.min(1, a * 1.28).toFixed(3)})`;
              ctx.lineWidth = coreW;
              ctx.stroke();
            }
            pts.length = 0;
          };

          for (let j = j0; j < j1 && j < tailLen; j++) {
            const pt = RHINE_RING_FIBER[(headIdx - j + N) % N];
            if (!pt[2]) {
              flush();
              continue;
            }
            pts.push([pt[0] * width, pt[1] * height]);
          }
          flush();
        }

        const headPt = RHINE_RING_FIBER[headIdx];
        if (headPt[2]) {
          const hx = headPt[0] * width;
          const hy = headPt[1] * height;
          // Pinpoint glowing bead matching the thin fiber inlay thickness
          const r = Math.max(1.05, width * 0.0165);
          ctx.fillStyle = `rgba(${glowRgb}, ${Math.min(1, spec.alpha * 0.94).toFixed(3)})`;
          ctx.beginPath();
          ctx.arc(hx, hy, r, 0, TAU);
          ctx.fill();
          ctx.fillStyle = 'rgba(255, 252, 244, 0.98)';
          ctx.beginPath();
          ctx.arc(hx, hy, r * 0.48, 0, TAU);
          ctx.fill();
        }
      }
    };

    if (prefersReducedMotion()) {
      drawPulses(1.2);
      return;
    }

    drawPulses(performance.now() / 1000);
    return subscribeSharedLoop((nowSec) => {
      if (document.hidden || canvas.offsetParent === null) return;
      drawPulses(nowSec);
    });
  }, [active, height, resolvedVariant, width]);

  return (
    <span
      aria-hidden="true"
      className={cn('relative inline-block shrink-0 select-none pointer-events-none', className)}
      style={{ width: `${width}px`, height: `${height}px` }}
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={imgSrc}
        alt=""
        draggable={false}
        className={cn(
          'block h-full w-full object-contain',
          resolvedVariant === 'day'
            ? 'brightness-[1.09] contrast-[1.06] saturate-[1.08] drop-shadow-[0_2px_5px_rgba(0,0,0,0.12)]'
            : 'brightness-[1.06] drop-shadow-[0_2px_7px_rgba(0,0,0,0.55)]'
        )}
      />
      <canvas
        ref={canvasRef}
        className="absolute inset-0 h-full w-full pointer-events-none"
      />
    </span>
  );
}

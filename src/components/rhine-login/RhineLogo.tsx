'use client';

import React, { useEffect, useState } from 'react';

// Continuous Bezier contour from Rhine Lab Archive reference (`bootMarkContour` / `bootLogoTrack`)
const BOOT_MARK_CONTOUR =
  'M295 73C295 41 273 15 240 15C221 15 207 23 192 38C186 43 181 47 176 52C127 96 103 128 70 128C38 128 15 101 15 70C15 39 37 15 70 15C103 15 127 48 156 75C182 99 208 128 240 128C273 128 295 105 295 73Z';

type KeyPoint = readonly [number, number];

function evalMonotoneTrack(keys: readonly KeyPoint[], frame: number): number {
  if (frame <= keys[0][0]) return keys[0][1];
  const last = keys.length - 1;
  if (frame >= keys[last][0]) return keys[last][1];
  const slope = (i: number) => (keys[i + 1][1] - keys[i][1]) / (keys[i + 1][0] - keys[i][0]);
  const tangent = (i: number) => {
    if (i === 0) return slope(0);
    if (i === last) return slope(last - 1);
    const a = slope(i - 1);
    const b = slope(i);
    if (a * b <= 0) return 0;
    const h0 = keys[i][0] - keys[i - 1][0];
    const h1 = keys[i + 1][0] - keys[i][0];
    const w0 = 2 * h1 + h0;
    const w1 = h1 + 2 * h0;
    return (w0 + w1) / (w0 / a + w1 / b);
  };
  let i = 0;
  while (frame > keys[i + 1][0]) i += 1;
  const h = keys[i + 1][0] - keys[i][0];
  const p = (frame - keys[i][0]) / h;
  return (
    (2 * p ** 3 - 3 * p ** 2 + 1) * keys[i][1] +
    (p ** 3 - 2 * p ** 2 + p) * h * tangent(i) +
    (-2 * p ** 3 + 3 * p ** 2) * keys[i + 1][1] +
    (p ** 3 - p ** 2) * h * tangent(i + 1)
  );
}

const DRAW_START_KEYS: readonly KeyPoint[] = [
  [229, -0.02],
  [230, -0.0195],
  [231, -0.016],
  [232, -0.0095],
  [233, 0.0025],
  [234, 0.0215],
  [235, 0.048],
  [236, 0.0735],
  [237, 0.094],
  [238, 0.109],
  [239, 0.122],
  [240, 0.133],
  [241, 0.1425],
  [243, 0.1575],
  [245, 0.1695],
  [248, 0.183],
  [251, 0.1935],
  [255, 0.203],
  [260, 0.2105],
  [264, 0.211],
];

const DRAW_END_KEYS: readonly KeyPoint[] = [
  [229, -0.0198],
  [230, -0.011],
  [231, 0.009],
  [232, 0.047],
  [233, 0.1135],
  [234, 0.2205],
  [235, 0.365],
  [236, 0.504],
  [237, 0.6155],
  [238, 0.7045],
  [239, 0.7755],
  [240, 0.835],
  [241, 0.884],
  [243, 0.964],
  [245, 1.023],
  [248, 1.087],
  [251, 1.13],
  [255, 1.1645],
  [260, 1.183],
  [264, 1.1835],
];

const STROKE_WIDTH_KEYS: readonly KeyPoint[] = [
  [229, 0.25],
  [230, 2.8],
  [231, 8],
  [232, 16],
  [233, 23.5],
  [234, 26],
];

const SYMBOL_SCALE_KEYS: readonly KeyPoint[] = [
  [246, 0],
  [247, 0.4],
  [248, 0.63],
  [249, 0.75],
  [250, 0.83],
  [251, 0.89],
  [252, 0.94],
  [254, 0.985],
  [256, 1],
];

const PLUS_X_KEYS: readonly KeyPoint[] = [
  [246, 155],
  [247, 123.3],
  [248, 104],
  [249, 93.53],
  [250, 86.52],
  [251, 81.78],
  [252, 78.48],
  [254, 74.26],
  [256, 72.96],
  [260, 72.6],
];

const MINUS_X_KEYS: readonly KeyPoint[] = [
  [246, 155],
  [247, 186.82],
  [248, 206.14],
  [249, 216.66],
  [250, 223.47],
  [251, 228.21],
  [252, 231.77],
  [254, 236.06],
  [256, 237.57],
  [260, 237.1],
];

const MINUS_WIDTH_KEYS: readonly KeyPoint[] = [
  [246, 15],
  [256, 15],
  [257, 23],
  [258, 31],
  [259, 35.5],
  [260, 38],
  [262, 42],
  [264, 44],
  [268, 46],
];

const PLUS_ANGLE_KEYS: readonly KeyPoint[] = [
  [255, 0],
  [256, -3],
  [257, -22],
  [258, -45],
  [259, -62],
  [260, -70],
  [262, -80],
  [265, -87],
  [270, -90],
];

const FRAME_START = 229;
const FRAME_END = 270;
const CAPTION_TEXT = 'RHINE·LAB';

function sampleLogoState(progress: number) {
  const clamped = Math.max(0, Math.min(1, progress));
  const frame = FRAME_START + clamped * (FRAME_END - FRAME_START);
  const start = evalMonotoneTrack(DRAW_START_KEYS, frame);
  const end = evalMonotoneTrack(DRAW_END_KEYS, frame);
  const length = Math.max(0, Math.min(0.9725, end - start));
  const strokeWidth = evalMonotoneTrack(STROKE_WIDTH_KEYS, frame);
  const symbolScale = evalMonotoneTrack(SYMBOL_SCALE_KEYS, frame);
  const plusX = evalMonotoneTrack(PLUS_X_KEYS, frame);
  const minusX = evalMonotoneTrack(MINUS_X_KEYS, frame);
  const minusWidth = evalMonotoneTrack(MINUS_WIDTH_KEYS, frame);
  const plusAngle = evalMonotoneTrack(PLUS_ANGLE_KEYS, frame);
  const captionLen =
    frame < 232
      ? 0
      : Math.min(CAPTION_TEXT.length, 1 + Math.floor(((frame - 232) * (CAPTION_TEXT.length - 1)) / (255 - 232)));
  return {
    start,
    length,
    strokeWidth,
    symbolScale,
    plusX,
    minusX,
    minusWidth,
    plusAngle,
    captionVisible: CAPTION_TEXT.slice(0, captionLen),
  };
}

interface RhineLogoProps {
  width?: number;
  color?: string;
  /** Manual progress override (0..1); if omitted and `animate` is active, plays the Rhine Lab Archive boot draw. */
  draw?: number;
  /** Play the Rhine Lab Archive contour + symbol emergence animation on mount (defaults to true for hero widths >= 48). */
  animate?: boolean;
  /** Hold animation paused at frame 0 until released (e.g., during stationary pre-fade-in). */
  paused?: boolean;
  /** Optional bell-shaped speed curve (slow -> gentle crest -> slow) for unhurried cold-load intro. */
  easing?: 'linear' | 'bell';
  /** Accelerated playback duration in ms (default 1150ms matching Rhine Archive draw rhythm). */
  durationMs?: number;
  /** Optional start delay in ms. */
  delayMs?: number;
  caption?: boolean;
  className?: string;
}

function applyLogoEasing(p: number, easing: 'linear' | 'bell'): number {
  if (easing !== 'bell') return p;
  const cosineBell = 0.5 - 0.5 * Math.cos(Math.PI * p);
  const smootherStep = p * p * p * (p * (p * 6 - 15) + 10);
  return 0.72 * cosineBell + 0.28 * smootherStep;
}

export function RhineLogo({
  width = 240,
  color = 'currentColor',
  draw,
  animate,
  paused = false,
  easing = 'linear',
  durationMs = 1150,
  delayMs = 0,
  caption = false,
  className,
}: RhineLogoProps) {
  const shouldAnimate = draw === undefined && (animate ?? width >= 48);
  const [animProgress, setAnimProgress] = useState<number>(() => (shouldAnimate ? 0 : 1));

  useEffect(() => {
    if (!shouldAnimate || paused) return;
    if (typeof window === 'undefined') return;
    const reduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced || durationMs <= 0) {
      const raf = window.requestAnimationFrame(() => setAnimProgress(1));
      return () => window.cancelAnimationFrame(raf);
    }

    let rafId = 0;
    const startAt = performance.now() + delayMs;
    const tick = (now: number) => {
      const elapsed = now - startAt;
      if (elapsed <= 0) {
        setAnimProgress(0);
        rafId = window.requestAnimationFrame(tick);
        return;
      }
      const raw = Math.min(1, elapsed / durationMs);
      setAnimProgress(applyLogoEasing(raw, easing));
      if (raw < 1) {
        rafId = window.requestAnimationFrame(tick);
      }
    };
    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [delayMs, durationMs, easing, paused, shouldAnimate]);

  const effectiveProgress = draw !== undefined ? draw : shouldAnimate ? animProgress : 1;
  const s = sampleLogoState(effectiveProgress);
  const height = (width * 145) / 310;

  return (
    <div
      className={className}
      style={{
        display: 'inline-block',
        lineHeight: 0,
        width: `${width}px`,
      }}
    >
      <svg
        viewBox="0 0 310 145"
        width={width}
        height={height}
        aria-hidden="true"
        style={{ display: 'block', overflow: 'visible' }}
      >
        <path
          d={BOOT_MARK_CONTOUR}
          pathLength={1}
          fill="none"
          stroke={color}
          strokeWidth={s.strokeWidth}
          strokeLinecap="butt"
          strokeLinejoin="miter"
          strokeDasharray={`${s.length} ${Math.max(0, 1 - s.length)}`}
          strokeDashoffset={-s.start}
        />
        <path
          d="M44 70h50M69 45v50"
          fill="none"
          stroke={color}
          strokeWidth={15}
          opacity={s.symbolScale > 0.001 ? 1 : 0}
          transform={`translate(${s.plusX} 70) rotate(${s.plusAngle}) scale(${s.symbolScale}) translate(-69 -70)`}
        />
        <path
          d={`M${-s.minusWidth / 2} 0h${s.minusWidth}`}
          fill="none"
          stroke={color}
          strokeWidth={15}
          opacity={s.symbolScale > 0.001 ? 1 : 0}
          transform={`translate(${s.minusX} 70) scale(${s.symbolScale})`}
        />
      </svg>
      {caption ? (
        <div
          style={{
            color,
            fontSize: `${Math.max(7, width * 0.072)}px`,
            letterSpacing: `${width * 0.062}px`,
            lineHeight: 1,
            marginTop: '0.58em',
            textAlign: 'center',
            fontWeight: 700,
            fontFamily: 'var(--rl-display, var(--font-display))',
            paddingLeft: '0.45em',
            whiteSpace: 'nowrap',
            minHeight: '1em',
          }}
        >
          <span className="relative inline-block">
            <span className="invisible select-none" aria-hidden="true">
              {CAPTION_TEXT}
            </span>
            <span className="absolute inset-0 text-left">
              {s.captionVisible}
            </span>
          </span>
        </div>
      ) : null}
    </div>
  );
}

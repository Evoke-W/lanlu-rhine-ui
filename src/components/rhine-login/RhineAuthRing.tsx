'use client';

import React from 'react';
import { DecodeText } from './DecodeText';

interface RhineAuthRingProps {
  visible: boolean;
  label: string;
  progress: number;
  variant?: 'ambient' | 'verifying' | 'granted';
  expanding?: boolean;
  contracting?: boolean;
  /** Softens the two inner rings that overlap the centered Rhine Lab logo after contraction */
  softInnerRings?: boolean;
}

function describeArc(r: number, startDeg: number, sweepDeg: number): string {
  const pt = (deg: number) => {
    const rad = (deg * Math.PI) / 180;
    return `${(200 + r * Math.cos(rad)).toFixed(2)} ${(200 + r * Math.sin(rad)).toFixed(2)}`;
  };
  return `M ${pt(startDeg)} A ${r} ${r} 0 ${sweepDeg > 180 ? 1 : 0} 1 ${pt(startDeg + sweepDeg)}`;
}

export function RhineAuthRing({
  visible,
  label,
  progress,
  variant = 'verifying',
  expanding = false,
  contracting = false,
  softInnerRings = false,
}: RhineAuthRingProps) {
  if (!visible) return null;

  const isAmbient = variant === 'ambient';
  const isGranted = variant === 'granted';
  const isExpanding = Boolean(expanding && isGranted);
  const isContracting = Boolean(contracting && !isExpanding);
  const pct = Math.max(8, Math.min(100, Math.round(progress * 100)));
  const accentColor = isGranted ? 'var(--rl-lime)' : 'var(--rl-orange)';

  return (
    <div
      data-testid="rhine-auth-ring"
      data-variant={variant}
      data-expanding={isExpanding ? 'true' : 'false'}
      data-contracting={isContracting ? 'true' : 'false'}
      className={`pointer-events-none relative flex items-center justify-center transition-opacity duration-500 ${
        isAmbient
          ? isContracting
            ? 'h-[360px] w-[360px] opacity-85'
            : 'h-[360px] w-[360px] opacity-35'
          : 'h-[360px] w-[360px] sm:h-[400px] sm:w-[400px]'
      } ${isGranted && !isExpanding ? 'rl-ring-granted-lock' : ''} ${
        isExpanding ? 'rl-ring-expanding' : ''
      } ${isContracting ? 'rl-ring-contracting' : ''}`}
    >
      {!isAmbient ? (
        <div
          className="rl-ring-core-fade absolute inset-[-30px] rounded-full"
          style={{
            background:
              'radial-gradient(closest-side, color-mix(in srgb, var(--rl-paper) 90%, transparent) 45%, transparent)',
          }}
        />
      ) : null}

      <svg viewBox="0 0 400 400" className="h-full w-full overflow-visible" aria-hidden="true">
        {/* Tier 0 (Outermost): Graduated telemetry ring, cardinal ticks & outer orbital markers */}
        <g className="rl-ring-tier rl-ring-tier-0">
          <g className="rl-ring-r0">
            <circle
              cx="200"
              cy="200"
              r="182"
              fill="none"
              stroke={isGranted ? accentColor : 'var(--rl-ink)'}
              strokeOpacity={isAmbient ? 0.36 : isGranted ? 0.72 : 0.45}
              strokeWidth={isAmbient ? 0.8 : 1.1}
              strokeDasharray="4 10"
            />
            <line x1="200" y1="8" x2="200" y2="22" stroke={accentColor} strokeWidth={isAmbient ? 1 : 1.6} />
            <line x1="200" y1="378" x2="200" y2="392" stroke={accentColor} strokeWidth={isAmbient ? 1 : 1.6} />
            <line x1="8" y1="200" x2="22" y2="200" stroke={accentColor} strokeWidth={isAmbient ? 1 : 1.6} />
            <line x1="378" y1="200" x2="392" y2="200" stroke={accentColor} strokeWidth={isAmbient ? 1 : 1.6} />
          </g>
          <g className="rl-ring-o1">
            <circle cx="350" cy="200" r={isAmbient ? 3.5 : 4.5} fill={accentColor} />
            <circle cx="50" cy="200" r={isAmbient ? 2.5 : 3} fill={accentColor} />
          </g>
        </g>

        {/* Tier 1 (Outer): Primary arc */}
        <g className="rl-ring-tier rl-ring-tier-1">
          <g className="rl-ring-r1">
            <path
              d={describeArc(150, -60, 300)}
              fill="none"
              stroke={isGranted ? accentColor : 'var(--rl-ink)'}
              strokeWidth={isAmbient ? 1.0 : isGranted ? 2 : 1.4}
            />
          </g>
        </g>

        {/* Tier 2 (Middle): Heavy counterweight arcs & inner orbital beacon (keep crisp full opacity) */}
        <g className="rl-ring-tier rl-ring-tier-2">
          <g className="rl-ring-r2">
            <path
              d={describeArc(118, 200, 70)}
              fill="none"
              stroke="var(--rl-ink)"
              strokeOpacity={1}
              strokeWidth={isAmbient ? 1.5 : 2.4}
            />
            <path
              d={describeArc(118, 20, 40)}
              fill="none"
              stroke={isGranted ? accentColor : 'var(--rl-ink)'}
              strokeOpacity={0.82}
              strokeWidth={isAmbient ? 1.15 : 1.6}
            />
          </g>
          <g className="rl-ring-o2">
            <circle cx="200" cy="108" r={isAmbient ? 3.2 : 3.5} fill={accentColor} />
          </g>
        </g>

        {/* Tier 3 (Inner): Precision hairline & core arcs */}
        <g className="rl-ring-tier rl-ring-tier-3">
          <g
            className="rl-ring-r3"
            style={
              softInnerRings
                ? { opacity: 0.28, transition: 'opacity 420ms cubic-bezier(0.23, 1, 0.32, 1) 280ms' }
                : undefined
            }
          >
            <circle
              cx="200"
              cy="200"
              r="82"
              fill="none"
              stroke={isAmbient ? 'var(--rl-ink)' : accentColor}
              strokeOpacity={0.35}
              strokeWidth={0.9}
              strokeDasharray="2 6"
            />
            <path
              d={describeArc(52, 10, 120)}
              fill="none"
              stroke={isAmbient ? 'var(--rl-ink)' : accentColor}
              strokeOpacity={softInnerRings ? 0.35 : 1}
              strokeWidth={isAmbient ? 1.0 : 1.6}
            />
            <path
              d={describeArc(52, 190, 120)}
              fill="none"
              stroke={isAmbient ? 'var(--rl-ink)' : accentColor}
              strokeOpacity={softInnerRings ? 0.35 : 1}
              strokeWidth={isAmbient ? 1.0 : 1.6}
            />
          </g>
        </g>
      </svg>

      {!isAmbient ? (
        <div className="rl-ring-core-fade pointer-events-none absolute inset-0 flex items-center justify-center">
          <div
            className="inset-x-0 text-center text-[15px] font-semibold tracking-[0.38em]"
            style={{ color: 'var(--rl-ink)' }}
          >
            <DecodeText text={label} />
          </div>

          <div
            className="absolute left-1/2 top-[calc(100%-8px)] flex -translate-x-1/2 flex-col items-center gap-1.5 text-[10px] font-medium tracking-[0.2em]"
            style={{ color: 'var(--rl-ink)' }}
          >
            <span>{isGranted ? 'AUTHORIZED' : 'PROCESSING'}</span>
            <div
              className="h-[9px] w-[168px] p-[2px]"
              style={{ border: `1px solid ${isGranted ? accentColor : 'var(--rl-ink)'}` }}
            >
              <div
                className="h-full transition-[width,background-color] duration-200"
                style={{ width: `${pct}%`, background: isGranted ? accentColor : 'var(--rl-ink)' }}
              />
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

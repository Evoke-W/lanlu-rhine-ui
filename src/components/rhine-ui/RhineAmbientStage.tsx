'use client';

import React, { useEffect, useId, useMemo, useRef } from 'react';
import { clampValue, createSpringRunner, RhineSpring } from '@/lib/motion/rhine-spring';
import { prefersReducedMotion } from '@/lib/utils/view-transition';
import { cn } from '@/lib/utils/utils';

interface RhineAmbientStageProps {
  label?: string;
  fullViewport?: boolean;
  className?: string;
}

const TAU = Math.PI * 2;
const polarPoint = (r: number, a: number) =>
  `${(r * Math.sin(a)).toFixed(2)},${(-r * Math.cos(a)).toFixed(2)}`;

/**
 * Non-interactive Rhine Lab atmospheric HUD layer enriched with YHMX-inspired technical optics:
 * - Topographic contour lines + optical laboratory scanline
 * - Crosshair `+` & micro-dot registration lattice + left/top edge ruler ticks
 * - Subtle mouse-parallax concentric azimuth reticle rings (GPU transform3d, zero React re-renders)
 */
export function RhineAmbientStage({
  label = 'RHINE LAB // ANALYSIS OS',
  fullViewport = false,
  className,
}: RhineAmbientStageProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const uid = useId().replace(/:/g, '');
  const latticeId = `rhine-reg-lattice-${uid}`;
  const rulerYId = `rhine-edge-ruler-y-${uid}`;
  const rulerXId = `rhine-edge-ruler-x-${uid}`;
  const satOrbitPathId = `rhine-sat-orbit-${uid}`;

  // Precompute 120 graduated azimuth dial ticks + 12 cardinal numerals once
  const reticleData = useMemo(() => {
    const ticks: Array<{ d: string; width: number; opacity: number }> = [];
    for (let i = 0; i < 120; i++) {
      const a = (TAU * i) / 120;
      const isMajor = i % 10 === 0;
      const isMid = i % 5 === 0;
      const outer = isMajor ? 220 : isMid ? 208 : 201;
      ticks.push({
        d: `M${polarPoint(194, a)}L${polarPoint(outer, a)}`,
        width: isMajor ? 2.1 : 0.72,
        opacity: isMajor ? 0.68 : 0.44,
      });
    }
    const labels: Array<{ x: string; y: string; text: string }> = [];
    for (let i = 0; i < 12; i++) {
      const a = (TAU * i) / 12;
      const [x, y] = polarPoint(234, a).split(',');
      labels.push({ x, y, text: String(i * 30).padStart(3, '0') });
    }
    return { ticks, labels };
  }, []);

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage || typeof window === 'undefined') return;
    if (prefersReducedMotion()) return;

    const mx = new RhineSpring(0, 2.2, 0.78, 0.0008);
    const my = new RhineSpring(0, 2.2, 0.78, 0.0008);

    const tick = createSpringRunner((dt) => {
      mx.step(dt);
      my.step(dt);
      stage.style.setProperty('--rhine-mx', mx.value.toFixed(4));
      stage.style.setProperty('--rhine-my', my.value.toFixed(4));
      return mx.moving || my.moving;
    });

    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch') return;
      const nx = clampValue((e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2, -1, 1);
      const ny = clampValue((e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2, -1, 1);
      mx.target = nx;
      my.target = ny;
      tick();
    };

    const onPointerLeave = () => {
      mx.target = 0;
      my.target = 0;
      tick();
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    document.addEventListener('mouseleave', onPointerLeave, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      document.removeEventListener('mouseleave', onPointerLeave);
      tick.stop();
    };
  }, []);

  return (
    <div
      ref={stageRef}
      aria-hidden="true"
      className={cn(
        'pointer-events-none fixed inset-x-0 bottom-0 z-[1] overflow-hidden select-none',
        fullViewport ? 'top-0' : 'top-[var(--app-header-height,4rem)]',
        className
      )}
      style={
        {
          '--rhine-mx': '0',
          '--rhine-my': '0',
          contain: 'layout style paint',
        } as React.CSSProperties
      }
    >
      {/* Topographic contour lines */}
      <div className="rhine-ambient-contours absolute inset-0" />

      {/* YHMX-inspired fine dot-matrix halftone layer */}
      <div
        className="absolute inset-0 text-foreground opacity-[0.075] dark:opacity-[0.09]"
        style={{
          backgroundImage: 'radial-gradient(circle, currentColor 0.85px, transparent 1.05px)',
          backgroundSize: '8px 8px',
          maskImage:
            'radial-gradient(ellipse 68% 68% at 78% 36%, #000 10%, rgba(0,0,0,0.45) 55%, transparent 92%)',
        }}
      />

      {/* YHMX-inspired crosshair (+) & micro-dot registration lattice */}
      <svg
        className="absolute inset-0 h-full w-full text-foreground opacity-[0.22] dark:opacity-[0.24]"
        style={{
          maskImage:
            'radial-gradient(ellipse 92% 92% at 52% 48%, rgba(0,0,0,0.68) 0%, #000 68%, rgba(0,0,0,0.45) 100%)',
        }}
      >
        <defs>
          <pattern id={latticeId} width="76" height="76" patternUnits="userSpaceOnUse">
            <path d="M0 0H76V76H0Z" fill="none" stroke="currentColor" strokeWidth="0.45" opacity="0.14" />
            <path
              d="M-3 0H3M0 -3V3M73 0H79M76 -3V3M-3 76H3M0 73V79M73 76H79M76 73V79"
              fill="none"
              stroke="currentColor"
              strokeWidth="0.9"
              opacity="0.62"
            />
            <circle cx="38" cy="38" r="0.85" fill="currentColor" opacity="0.38" />
          </pattern>
        </defs>
        <rect width="100%" height="100%" fill={`url(#${latticeId})`} />
      </svg>

      {/* Left vertical graduation ruler ticks (desktop only) */}
      <svg
        className="hidden lg:block absolute left-2 top-8 bottom-8 w-4 h-[calc(100%-4rem)] text-foreground opacity-[0.3] dark:opacity-[0.32]"
        preserveAspectRatio="none"
      >
        <defs>
          <pattern id={rulerYId} width="12" height="60" patternUnits="userSpaceOnUse">
            <path
              d="M0 0H9 M0 12H3.5 M0 24H3.5 M0 36H3.5 M0 48H3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="0.9"
            />
          </pattern>
        </defs>
        <rect width="12" height="100%" fill={`url(#${rulerYId})`} />
      </svg>

      {/* Top horizontal graduation ruler ticks (desktop only) */}
      <svg
        className="hidden lg:block absolute left-10 right-10 top-1.5 h-3 w-[calc(100%-5rem)] text-foreground opacity-[0.22] dark:opacity-[0.25]"
        preserveAspectRatio="none"
      >
        <defs>
          <pattern id={rulerXId} width="72" height="10" patternUnits="userSpaceOnUse">
            <path
              d="M0 0V8 M18 0V3.5 M36 0V5 M54 0V3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="0.85"
            />
          </pattern>
        </defs>
        <rect width="100%" height="10" fill={`url(#${rulerXId})`} />
      </svg>

      {/* YHMX-inspired mouse-parallax concentric azimuth reticle rings + orbiting diamond clock & tilted elliptical satellite orbit */}
      <div
        className="hidden md:block absolute left-[76%] top-[40%] aspect-square w-[min(54vw,76vh)] text-foreground opacity-[0.2] dark:opacity-[0.26] will-change-transform"
        style={{
          transform:
            'translate3d(calc(-50% - var(--rhine-mx, 0) * 16px), calc(-50% - var(--rhine-my, 0) * 12px), 0)',
        }}
      >
        {/* YHMX `.sun-cursor`: continuously orbiting diamond clock reticle ring */}
        <span aria-hidden="true" className="rhine-ambient-sun-cursor" />
        <svg viewBox="-280 -280 560 560" className="h-full w-full overflow-visible font-mono">
          <defs>
            <path
              id={satOrbitPathId}
              d="M 208 0 A 208 42 0 1 0 -208 0 A 208 42 0 1 0 208 0"
            />
          </defs>
          <g fill="none" stroke="currentColor">
            <circle r="189" strokeWidth="0.85" opacity="0.7" />
            <circle r="244" strokeWidth="0.7" opacity="0.28" />
            <circle r="268" strokeWidth="0.85" strokeDasharray="0.8 4.4" opacity="0.58" />
            <circle
              r="146"
              stroke="hsl(var(--rhine-accent))"
              strokeWidth="1.6"
              strokeDasharray="62 180 10 24 4 140"
              opacity="0.72"
            />
            <g
              className="will-change-transform"
              style={{
                transform: 'rotate(calc(var(--rhine-mx, 0) * 5deg - 14deg))',
                transformOrigin: '0px 0px',
              }}
            >
              {reticleData.ticks.map((t, idx) => (
                <path key={idx} d={t.d} strokeWidth={t.width} opacity={t.opacity} />
              ))}
              {[0, 90, 180, 270].map((deg) => (
                <path
                  key={deg}
                  transform={`rotate(${deg + 21})`}
                  d="M-4 -237L0 -249L4 -237Z"
                  fill="hsl(var(--rhine-accent))"
                  stroke="none"
                  opacity="0.85"
                />
              ))}
              <circle
                r="223"
                strokeDasharray="66 125 2 5 2 5 2 5 111 370"
                strokeWidth="2.4"
                opacity="0.7"
              />
            </g>

            {/* YHMX Fig 7 tilted elliptical satellite orbit ring with orbiting Rhine diamond marker */}
            <g transform="rotate(-17)" data-testid="rhine-ambient-satellite-orbit">
              <ellipse
                rx="208"
                ry="42"
                pathLength={1000}
                strokeDasharray="2 3.2"
                strokeWidth="0.78"
                opacity="0.78"
              />
              <ellipse
                rx="208"
                ry="42"
                pathLength={1000}
                strokeWidth="1.15"
                strokeDasharray="0 94 187 59 52 19 63 506"
                opacity="0.62"
              />
              <ellipse
                rx="208"
                ry="42"
                pathLength={1000}
                stroke="hsl(var(--rhine-accent))"
                strokeWidth="1.7"
                strokeDasharray="0 144 45 226 62 548"
                opacity="0.92"
              />
              <path
                d="M-187.4 12v12m-6-6h12M131.4 -39v12m-6-6h12"
                opacity="0.72"
                strokeWidth="0.78"
              />
              {/* Orbiting Rhine diamond marker travelling smoothly along the tilted ellipse */}
              <g data-testid="rhine-ambient-orbit-diamond">
                <rect
                  x="-5"
                  y="-5"
                  width="10"
                  height="10"
                  transform="rotate(45)"
                  fill="hsl(var(--rhine-accent))"
                  stroke="currentColor"
                  strokeWidth="1.6"
                />
                <rect
                  x="-1.6"
                  y="-1.6"
                  width="3.2"
                  height="3.2"
                  transform="rotate(45)"
                  fill="currentColor"
                  stroke="none"
                />
                <animateMotion dur="32s" repeatCount="indefinite" begin="0s">
                  <mpath href={`#${satOrbitPathId}`} />
                </animateMotion>
              </g>
            </g>

            {reticleData.labels.map((item) => (
              <text
                key={item.text}
                x={item.x}
                y={item.y}
                textAnchor="middle"
                fill="currentColor"
                stroke="none"
                dy="2.5"
                fontSize="7.5"
                opacity="0.72"
              >
                {item.text}
              </text>
            ))}
          </g>
        </svg>
      </div>

      {/* Slow atmospheric optical scanline */}
      <div className="rhine-ambient-scanline absolute inset-x-0 h-[1px]" />

      {/* Subtle corner calibration crosshairs (desktop only) */}
      <div className="hidden lg:block">
        <span className="absolute left-3 top-3 h-3 w-3 border-l border-t border-foreground/20 dark:border-rhine-accent/30" />
        <span className="absolute right-3 top-3 h-3 w-3 border-r border-t border-foreground/20 dark:border-rhine-accent/30" />
        <span className="absolute bottom-3 left-3 h-3 w-3 border-b border-l border-foreground/20 dark:border-rhine-accent/30" />
        <span className="absolute bottom-3 right-3 h-3 w-3 border-b border-r border-foreground/20 dark:border-rhine-accent/30" />

        <div className="absolute bottom-3 right-8 flex items-center gap-2 font-mono text-[9px] tracking-[0.24em] uppercase text-muted-foreground/40">
          <span className="rhine-status-pulse h-1.5 w-1.5 bg-rhine-accent/75" />
          <span>{label}</span>
        </div>
      </div>
    </div>
  );
}

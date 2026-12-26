'use client';

import React, { useEffect, useRef } from 'react';
import { prefersReducedMotion } from '@/lib/utils/view-transition';
import { cn } from '@/lib/utils/utils';

interface RhineOperatorGlobeProps {
  size?: number;
  className?: string;
}

const TAU = Math.PI * 2;
const DEG = Math.PI / 180;

type Vec3 = readonly [number, number, number];

function spherePoint(lon: number, lat: number, r = 1): Vec3 {
  const cb = Math.cos(lat);
  return [r * Math.sin(lon) * cb, r * Math.sin(lat), r * Math.cos(lon) * cb];
}

// Precompute static 3D wireframe meridians, parallels, and sculpted topographic contour loops once
const WIREFRAME_GRID: ReadonlyArray<ReadonlyArray<Vec3>> = (() => {
  const lines: Array<Array<Vec3>> = [];
  for (let n = 0; n < 12; n++) {
    const lon = (n * Math.PI) / 6;
    lines.push(Array.from({ length: 49 }, (_, i) => spherePoint(lon, Math.PI * (i / 48 - 0.5))));
  }
  for (let n = -3; n <= 3; n++) {
    const lat = (n * Math.PI) / 8;
    lines.push(Array.from({ length: 73 }, (_, i) => spherePoint((i * TAU) / 72, lat)));
  }
  return lines;
})();

const TOPO_CONTOURS: ReadonlyArray<{ accent: boolean; paths: ReadonlyArray<ReadonlyArray<Vec3>> }> = (() => {
  const bands = [
    { latBase: 0.42, amp1: 0.24, amp2: 0.11, phase: 0.4, r: 1.045, accent: true },
    { latBase: 0.14, amp1: 0.28, amp2: 0.14, phase: 1.5, r: 1.055, accent: false },
    { latBase: -0.18, amp1: 0.26, amp2: 0.12, phase: 2.7, r: 1.04, accent: false },
    { latBase: -0.46, amp1: 0.2, amp2: 0.09, phase: 3.9, r: 1.03, accent: true },
    { latBase: 0.68, amp1: 0.12, amp2: 0.06, phase: 5.1, r: 1.025, accent: false },
  ];
  return bands.map((b) => {
    const loop: Array<Vec3> = [];
    const steps = 96;
    for (let i = 0; i <= steps; i++) {
      const lon = (i / steps) * TAU;
      const lat =
        b.latBase +
        b.amp1 * Math.sin(2 * lon + b.phase) +
        b.amp2 * Math.cos(3 * lon - b.phase * 0.7);
      const clampedLat = Math.max(-1.32, Math.min(1.32, lat));
      const elev = b.r + 0.022 * Math.sin(4 * lon + b.phase);
      loop.push(spherePoint(lon, clampedLat, elev));
    }
    return { accent: b.accent, paths: [loop] };
  });
})();

/**
 * Continuously rotating Rhine Lab 3D wireframe & topographic contour globe
 * (inspired by YHMX `pass-art.js` `globe()`, calibrated to Rhine Lab Paper White & Night Obsidian).
 */
export function RhineOperatorGlobe({ size = 128, className }: RhineOperatorGlobeProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || typeof window === 'undefined') return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(1, Math.round(size * dpr));
    canvas.height = Math.max(1, Math.round(size * dpr));

    let isDark = document.documentElement.classList.contains('dark');
    const syncTheme = () => {
      isDark = document.documentElement.classList.contains('dark');
    };
    const observer = new MutationObserver(syncTheme);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    const draw = (tSec: number) => {
      const half = size / 2;
      const scale = size / 740;
      const accentSolid = isDark ? '#ff7b00' : '#8cb814';
      const accentSoft = isDark ? 'rgba(255, 123, 0, 0.78)' : 'rgba(140, 184, 20, 0.85)';
      const accentCross = isDark ? 'rgba(255, 123, 0, 0.42)' : 'rgba(130, 174, 18, 0.48)';
      const outerRing = isDark ? 'rgba(244, 245, 242, 0.34)' : 'rgba(20, 23, 26, 0.28)';
      const tickMinor = isDark ? 'rgba(209, 215, 222, 0.46)' : 'rgba(28, 32, 36, 0.42)';
      const gridBack = isDark ? 'rgba(151, 178, 181, 0.28)' : 'rgba(40, 48, 54, 0.22)';
      const gridFront = isDark ? 'rgba(195, 214, 218, 0.44)' : 'rgba(28, 34, 40, 0.34)';
      const contourMain = isDark ? 'rgba(246, 248, 244, 0.72)' : 'rgba(20, 23, 26, 0.66)';

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      ctx.translate(half, half);
      ctx.scale(scale, scale);

      const spin = tSec * 0.24;
      const tilt = 0.26 + Math.sin(tSec * 0.35) * 0.08;
      const sa = Math.sin(tilt);
      const ca = Math.cos(tilt);
      const st = Math.sin(spin);
      const ct = Math.cos(spin);

      // Outer graduated telemetry bezel
      ctx.strokeStyle = outerRing;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, 346, 0, TAU);
      ctx.stroke();

      ctx.strokeStyle = accentSoft;
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(0, 0, 276, 0, TAU);
      ctx.stroke();

      for (let i = 0; i < 90; i++) {
        const k = i * 4 * DEG;
        const isMajor = i % 15 === 0;
        const isMid = i % 5 === 0;
        const len = isMajor ? 28 : isMid ? 16 : 8;
        ctx.beginPath();
        ctx.moveTo(336 * Math.sin(k), 336 * Math.cos(k));
        ctx.lineTo((336 - len) * Math.sin(k), (336 - len) * Math.cos(k));
        ctx.lineWidth = isMajor ? 4.8 : 2.2;
        ctx.strokeStyle = isMajor ? accentSolid : tickMinor;
        ctx.stroke();
      }

      // Tilted spherical projection
      ctx.save();
      ctx.rotate(-0.26);

      const project = (paths: ReadonlyArray<ReadonlyArray<Vec3>>, front: boolean) => {
        ctx.beginPath();
        for (const line of paths) {
          let visible = false;
          for (const [u, v, w] of line) {
            const z = w * ct - u * st;
            if ((z * ca + v * sa > 0) !== front) {
              visible = false;
              continue;
            }
            const x = 276 * (u * ct + w * st);
            const y = 276 * (v * ca - z * sa);
            if (visible) ctx.lineTo(x, y);
            else ctx.moveTo(x, y);
            visible = true;
          }
        }
        ctx.stroke();
      };

      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      // Back-hemisphere dashed graticule
      ctx.lineWidth = 2.1;
      ctx.strokeStyle = gridBack;
      ctx.setLineDash([5, 10]);
      project(WIREFRAME_GRID, false);

      // Front-hemisphere solid graticule
      ctx.setLineDash([]);
      ctx.strokeStyle = gridFront;
      ctx.lineWidth = 2.1;
      project(WIREFRAME_GRID, true);

      // Front topographic elevation contour bands
      for (const band of TOPO_CONTOURS) {
        ctx.strokeStyle = band.accent ? accentSolid : contourMain;
        ctx.lineWidth = band.accent ? 5.2 : 3.2;
        project(band.paths, true);
      }

      // Axial crosshair + center diamond registration mark
      ctx.beginPath();
      ctx.moveTo(-358, 0);
      ctx.lineTo(358, 0);
      ctx.moveTo(0, -358);
      ctx.lineTo(0, 358);
      ctx.strokeStyle = accentCross;
      ctx.lineWidth = 2.4;
      ctx.stroke();

      ctx.rotate(Math.PI / 4);
      ctx.fillStyle = accentSolid;
      ctx.fillRect(-10, -10, 20, 20);
      ctx.restore();
    };

    if (prefersReducedMotion()) {
      draw(1.2);
      return () => observer.disconnect();
    }

    let rafId = 0;
    let lastDraw = 0;
    const loop = (now: number) => {
      if (now - lastDraw >= 32) {
        lastDraw = now;
        draw(now / 1000);
      }
      rafId = window.requestAnimationFrame(loop);
    };
    draw(performance.now() / 1000);
    rafId = window.requestAnimationFrame(loop);

    return () => {
      observer.disconnect();
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [size]);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={cn('block shrink-0 pointer-events-none select-none', className)}
      style={{ width: `${size}px`, height: `${size}px` }}
    />
  );
}

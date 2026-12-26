'use client';

import React, { useRef, useState } from 'react';
import { cn } from '@/lib/utils/utils';

interface RhineLiveGlassPreviewProps {
  panelBlurPx: number;
  overlayBlurPx: number;
  panelTintPct: number;
  overlayTintPct: number;
  isZh?: boolean;
  className?: string;
}

/**
 * 100% Authentic Live DOM Optical Preview:
 * Renders TWO real draggable HTML elements using the EXACT `.rhine-glass-panel` and `.rhine-glass-overlay`
 * CSS classes over a vivid Rhine Lab test stage (spheres, contour arcs, crisp typography).
 * What you see here is guaranteed pixel-for-pixel identical to every real panel, sidebar, and popover on the site!
 */
export function RhineLiveGlassPreview({
  panelBlurPx,
  overlayBlurPx,
  panelTintPct,
  overlayTintPct,
  isZh = true,
  className,
}: RhineLiveGlassPreviewProps) {
  const [posA, setPosA] = useState<{ x: number; y: number }>({ x: 27, y: 50 });
  const [posB, setPosB] = useState<{ x: number; y: number }>({ x: 73, y: 50 });
  const dragRef = useRef<{ pointerId: number; rect: DOMRect; target: 'A' | 'B' } | null>(null);

  const updatePointer = (target: 'A' | 'B', clientX: number, clientY: number, rect: DOMRect) => {
    const nx = Math.max(18, Math.min(82, ((clientX - rect.left) / Math.max(1, rect.width)) * 100));
    const ny = Math.max(30, Math.min(70, ((clientY - rect.top) / Math.max(1, rect.height)) * 100));
    if (target === 'A') setPosA({ x: nx, y: ny });
    else setPosB({ x: nx, y: ny });
  };

  return (
    <div
      data-testid="webui-live-dom-glass-preview"
      className={cn(
        'rhine-radius-control relative h-[116px] w-full overflow-hidden border border-foreground/20 select-none touch-none cursor-grab active:cursor-grabbing',
        className
      )}
      style={{
        background:
          'linear-gradient(135deg, hsl(var(--background)) 0%, hsl(var(--muted) / 0.85) 100%)',
      }}
      title={isZh ? '拖动两块真实 DOM 玻璃按钮，所见即全站实际渲染效果' : 'Drag either real DOM glass card to inspect live rendering'}
      onPointerDown={(e) => {
        if (e.button !== 0 || !e.isPrimary) return;
        const rect = e.currentTarget.getBoundingClientRect();
        const nx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100;
        const ny = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100;
        const distA = Math.hypot(nx - posA.x, ny - posA.y);
        const distB = Math.hypot(nx - posB.x, ny - posB.y);
        const target: 'A' | 'B' = distA <= distB ? 'A' : 'B';
        dragRef.current = { pointerId: e.pointerId, rect, target };
        e.currentTarget.setPointerCapture(e.pointerId);
        updatePointer(target, e.clientX, e.clientY, rect);
      }}
      onPointerMove={(e) => {
        if (!dragRef.current || dragRef.current.pointerId !== e.pointerId) return;
        updatePointer(dragRef.current.target, e.clientX, e.clientY, dragRef.current.rect);
      }}
      onPointerUp={(e) => {
        if (dragRef.current?.pointerId === e.pointerId) {
          dragRef.current = null;
          if (e.currentTarget.hasPointerCapture(e.pointerId)) {
            e.currentTarget.releasePointerCapture(e.pointerId);
          }
        }
      }}
      onPointerCancel={() => {
        dragRef.current = null;
      }}
    >
      {/* Vivid Rhine Lab optical test backdrop (crisp spheres, grid lines, arcs & typography) */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {/* Fine architectural coordinate grid */}
        <div
          className="absolute inset-0 opacity-45 dark:opacity-35"
          style={{
            backgroundImage:
              'linear-gradient(to right, hsl(var(--foreground) / 0.14) 1px, transparent 1px), linear-gradient(to bottom, hsl(var(--foreground) / 0.14) 1px, transparent 1px)',
            backgroundSize: '22px 22px',
          }}
        />
        {/* Luminous cyan orb (left) */}
        <div
          className="absolute -top-3 left-[12%] h-[108px] w-[108px] rounded-full"
          style={{
            background:
              'radial-gradient(circle at 32% 30%, #7deeff 0%, #0ea5e9 52%, #0369a1 100%)',
          }}
        />
        {/* Rhine Lab lime (light) / orange (dark) orb (center) */}
        <div
          className="absolute top-[14%] left-[44%] h-[96px] w-[96px] rounded-full dark:hidden"
          style={{
            background:
              'radial-gradient(circle at 34% 28%, #f0ff99 0%, #b9e432 54%, #658a08 100%)',
          }}
        />
        <div
          className="hidden dark:block absolute top-[14%] left-[44%] h-[96px] w-[96px] rounded-full"
          style={{
            background:
              'radial-gradient(circle at 34% 28%, #ffd089 0%, #ff7b00 54%, #9a3412 100%)',
          }}
        />
        {/* Cobalt sphere (right) */}
        <div
          className="absolute -bottom-3 right-[10%] h-[112px] w-[112px] rounded-full"
          style={{
            background:
              'radial-gradient(circle at 34% 28%, #93c5fd 0%, #2563eb 54%, #1e3a8a 100%)',
          }}
        />
        {/* High-contrast crisp telemetry lines & typography to make real blur & RGB dispersion unmistakably clear */}
        <svg className="absolute inset-0 h-full w-full" preserveAspectRatio="none" viewBox="0 0 600 116">
          <circle cx="300" cy="148" r="110" fill="none" stroke="currentColor" strokeOpacity="0.22" strokeWidth="1.2" />
          <circle cx="300" cy="148" r="145" fill="none" stroke="currentColor" strokeOpacity="0.16" strokeWidth="1" strokeDasharray="5 5" />
          <line x1="0" y1="58" x2="600" y2="58" stroke="currentColor" strokeOpacity="0.16" strokeWidth="1" />
          <text x="18" y="24" fill="currentColor" fillOpacity="0.38" fontSize="11" fontFamily="monospace" fontWeight="700">
            RHINE LAB // OPTICAL STAGE
          </text>
          <text x="410" y="98" fill="currentColor" fillOpacity="0.38" fontSize="11" fontFamily="monospace" fontWeight="700">
            RL-07 LIVE DOM
          </text>
        </svg>
      </div>

      {/* Real DOM Glass Card A: Main Panel & Sidebar (literally `.rhine-glass-panel`!) */}
      <div
        data-testid="preview-lens-label-panel"
        className="rhine-glass-panel rhine-radius-panel pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex h-[74px] w-[42%] max-w-[216px] flex-col items-center justify-center border border-foreground/15 dark:border-white/15 px-3 text-center"
        style={{ left: `${posA.x}%`, top: `${posA.y}%` }}
      >
        <span className="text-[12px] font-semibold tracking-tight text-foreground whitespace-nowrap drop-shadow-[0_1px_6px_hsl(var(--background)/0.65)]">
          {isZh ? '主面板与侧栏' : 'Main & Sidebar'}
        </span>
        <span className="mt-0.5 font-mono text-[10px] font-medium text-foreground/75 tabular-nums whitespace-nowrap drop-shadow-[0_1px_4px_hsl(var(--background)/0.65)]">
          {isZh ? `磨砂 ${panelBlurPx}px · 底色 ${panelTintPct}%` : `${panelBlurPx}px · ${panelTintPct}%`}
        </span>
      </div>

      {/* Real DOM Glass Card B: Overlay & Secondary Menus (literally `.rhine-glass-overlay`!) */}
      <div
        data-testid="preview-lens-label-overlay"
        className="rhine-glass-overlay rhine-radius-panel pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex h-[74px] w-[42%] max-w-[216px] flex-col items-center justify-center border border-foreground/15 dark:border-white/15 px-3 text-center"
        style={{ left: `${posB.x}%`, top: `${posB.y}%` }}
      >
        <span className="text-[12px] font-semibold tracking-tight text-foreground whitespace-nowrap drop-shadow-[0_1px_6px_hsl(var(--background)/0.65)]">
          {isZh ? '浮层与次级菜单' : 'Overlay & Menus'}
        </span>
        <span className="mt-0.5 font-mono text-[10px] font-medium text-foreground/75 tabular-nums whitespace-nowrap drop-shadow-[0_1px_4px_hsl(var(--background)/0.65)]">
          {isZh ? `磨砂 ${overlayBlurPx}px · 底色 ${overlayTintPct}%` : `${overlayBlurPx}px · ${overlayTintPct}%`}
        </span>
      </div>

      <span className="pointer-events-none absolute bottom-1 right-1.5 font-mono text-[8.5px] font-semibold tracking-wider text-foreground/60">
        LIVE DOM PREVIEW
      </span>
    </div>
  );
}

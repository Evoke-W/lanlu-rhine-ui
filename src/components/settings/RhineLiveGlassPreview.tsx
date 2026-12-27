'use client';

import React, { useRef, useState } from 'react';
import { RhineMobius3DLoader } from '@/components/rhine-ui/RhineMobiusLogos';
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
    const nx = Math.max(20, Math.min(80, ((clientX - rect.left) / Math.max(1, rect.width)) * 100));
    const ny = Math.max(36, Math.min(64, ((clientY - rect.top) / Math.max(1, rect.height)) * 100));
    if (target === 'A') setPosA({ x: nx, y: ny });
    else setPosB({ x: nx, y: ny });
  };

  return (
    <div
      data-testid="webui-live-dom-glass-preview"
      className={cn(
        'rhine-radius-control relative h-[62px] sm:h-[70px] w-full overflow-hidden border border-foreground/20 select-none touch-none cursor-grab active:cursor-grabbing',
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
      {/* Rhine Lab optical test backdrop: architectural grid + 3D Rhine Lab ∞ model + telemetry datum */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
        {/* Fine architectural coordinate grid */}
        <div
          className="absolute inset-0 opacity-45 dark:opacity-35"
          style={{
            backgroundImage:
              'linear-gradient(to right, hsl(var(--foreground) / 0.14) 1px, transparent 1px), linear-gradient(to bottom, hsl(var(--foreground) / 0.14) 1px, transparent 1px)',
            backgroundSize: '18px 18px',
          }}
        />
        {/* Subtle studio rim light behind the 3D Rhine ∞ model for dark/light contrast */}
        <div
          className="absolute inset-0 dark:hidden"
          style={{
            background:
              'radial-gradient(ellipse 46% 88% at 50% 50%, rgba(185, 228, 50, 0.22) 0%, rgba(185, 228, 50, 0.04) 56%, transparent 82%)',
          }}
        />
        <div
          className="hidden dark:block absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 48% 90% at 50% 50%, rgba(255, 123, 0, 0.2) 0%, rgba(255, 148, 48, 0.05) 56%, transparent 82%)',
          }}
        />
        {/* Precision Rhine Lab telemetry lines & markings */}
        <svg className="absolute inset-0 h-full w-full" preserveAspectRatio="none" viewBox="0 0 600 70">
          <line x1="0" y1="35" x2="600" y2="35" stroke="currentColor" strokeOpacity="0.18" strokeWidth="1" />
          <line x1="20" y1="10" x2="88" y2="10" stroke="hsl(var(--rhine-accent))" strokeOpacity="0.65" strokeWidth="1.5" />
          <line x1="512" y1="60" x2="580" y2="60" stroke="hsl(var(--rhine-accent))" strokeOpacity="0.65" strokeWidth="1.5" />
          <circle cx="300" cy="35" r="56" fill="none" stroke="currentColor" strokeOpacity="0.16" strokeWidth="1" strokeDasharray="4 4" />
          <text x="14" y="23" fill="currentColor" fillOpacity="0.4" fontSize="9" fontFamily="monospace" fontWeight="700">
            RHINE LAB // OPTICAL
          </text>
          <text x="488" y="54" fill="currentColor" fillOpacity="0.4" fontSize="9" fontFamily="monospace" fontWeight="700">
            RL-07 LIVE
          </text>
        </svg>
        {/* 3D Rhine Lab Möbius ∞ model centerpiece */}
        <div
          data-testid="preview-rhine-3d-infinity"
          className="absolute inset-0 flex items-center justify-center"
        >
          <RhineMobius3DLoader
            width={236}
            variant="auto"
            active
            className="scale-[0.84] sm:scale-[1.0]"
          />
        </div>
      </div>

      {/* Real DOM Glass Card A: Main Panel & Sidebar (literally `.rhine-glass-panel`!) */}
      <div
        data-testid="preview-lens-label-panel"
        className="rhine-glass-panel rhine-radius-panel pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex h-[40px] sm:h-[46px] w-[44%] max-w-[200px] flex-col items-center justify-center border border-foreground/15 dark:border-white/15 px-2 text-center"
        style={{ left: `${posA.x}%`, top: `${posA.y}%` }}
      >
        <span className="text-[10.5px] sm:text-[11px] font-semibold leading-tight tracking-tight text-foreground whitespace-nowrap drop-shadow-[0_1px_6px_hsl(var(--background)/0.65)]">
          {isZh ? '主面板与侧栏' : 'Main & Sidebar'}
        </span>
        <span className="mt-0.5 font-mono text-[9px] sm:text-[9.5px] font-medium leading-tight text-foreground/75 tabular-nums whitespace-nowrap drop-shadow-[0_1px_4px_hsl(var(--background)/0.65)]">
          {isZh ? `磨砂 ${panelBlurPx}px · 底色 ${panelTintPct}%` : `${panelBlurPx}px · ${panelTintPct}%`}
        </span>
      </div>

      {/* Real DOM Glass Card B: Overlay & Secondary Menus (literally `.rhine-glass-overlay`!) */}
      <div
        data-testid="preview-lens-label-overlay"
        className="rhine-glass-overlay rhine-radius-panel pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 flex h-[40px] sm:h-[46px] w-[44%] max-w-[200px] flex-col items-center justify-center border border-foreground/15 dark:border-white/15 px-2 text-center"
        style={{ left: `${posB.x}%`, top: `${posB.y}%` }}
      >
        <span className="text-[10.5px] sm:text-[11px] font-semibold leading-tight tracking-tight text-foreground whitespace-nowrap drop-shadow-[0_1px_6px_hsl(var(--background)/0.65)]">
          {isZh ? '浮层与次级菜单' : 'Overlay & Menus'}
        </span>
        <span className="mt-0.5 font-mono text-[9px] sm:text-[9.5px] font-medium leading-tight text-foreground/75 tabular-nums whitespace-nowrap drop-shadow-[0_1px_4px_hsl(var(--background)/0.65)]">
          {isZh ? `磨砂 ${overlayBlurPx}px · 底色 ${overlayTintPct}%` : `${overlayBlurPx}px · ${overlayTintPct}%`}
        </span>
      </div>
    </div>
  );
}

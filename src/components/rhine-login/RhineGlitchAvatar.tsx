'use client';

import React, { useEffect, useRef, useState } from 'react';
import { RhineDefaultAvatar } from './RhineDefaultAvatar';

export interface RhineGlitchAvatarProps {
  avatarUrl: string | null;
  alt: string;
  denied?: boolean;
  glitchKey: number;
  compact?: boolean;
}

const GLITCH_DURATION_MS = 480;
const GLITCH_STEP_MS = 34;

// Pure Rhine-palette translucent decorative bars (yellow-green / orange / obsidian / milk-white)
const RHINE_BAR_COLORS = [
  'rgba(185, 228, 50, 0.74)',
  'rgba(196, 234, 62, 0.56)',
  'rgba(255, 123, 0, 0.76)',
  'rgba(255, 140, 28, 0.58)',
  'rgba(17, 18, 20, 0.86)',
  'rgba(24, 26, 30, 0.72)',
  'rgba(235, 233, 228, 0.84)',
  'rgba(244, 243, 240, 0.68)',
] as const;

export function RhineGlitchAvatar({
  avatarUrl,
  alt,
  denied = false,
  glitchKey,
  compact = false,
}: RhineGlitchAvatarProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [finishedKey, setFinishedKey] = useState(0);

  const reducedMotion =
    typeof window !== 'undefined' &&
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  const burstActive = glitchKey > 0 && glitchKey !== finishedKey && !reducedMotion;

  useEffect(() => {
    if (glitchKey <= 0 || typeof window === 'undefined') {
      return;
    }

    const isReduced =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (isReduced) {
      return;
    }

    let cancelled = false;
    let rafId = 0;

    const timerId = window.setTimeout(() => {
      if (!cancelled) {
        setFinishedKey(glitchKey);
      }
    }, GLITCH_DURATION_MS + 32);

    const canvas = canvasRef.current;
    let ctx: CanvasRenderingContext2D | null = null;
    try {
      ctx = canvas ? canvas.getContext('2d') : null;
    } catch {
      ctx = null;
    }

    if (!canvas || !ctx) {
      return () => {
        cancelled = true;
        window.clearTimeout(timerId);
      };
    }

    const W = compact ? 72 : 224;
    const H = compact ? 72 : 268;
    canvas.width = W;
    canvas.height = H;

    let srcData: Uint8ClampedArray | null = null;
    let loadedImg: HTMLImageElement | null = null;
    let imageReady = false;

    if (avatarUrl) {
      const img = new Image();
      img.onload = () => {
        if (cancelled) return;
        loadedImg = img;
        imageReady = true;
        try {
          const off = document.createElement('canvas');
          off.width = W;
          off.height = H;
          const offCtx = off.getContext('2d');
          if (!offCtx) return;

          const natW = img.naturalWidth || img.width || W;
          const natH = img.naturalHeight || img.height || H;
          const scale = Math.max(W / natW, H / natH);
          const dw = natW * scale;
          const dh = natH * scale;
          const dx = (W - dw) / 2;
          const dy = (H - dh) / 2;
          offCtx.drawImage(img, dx, dy, dw, dh);
          srcData = offCtx.getImageData(0, 0, W, H).data;
        } catch {
          // Cross-origin image fallback: draw sliced strips via drawImage instead
          srcData = null;
        }
      };
      img.onerror = () => {
        srcData = null;
        imageReady = false;
      };
      img.src = avatarUrl;
    }

    const dstImageData = ctx.createImageData(W, H);
    const dst = dstImageData.data;
    const rowShiftX = new Int16Array(H);
    const rowRgbDx = new Int16Array(H);

    const startTime = performance.now();
    let lastStepAt = -GLITCH_STEP_MS;

    const renderFrame = (now: number) => {
      if (cancelled || !ctx) return;

      const elapsed = now - startTime;
      if (elapsed >= GLITCH_DURATION_MS) {
        ctx.clearRect(0, 0, W, H);
        setFinishedKey(glitchKey);
        return;
      }

      if (now - lastStepAt >= GLITCH_STEP_MS) {
        lastStepAt = now;
        const progress = Math.min(1, elapsed / GLITCH_DURATION_MS);
        const env =
          progress < 0.16
            ? 0.72 + 0.28 * (progress / 0.16)
            : progress < 0.72
              ? 0.8 + 0.2 * Math.sin(progress * 30)
              : Math.pow(Math.max(0, 1 - (progress - 0.72) / 0.28), 1.35);

        const baseRgb = Math.round((3 + Math.random() * 4) * env) * (Math.random() < 0.18 ? -1 : 1);
        for (let y = 0; y < H; y++) {
          rowShiftX[y] = 0;
          rowRgbDx[y] = baseRgb;
        }

        const bandCount = compact ? 6 : 11 + Math.floor(Math.random() * 6);
        for (let b = 0; b < bandCount; b++) {
          const y0 = Math.floor(Math.random() * H);
          const dh = Math.random() < 0.6
            ? 2 + Math.floor(Math.random() * 6)
            : 8 + Math.floor(Math.random() * (compact ? 10 : 22));
          const dir = Math.random() < 0.5 ? -1 : 1;
          const shiftX = dir * Math.round((4 + Math.random() * (compact ? 7 : 22)) * env);
          const rgbDx =
            Math.round((4 + Math.random() * (compact ? 5 : 10)) * env) * (Math.random() < 0.25 ? -1 : 1);
          const yEnd = Math.min(H, y0 + dh);
          for (let y = y0; y < yEnd; y++) {
            rowShiftX[y] = shiftX;
            rowRgbDx[y] = rgbDx;
          }
        }

        if (srcData) {
          for (let y = 0; y < H; y++) {
            const shift = rowShiftX[y];
            const rgb = rowRgbDx[y];
            const rowBase = y * W;
            for (let x = 0; x < W; x++) {
              let rx = x + shift - rgb;
              let gx = x + shift;
              let bx = x + shift + rgb;
              if (rx < 0) rx = 0;
              else if (rx >= W) rx = W - 1;
              if (gx < 0) gx = 0;
              else if (gx >= W) gx = W - 1;
              if (bx < 0) bx = 0;
              else if (bx >= W) bx = W - 1;
              const dstIdx = (rowBase + x) * 4;
              dst[dstIdx] = srcData[(rowBase + rx) * 4];
              dst[dstIdx + 1] = srcData[(rowBase + gx) * 4 + 1];
              dst[dstIdx + 2] = srcData[(rowBase + bx) * 4 + 2];
              dst[dstIdx + 3] = 255;
            }
          }
          ctx.putImageData(dstImageData, 0, 0);
        } else {
          ctx.clearRect(0, 0, W, H);
          if (imageReady && loadedImg) {
            const natW = loadedImg.naturalWidth || loadedImg.width || W;
            const natH = loadedImg.naturalHeight || loadedImg.height || H;
            const scale = Math.max(W / natW, H / natH);
            const dw = natW * scale;
            const dh = natH * scale;
            const dx = (W - dw) / 2;
            const dy = (H - dh) / 2;
            for (let y = 0; y < H; y += 6) {
              const sliceH = Math.min(6, H - y);
              ctx.save();
              ctx.beginPath();
              ctx.rect(0, y, W, sliceH);
              ctx.clip();
              ctx.drawImage(loadedImg, dx + rowShiftX[y], dy, dw, dh);
              ctx.restore();
            }
          }
        }

        // Overlay flickering translucent Rhine-palette decorative bars
        const barCount = Math.max(2, Math.round((compact ? 4 : 7 + Math.random() * 4) * env));
        for (let i = 0; i < barCount; i++) {
          const h =
            Math.random() < 0.55
              ? 2 + Math.floor(Math.random() * 4)
              : 6 + Math.floor(Math.random() * (compact ? 5 : 10));
          const w = Math.round(W * (0.16 + Math.random() * 0.5));
          const edgeSnap = Math.random();
          const x =
            edgeSnap < 0.2
              ? 0
              : edgeSnap < 0.38
                ? W - w
                : Math.floor(Math.random() * Math.max(1, W - w));
          const y = Math.floor(Math.random() * Math.max(1, H - h));
          const color = RHINE_BAR_COLORS[Math.floor(Math.random() * RHINE_BAR_COLORS.length)];
          ctx.fillStyle = color;
          ctx.fillRect(x, y, w, h);

          // Stepped companion block (~30% of bars)
          if (!compact && Math.random() < 0.3) {
            const w2 = 12 + Math.floor(Math.random() * 20);
            const h2 = Math.max(2, Math.round(h * 0.65));
            const x2 = Math.min(W - w2, Math.max(0, x + w - Math.round(w2 * 0.45)));
            const y2 = y + h + h2 < H ? y + h : Math.max(0, y - h2);
            ctx.fillRect(x2, y2, w2, h2);
          }
        }
      }

      rafId = window.requestAnimationFrame(renderFrame);
    };

    rafId = window.requestAnimationFrame(renderFrame);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
      ctx?.clearRect(0, 0, W, H);
    };
  }, [glitchKey, avatarUrl, compact]);

  return (
    <div
      className="relative h-full w-full"
      data-glitch-active={burstActive ? 'true' : 'false'}
    >
      {avatarUrl ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={avatarUrl}
          alt={alt}
          data-testid={compact ? undefined : 'operator-avatar-image'}
          className="h-full w-full object-cover transition-[filter] duration-300"
          style={{
            filter: denied
              ? 'grayscale(0.65) contrast(1.18) brightness(0.76)'
              : 'saturate(0.92) contrast(1.04)',
          }}
        />
      ) : (
        <RhineDefaultAvatar denied={denied} label={alt} className="h-full w-full" />
      )}

      <div
        data-testid={!compact && burstActive ? 'avatar-glitch-overlay' : undefined}
        aria-hidden="true"
        className={
          burstActive
            ? 'pointer-events-none absolute inset-0 z-20 overflow-hidden'
            : 'pointer-events-none hidden'
        }
      >
        <canvas
          ref={canvasRef}
          data-testid={!compact && burstActive ? 'avatar-glitch-canvas' : undefined}
          aria-hidden="true"
          className="block h-full w-full"
        />
      </div>
    </div>
  );
}

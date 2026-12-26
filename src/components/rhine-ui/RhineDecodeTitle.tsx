'use client';

import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { cn } from '@/lib/utils/utils';

const HALFWIDTH_GLYPHS = 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789/+-_#';
const NARROW_GLYPHS = '1ILJTF/|!:-';
const FULLWIDTH_GLYPHS = 'ＡＢＣＤＥＦＧＨＪＫＬＭＮＰＱＲＳＴＵＶＷＸＹＺ０１２３４５６７８９／＋－＿＃';
const GEOMETRIC_GLYPHS = '●〇□■';
const GROW_TAIL = 3;

function isWideCjkChar(code: number): boolean {
  return (
    (code >= 0x2e80 && code <= 0x9fff) ||
    (code >= 0xf900 && code <= 0xfaff) ||
    (code >= 0xff01 && code <= 0xff60) ||
    (code >= 0xac00 && code <= 0xd7af)
  );
}

function pickHalfGlyph(ch: string): string {
  if (/[iIl1tfj|!.,:;-]/.test(ch)) {
    return NARROW_GLYPHS[Math.floor(Math.random() * NARROW_GLYPHS.length)];
  }
  return HALFWIDTH_GLYPHS[Math.floor(Math.random() * HALFWIDTH_GLYPHS.length)];
}

function pickFullGlyph(): string {
  if (Math.random() < 0.1) {
    return GEOMETRIC_GLYPHS[Math.floor(Math.random() * GEOMETRIC_GLYPHS.length)];
  }
  return FULLWIDTH_GLYPHS[Math.floor(Math.random() * FULLWIDTH_GLYPHS.length)];
}

function makeScrambled(text: string, settledCount: number, scrambleAll: boolean): string {
  let out = '';
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (i < settledCount || /\s/.test(ch)) {
      out += ch;
    } else if (scrambleAll && isWideCjkChar(ch.charCodeAt(0))) {
      out += pickFullGlyph();
    } else if (/[A-Za-z0-9]/.test(ch)) {
      out += pickHalfGlyph(ch);
    } else {
      out += ch;
    }
  }
  return out;
}

function makeGrowScrambled(text: string, progress: number, scrambleAll: boolean): string {
  const totalSlots = text.length + GROW_TAIL;
  const cursor = Math.floor(progress * totalSlots);
  const solid = Math.max(0, Math.min(text.length, cursor - GROW_TAIL));
  const headEnd = Math.min(text.length, cursor);
  let out = text.slice(0, solid);
  for (let i = solid; i < headEnd; i += 1) {
    const ch = text[i];
    if (/\s/.test(ch)) {
      out += ch;
    } else if (scrambleAll && isWideCjkChar(ch.charCodeAt(0))) {
      out += pickFullGlyph();
    } else if (/[A-Za-z0-9]/.test(ch)) {
      out += pickHalfGlyph(ch);
    } else {
      out += pickHalfGlyph(ch);
    }
  }
  return out;
}

interface RhineDecodeTitleProps {
  text: string;
  duration?: number;
  delayMs?: number;
  scrambleAll?: boolean;
  lockLayout?: boolean;
  replayOnHover?: boolean;
  /** 'scramble' replaces full length in place; 'grow-right' grows scrambled chars rightward while decoding from left */
  mode?: 'scramble' | 'grow-right';
  className?: string;
}

/**
 * Endfield x Rhine Lab cipher-decode readout.
 * Always locks exact final bounding box (`relative inline-block` + `absolute inset-0` overlay)
 * so glyph width differences NEVER widen or reflow mobile/desktop layouts.
 */
export function RhineDecodeTitle({
  text,
  duration = 480,
  delayMs = 0,
  scrambleAll = false,
  lockLayout = true,
  replayOnHover = false,
  mode = 'scramble',
  className,
}: RhineDecodeTitleProps) {
  const [decoded, setDecoded] = useState<string | null>(null);
  const [settledLines, setSettledLines] = useState<number>(1);
  const measureRef = useRef<HTMLSpanElement | null>(null);
  const hoverRafRef = useRef<number>(0);

  // Measure the settled final text's exact line count BEFORE scramble starts so single-line
  // badges/titles stay strictly `nowrap` and multi-line titles stay clamped to their exact settled lines.
  useLayoutEffect(() => {
    const el = measureRef.current;
    if (!el || !lockLayout || typeof window === 'undefined') return;
    const cs = window.getComputedStyle(el);
    const lh = Number.parseFloat(cs.lineHeight);
    const fs = Number.parseFloat(cs.fontSize) || 14;
    const effectiveLineHeight = Number.isFinite(lh) && lh > 0 ? lh : fs * 1.3;
    const rect = el.getBoundingClientRect();
    if (rect.height > 0 && effectiveLineHeight > 0) {
      const lines = Math.max(1, Math.round(rect.height / effectiveLineHeight));
      setSettledLines(lines);
    }
  }, [lockLayout, text]);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }

    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion || !text || duration <= 0) {
      return;
    }

    let rafId = 0;
    const startTime = performance.now();
    let lastFrameAt = 0;

    const tick = (now: number) => {
      const elapsed = now - startTime;
      if (elapsed < delayMs) {
        if (!lastFrameAt || now - lastFrameAt >= 48) {
          lastFrameAt = now;
          setDecoded(mode === 'grow-right' ? '' : makeScrambled(text, 0, scrambleAll));
        }
        rafId = window.requestAnimationFrame(tick);
        return;
      }

      const activeElapsed = elapsed - delayMs;
      const progress = Math.min(1, activeElapsed / duration);
      if (progress >= 1) {
        setDecoded(null);
        return;
      }

      if (!lastFrameAt || now - lastFrameAt >= 28) {
        lastFrameAt = now;
        if (mode === 'grow-right') {
          setDecoded(makeGrowScrambled(text, progress, scrambleAll));
        } else {
          const settledCount = Math.floor(progress * text.length);
          setDecoded(makeScrambled(text, settledCount, scrambleAll));
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);

    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [delayMs, duration, mode, scrambleAll, text]);

  useEffect(() => {
    return () => {
      if (hoverRafRef.current) {
        window.cancelAnimationFrame(hoverRafRef.current);
      }
    };
  }, []);

  const handlePointerEnter = useCallback(() => {
    if (!replayOnHover || typeof window === 'undefined' || !text) return;
    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) return;

    if (hoverRafRef.current) {
      window.cancelAnimationFrame(hoverRafRef.current);
    }

    const hoverDuration = 340;
    const hoverStart = performance.now();
    let lastTick = 0;
    const step = (now: number) => {
      const progress = Math.min(1, (now - hoverStart) / hoverDuration);
      if (progress >= 1) {
        setDecoded(null);
        hoverRafRef.current = 0;
        return;
      }
      if (!lastTick || now - lastTick >= 28) {
        lastTick = now;
        const settledCount = Math.floor(progress * text.length);
        setDecoded(makeScrambled(text, settledCount, scrambleAll));
      }
      hoverRafRef.current = window.requestAnimationFrame(step);
    };
    hoverRafRef.current = window.requestAnimationFrame(step);
  }, [replayOnHover, scrambleAll, text]);

  if (!lockLayout) {
    return (
      <span
        onPointerEnter={replayOnHover ? handlePointerEnter : undefined}
        className={className}
        aria-label={decoded !== null ? text : undefined}
      >
        {decoded ?? text}
      </span>
    );
  }

  // Strictly lock width, height & exact settled line count to the final `text` via an `absolute inset-0` overlay:
  // single-line tags/titles force `whiteSpace: nowrap` during scramble; multi-line titles clamp to `settledLines`
  // so glyph width changes NEVER cause wrapping jumps, tag width shifts, or vertical page jitter!
  const overlayStyle: React.CSSProperties =
    settledLines <= 1
      ? { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'clip' }
      : {
          display: '-webkit-box',
          WebkitBoxOrient: 'vertical',
          WebkitLineClamp: settledLines,
          overflow: 'hidden',
          whiteSpace: 'inherit',
        };

  return (
    <span
      onPointerEnter={replayOnHover ? handlePointerEnter : undefined}
      className={cn('relative inline-block max-w-full align-baseline', className)}
      aria-label={decoded !== null ? text : undefined}
    >
      <span
        ref={measureRef}
        aria-hidden={decoded !== null ? 'true' : undefined}
        className={cn(decoded !== null && 'pointer-events-none invisible select-none')}
      >
        {text}
      </span>
      {decoded !== null ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden [text-align:inherit]"
          style={overlayStyle}
        >
          {decoded}
        </span>
      ) : null}
    </span>
  );
}

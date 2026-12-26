'use client';

import React, { useEffect, useState } from 'react';
import { cn } from '@/lib/utils/utils';

const HALF_GLYPHS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789#%&*+=/<>';
const FULL_GLYPHS = 'ＡＢＣＤＥＦＧＨＪＫＬＭＮＰＱＲＳＴＵＶＷＸＹＺ０１２３４５６７８９／＋－＿＃';
const GEO_GLYPHS = '●〇□■';
const TAIL = 3;

interface DecodeTextProps {
  text: string;
  duration?: number;
  delayMs?: number;
  replay?: number | string;
  ghostColor?: string;
  lockLayout?: boolean;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Left-to-right grow-and-decode readout:
 * Scrambled characters extend rightward while left-side characters settle sequentially into final text.
 * Uses an absolute overlay over an invisible static layout box so multi-line blocks never shift height or width.
 */
export function DecodeText({
  text,
  duration = 0,
  delayMs = 0,
  replay = 0,
  ghostColor = 'var(--rl-faint)',
  lockLayout = true,
  className,
  style,
}: DecodeTextProps) {
  const animKey = `${text}::${String(replay)}::${delayMs}`;
  const [state, setState] = useState<{ key: string; shown: string; tail: string; done: boolean } | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined' || !text) {
      return;
    }

    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    if (reducedMotion) {
      return;
    }

    const total = duration || Math.min(720, Math.max(260, 20 * text.length + 140));
    const t0 = performance.now();
    let rafId = 0;

    const step = (now: number) => {
      const elapsed = now - t0;
      if (elapsed < delayMs) {
        setState({ key: animKey, shown: '', tail: '', done: false });
        rafId = window.requestAnimationFrame(step);
        return;
      }
      const p = Math.min(1, (elapsed - delayMs) / total);
      if (p >= 1) {
        setState({ key: animKey, shown: text, tail: '', done: true });
        return;
      }
      const n = Math.floor(p * (text.length + TAIL));
      const solid = Math.max(0, Math.min(text.length, n - TAIL));
      let g = '';
      for (let i = solid; i < Math.min(text.length, n); i += 1) {
        const ch = text[i];
        if (/\s/.test(ch)) {
          g += ch;
        } else if (ch.charCodeAt(0) > 127) {
          const seed = (i * 7 + Math.floor(now / 45) * 13 + ch.charCodeAt(0)) % 100;
          g +=
            seed < 10
              ? GEO_GLYPHS[seed % GEO_GLYPHS.length]
              : FULL_GLYPHS[seed % FULL_GLYPHS.length];
        } else {
          g += HALF_GLYPHS[(i * 7 + Math.floor(now / 45) * 13 + ch.charCodeAt(0)) % HALF_GLYPHS.length];
        }
      }
      setState({ key: animKey, shown: text.slice(0, solid), tail: g, done: false });
      rafId = window.requestAnimationFrame(step);
    };

    rafId = window.requestAnimationFrame(step);
    return () => {
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [animKey, delayMs, duration, text]);

  const active = state && state.key === animKey && !state.done ? state : null;

  if (!lockLayout) {
    return (
      <span className={className} style={style}>
        {active ? active.shown : text}
        {active?.tail ? <span style={{ color: ghostColor }}>{active.tail}</span> : null}
      </span>
    );
  }

  return (
    <span className={cn('relative inline-block max-w-full align-baseline', className)} style={style}>
      <span
        aria-hidden={active ? 'true' : undefined}
        className={cn(active && 'pointer-events-none invisible select-none')}
      >
        {text}
      </span>
      {active ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 overflow-hidden text-left"
        >
          {active.shown}
          {active.tail ? <span style={{ color: ghostColor }}>{active.tail}</span> : null}
        </span>
      ) : null}
    </span>
  );
}

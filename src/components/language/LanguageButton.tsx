'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { useLanguage } from '@/contexts/LanguageContext';

// Emil Kowalski strong ease-out cubic-bezier(0.23, 1, 0.32, 1)
function easeOutStrong(t: number): number {
  const u = 1 - Math.max(0, Math.min(1, t));
  return 1 - u * u * u;
}

const ORBIT_DURATION_MS = 420;
const ORBIT_RADIUS = 5.4;

/**
 * Clockwise orbital 文 / A language toggle icon:
 * - Chinese ('zh'): 文 sits top-left (-135deg), A sits bottom-right (+45deg)
 * - English ('en'): A sits top-left (-135deg), 文 sits bottom-right (+45deg)
 * - On toggle: both glyphs orbit strictly CLOCKWISE (+180deg) along a shared circular path
 *   and gently scale down mid-arc to avoid overlapping, returning to full scale on landing.
 */
function RhineOrbitLangIcon({ language }: { language: 'zh' | 'en' }) {
  // Angle in degrees for 文 (A is always +180deg opposite on the same circle)
  const [wenAngleDeg, setWenAngleDeg] = useState<number>(() => (language === 'zh' ? 225 : 45));
  const [glyphScale, setGlyphScale] = useState<number>(1);
  const prevLangRef = useRef<'zh' | 'en'>(language);
  const currentAngleRef = useRef<number>(language === 'zh' ? 225 : 45);
  const rafRef = useRef<number>(0);

  useEffect(() => {
    if (prevLangRef.current === language) return;
    prevLangRef.current = language;

    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    const startDeg = currentAngleRef.current;
    // Always advance +180deg clockwise (in SVG coordinates, increasing angle moves clockwise!)
    const targetDeg = startDeg + 180;

    if (reduced || typeof window === 'undefined') {
      currentAngleRef.current = targetDeg % 360;
      const raf = window.requestAnimationFrame(() => {
        setWenAngleDeg(currentAngleRef.current);
        setGlyphScale(1);
      });
      return () => window.cancelAnimationFrame(raf);
    }

    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
    }

    const t0 = performance.now();
    const tick = (now: number) => {
      const p = Math.min(1, (now - t0) / ORBIT_DURATION_MS);
      const eased = easeOutStrong(p);
      const deg = startDeg + 180 * eased;
      currentAngleRef.current = deg;
      // Smoothly shrink mid-orbit to 0.68x so 文 & A never intersect, returning to 1.0x on finish
      const scale = 1 - 0.32 * Math.sin(Math.PI * eased);

      setWenAngleDeg(deg);
      setGlyphScale(scale);

      if (p < 1) {
        rafRef.current = window.requestAnimationFrame(tick);
      } else {
        currentAngleRef.current = targetDeg % 360;
        setWenAngleDeg(currentAngleRef.current);
        setGlyphScale(1);
        rafRef.current = 0;
      }
    };

    rafRef.current = window.requestAnimationFrame(tick);
    return () => {
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, [language]);

  const wenRad = (wenAngleDeg * Math.PI) / 180;
  const aRad = ((wenAngleDeg + 180) * Math.PI) / 180;
  const wenX = 12 + Math.cos(wenRad) * ORBIT_RADIUS;
  const wenY = 12 + Math.sin(wenRad) * ORBIT_RADIUS;
  const aX = 12 + Math.cos(aRad) * ORBIT_RADIUS;
  const aY = 12 + Math.sin(aRad) * ORBIT_RADIUS;

  return (
    <svg
      viewBox="0 0 24 24"
      className="h-4 w-4 overflow-visible sm:h-[1.15rem] sm:w-[1.15rem]"
      aria-hidden="true"
      data-no-lang-morph="true"
    >
      {/* Subtle orbital ring guide visible during transition */}
      <circle
        cx="12"
        cy="12"
        r={ORBIT_RADIUS}
        fill="none"
        stroke="currentColor"
        strokeWidth="0.7"
        strokeDasharray="1.5 2.5"
        opacity={glyphScale < 0.99 ? 0.35 : 0}
      />
      <g transform={`translate(${wenX.toFixed(2)} ${wenY.toFixed(2)}) scale(${glyphScale.toFixed(3)})`}>
        <text
          x="0"
          y="0.5"
          textAnchor="middle"
          dominantBaseline="central"
          fill="currentColor"
          fontSize="11.2"
          fontWeight="700"
          style={{ fontFamily: "'SimplifiedChineseHW', sans-serif" }}
        >
          文
        </text>
      </g>
      <g transform={`translate(${aX.toFixed(2)} ${aY.toFixed(2)}) scale(${glyphScale.toFixed(3)})`}>
        <text
          x="0"
          y="0.5"
          textAnchor="middle"
          dominantBaseline="central"
          fill="currentColor"
          fontSize="11.4"
          fontWeight="700"
          style={{ fontFamily: "'Novecento Wide', 'Frutiger', sans-serif" }}
        >
          A
        </text>
      </g>
    </svg>
  );
}

export function LanguageButton() {
  const { language, setLanguage } = useLanguage();

  const toggleLanguage = () => {
    setLanguage(language === 'zh' ? 'en' : 'zh');
  };

  return (
    <Button
      variant="ghost"
      size="icon"
      data-sfx="toggle"
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleLanguage();
      }}
      className="h-7 w-7 shrink-0 rounded-xs border border-transparent text-muted-foreground hover:border-border hover:bg-accent hover:text-foreground sm:h-9 sm:w-9"
      title={language === 'zh' ? '切换到英文' : 'Switch to Chinese'}
    >
      <RhineOrbitLangIcon language={language === 'en' ? 'en' : 'zh'} />
      <span className="sr-only">{language === 'zh' ? '切换到英文' : 'Switch to Chinese'}</span>
    </Button>
  );
}

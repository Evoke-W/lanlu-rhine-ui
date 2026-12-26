'use client';

import { type SVGProps } from 'react';
import { useRhineAppearance } from '@/contexts/RhineAppearanceContext';

export type LogoProps = SVGProps<SVGSVGElement>;

export function Logo({
  className = '',
  ...props
}: LogoProps) {
  const { cornerMetrics } = useRhineAppearance();
  const outerRx = cornerMetrics.logoRx;
  const innerRx = Math.max(0, outerRx - 1.5);

  return (
    <svg
      {...props}
      viewBox="0 0 32 32"
      xmlns="http://www.w3.org/2000/svg"
      fill="none"
      className={className}
    >
      <rect
        width="32"
        height="32"
        x="0"
        y="0"
        rx={outerRx}
        className="fill-primary"
      />
      <rect
        x="2.5"
        y="2.5"
        width="27"
        height="27"
        rx={innerRx}
        stroke="currentColor"
        className="text-primary-foreground/25"
        strokeWidth="0.75"
      />
      <rect x="4" y="4" width="3.5" height="3.5" className="fill-rhine-accent" />
      <circle
        cx="11.5"
        cy="16.5"
        r="5.2"
        className="stroke-primary-foreground"
        strokeWidth="2.4"
      />
      <circle
        cx="20.5"
        cy="16.5"
        r="5.2"
        className="stroke-primary-foreground"
        strokeWidth="2.4"
      />
      <circle cx="11.5" cy="16.5" r="1.5" className="fill-rhine-orange" />
      <circle cx="20.5" cy="16.5" r="1.5" className="fill-primary-foreground" />
    </svg>
  );
}

'use client';

import React from 'react';

interface RhineWarningPlateProps {
  visible: boolean;
  attempts: number;
  replay: number;
  reason: string;
}

export function RhineWarningPlate({
  visible,
  attempts,
  replay,
  reason,
}: RhineWarningPlateProps) {
  if (!visible) return null;

  const formattedReason = (reason || 'AUTHENTICATION FAILED').trim();
  const rows = [
    formattedReason,
    'ILLICIT ACCESS DETECTED',
    `PERMISSION DENIED · ATTEMPT ${String(Math.max(1, attempts)).padStart(2, '0')}`,
    'AWAITING RE-AUTHORIZATION',
  ];

  return (
    <div
      data-testid="rhine-warning-plate"
      role="status"
      aria-live="polite"
      className="pointer-events-none relative w-[330px] sm:w-[372px]"
    >
      <div
        className="pointer-events-none absolute -inset-x-24 -inset-y-20"
        style={{
          background:
            'radial-gradient(closest-side, rgba(5, 5, 6, 0.92) 50%, transparent)',
        }}
      />
      <div
        className="relative flex flex-col items-center px-6 pb-5 pt-6"
        style={{
          background: '#060607',
          border: '1px solid rgba(255, 123, 0, 0.36)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.72)',
        }}
      >
        <svg
          className="rl-tri-blink"
          width="30"
          height="27"
          viewBox="0 0 30 27"
          fill="none"
          aria-hidden="true"
        >
          <path d="M15 1 L29 26 L1 26 Z" stroke="#ff7b00" strokeWidth="2" strokeLinejoin="miter" />
          <rect x="14" y="9" width="2" height="9" fill="#ff7b00" />
          <rect x="14" y="20" width="2" height="2" fill="#ff7b00" />
        </svg>

        <div
          className="mt-3.5 flex h-[44px] w-full max-w-[300px] items-center justify-between text-[26px] font-bold tracking-[0.14em]"
          style={{
            border: '2px solid #ff7b00',
            color: '#ff7b00',
          }}
        >
          <span className="h-full w-[9px]" style={{ background: '#ff7b00' }} />
          <span>WARNING</span>
          <span className="h-full w-[9px]" style={{ background: '#ff7b00' }} />
        </div>

        <div key={replay} className="mt-3.5 flex w-full max-w-[300px] flex-col gap-1.5">
          {rows.map((row, idx) => {
            const isLast = idx === rows.length - 1;
            return (
              <div
                key={`${idx}-${row}`}
                className="rl-warn-row flex items-center justify-between gap-3 text-[10px] font-medium tracking-[0.08em]"
                style={{
                  animationDelay: `${160 + idx * 140}ms`,
                  color: isLast ? '#ff7b00' : '#cfcdc8',
                  fontFamily: idx === 0 ? 'var(--rl-display)' : 'var(--rl-mono)',
                }}
              >
                <span className="truncate">{row}</span>
                <span
                  className="h-2 w-2 shrink-0"
                  style={{
                    border: '1px solid currentColor',
                    background: isLast ? '#ff7b00' : 'transparent',
                  }}
                />
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

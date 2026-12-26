'use client';

import React from 'react';

export function RhineSubtitle({ zh, en, exiting = false }: { zh: string; en: string; exiting?: boolean }) {
  return (
    <div
      key={`${zh}::${en}`}
      data-testid="rhine-subtitle"
      className={`rl-subtitle-in flex flex-col items-center gap-1 text-center select-none ${
        exiting ? 'rl-exit-down-fade' : ''
      }`}
    >
      <div
        className="text-[16px] font-medium tracking-[0.09em] sm:text-[20px]"
        style={{
          color: 'var(--rl-ink)',
          textShadow: '0 1px 0 color-mix(in srgb, var(--rl-card) 55%, transparent)',
        }}
      >
        {zh}
      </div>
      <div
        className="text-[9.5px] font-medium tracking-[0.18em] uppercase sm:text-[11px]"
        style={{ color: 'var(--rl-mute)', fontFamily: 'var(--rl-mono)' }}
      >
        {en}
      </div>
    </div>
  );
}

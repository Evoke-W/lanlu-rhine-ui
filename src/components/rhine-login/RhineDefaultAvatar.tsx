'use client';

import React from 'react';

interface RhineDefaultAvatarProps {
  denied?: boolean;
  label?: string;
  className?: string;
}

function resolveOperatorInitial(label?: string): string {
  const cleaned = String(label || '').trim();
  if (!cleaned) return 'RL';
  const upper = cleaned.toUpperCase();
  if (
    upper === 'UNIDENTIFIED' ||
    upper === 'OPERATOR' ||
    upper === 'GUEST' ||
    upper === 'RHINE OPERATOR'
  ) {
    return 'RL';
  }
  const chars = Array.from(cleaned);
  return chars.slice(0, 2).join('').toUpperCase();
}

/**
 * Rhine Lab Operator default avatar emblem (matching the offline terminal operator badge style).
 * Rendered automatically whenever an account has no uploaded avatar image.
 */
export function RhineDefaultAvatar({ denied = false, label, className }: RhineDefaultAvatarProps) {
  const accent = denied ? '#ff7b00' : '#b9e432';
  const initial = resolveOperatorInitial(label);

  return (
    <svg
      data-testid="operator-default-avatar"
      viewBox="0 0 240 240"
      preserveAspectRatio="xMidYMid slice"
      className={className}
      role="img"
      aria-label="Rhine Operator Default Avatar"
    >
      <rect width="240" height="240" fill="#15171a" />
      <circle
        cx="120"
        cy="114"
        r="92"
        fill="none"
        stroke={accent}
        strokeWidth="3"
        strokeDasharray="10 6"
      />
      <circle
        cx="120"
        cy="114"
        r="68"
        fill="#1f2328"
        stroke="#f2f0eb"
        strokeOpacity="0.2"
      />
      <text
        x="120"
        y="129"
        textAnchor="middle"
        fontFamily="sans-serif"
        fontSize={initial.length > 1 && /[\u4e00-\u9fff]/.test(initial) ? '44' : '52'}
        fontWeight="800"
        fill={accent}
      >
        {initial}
      </text>
      <rect x="40" y="190" width="160" height="24" fill={accent} />
      <text
        x="120"
        y="206"
        textAnchor="middle"
        fontFamily="var(--rl-mono, monospace)"
        fontSize="11"
        fontWeight="700"
        letterSpacing="1.2"
        fill="#111214"
      >
        {denied ? 'ACCESS DENIED' : 'RHINE OPERATOR'}
      </text>
    </svg>
  );
}

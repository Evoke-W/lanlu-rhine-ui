'use client';

import React, { useEffect, useRef, useState } from 'react';
import { RhineMobius2DLogo } from '@/components/rhine-ui/RhineMobiusLogos';

interface RhinePasswordBarProps {
  inputId: string;
  inputName?: string;
  inputType?: 'password' | 'text';
  value: string;
  onChange: (value: string) => void;
  onKeyEvent?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  onSubmitClick?: () => void;
  placeholder: string;
  submitLabel: string;
  busyLabel?: string;
  busy?: boolean;
  disabled?: boolean;
  submitDisabled?: boolean;
  denials?: number;
  autoComplete?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
  autoCapitalize?: string;
  ariaLabel?: string;
}

const CELL_PITCH = 20;

export function RhinePasswordBar({
  inputId,
  inputName,
  inputType = 'password',
  value,
  onChange,
  onKeyEvent,
  onSubmitClick,
  placeholder,
  submitLabel,
  busyLabel = 'PENDING',
  busy = false,
  disabled = false,
  submitDisabled = false,
  denials = 0,
  autoComplete = 'current-password',
  inputMode,
  autoCapitalize,
  ariaLabel,
}: RhinePasswordBarProps) {
  const fieldRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [focused, setFocused] = useState(false);
  const [fieldWidth, setFieldWidth] = useState(340);

  useEffect(() => {
    const el = fieldRef.current;
    if (!el || typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver((entries) => {
      for (const entry of entries) {
        if (entry.contentRect.width > 0) {
          setFieldWidth(entry.contentRect.width);
        }
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const fitCount = Math.max(1, Math.floor((fieldWidth - 48) / CELL_PITCH));
  const hiddenCount = Math.max(0, value.length - fitCount);
  const visibleCount = value.length - hiddenCount;
  const cells = Array.from({ length: visibleCount }, (_, i) => hiddenCount + i);

  return (
    <div
      key={denials > 0 ? `shake-${denials}` : 'steady'}
      className={`rl-slab rl-r-control overflow-hidden ${denials > 0 ? 'rl-slab-shake' : ''}`}
      onMouseDown={(e) => {
        const target = e.target as HTMLElement;
        if (target.closest('button')) return;
        if (target.tagName !== 'INPUT') {
          e.preventDefault();
          inputRef.current?.focus();
        }
      }}
    >
      <div
        ref={fieldRef}
        className="relative mx-4 flex flex-1 items-center overflow-hidden sm:mx-5"
      >
        <input
          ref={inputRef}
          id={inputId}
          name={inputName || inputId}
          type={inputType}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={onKeyEvent}
          onKeyUp={onKeyEvent}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          disabled={disabled || busy}
          autoComplete={autoComplete}
          inputMode={inputMode}
          autoCapitalize={autoCapitalize}
          autoCorrect="off"
          spellCheck={false}
          aria-label={ariaLabel || placeholder}
          className="absolute inset-0 z-10 h-full w-full cursor-text border-0 bg-transparent text-[16px] text-transparent caret-transparent opacity-0 outline-none"
        />

        {value.length === 0 ? (
          <span
            data-testid={`${inputId}-placeholder`}
            className={`pointer-events-none absolute top-1/2 -translate-y-1/2 truncate text-[15px] font-medium tracking-[0.14em] transition-[left,opacity] duration-150 sm:text-[17px] ${
              focused ? 'opacity-100' : 'opacity-85'
            }`}
            style={{
              left: focused ? '10px' : '0px',
              right: '0px',
              color: '#a8a49c',
              fontFamily: 'var(--rl-mono)',
            }}
          >
            {placeholder}
          </span>
        ) : null}

        <div className="pointer-events-none flex items-center gap-[8px]">
          {cells.map((idx) => (
            <span key={idx} className="rl-cell" />
          ))}
          {focused && !busy && !disabled ? (
            <span className={`rl-caret ${value.length > 0 ? '-ml-[3px]' : ''}`} />
          ) : null}
        </div>

        {hiddenCount > 0 ? (
          <span
            className="pointer-events-none absolute right-0 text-[11px] font-semibold"
            style={{ color: '#8f8c85', fontFamily: 'var(--rl-mono)' }}
          >
            +{hiddenCount}
          </span>
        ) : null}
      </div>

      <button
        type={onSubmitClick ? 'button' : 'submit'}
        disabled={busy || disabled || submitDisabled}
        onClick={onSubmitClick}
        className="rl-r-chip group relative z-20 m-[6px] flex min-w-[112px] cursor-pointer items-center justify-between gap-2 px-3.5 text-[12px] font-bold tracking-[0.14em] transition-colors disabled:cursor-not-allowed disabled:opacity-45 sm:min-w-[126px] sm:px-4"
        style={{
          background: busy ? 'var(--rl-orange)' : '#1d1e20',
          color: busy ? '#111214' : '#f4f3f0',
        }}
        onMouseEnter={(e) => {
          if (busy || disabled || submitDisabled) return;
          e.currentTarget.style.background = 'var(--rl-orange)';
          e.currentTarget.style.color = '#111214';
        }}
        onMouseLeave={(e) => {
          if (busy) return;
          e.currentTarget.style.background = '#1d1e20';
          e.currentTarget.style.color = '#f4f3f0';
        }}
      >
        <span className="truncate">{busy ? busyLabel : submitLabel}</span>
        {busy ? (
          <RhineMobius2DLogo width={28} surface="obsidian" accent="orange" active />
        ) : (
          <svg
            width="16"
            height="12"
            viewBox="0 0 16 12"
            aria-hidden="true"
            className="shrink-0 fill-[var(--rl-orange)] transition-colors group-hover:fill-[#111214]"
          >
            <rect y="5" width="15" height="2" />
            <rect x="9" y="1" width="7" height="2" transform="rotate(45 9 2)" />
            <rect x="9" y="9" width="7" height="2" transform="rotate(-45 9 10)" />
          </svg>
        )}
      </button>

      <span
        className="pointer-events-none absolute bottom-0 left-0 h-[3px] transition-[width] duration-300"
        style={{
          width: focused ? '100%' : '0%',
          background: 'var(--rl-accent)',
        }}
      />
    </div>
  );
}

'use client';

import React from 'react';
import { X } from 'lucide-react';

interface RhineWarningToastProps {
  message: string;
  variant?: 'error' | 'warning';
  onDismiss?: () => void;
}

export function RhineWarningToast({
  message,
  variant = 'error',
  onDismiss,
}: RhineWarningToastProps) {
  const isError = variant === 'error';
  const titleText = isError ? 'WARNING' : 'CAUTION';
  const subCode = isError ? 'SYSTEM FAULT // EXCEPTION DETECTED' : 'SYSTEM NOTICE // ATTENTION REQUIRED';

  return (
    <div
      data-testid="rhine-warning-toast"
      role="alert"
      className="pointer-events-auto relative w-[min(360px,calc(100vw-2rem))] select-text"
      style={{
        background: '#060607',
        border: '1px solid rgba(255, 123, 0, 0.55)',
        boxShadow: '0 20px 52px rgba(0, 0, 0, 0.68)',
      }}
    >
      <div className="flex items-start justify-between gap-2 px-4 pb-3 pt-3.5">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex items-center gap-2.5">
            <svg
              className="rl-tri-blink shrink-0"
              width="22"
              height="20"
              viewBox="0 0 30 27"
              fill="none"
              aria-hidden="true"
            >
              <path d="M15 1 L29 26 L1 26 Z" stroke="#ff7b00" strokeWidth="2.2" strokeLinejoin="miter" />
              <rect x="14" y="9" width="2" height="9" fill="#ff7b00" />
              <rect x="14" y="20" width="2" height="2" fill="#ff7b00" />
            </svg>

            <div
              className="flex h-[28px] flex-1 items-center justify-between text-[15px] font-extrabold tracking-[0.16em]"
              style={{
                border: '2px solid #ff7b00',
                color: '#ff7b00',
              }}
            >
              <span className="h-full w-[6px]" style={{ background: '#ff7b00' }} />
              <span>{titleText}</span>
              <span className="h-full w-[6px]" style={{ background: '#ff7b00' }} />
            </div>
          </div>

          <div
            className="text-xs font-medium leading-relaxed break-words"
            style={{ color: '#f2f0eb' }}
          >
            {message}
          </div>

          <div
            className="flex items-center justify-between gap-2 border-t pt-1.5 font-mono text-[9.5px] font-semibold tracking-[0.08em]"
            style={{
              borderColor: 'rgba(255, 123, 0, 0.28)',
              color: '#ff7b00',
            }}
          >
            <span className="truncate">{subCode}</span>
            <span
              className="h-2 w-2 shrink-0"
              style={{
                border: '1px solid #ff7b00',
                background: isError ? '#ff7b00' : 'transparent',
              }}
            />
          </div>
        </div>

        {onDismiss ? (
          <button
            type="button"
            onClick={onDismiss}
            aria-label="关闭警告提示"
            className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center text-[#cfcdc8] transition-colors hover:bg-[#ff7b00]/20 hover:text-[#ff7b00]"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        ) : null}
      </div>
    </div>
  );
}

'use client';

import React, { forwardRef, useImperativeHandle, useRef } from 'react';
import { DecodeText } from './DecodeText';
import type { ProjectedAnchors } from './types';

export interface RhineCalloutsHandle {
  updateAnchors: (anchors: ProjectedAnchors, scaleK: number) => void;
}

interface RhineCalloutsProps {
  visible: boolean;
  exiting?: boolean;
  decodeKey?: number;
  detailA: string;
  detailB: string;
}

const LA = { x: 742, y: 96 };
const LB = { x: 720, y: 852 };

export const RhineCallouts = forwardRef<RhineCalloutsHandle, RhineCalloutsProps>(
  function RhineCallouts({ visible, exiting = false, decodeKey = 0, detailA, detailB }, ref) {
    const lineARef = useRef<SVGLineElement | null>(null);
    const lineBRef = useRef<SVGLineElement | null>(null);
    const dotARef = useRef<SVGCircleElement | null>(null);
    const dotBRef = useRef<SVGCircleElement | null>(null);
    const llcRef = useRef<HTMLDivElement | null>(null);

    useImperativeHandle(
      ref,
      () => ({
        updateAnchors(anchors: ProjectedAnchors, scaleK: number) {
          const inv = scaleK > 0 ? 1 / scaleK : 1;
          const ax = anchors.a.x * inv;
          const ay = anchors.a.y * inv;
          const bx = anchors.b.x * inv;
          const by = anchors.b.y * inv;
          const cx = anchors.centre.x * inv;
          const cy = anchors.centre.y * inv;

          if (lineARef.current) {
            lineARef.current.setAttribute('x1', ax.toFixed(1));
            lineARef.current.setAttribute('y1', ay.toFixed(1));
          }
          if (dotARef.current) {
            dotARef.current.setAttribute('cx', ax.toFixed(1));
            dotARef.current.setAttribute('cy', ay.toFixed(1));
          }
          if (lineBRef.current) {
            lineBRef.current.setAttribute('x1', bx.toFixed(1));
            lineBRef.current.setAttribute('y1', by.toFixed(1));
          }
          if (dotBRef.current) {
            dotBRef.current.setAttribute('cx', bx.toFixed(1));
            dotBRef.current.setAttribute('cy', by.toFixed(1));
          }
          if (llcRef.current) {
            llcRef.current.style.left = `${(cx - 34).toFixed(1)}px`;
            llcRef.current.style.top = `${(cy - 12).toFixed(1)}px`;
          }
        },
      }),
      []
    );

    if (!visible) return null;

    return (
      <div
        data-testid="rhine-callouts"
        data-exiting={exiting ? 'true' : 'false'}
        aria-hidden="true"
        className="rl-callout-stage pointer-events-none absolute inset-0"
      >
        <svg
          width="1920"
          height="1080"
          className="absolute left-0 top-0 overflow-visible"
        >
          <line
            ref={lineARef}
            x1="1080"
            y1="290"
            x2={LA.x - 10}
            y2={LA.y + 30}
            pathLength={1}
            stroke="var(--rl-ink)"
            strokeWidth="1.2"
            className={exiting ? 'rl-callout-line-exit' : 'rl-callout-line-enter'}
            style={{ ['--rl-callout-delay' as string]: '180ms' }}
          />
          <line
            ref={lineBRef}
            x1="600"
            y1="800"
            x2={LB.x - 10}
            y2={LB.y + 30}
            pathLength={1}
            stroke="var(--rl-ink)"
            strokeWidth="1.2"
            className={exiting ? 'rl-callout-line-exit' : 'rl-callout-line-enter'}
            style={{ ['--rl-callout-delay' as string]: '250ms' }}
          />
          <circle
            ref={dotARef}
            cx="1080"
            cy="290"
            r="3.8"
            fill="var(--rl-ink)"
            className={exiting ? 'rl-callout-dot-exit' : 'rl-callout-dot-enter'}
            style={{ ['--rl-callout-delay' as string]: '20ms' }}
          />
          <circle
            ref={dotBRef}
            cx="600"
            cy="800"
            r="3.8"
            fill="var(--rl-ink)"
            className={exiting ? 'rl-callout-dot-exit' : 'rl-callout-dot-enter'}
            style={{ ['--rl-callout-delay' as string]: '90ms' }}
          />
        </svg>

        <div
          className={`rl-callout-text absolute flex flex-col gap-[3px] ${exiting ? 'rl-exit-down-fade' : ''}`}
          style={{
            left: `${LA.x}px`,
            top: `${LA.y}px`,
            color: 'var(--rl-ink)',
            ['--rl-callout-text-delay' as string]: '320ms',
          }}
        >
          <span
            className={`rl-black-bar self-start px-[5px] py-[1px] text-[7.5px] font-semibold tracking-[0.6px] ${
              exiting ? 'rl-black-bar-exit' : ''
            }`}
            style={{
              background: 'var(--rl-ink)',
              color: 'var(--rl-ink-inverse)',
              ['--rl-bar-delay' as string]: '300ms',
            }}
          >
            <DecodeText text="SERVICES SECT" replay={decodeKey} delayMs={320} duration={280} />
          </span>
          <b className="text-[17px] font-bold leading-tight tracking-[0.3px]">
            <DecodeText text="TERMINAL NODE" replay={decodeKey} delayMs={360} duration={340} />
          </b>
          <em
            className="text-[8.5px] font-medium not-italic tracking-[0.6px] whitespace-nowrap"
            style={{ color: 'var(--rl-mute)', fontFamily: 'var(--rl-mono)' }}
          >
            <DecodeText text={detailA} replay={decodeKey} delayMs={420} duration={440} />
          </em>
        </div>

        <div
          className={`rl-callout-text absolute flex flex-col gap-[3px] ${exiting ? 'rl-exit-down-fade' : ''}`}
          style={{
            left: `${LB.x}px`,
            top: `${LB.y}px`,
            color: 'var(--rl-ink)',
            ['--rl-callout-text-delay' as string]: '380ms',
          }}
        >
          <span
            className={`rl-black-bar self-start px-[5px] py-[1px] text-[7.5px] font-semibold tracking-[0.6px] ${
              exiting ? 'rl-black-bar-exit' : ''
            }`}
            style={{
              background: 'var(--rl-ink)',
              color: 'var(--rl-ink-inverse)',
              ['--rl-bar-delay' as string]: '360ms',
            }}
          >
            <DecodeText text="SERVICES SECT" replay={decodeKey} delayMs={380} duration={280} />
          </span>
          <b className="text-[17px] font-bold leading-tight tracking-[0.3px]">
            <DecodeText text="SESSION SEAL" replay={decodeKey} delayMs={420} duration={340} />
          </b>
          <em
            className="text-[8.5px] font-medium not-italic tracking-[0.6px] whitespace-nowrap"
            style={{ color: 'var(--rl-mute)', fontFamily: 'var(--rl-mono)' }}
          >
            <DecodeText text={detailB} replay={decodeKey} delayMs={480} duration={440} />
          </em>
        </div>

        <div
          ref={llcRef}
          className={`absolute flex h-[24px] w-[300px] items-center justify-between overflow-hidden ${
            exiting ? 'rl-exit-down-fade' : 'rl-callout-text'
          }`}
          style={{
            left: '871px',
            top: '508px',
            background:
              'linear-gradient(90deg, transparent, color-mix(in srgb, var(--rl-card) 82%, transparent) 12%)',
            ['--rl-callout-text-delay' as string]: '280ms',
          }}
        >
          <b
            className="ml-[46px] text-[12px] font-bold tracking-[0.8px] whitespace-nowrap"
            style={{ color: 'var(--rl-ink)' }}
          >
            RHINE LAB.LLC.
          </b>
          <i
            className="mr-[8px] h-[9px] w-[9px] shrink-0 rounded-full"
            style={{ border: '1.5px solid var(--rl-ink)' }}
          />
        </div>
      </div>
    );
  }
);

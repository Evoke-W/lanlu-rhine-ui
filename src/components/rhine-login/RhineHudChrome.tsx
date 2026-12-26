'use client';

import React, { useSyncExternalStore } from 'react';
import { DecodeText } from './DecodeText';
import { RhineLogo } from './RhineLogo';
import { RhineDecodeTitle } from '@/components/rhine-ui/RhineDecodeTitle';
import { useRhineAudio } from '@/contexts/RhineAudioContext';
import type { CommandLogEntry, RhineLoginPhase, WebglMode } from './types';

const DAYS = ['SUN', 'MON', 'TUE', 'WED', 'THU', 'FRI', 'SAT'];
const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

const pad2 = (n: number) => String(n).padStart(2, '0');

let clockSecondSnapshot = Math.floor(Date.now() / 1000);
function subscribeClockSecond(listener: () => void) {
  if (typeof window === 'undefined') return () => {};
  const id = window.setInterval(() => {
    clockSecondSnapshot = Math.floor(Date.now() / 1000);
    listener();
  }, 1000);
  return () => window.clearInterval(id);
}
function getClockSecondClient() {
  const current = Math.floor(Date.now() / 1000);
  if (current !== clockSecondSnapshot) {
    clockSecondSnapshot = current;
  }
  return clockSecondSnapshot;
}
function getClockSecondServer() {
  return -1;
}

export function RhineHeader({
  serverName,
  desktop = false,
  decodeKey = 0,
  exiting = false,
}: {
  serverName: string;
  desktop?: boolean;
  decodeKey?: number;
  exiting?: boolean;
}) {
  return (
    <div
      className={`inline-flex flex-col whitespace-nowrap select-none ${exiting ? 'rl-exit-down-fade' : ''}`}
      style={{ color: 'var(--rl-ink)' }}
    >
      <div
        className={`rl-brand-glide-row ${
          desktop
            ? 'text-[46px] font-bold leading-none tracking-[0.02em]'
            : 'text-[26px] font-bold leading-none tracking-[0.02em] sm:text-[36px]'
        }`}
        style={{ ['--rl-brand-delay' as string]: '0ms' }}
      >
        RHINE LAB
      </div>
      <div
        className={`rl-brand-glide-row ${
          desktop
            ? 'mt-[7px] text-[17.5px] font-medium leading-none tracking-[0.175em]'
            : 'mt-1 text-[10px] font-medium leading-none tracking-[0.16em] sm:mt-1.5 sm:text-[13px] sm:tracking-[0.2em]'
        }`}
        style={{ ['--rl-brand-delay' as string]: '65ms' }}
      >
        SYNTHESIZE INFORMATION
      </div>
      <div
        className={`rl-brand-glide-row ${
          desktop
            ? 'mt-[4px] flex items-baseline gap-[18px] text-[38.5px] leading-none'
            : 'mt-0.5 flex items-baseline gap-2 text-[20px] leading-none sm:mt-1 sm:gap-3 sm:text-[28px]'
        }`}
        style={{ ['--rl-brand-delay' as string]: '130ms' }}
      >
        <span className="font-light tracking-[0.04em]">ANALYSIS</span>
        <span className="font-bold tracking-[0.04em]">OS</span>
      </div>
      <div
        className={`rl-brand-glide-row ${
          desktop
            ? 'mt-2 inline-flex items-center gap-2 text-[9.5px] font-semibold tracking-[0.14em]'
            : 'mt-1.5 inline-flex items-center gap-1.5 text-[9px] font-semibold tracking-[0.1em] sm:mt-2 sm:gap-2 sm:text-[9.5px] sm:tracking-[0.14em]'
        }`}
        style={{
          color: 'var(--rl-mute)',
          fontFamily: 'var(--rl-mono)',
          ['--rl-brand-delay' as string]: '195ms',
        }}
      >
        <span className="inline-block h-1.5 w-3" style={{ background: 'var(--rl-accent)' }} />
        <span className="uppercase">
          <RhineDecodeTitle
            key={`hdr-gw-${decodeKey}`}
            text={`${(serverName || 'LANLU').toUpperCase()} · ARCHIVE GATEWAY`}
            duration={440}
            delayMs={180}
            mode="grow-right"
            scrambleAll
          />
        </span>
      </div>
    </div>
  );
}

export function RhineClock({
  phase,
  hasKeyInput,
  serverName,
  desktop = false,
  decodeKey = 0,
  exiting = false,
}: {
  phase: RhineLoginPhase;
  hasKeyInput: boolean;
  serverName: string;
  desktop?: boolean;
  decodeKey?: number;
  exiting?: boolean;
}) {
  const epochSeconds = useSyncExternalStore(
    subscribeClockSecond,
    getClockSecondClient,
    getClockSecondServer
  );
  const now = epochSeconds > 0 ? new Date(epochSeconds * 1000) : null;

  const step =
    phase === 'verifying'
      ? 3
      : phase === 'denied' || phase === 'granted'
        ? 4
        : hasKeyInput
          ? 2
          : 1;

  const hm = now ? `${pad2(now.getHours())}:${pad2(now.getMinutes())}` : '--:--';
  const sec = now ? pad2(now.getSeconds()) : '--';
  const dateLine = now
    ? `${DAYS[now.getDay()]} · ${pad2(now.getDate())} ${MONTHS[now.getMonth()]} ${now.getFullYear()}`
    : '--- · -- --- ----';

  // Exact horizontal sweep distance from leftmost dot (idx 0) to rightmost dot (idx 4)
  const dotSweepPx = desktop ? 116 : 86;

  return (
    <div className="flex flex-col items-end select-none" style={{ color: 'var(--rl-ink)' }}>
      <div
        className={`relative flex items-center ${
          desktop ? 'mr-1 h-3 gap-[16px]' : 'mr-0.5 h-2.5 gap-[10px] sm:mr-1 sm:h-3 sm:gap-[16px]'
        }`}
      >
        {[0, 1, 2, 3, 4].map((idx) => {
          const active = idx === step;
          const isSweeper = exiting && idx === 0;
          const isSwallowed = exiting && idx > 0;
          return (
            <div
              key={idx}
              className={`rl-h-dot relative h-3 transition-[width] duration-300 ${
                isSweeper ? 'rl-clock-dot-sweeper' : ''
              } ${isSwallowed ? 'rl-clock-dot-vanish' : ''}`}
              style={{
                width: active ? '34px' : '7px',
                ['--rl-dot-delay' as string]: `${140 + idx * 55}ms`,
                ['--rl-sweep-dx' as string]: `${dotSweepPx}px`,
                ['--rl-swallow-delay' as string]: `${Math.round(idx * 56)}ms`,
              }}
            >
              <span
                className="absolute left-0 top-[2.5px] h-[7px] w-[7px] rounded-full"
                style={{ background: 'var(--rl-orange)' }}
              />
              {active ? (
                <>
                  <span
                    className="absolute left-[7px] right-[12px] top-[5.25px] h-[1.5px]"
                    style={{ background: 'var(--rl-orange)' }}
                  />
                  <span
                    className="absolute right-0 top-0 h-3 w-3 rounded-full"
                    style={{ border: '1.5px solid var(--rl-orange)' }}
                  />
                </>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className={`flex flex-col items-end ${exiting ? 'rl-exit-down-fade' : ''}`}>
        <div className={desktop ? 'mt-2.5 flex items-start gap-1.5' : 'mt-1 flex items-start gap-1 sm:mt-2.5 sm:gap-1.5'}>
          <span
            className={
              desktop
                ? 'text-[92px] font-light leading-none tracking-[-2px]'
                : 'text-[40px] font-light leading-none tracking-[-0.03em] sm:text-[62px]'
            }
            style={{ fontVariantNumeric: 'tabular-nums' }}
          >
            {hm}
          </span>
          <span
            className={desktop ? 'mt-3 text-[17px]' : 'mt-1 text-[12px] sm:mt-1.5 sm:text-[15px]'}
            style={{ color: 'var(--rl-mute)', fontFamily: 'var(--rl-mono)', fontVariantNumeric: 'tabular-nums' }}
          >
            {sec}
          </span>
        </div>

        <div
          className={
            desktop
              ? 'mr-0.5 mt-2 text-[15px] font-medium tracking-[3.2px]'
              : 'mt-1 text-[10.5px] font-medium tracking-[0.14em] sm:mt-1 sm:text-[13px] sm:tracking-[0.22em]'
          }
        >
          {dateLine}
        </div>

        <div
          className={
            desktop
              ? 'mr-0.5 mt-3 flex items-center gap-2 text-[11px] tracking-[0.06em] uppercase'
              : 'mt-1 flex items-center gap-1.5 text-[9.5px] tracking-[0.05em] uppercase sm:mr-0.5 sm:mt-3 sm:gap-2 sm:text-[11px]'
          }
          style={{ color: 'var(--rl-mute)', fontFamily: 'var(--rl-mono)' }}
        >
          <span className="inline-block h-1.5 w-1.5" style={{ background: 'var(--rl-ink)' }} />
          <RhineDecodeTitle
            key={`clk-term-${decodeKey}`}
            text={`TERMINAL / ${(serverName || 'LANLU').toUpperCase()}`}
            duration={480}
            delayMs={200}
            scrambleAll
          />
        </div>
      </div>
    </div>
  );
}

export function RhineSectionTile({
  code = 'LNLU',
  caption = 'LANLU · SEALED SECTION',
  tab = 'LOCKED',
  width = 376,
  height = 263,
  showTab = false,
  retracting = false,
}: {
  code?: string;
  caption?: string;
  tab?: string;
  width?: number;
  height?: number;
  showTab?: boolean;
  retracting?: boolean;
}) {
  const lig = code.length === 4 ? 2 : Math.min(1, code.length - 1);
  const px = Math.round(Math.min(height * 0.4, (width * 1.25) / Math.max(3, code.length)));

  return (
    <div
      className="relative shrink-0 select-none"
      style={{ width: `${width}px`, height: `${height}px` }}
    >
      {showTab ? (
        <div
          className="rl-r-chip absolute bottom-[calc(100%-1px)] left-[14%] flex items-center px-[0.9em] tracking-[0.5px]"
          style={{
            height: `${Math.max(14, height * 0.12)}px`,
            fontSize: `${Math.max(9, height * 0.074)}px`,
            background: 'var(--rl-tab)',
            color: 'var(--rl-mute)',
          }}
        >
          {tab}
        </div>
      ) : null}

      <div
        className="rl-r-card relative flex h-full w-full flex-col items-center justify-center overflow-hidden"
        style={{
          background: '#101112',
          backgroundImage:
            'radial-gradient(circle at 28% 24%, rgba(255,255,255,0.11), transparent 52%), radial-gradient(circle at 74% 78%, rgba(255,255,255,0.06), transparent 56%)',
          boxShadow: 'inset 0 0 0 1px rgba(255, 255, 255, 0.14)',
        }}
      >
        <span
          className="absolute right-[6.5%] top-[12%] aspect-square w-[4.2%] rounded-full"
          style={{ background: '#6c6c6c', opacity: 0.85 }}
        />
        <div
          className="relative -mt-[4%] flex font-semibold leading-none text-white"
          style={{ fontSize: `${px}px`, letterSpacing: `${-px * 0.045}px` }}
        >
          {code.split('').map((ch, idx) => (
            <span key={`${idx}-${ch}`} className="relative">
              {ch}
              {idx === lig ? (
                <span
                  className="absolute left-1/2 top-[60%] -translate-x-1/2 -translate-y-1/2 rounded-full"
                  style={{
                    width: `${px * 0.5}px`,
                    background: '#101112',
                    padding: '0.12em 0.05em',
                    lineHeight: 0,
                  }}
                >
                  <RhineLogo width={px * 0.5} color="#ffffff" animate={false} />
                </span>
              ) : null}
            </span>
          ))}
        </div>
        {caption ? (
          <div
            className="mt-[0.9em] max-w-[86%] truncate uppercase text-[#d9d9d9]"
            style={{
              fontSize: `${Math.max(8, Math.round(height * 0.05))}px`,
              letterSpacing: '0.04em',
            }}
          >
            {caption}
          </div>
        ) : null}
        {/* Blackout veil darkens white LNLU glyphs to solid black once card shrinks toward ~20% width on spine */}
        {retracting ? (
          <div
            aria-hidden="true"
            className="rl-lnlu-blackout pointer-events-none absolute inset-0 z-20"
            style={{ background: '#101112' }}
          />
        ) : null}
      </div>
    </div>
  );
}

export function RhineLeftRail({
  phase,
  serverName,
  totalArchives,
  commandLog,
  retracting = false,
  decodeKey = 0,
  className = '',
}: {
  phase: RhineLoginPhase;
  serverName: string;
  totalArchives?: number | null;
  commandLog: CommandLogEntry[];
  retracting?: boolean;
  decodeKey?: number;
  className?: string;
}) {
  const markerY =
    phase === 'verifying' ? 632 : phase === 'denied' ? 740 : phase === 'granted' ? 880 : 276;

  const label =
    phase === 'denied'
      ? 'DEFENSE SECTION · LOCKDOWN'
      : `${(serverName || 'LANLU').toUpperCase()} · SEALED SECTION`;

  const dbSummary = `COLUMBIA'S LARGEST DIGITAL COLLECTION OF INDEXED ARCHIVES${
    typeof totalArchives === 'number' ? ` (${totalArchives.toLocaleString()} RECORDS)` : ''
  }. ALL VISUALISED THROUGH THE ANALYSIS OS.`;

  const hints = [
    { k: 'ENTER', v: 'REQUEST' },
    { k: 'ESC', v: 'CLEAR' },
    { k: 'TAB', v: 'SWITCH' },
  ];

  return (
    <aside
      aria-hidden="true"
      className={`rl-hud-track pointer-events-none absolute bottom-0 left-0 top-0 w-[700px] select-none ${className}`}
      style={{ color: 'var(--rl-ink)' }}
    >
      {/* Full-height architectural hairline at x = 429px */}
      <div
        className={`absolute bottom-0 left-[429px] top-0 w-[2px] ${retracting ? 'rl-spine-line-dissolve' : ''}`}
        style={{ background: 'color-mix(in srgb, var(--rl-ink) 86%, transparent)' }}
      />

      {/* Lime/Orange phase cursor block centered on x = 429px */}
      <div
        key={phase}
        className={`rl-marker-blink absolute left-[411px] h-[22px] w-[38px] transition-[top,background-color] duration-150 ${
          retracting ? 'rl-spine-wipe-block' : ''
        }`}
        style={{ top: `${markerY}px`, background: 'var(--rl-accent)' }}
      />

      {/* Regions 2 & 3: black bars expand L->R on enter and retract leftward on exit; text grow-decodes L->R on enter and fades downward like #9 on exit */}
      <div className="absolute bottom-0 left-0 top-0 w-[430px]">
        {/* Left edge vertical spine bar */}
        <span
          className={`rl-black-bar absolute left-0 top-[408px] h-[292px] w-[13px] ${
            retracting ? 'rl-black-bar-exit' : ''
          }`}
          style={{
            background: 'var(--rl-ink)',
            ['--rl-bar-delay' as string]: '40ms',
          }}
        />

        <span
          className={`rl-black-bar absolute left-[46px] top-[368px] h-[3px] w-[14px] ${
            retracting ? 'rl-black-bar-exit' : ''
          }`}
          style={{
            background: 'var(--rl-ink)',
            ['--rl-bar-delay' as string]: '60ms',
          }}
        />

        {/* Region 2: Database micro-copy */}
        <div
          className={`rl-black-bar absolute left-[46px] top-[404px] px-[6px] py-[2px] text-[7.5px] font-semibold leading-[1.1] tracking-[0.4px] ${
            retracting ? 'rl-black-bar-exit' : ''
          }`}
          style={{
            background: 'var(--rl-ink)',
            color: 'var(--rl-ink-inverse)',
            ['--rl-bar-delay' as string]: '80ms',
          }}
        >
          <DecodeText text="RHINE LAB LLC DATABASE" replay={decodeKey} delayMs={100} duration={360} />
        </div>
        <p
          className={`absolute left-[60px] top-[424px] m-0 w-[196px] text-[7.5px] leading-[1.6] ${
            retracting ? 'rl-exit-down-fade' : ''
          }`}
          style={{ color: 'var(--rl-mute)', fontFamily: 'var(--rl-mono)' }}
        >
          <DecodeText text={dbSummary} replay={decodeKey} delayMs={160} duration={560} />
        </p>

        {/* Region 2: Live command log */}
        <div
          className={`rl-black-bar absolute left-[46px] top-[640px] px-[6px] py-[2px] text-[7.5px] font-semibold leading-[1.1] tracking-[0.4px] ${
            retracting ? 'rl-black-bar-exit' : ''
          }`}
          style={{
            background: 'var(--rl-ink)',
            color: 'var(--rl-ink-inverse)',
            ['--rl-bar-delay' as string]: '140ms',
          }}
        >
          <DecodeText text="COMMAND ENTERED" replay={decodeKey} delayMs={180} duration={340} />
        </div>
        <div
          className={`absolute left-[46px] top-[662px] flex flex-col gap-[4px] text-[8.5px] tracking-[0.3px] ${
            retracting ? 'rl-exit-down-fade' : ''
          }`}
          style={{ color: 'var(--rl-mute)', fontFamily: 'var(--rl-mono)' }}
        >
          {commandLog.map((entry, idx) => (
            <div
              key={entry.id}
              className="flex items-center gap-[6px] whitespace-nowrap"
              style={{ opacity: 0.35 + (0.65 * (idx + 1)) / Math.max(1, commandLog.length) }}
            >
              <span className="h-[2px] w-[2px]" style={{ background: 'var(--rl-ink)' }} />
              <DecodeText text={entry.text} replay={decodeKey} delayMs={200 + idx * 70} duration={360} />
            </div>
          ))}
        </div>

        {/* Region 3: Keybind hints */}
        <span
          className={`rl-black-bar absolute left-[46px] top-[862px] h-[3px] w-[14px] ${
            retracting ? 'rl-black-bar-exit' : ''
          }`}
          style={{
            background: 'var(--rl-ink)',
            ['--rl-bar-delay' as string]: '180ms',
          }}
        />
        <span
          className={`rl-black-bar absolute left-[70px] top-[863px] h-[1px] w-[190px] ${
            retracting ? 'rl-black-bar-exit' : ''
          }`}
          style={{
            background: 'color-mix(in srgb, var(--rl-ink) 60%, transparent)',
            ['--rl-bar-delay' as string]: '200ms',
          }}
        />
        <div
          className={`absolute left-[46px] top-[880px] flex w-[360px] flex-wrap gap-x-[14px] gap-y-[10px] text-[8.5px] font-medium tracking-[0.8px] ${
            retracting ? 'rl-exit-down-fade' : ''
          }`}
          style={{ color: 'var(--rl-mute)' }}
        >
          {hints.map((h, idx) => (
            <span key={h.k} className="inline-flex items-center gap-[5px]">
              <b
                className="px-[4px] py-[1px] font-bold"
                style={{
                  color: 'var(--rl-ink)',
                  border: '1px solid var(--rl-ink)',
                  fontFamily: 'var(--rl-mono)',
                }}
              >
                <DecodeText text={h.k} replay={decodeKey} delayMs={210 + idx * 55} duration={260} />
              </b>
              <DecodeText text={h.v} replay={decodeKey} delayMs={240 + idx * 55} duration={280} />
            </span>
          ))}
        </div>

        {/* Region 3: Bottom section black bar + label */}
        <span
          className={`rl-black-bar absolute bottom-[111px] left-0 h-[14px] w-[46px] ${
            retracting ? 'rl-black-bar-exit' : ''
          }`}
          style={{
            background: 'var(--rl-ink)',
            ['--rl-bar-delay' as string]: '220ms',
          }}
        />
        <div
          className={`absolute bottom-[106px] left-[73px] text-[17px] font-bold tracking-[0.6px] whitespace-nowrap ${
            retracting ? 'rl-exit-down-fade' : ''
          }`}
        >
          <DecodeText text={label} replay={decodeKey} delayMs={260} duration={440} />
        </div>
      </div>
    </aside>
  );
}

export function RhineFooter({
  language,
  onToggleLanguage,
  darkPalette,
  onTogglePalette,
  webglMode,
  exiting = false,
  className = '',
}: {
  language: string;
  onToggleLanguage: () => void;
  darkPalette: boolean;
  onTogglePalette: () => void;
  webglMode: WebglMode;
  serverName?: string;
  exiting?: boolean;
  className?: string;
}) {
  const { enabled: audioEnabled, toggleEnabled: toggleAudio } = useRhineAudio();

  return (
    <footer
      data-exiting={exiting ? 'true' : 'false'}
      className={`rl-hud-track rl-footer-root relative z-20 flex flex-wrap items-center justify-center gap-3 text-[10px] font-semibold tracking-[1.2px] select-none sm:gap-[24px] sm:text-[12px] sm:tracking-[1.6px] ${className}`}
      style={{ color: 'var(--rl-ink)' }}
    >
      {/* Region 8 bespoke exit overlay: left square + right bar grow to 3x text height, left sweeps right wiping text, right shrinks to center */}
      {exiting ? (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-30">
          <span
            className="rl-footer-tall-left absolute left-0 top-1/2 h-[42px] w-[10px]"
            style={{ background: 'var(--rl-ink)' }}
          />
          <span
            className="rl-footer-tall-right absolute right-0 top-1/2 h-[42px] w-[22px]"
            style={{ background: 'var(--rl-ink)' }}
          />
        </div>
      ) : null}

      <div className={`flex flex-wrap items-center justify-center gap-3 sm:gap-[24px] ${exiting ? 'rl-footer-text-wipe' : ''}`}>
        <button
          type="button"
          data-sfx="toggle"
          onClick={onToggleLanguage}
          className="inline-flex h-[24px] items-center gap-2 px-1.5 transition-colors hover:bg-[var(--rl-ink)] hover:text-[var(--rl-ink-inverse)]"
          title={language === 'zh' ? '切换到英文' : 'Switch to Chinese'}
        >
          <span className={`h-[6px] w-[6px] bg-current ${exiting ? 'opacity-0' : ''}`} />
          <span>LANG · {language === 'zh' ? '中文' : 'EN'}</span>
        </button>

        <button
          type="button"
          data-sfx="toggle"
          onClick={onTogglePalette}
          className="inline-flex h-[24px] items-center gap-2 px-1.5 transition-colors hover:bg-[var(--rl-ink)] hover:text-[var(--rl-ink-inverse)]"
          title={darkPalette ? 'Switch to Paper Lab White' : 'Switch to Obsidian Dark'}
        >
          <span
            className="h-[6px] w-[6px]"
            style={{ background: darkPalette ? 'var(--rl-orange)' : 'currentColor' }}
          />
          <span>MODE · {darkPalette ? 'NIGHT' : 'LAB'}</span>
        </button>

        <button
          type="button"
          data-sfx="none"
          onClick={toggleAudio}
          className="inline-flex h-[24px] items-center gap-2 px-1.5 transition-colors hover:bg-[var(--rl-ink)] hover:text-[var(--rl-ink-inverse)]"
          title={audioEnabled ? '关闭音效 / Mute SFX' : '开启音效 / Enable SFX'}
        >
          <span
            className="h-[6px] w-[6px]"
            style={{ background: audioEnabled ? 'var(--rl-accent)' : 'var(--rl-mute)' }}
          />
          <span>SFX · {audioEnabled ? 'ON' : 'OFF'}</span>
        </button>

        <span
          className="hidden items-center gap-2 text-[11px] sm:inline-flex"
          style={{ color: 'var(--rl-mute)', fontFamily: 'var(--rl-mono)' }}
        >
          <span
            className="h-[6px] w-[6px] rounded-full"
            style={{
              background: webglMode === 'webgl' ? 'var(--rl-accent)' : 'var(--rl-mute)',
            }}
          />
          {webglMode === 'webgl' ? '3D·WEBGL' : webglMode === 'fallback' ? '2D·FALLBACK' : 'INIT'}
        </span>

        <span className="hidden h-[18px] w-[1px] sm:inline-block" style={{ background: 'var(--rl-faint)' }} />

        <div className="flex items-center gap-[5px] text-[12px] tracking-[0.4px] sm:gap-[6px] sm:text-[17px]">
          <span className="font-normal">POWERED BY</span>
          <b className="font-extrabold tracking-[1px] sm:tracking-[1.2px]">RHINE LAB</b>
          <span
            className={`ml-1 inline-block h-[4px] w-[16px] sm:ml-[10px] sm:h-[5px] sm:w-[24px] ${exiting ? 'opacity-0' : ''}`}
            style={{ background: 'var(--rl-ink)' }}
          />
        </div>
      </div>
    </footer>
  );
}

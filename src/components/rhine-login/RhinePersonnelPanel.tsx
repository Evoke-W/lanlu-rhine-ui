'use client';

import React from 'react';
import { KeyRound, ShieldCheck } from 'lucide-react';
import { RhineLogo } from './RhineLogo';
import { RhineSectionTile } from './RhineHudChrome';
import { RhinePasswordBar } from './RhinePasswordBar';
import { RhineGlitchAvatar } from './RhineGlitchAvatar';
import { RhineDecodeTitle } from '@/components/rhine-ui/RhineDecodeTitle';
import type { RhineLoginPhase } from './types';

export type LoginMode = 'account' | 'passkey';
export type TotpMethod = 'totp' | 'recovery_code';

interface RhinePersonnelPanelProps {
  phase: RhineLoginPhase;
  mode: LoginMode;
  onModeChange: (mode: LoginMode) => void;
  passkeySupported: boolean;
  username: string;
  onUsernameChange: (value: string) => void;
  password: string;
  onPasswordChange: (value: string) => void;
  totpChallengeId: string;
  totpMethod: TotpMethod;
  onTotpMethodChange: (method: TotpMethod) => void;
  totpCode: string;
  onTotpCodeChange: (value: string) => void;
  recoveryCode: string;
  onRecoveryCodeChange: (value: string) => void;
  onBackFromTotp: () => void;
  onSubmitAccount: () => void;
  onSubmitTotp: () => void;
  onSubmitPasskey: () => void;
  onInputKeyEvent: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  isLoading: boolean;
  error: string | null;
  attempts: number;
  denials: number;
  capsLock: boolean;
  numLock: boolean;
  serverName: string;
  totalArchives?: number | null;
  avatarUrl?: string | null;
  avatarGlitchKey?: number;
  desktop?: boolean;
  isPhone?: boolean;
  decodeKey?: number;
  pointer: { x: number; y: number };
  t: (key: string) => string;
}

export function RhinePersonnelPanel({
  phase,
  mode,
  onModeChange,
  passkeySupported,
  username,
  onUsernameChange,
  password,
  onPasswordChange,
  totpChallengeId,
  totpMethod,
  onTotpMethodChange,
  totpCode,
  onTotpCodeChange,
  recoveryCode,
  onRecoveryCodeChange,
  onBackFromTotp,
  onSubmitAccount,
  onSubmitTotp,
  onSubmitPasskey,
  onInputKeyEvent,
  isLoading,
  error,
  attempts,
  denials,
  capsLock,
  numLock,
  serverName,
  totalArchives,
  avatarUrl = null,
  avatarGlitchKey = 0,
  desktop = false,
  isPhone = false,
  decodeKey = 0,
  pointer,
  t,
}: RhinePersonnelPanelProps) {
  const operatorName = (username.trim() || 'OPERATOR').toUpperCase();
  const serialNo = String(attempts + 1).padStart(2, '0');
  const busy = phase === 'verifying' || phase === 'granted' || isLoading;

  const statusText =
    phase === 'denied'
      ? 'ACCESS DENIED'
      : phase === 'granted'
        ? 'ACCESS GRANTED'
        : phase === 'verifying'
          ? 'VERIFYING'
          : totpChallengeId
            ? '2FA CHALLENGE'
            : 'SESSION LOCKED';

  const activeChannel = totpChallengeId
    ? 'TOTP-2FA'
    : mode === 'passkey'
      ? 'PASSKEY'
      : 'PASSWORD';

  const activeKeyLength = totpChallengeId
    ? totpMethod === 'totp'
      ? totpCode.length
      : recoveryCode.length
    : password.length;

  const statusRings = [
    { label: 'CAPS', on: capsLock, warn: true },
    { label: 'NUM', on: numLock, warn: false },
    { label: 'KEY', on: activeKeyLength > 0, warn: false },
    {
      label: totpChallengeId ? '2FA' : 'PK',
      on: Boolean(totpChallengeId) || (passkeySupported && mode === 'passkey'),
      warn: Boolean(totpChallengeId),
    },
  ];

  const handleFormSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (mode === 'passkey') {
      onSubmitPasskey();
      return;
    }
    if (totpChallengeId) {
      onSubmitTotp();
      return;
    }
    onSubmitAccount();
  };

  return (
    <div
      className={desktop ? 'rl-panel-shell w-[680px]' : 'rl-panel-shell w-full max-w-[660px]'}
      style={{
        transform: desktop
          ? `rotateY(${(-6 - (pointer.x - 0.5) * 4.4).toFixed(2)}deg) rotateX(${((pointer.y - 0.5) * 2.8).toFixed(2)}deg)`
          : undefined,
        transformOrigin: '0 318px',
        transformStyle: 'preserve-3d',
        transition: 'transform 180ms ease-out',
      }}
    >
      <div className="rl-panel-rear rl-r-sheet hidden sm:block" />

      <div
        className={
          desktop
            ? 'rl-panel-glass rl-r-sheet px-7 pb-6 pt-5'
            : 'rl-panel-glass rl-r-sheet px-3.5 pb-2.5 pt-2.5 sm:px-7 sm:pb-6 sm:pt-5'
        }
      >
        <div className="rl-hex-overlay" aria-hidden="true" />
        <span className="rl-bevel-t" aria-hidden="true" />
        <span className="rl-bevel-l" aria-hidden="true" />
        <span className="rl-bevel-b" aria-hidden="true" />
        <span className="rl-bevel-r" aria-hidden="true" />

        {/* Oversized ghost watermarks */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute left-[220px] top-[-18px] hidden text-[92px] font-bold tracking-[0.04em] whitespace-nowrap sm:block"
          style={{ color: 'var(--rl-ghost-ink)' }}
        >
          {operatorName}
        </div>
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-[125px] left-5 hidden text-[74px] font-bold tracking-[0.06em] sm:block"
          style={{ color: 'var(--rl-ghost-info)' }}
        >
          INFO
        </div>

        {/* Header micro tags */}
        <div
          className="rl-card-row relative z-10 flex items-start justify-between gap-3"
          style={{ ['--rl-row-delay' as string]: '40ms' }}
        >
          <div className="flex items-center gap-2 text-[9.5px] font-semibold tracking-[0.12em]">
            <span className="h-1 w-1" style={{ background: 'var(--rl-ink)' }} />
            <RhineDecodeTitle key={`sp-${decodeKey}`} text="SECTION PROFILE" duration={460} delayMs={90} />
            <span
              className="hidden h-[9px] w-[88px] sm:inline-block"
              style={{
                background: 'color-mix(in srgb, var(--rl-card) 90%, transparent)',
                border: '1px solid var(--rl-faint)',
              }}
            />
          </div>
          <div className="flex flex-col items-end gap-1">
            <span
              className="rl-r-chip hidden px-1.5 py-0.5 text-[8px] tracking-[0.08em] sm:inline-block"
              style={{ border: '1px solid color-mix(in srgb, var(--rl-ink) 45%, transparent)' }}
            >
              GENERAL ACCESS CONTENT
            </span>
            <span
              className="rl-r-chip px-2 py-0.5 text-[10px] font-bold tracking-[0.1em]"
              style={{ background: 'var(--rl-ink)', color: 'var(--rl-ink-inverse)' }}
            >
              RHINE LAB.LLC.
            </span>
          </div>
        </div>

        {/* Mobile Dossier Top Block (< 640px): Compact Avatar Left + LANLU Card Right + Operator Name Banner Below */}
        {!desktop && isPhone ? (
          <div
            className="rl-card-row relative z-10 mt-1.5 space-y-1.5"
            style={{ ['--rl-row-delay' as string]: '110ms' }}
            data-testid="mobile-dossier-header"
          >
            <div className="grid grid-cols-[86px_minmax(0,1fr)] items-stretch gap-2">
              {/* Compact Left Operator Avatar Frame */}
              <div
                className="rl-r-card relative h-[96px] p-1"
                style={{
                  background: 'var(--rl-card)',
                  border: '1px solid color-mix(in srgb, var(--rl-ink) 12%, transparent)',
                  boxShadow: '0 8px 20px -8px var(--rl-shadow)',
                }}
              >
                <div
                  className="rl-r-control relative h-full w-full overflow-hidden"
                  style={{
                    background:
                      phase === 'denied'
                        ? 'linear-gradient(180deg, #1b1c1e 0%, #0f1011 100%)'
                        : 'linear-gradient(180deg, color-mix(in srgb, var(--rl-paper-center) 85%, #fff), var(--rl-paper-edge))',
                  }}
                >
                  <RhineGlitchAvatar
                    avatarUrl={avatarUrl}
                    alt={operatorName}
                    denied={phase === 'denied'}
                    glitchKey={avatarGlitchKey}
                  />
                  {avatarUrl ? (
                    <span
                      className="rl-r-chip absolute bottom-1 left-1/2 z-30 -translate-x-1/2 px-1 py-0.5 text-[6.5px] font-bold tracking-[0.08em] whitespace-nowrap"
                      style={{
                        background: phase !== 'denied' ? 'var(--rl-lime)' : 'var(--rl-orange)',
                        color: '#111214',
                      }}
                    >
                      BIO-IMG SYNCED
                    </span>
                  ) : null}
                  {busy ? <span className="rl-scan-beam" aria-hidden="true" /> : null}
                </div>

                <div
                  className="rl-r-chip absolute -left-1 -top-1 grid h-5 w-5 place-items-center"
                  style={{ background: 'var(--rl-ink)', color: 'var(--rl-ink-inverse)' }}
                >
                  <RhineLogo width={13} color="currentColor" />
                </div>
              </div>

              {/* Right: Operator Badge + LANLU Decorative Section Card */}
              <div className="flex min-w-0 flex-col justify-between gap-1.5">
                <div className="flex flex-wrap items-center gap-1">
                  <span
                    className="rl-r-chip px-1.5 py-0.5 text-[10px] font-semibold tracking-[0.08em]"
                    style={{ background: 'var(--rl-ink)', color: 'var(--rl-ink-inverse)' }}
                  >
                    OPERATOR
                  </span>
                  <span
                    className="rl-r-chip px-1.5 py-0.5 text-[9px] font-semibold tracking-[0.06em]"
                    style={{
                      fontFamily: 'var(--rl-mono)',
                      color: phase === 'denied' ? 'var(--rl-orange)' : 'var(--rl-mute)',
                      border: `1px solid ${phase === 'denied' ? 'var(--rl-orange)' : 'var(--rl-faint)'}`,
                    }}
                  >
                    {statusText}
                  </span>
                </div>

                <div
                  className="rl-r-card relative flex flex-1 items-center gap-2 p-1.5"
                  style={{
                    background: 'var(--rl-card)',
                    border: '1px solid color-mix(in srgb, var(--rl-ink) 10%, transparent)',
                  }}
                >
                  <RhineSectionTile code="LNLU" caption="" width={48} height={36} showTab={false} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-[8.5px] font-semibold tracking-[0.05em]">
                      PERSONAL INFO
                    </div>
                    <div
                      className="mt-0.5 truncate text-[9.5px] font-semibold"
                      style={{ fontFamily: 'var(--rl-mono)' }}
                    >
                      ■ LNLU-{serialNo} · {(serverName || 'LANLU').toUpperCase()}
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Full-width Operator Name Banner below Avatar + LANLU Card (exact vertical centering) */}
            <div
              className="rl-r-control flex h-[36px] items-center px-3"
              style={{ background: 'var(--rl-ink)' }}
            >
              <span
                className="block truncate text-[18px] font-bold leading-none tracking-[0.05em]"
                style={{ color: 'var(--rl-ink-inverse)' }}
              >
                {operatorName}
              </span>
            </div>
          </div>
        ) : (
          /* Personnel Dossier Top Grid (Tablet & Desktop) */
          <div
            className={
              desktop
                ? 'rl-card-row relative z-10 mt-3.5 grid grid-cols-[224px_minmax(0,1fr)] gap-5'
                : 'rl-card-row relative z-10 mt-3 grid grid-cols-[180px_minmax(0,1fr)] gap-4'
            }
            style={{ ['--rl-row-delay' as string]: '110ms' }}
          >
            {/* Operator Silhouette / Avatar Frame */}
            <div
              className={desktop ? 'rl-r-card relative h-[268px] p-2' : 'rl-r-card relative h-[212px] p-2'}
              style={{
                background: 'var(--rl-card)',
                border: '1px solid color-mix(in srgb, var(--rl-ink) 10%, transparent)',
                boxShadow: '0 10px 26px -8px var(--rl-shadow)',
              }}
            >
              <div
                className="rl-r-control relative h-full w-full overflow-hidden"
                style={{
                  background:
                    phase === 'denied'
                      ? 'linear-gradient(180deg, #1b1c1e 0%, #0f1011 100%)'
                      : 'linear-gradient(180deg, color-mix(in srgb, var(--rl-paper-center) 85%, #fff), var(--rl-paper-edge))',
                }}
              >
                <RhineGlitchAvatar
                  avatarUrl={avatarUrl}
                  alt={operatorName}
                  denied={phase === 'denied'}
                  glitchKey={avatarGlitchKey}
                />
                {avatarUrl ? (
                  <span
                    className="rl-r-chip absolute bottom-2.5 left-1/2 z-30 -translate-x-1/2 px-2 py-0.5 text-[8.5px] font-bold tracking-[0.14em] whitespace-nowrap"
                    style={{
                      background: phase !== 'denied' ? 'var(--rl-lime)' : 'var(--rl-orange)',
                      color: '#111214',
                    }}
                  >
                    BIO-IMG SYNCED
                  </span>
                ) : null}
                {busy ? <span className="rl-scan-beam" aria-hidden="true" /> : null}
              </div>

              <div
                className="rl-r-chip absolute -left-2 -top-2 grid h-7 w-7 place-items-center"
                style={{ background: 'var(--rl-ink)', color: 'var(--rl-ink-inverse)' }}
              >
                <RhineLogo width={20} color="currentColor" />
              </div>
            </div>

            {/* Right Identity & File Summary */}
            <div className="flex min-w-0 flex-col justify-between gap-3">
              <div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <span
                    className="rl-r-chip px-2.5 py-1 text-[13px] font-semibold tracking-[0.1em]"
                    style={{ background: 'var(--rl-ink)', color: 'var(--rl-ink-inverse)' }}
                  >
                    OPERATOR
                  </span>
                  <span
                    className="rl-r-chip px-2 py-0.5 text-[10px] font-semibold tracking-[0.1em]"
                    style={{
                      fontFamily: 'var(--rl-mono)',
                      color: phase === 'denied' ? 'var(--rl-orange)' : 'var(--rl-mute)',
                      border: `1px solid ${phase === 'denied' ? 'var(--rl-orange)' : 'var(--rl-faint)'}`,
                    }}
                  >
                    {statusText}
                  </span>
                </div>

                <div
                  className={
                    desktop
                      ? 'rl-r-control mt-2.5 flex h-[74px] items-center px-6'
                      : 'rl-r-control mt-2.5 flex h-[60px] items-center px-4 sm:h-[66px] sm:px-5'
                  }
                  style={{ background: 'var(--rl-ink)' }}
                >
                  <span
                    className={
                      desktop
                        ? 'block truncate text-[42px] font-bold leading-[1.06] tracking-[1.5px]'
                        : 'block truncate text-[28px] font-bold leading-[1.06] tracking-[0.04em] sm:text-[34px]'
                    }
                    style={{ color: 'var(--rl-ink-inverse)' }}
                  >
                    {operatorName}
                  </span>
                </div>

                {/* File card */}
                <div
                  className="rl-r-card relative mt-3 flex items-center gap-3 p-2.5"
                  style={{
                    background: 'var(--rl-card)',
                    border: '1px solid color-mix(in srgb, var(--rl-ink) 8%, transparent)',
                  }}
                >
                  <RhineSectionTile code="LNLU" caption="" width={84} height={54} showTab={false} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[10px] font-semibold tracking-[0.06em]">
                      <span className="truncate">PERSONAL INFORMATION LOADED</span>
                      <span className="h-1.5 w-1.5 shrink-0" style={{ background: 'var(--rl-ink)' }} />
                    </div>
                    <div
                      className="mt-1 truncate text-[11.5px] font-semibold"
                      style={{ fontFamily: 'var(--rl-mono)' }}
                    >
                      ■ LNLU-{serialNo} · {(serverName || 'LANLU').toUpperCase()}
                    </div>
                  </div>
                  <div className="pointer-events-none absolute -right-2 -top-3 hidden opacity-85 sm:block">
                    <RhineLogo width={56} color="color-mix(in srgb, var(--rl-orange) 85%, transparent)" caption />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Status Rings + Profile Telemetry Row */}
        <div
          className="rl-card-row relative z-10 mt-2 grid grid-cols-1 gap-1.5 sm:mt-3 sm:grid-cols-[auto_minmax(0,1fr)] sm:items-end sm:gap-3.5"
          style={{ ['--rl-row-delay' as string]: '190ms' }}
        >
          {/* Status Rings (left-to-right smooth alpha cascade as row lifts) */}
          <div className="flex items-center gap-3 px-0.5 sm:gap-4 sm:px-1">
            {statusRings.map((ring, ringIdx) => {
              const ringColor = ring.on && ring.warn ? 'var(--rl-orange)' : 'var(--rl-accent)';
              return (
                <div
                  key={ring.label}
                  className="rl-h-dot flex flex-col items-center gap-0.5 text-[8px] font-medium sm:gap-1 sm:text-[9px]"
                  style={{
                    color: 'var(--rl-mute)',
                    fontFamily: 'var(--rl-mono)',
                    ['--rl-dot-delay' as string]: `${220 + ringIdx * 65}ms`,
                  }}
                >
                  <span
                    className="h-4 w-4 rounded-full border-2 transition-colors duration-150 sm:h-5 sm:w-5 sm:border-[3px]"
                    style={{
                      borderColor: ringColor,
                      background: ring.on ? ringColor : 'transparent',
                    }}
                  />
                  <span>{ring.label}</span>
                </div>
              );
            })}
          </div>

          {/* Profile Table */}
          <div
            className="rl-r-card relative px-2.5 pb-4 pt-1.5 sm:px-3.5 sm:pb-6 sm:pt-2.5"
            style={{
              background: 'var(--rl-card)',
              boxShadow: '0 6px 18px -6px var(--rl-shadow)',
            }}
          >
            <div
              className="rl-r-chip px-1.5 py-0.5 text-[9px] font-bold tracking-[0.12em] sm:px-2 sm:text-[10px]"
              style={{ background: 'var(--rl-ink)', color: 'var(--rl-ink-inverse)' }}
            >
              PROFILE
            </div>
            <dl className="mt-1 grid grid-cols-[auto_1fr_auto_1fr] gap-x-2 gap-y-0.5 text-[10px] sm:mt-2 sm:gap-x-3 sm:gap-y-1 sm:text-[11.5px]">
              <dt style={{ color: 'var(--rl-mute)' }}>NODE</dt>
              <dd className="truncate font-semibold">
                <RhineDecodeTitle key={`pf-node-${decodeKey}`} text={(serverName || 'LANLU').toUpperCase()} duration={440} delayMs={210} scrambleAll lockLayout={false} />
              </dd>
              <dt style={{ color: 'var(--rl-mute)' }}>CHANNEL</dt>
              <dd className="truncate font-semibold" style={{ fontFamily: 'var(--rl-mono)' }}>
                <RhineDecodeTitle key={`pf-ch-${decodeKey}`} text={activeChannel} duration={440} delayMs={250} lockLayout={false} />
              </dd>
              <dt style={{ color: 'var(--rl-mute)' }}>RECORDS</dt>
              <dd className="truncate font-semibold" style={{ fontFamily: 'var(--rl-mono)' }}>
                <RhineDecodeTitle
                  key={`pf-rec-${decodeKey}`}
                  text={typeof totalArchives === 'number' ? totalArchives.toLocaleString() : '—'}
                  duration={460}
                  delayMs={290}
                  lockLayout={false}
                />
              </dd>
              <dt style={{ color: 'var(--rl-mute)' }}>LEVEL</dt>
              <dd className="truncate font-semibold" style={{ fontFamily: 'var(--rl-mono)' }}>
                <RhineDecodeTitle key={`pf-lvl-${decodeKey}`} text="LEVEL-A" duration={440} delayMs={330} lockLayout={false} />
              </dd>
            </dl>
            <span
              className="absolute bottom-3 left-2.5 right-2.5 h-[1px] sm:bottom-5 sm:left-3.5 sm:right-3.5 sm:h-[1.5px]"
              style={{ background: 'var(--rl-ink)' }}
            />
            <span
              className="absolute bottom-0.5 right-2.5 text-[7px] tracking-[0.1em] sm:bottom-1.5 sm:right-3.5 sm:text-[8.5px]"
              style={{ color: 'var(--rl-mute)' }}
            >
              RHINE LAB LLC.
            </span>
          </div>
        </div>

        {/* Auth Form Section */}
        <form onSubmit={handleFormSubmit} className="relative z-10 mt-2 space-y-1.5 sm:mt-4 sm:space-y-3">
          {/* Header + Mode Switcher */}
          <div
            className="rl-card-row flex flex-wrap items-center justify-between gap-1.5 sm:gap-2"
            style={{ ['--rl-row-delay' as string]: '270ms' }}
          >
            <div className="flex items-center gap-1.5 text-[10px] font-bold tracking-[0.16em] sm:gap-2 sm:text-[11.5px] sm:tracking-[0.2em]">
              <span className="inline-block h-[4px] w-[14px]" style={{ background: 'var(--rl-ink)' }} />
              <RhineDecodeTitle
                key={`ak-${decodeKey}`}
                text={totpChallengeId ? 'TWO-FACTOR VERIFICATION' : 'AUTHORIZATION KEY'}
                duration={480}
                delayMs={290}
              />
            </div>

            {passkeySupported && !totpChallengeId ? (
              <div
                className="inline-flex p-0.5 text-[10.5px] font-semibold tracking-[0.08em]"
                style={{
                  background: 'var(--rl-tab)',
                  border: '1px solid var(--rl-faint)',
                }}
              >
                <button
                  type="button"
                  onClick={() => onModeChange('account')}
                  className="inline-flex cursor-pointer items-center gap-1.5 px-2.5 py-1 transition-colors"
                  style={{
                    background: mode === 'account' ? 'var(--rl-ink)' : 'transparent',
                    color: mode === 'account' ? 'var(--rl-ink-inverse)' : 'var(--rl-mute)',
                  }}
                >
                  <ShieldCheck className="h-3.5 w-3.5" />
                  <span>{t('auth.accountLogin')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onModeChange('passkey')}
                  className="inline-flex cursor-pointer items-center gap-1.5 px-2.5 py-1 transition-colors"
                  style={{
                    background: mode === 'passkey' ? 'var(--rl-ink)' : 'transparent',
                    color: mode === 'passkey' ? 'var(--rl-ink-inverse)' : 'var(--rl-mute)',
                  }}
                >
                  <KeyRound className="h-3.5 w-3.5" />
                  <span>{t('auth.passkeyLogin')}</span>
                </button>
              </div>
            ) : (
              <span
                className="text-[10px] tracking-[0.06em]"
                style={{
                  color: attempts > 0 ? 'var(--rl-orange)' : 'var(--rl-mute)',
                  fontFamily: 'var(--rl-mono)',
                }}
              >
                ATTEMPT {serialNo} · LEVEL-A
              </span>
            )}
          </div>

          {mode === 'account' ? (
            totpChallengeId ? (
              <div className="space-y-3">
                <p className="text-[12.5px]" style={{ color: 'var(--rl-mute)' }}>
                  {t('auth.totpRequiredDescription')}
                </p>

                <div
                  className="inline-flex p-0.5 text-[11px] font-semibold tracking-[0.06em]"
                  style={{
                    background: 'var(--rl-tab)',
                    border: '1px solid var(--rl-faint)',
                  }}
                >
                  <button
                    type="button"
                    onClick={() => onTotpMethodChange('totp')}
                    className="cursor-pointer px-3 py-1 transition-colors"
                    style={{
                      background: totpMethod === 'totp' ? 'var(--rl-ink)' : 'transparent',
                      color: totpMethod === 'totp' ? 'var(--rl-ink-inverse)' : 'var(--rl-mute)',
                    }}
                  >
                    {t('auth.totpCode')}
                  </button>
                  <button
                    type="button"
                    onClick={() => onTotpMethodChange('recovery_code')}
                    className="cursor-pointer px-3 py-1 transition-colors"
                    style={{
                      background: totpMethod === 'recovery_code' ? 'var(--rl-ink)' : 'transparent',
                      color: totpMethod === 'recovery_code' ? 'var(--rl-ink-inverse)' : 'var(--rl-mute)',
                    }}
                  >
                    {t('auth.recoveryCode')}
                  </button>
                </div>

                {totpMethod === 'totp' ? (
                  <div>
                    <label
                      htmlFor="totpCode"
                      className="mb-1.5 block text-[11px] font-semibold tracking-[0.12em] uppercase"
                      style={{ color: 'var(--rl-mute)' }}
                    >
                      {t('auth.totpCode')}
                    </label>
                    <RhinePasswordBar
                      inputId="totpCode"
                      inputName="totp"
                      inputType="text"
                      value={totpCode}
                      onChange={onTotpCodeChange}
                      onKeyEvent={onInputKeyEvent}
                      placeholder={t('auth.totpCodePlaceholder')}
                      submitLabel={t('auth.verifyTotp')}
                      busyLabel={t('auth.verifyingTotp')}
                      busy={busy}
                      submitDisabled={!totpCode.trim()}
                      denials={denials}
                      autoComplete="one-time-code"
                      inputMode="numeric"
                      autoCapitalize="none"
                      ariaLabel={t('auth.totpCode')}
                    />
                  </div>
                ) : (
                  <div>
                    <label
                      htmlFor="recoveryCode"
                      className="mb-1.5 block text-[11px] font-semibold tracking-[0.12em] uppercase"
                      style={{ color: 'var(--rl-mute)' }}
                    >
                      {t('auth.recoveryCode')}
                    </label>
                    <RhinePasswordBar
                      inputId="recoveryCode"
                      inputName="recovery_code"
                      inputType="text"
                      value={recoveryCode}
                      onChange={onRecoveryCodeChange}
                      onKeyEvent={onInputKeyEvent}
                      placeholder={t('auth.recoveryCodePlaceholder')}
                      submitLabel={t('auth.verifyTotp')}
                      busyLabel={t('auth.verifyingTotp')}
                      busy={busy}
                      submitDisabled={!recoveryCode.trim()}
                      denials={denials}
                      autoComplete="off"
                      autoCapitalize="none"
                      ariaLabel={t('auth.recoveryCode')}
                    />
                  </div>
                )}

                <div className="flex justify-start">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={onBackFromTotp}
                    className="cursor-pointer px-3 py-1.5 text-[11px] font-semibold tracking-[0.12em] uppercase transition-colors disabled:opacity-50"
                    style={{
                      border: '1px solid var(--rl-ink)',
                      color: 'var(--rl-ink)',
                      background: 'transparent',
                    }}
                  >
                    ← {t('common.back')}
                  </button>
                </div>
              </div>
            ) : (
              <div className="space-y-2 sm:space-y-3">
                <div className="rl-card-row" style={{ ['--rl-row-delay' as string]: '340ms' }}>
                  <label
                    htmlFor="username"
                    className="mb-0.5 flex items-center justify-between text-[9.5px] font-semibold tracking-[0.12em] uppercase sm:mb-1.5 sm:text-[10.5px] sm:tracking-[0.14em]"
                    style={{ color: 'var(--rl-mute)', fontFamily: 'var(--rl-mono)' }}
                  >
                    <span>OPERATOR ID · {t('auth.username')}</span>
                    <span>CLEARANCE</span>
                  </label>
                  <input
                    id="username"
                    name="username"
                    type="text"
                    value={username}
                    onChange={(e) => onUsernameChange(e.target.value)}
                    onKeyDown={onInputKeyEvent}
                    onKeyUp={onInputKeyEvent}
                    placeholder={t('auth.usernamePlaceholder')}
                    disabled={busy}
                    autoComplete="username"
                    className="rl-r-control h-[42px] w-full px-3.5 text-[18px] leading-none font-semibold tracking-[0.05em] outline-none transition-colors disabled:opacity-60 sm:h-[50px] sm:px-4 sm:text-[21px]"
                    style={{
                      background: 'var(--rl-card)',
                      color: 'var(--rl-ink)',
                      border: '1px solid color-mix(in srgb, var(--rl-ink) 26%, transparent)',
                      fontFamily: 'var(--rl-mono)',
                    }}
                  />
                </div>

                <div className="rl-card-row" style={{ ['--rl-row-delay' as string]: '410ms' }}>
                  <label
                    htmlFor="password"
                    className="mb-0.5 block text-[9.5px] font-semibold tracking-[0.12em] uppercase sm:mb-1.5 sm:text-[10.5px] sm:tracking-[0.14em]"
                    style={{ color: 'var(--rl-mute)', fontFamily: 'var(--rl-mono)' }}
                  >
                    PASSKEY PHRASE · {t('auth.password')}
                  </label>
                  <RhinePasswordBar
                    inputId="password"
                    inputName="password"
                    inputType="password"
                    value={password}
                    onChange={onPasswordChange}
                    onKeyEvent={onInputKeyEvent}
                    placeholder={t('auth.passwordPlaceholder')}
                    submitLabel="REQUEST"
                    busyLabel="PENDING"
                    busy={busy}
                    submitDisabled={!username.trim() || !password}
                    denials={denials}
                    autoComplete="current-password"
                    ariaLabel={t('auth.password')}
                  />
                </div>
              </div>
            )
          ) : (
            <div className="space-y-3">
              <p className="text-[12.5px]" style={{ color: 'var(--rl-mute)' }}>
                {t('auth.passkeyLoginDescription')}
              </p>
              <button
                type="submit"
                disabled={busy}
                className="rl-r-control flex h-[56px] w-full cursor-pointer items-center justify-between overflow-hidden px-5 text-[13px] font-bold tracking-[0.18em] uppercase transition-colors disabled:opacity-60"
                style={{
                  background: '#111214',
                  color: '#f4f3f0',
                  borderBottom: '3px solid var(--rl-accent)',
                }}
              >
                <span className="flex items-center gap-2.5">
                  <KeyRound className="h-4 w-4 text-[var(--rl-orange)]" />
                  <span>{busy ? t('auth.loggingIn') : t('auth.passkeyLogin')}</span>
                </span>
                <span
                  className="rl-r-chip px-3 py-1.5 text-[11px] font-bold tracking-[0.16em]"
                  style={{ background: 'var(--rl-orange)', color: '#111214' }}
                >
                  {busy ? 'PENDING' : 'REQUEST'}
                </span>
              </button>
            </div>
          )}

          {/* Status / Error Line */}
          <div
            className="rl-card-row min-h-[14px] pt-0 sm:min-h-[22px] sm:pt-1"
            style={{ ['--rl-row-delay' as string]: '470ms' }}
          >
            {error ? (
              <div
                role="alert"
                className="flex items-center gap-2 text-[11.5px] font-semibold tracking-[0.08em]"
                style={{ color: 'var(--rl-orange)' }}
              >
                <span className="h-2 w-2 shrink-0" style={{ background: 'var(--rl-orange)' }} />
                <span>{error}</span>
              </div>
            ) : capsLock ? (
              <div
                role="status"
                className="flex items-center gap-2 text-[11px] font-semibold tracking-[0.08em]"
                style={{ color: 'var(--rl-orange-deep)' }}
              >
                <span className="h-2 w-2 shrink-0" style={{ background: 'var(--rl-orange)' }} />
                <span>CAPS LOCK ENGAGED — KEY IS CASE-SENSITIVE</span>
              </div>
            ) : (
              <div
                className="flex items-center gap-2 text-[10.5px] font-medium tracking-[0.1em]"
                style={{ color: 'var(--rl-mute)', fontFamily: 'var(--rl-mono)' }}
              >
                <span className="h-1.5 w-1.5 shrink-0" style={{ background: 'var(--rl-ink)' }} />
                <span>{t('auth.loginDescription')}</span>
              </div>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}

'use client';

import React, { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { RhineLogo } from '@/components/rhine-login/RhineLogo';
import { RhineAuthRing } from '@/components/rhine-login/RhineAuthRing';
import { RhineDecodeTitle } from '@/components/rhine-ui/RhineDecodeTitle';
import { RhineAmbientStage } from '@/components/rhine-ui/RhineAmbientStage';
import { playRhineSfx } from '@/lib/audio/rhine-sfx';
import { useLanguage } from '@/contexts/LanguageContext';

export type RhineBootMode = 'to-settings' | 'to-home';

interface RhineVaultBootOverlayProps {
  open: boolean;
  onComplete: () => void;
  moduleCount?: number;
  mode?: RhineBootMode;
}

const COLLAPSE_DONE_MS = 1220;
const DISSOLVE_START_MS = 1420;
const TOTAL_DONE_MS = 2160;
const EARLY_DISSOLVE_MS = 780;

export function RhineVaultBootOverlay({
  open,
  onComplete,
  moduleCount = 11,
  mode = 'to-settings',
}: RhineVaultBootOverlayProps) {
  const { language } = useLanguage();
  const isZh = language === 'zh';
  const mounted = useSyncExternalStore(
    () => () => {},
    () => true,
    () => false
  );
  const [phase, setPhase] = useState<'fadein' | 'scan' | 'dissolve'>('fadein');

  const onCompleteRef = useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  const timersRef = useRef<number[]>([]);
  const dissolvingRef = useRef(false);

  const clearTimers = useCallback(() => {
    for (const id of timersRef.current) {
      window.clearTimeout(id);
    }
    timersRef.current = [];
  }, []);

  const setHeaderPhase = useCallback((next?: 'collapsing' | 'hidden' | 'expanding') => {
    if (typeof document === 'undefined') return;
    if (!next) {
      delete document.documentElement.dataset.rhineHeaderPhase;
    } else {
      document.documentElement.dataset.rhineHeaderPhase = next;
    }
  }, []);

  const finishBoot = useCallback(() => {
    clearTimers();
    dissolvingRef.current = false;
    setHeaderPhase(undefined);
    onCompleteRef.current();
  }, [clearTimers, setHeaderPhase]);

  const triggerEarlyDismiss = useCallback(() => {
    if (dissolvingRef.current) return;
    dissolvingRef.current = true;
    clearTimers();
    setPhase('dissolve');
    setHeaderPhase('expanding');
    const doneId = window.setTimeout(() => {
      finishBoot();
    }, EARLY_DISSOLVE_MS);
    timersRef.current = [doneId];
  }, [clearTimers, finishBoot, setHeaderPhase]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;

    const reducedMotion =
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reducedMotion) {
      setHeaderPhase(undefined);
      const rafSkip = window.requestAnimationFrame(() => onCompleteRef.current());
      return () => window.cancelAnimationFrame(rafSkip);
    }

    clearTimers();
    dissolvingRef.current = false;
    playRhineSfx('ring-pulse');
    const tFadeIn = window.requestAnimationFrame(() => setPhase('fadein'));
    setHeaderPhase('collapsing');

    const tScan = window.setTimeout(() => setPhase('scan'), 200);
    const tHeaderHidden = window.setTimeout(() => {
      setHeaderPhase('hidden');
    }, COLLAPSE_DONE_MS);
    const tDissolve = window.setTimeout(() => {
      dissolvingRef.current = true;
      setPhase('dissolve');
      setHeaderPhase('expanding');
    }, DISSOLVE_START_MS);
    const tDone = window.setTimeout(() => {
      finishBoot();
    }, TOTAL_DONE_MS);

    timersRef.current = [tScan, tHeaderHidden, tDissolve, tDone];

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Enter' || event.key === 'Escape' || event.key === ' ') {
        event.preventDefault();
        triggerEarlyDismiss();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.cancelAnimationFrame(tFadeIn);
      clearTimers();
      dissolvingRef.current = false;
      setHeaderPhase(undefined);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [clearTimers, finishBoot, open, setHeaderPhase, triggerEarlyDismiss]);

  if (!open || !mounted || typeof document === 'undefined') return null;

  const isToHome = mode === 'to-home';

  const statusRows = isToHome
    ? isZh
      ? [
          { label: '已同步全局配置与视图状态', tag: 'OK' },
          { label: '正在重建归档矩阵与检索索引', tag: 'OK' },
          { label: '画廊显示通道就绪', tag: 'READY' },
        ]
      : [
          { label: 'CONFIGURATION & VIEW STATE SYNCED', tag: 'OK' },
          { label: 'REBUILDING ARCHIVE MATRIX & INDEX', tag: 'OK' },
          { label: 'GALLERY DISPLAY CHANNELS READY', tag: 'READY' },
        ]
    : isZh
      ? [
          { label: '终端身份校验与访问权限同步', tag: 'OK' },
          { label: `已加载 ${moduleCount} 项系统控制模块`, tag: 'OK' },
          { label: '核心配置与运行状态就绪', tag: 'READY' },
        ]
      : [
          { label: 'OPERATOR IDENTITY & CLEARANCE SYNCED', tag: 'OK' },
          { label: `${moduleCount} SYSTEM CONTROL MODULES MOUNTED`, tag: 'OK' },
          { label: 'CORE CONFIGURATION & TELEMETRY STANDBY', tag: 'READY' },
        ];

  const eyebrowText = isToHome
    ? 'SYNTHESIZE INFORMATION // MATRIX'
    : 'SYNTHESIZE INFORMATION // TERMINAL';

  const headlineLines: string[] = isToHome
    ? isZh
      ? ['莱茵生命 · 归档主矩阵']
      : ['RHINE LAB', 'ARCHIVE MATRIX']
    : isZh
      ? ['莱茵生命 · 系统控制终端']
      : ['RHINE LAB', 'CONTROL CONSOLE'];

  return createPortal(
    <div
      data-testid="rhine-vault-boot"
      data-boot-mode={mode}
      data-boot-phase={phase}
      role="dialog"
      aria-label={isToHome ? 'Rhine Lab Archive Matrix Loading' : 'Rhine Lab System Control Boot Sequence'}
      onClick={triggerEarlyDismiss}
      className="rhine-app-grid fixed inset-0 z-[95] flex cursor-pointer flex-col items-center justify-center bg-background px-6 pt-[76px] pb-6 text-foreground select-none"
      style={{
        opacity: phase === 'dissolve' ? 0 : 1,
        pointerEvents: phase === 'dissolve' ? 'none' : 'auto',
        ['--rl-ink' as string]: 'hsl(var(--foreground))',
        ['--rl-orange' as string]: 'hsl(var(--rhine-accent))',
        ['--rl-lime' as string]: 'hsl(var(--rhine-accent))',
        ['--rl-paper' as string]: 'hsl(var(--background))',
        transition:
          phase === 'dissolve'
            ? 'opacity 720ms cubic-bezier(0.4, 0, 0.2, 1)'
            : 'none',
      }}
    >
      {/* Unified Rhine ambient optics behind boot sequence */}
      <RhineAmbientStage
        fullViewport
        label={isToHome ? 'RHINE-OS // MATRIX SYNC' : 'RHINE-OS // TERMINAL BOOT'}
        className="z-0"
      />

      {/* Fixed-proportion Rhine Lab AuthRing (outer dashed ring ~300px, consistent gap to text below) */}
      <div className="relative z-10 flex w-full max-w-lg flex-col items-center gap-6">
        <div className="relative flex h-[312px] w-[312px] max-w-[82vw] shrink-0 items-center justify-center">
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center scale-[0.92]">
            <RhineAuthRing
              visible
              variant="ambient"
              contracting
              softInnerRings={phase !== 'fadein'}
              progress={0}
              label=""
            />
          </div>

          <div
            className="relative z-10 transition-all duration-500"
            style={{
              opacity: phase === 'fadein' ? 0.35 : 1,
              transform: phase === 'fadein' ? 'scale(0.9)' : 'scale(1)',
            }}
          >
            <RhineLogo width={124} color="currentColor" caption={false} durationMs={1180} />
          </div>
        </div>

        {/* Clearance scanner beam + flanking wide Latin tags */}
        <div className="w-72 sm:w-96 space-y-1.5">
          <div className="flex items-center justify-between rhine-eyebrow text-[11px] font-bold tracking-[0.22em] text-muted-foreground">
            <span>RHINE LAB</span>
            <span>ANALYSIS OS V4.2</span>
          </div>
          <div className="relative h-1.5 w-full overflow-hidden bg-border/75">
            <div
              className="h-full bg-rhine-accent transition-all duration-900 ease-out"
              style={{ width: phase === 'fadein' ? '20%' : '100%' }}
            />
          </div>
        </div>

        <div className="w-full max-w-lg space-y-4 text-center">
          <div className="space-y-1 text-center">
            <div className="rhine-eyebrow slash text-xs font-bold tracking-[0.24em] text-muted-foreground">
              {eyebrowText}
            </div>
            <div className="font-sans text-2xl font-black leading-tight tracking-[0.06em] text-foreground sm:text-3xl text-center space-y-0.5">
              {headlineLines.map((line, idx) => (
                <div key={`${mode}-${idx}-${line}`} className="w-full text-center">
                  <RhineDecodeTitle
                    text={line}
                    duration={520}
                    scrambleAll
                    className="block w-full text-center"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="mx-auto w-full max-w-md divide-y divide-border/60 border-y border-border/80 bg-card/55 px-4 py-1 text-left font-mono text-xs font-light tracking-[0.11em] text-foreground/85 sm:text-[13px]">
            {statusRows.map((row, idx) => (
              <div
                key={row.label}
                className="flex items-center justify-between gap-3 py-2 transition-opacity duration-300"
                style={{ opacity: phase === 'fadein' && idx > 0 ? 0.3 : 1 }}
              >
                <span className="truncate font-light">{row.label}</span>
                <span className="rhine-field shrink-0 text-[11px] font-normal tracking-[0.14em] text-foreground/85">
                  [{row.tag}]
                </span>
              </div>
            ))}
          </div>

          <div className="font-mono text-[11px] font-light tracking-[0.14em] text-muted-foreground">
            {isZh ? '点击任意处或按 ESC / ENTER 立即进入' : 'CLICK OR PRESS ESC / ENTER TO ENTER IMMEDIATELY'}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}

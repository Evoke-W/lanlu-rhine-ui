'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from 'react';
import {
  playRhineSfx,
  readRhineAudioEnabled,
  setRhineAudioEnabled,
  unlockRhineAudio,
  type RhineSfxKey,
} from '@/lib/audio/rhine-sfx';

interface RhineAudioContextValue {
  enabled: boolean;
  setEnabled: (next: boolean) => void;
  toggleEnabled: () => void;
  playSfx: (key: RhineSfxKey, options?: { volume?: number }) => void;
}

const VALID_CUSTOM_SFX = new Set<RhineSfxKey>([
  'click',
  'toggle',
  'confirm',
  'alert',
  'panel-open',
  'panel-close',
  'unlock',
  'denied',
  'logout',
  'ring-pulse',
]);

const RhineAudioContext = createContext<RhineAudioContextValue>({
  enabled: true,
  setEnabled: () => {},
  toggleEnabled: () => {},
  playSfx: () => {},
});

function subscribeAudioStore(listener: () => void) {
  if (typeof window === 'undefined') return () => {};
  const onAudio = () => listener();
  window.addEventListener('rhine:audio', onAudio);
  window.addEventListener('storage', onAudio);
  return () => {
    window.removeEventListener('rhine:audio', onAudio);
    window.removeEventListener('storage', onAudio);
  };
}

function getClientSnapshot(): boolean {
  return readRhineAudioEnabled();
}

function getServerSnapshot(): boolean {
  return true;
}

const INTERACTIVE_SELECTOR =
  'button, a[href], [role="button"], [role="tab"], [role="menuitem"], [role="switch"], [role="option"], [data-sfx]';

export function RhineAudioProvider({ children }: { children: React.ReactNode }) {
  const enabled = useSyncExternalStore(subscribeAudioStore, getClientSnapshot, getServerSnapshot);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    // Sync html[data-audio] on mount
    readRhineAudioEnabled();

    const onPointerDown = (event: PointerEvent) => {
      if (event.button !== 0 && event.pointerType === 'mouse') return;
      unlockRhineAudio();

      const target = event.target as HTMLElement | null;
      if (!target || typeof target.closest !== 'function') return;

      const interactive = target.closest(INTERACTIVE_SELECTOR) as HTMLElement | null;
      if (!interactive) return;

      if (
        (interactive as HTMLButtonElement).disabled ||
        interactive.getAttribute('aria-disabled') === 'true'
      ) {
        return;
      }

      const explicit = interactive.getAttribute('data-sfx') ?? interactive.closest('[data-sfx]')?.getAttribute('data-sfx');
      if (explicit === 'none') return;

      if (explicit && VALID_CUSTOM_SFX.has(explicit as RhineSfxKey)) {
        playRhineSfx(explicit as RhineSfxKey);
        return;
      }

      if (interactive.getAttribute('role') === 'switch') {
        playRhineSfx('toggle');
        return;
      }

      playRhineSfx('click');
    };

    window.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, { capture: true });
    };
  }, []);

  const setEnabled = useCallback((next: boolean) => {
    setRhineAudioEnabled(next);
  }, []);

  const toggleEnabled = useCallback(() => {
    const next = !readRhineAudioEnabled();
    setRhineAudioEnabled(next);
    if (next) {
      playRhineSfx('toggle', { force: true });
    }
  }, []);

  const playSfx = useCallback((key: RhineSfxKey, options?: { volume?: number }) => {
    playRhineSfx(key, options);
  }, []);

  const value = useMemo<RhineAudioContextValue>(
    () => ({ enabled, setEnabled, toggleEnabled, playSfx }),
    [enabled, playSfx, setEnabled, toggleEnabled]
  );

  return <RhineAudioContext.Provider value={value}>{children}</RhineAudioContext.Provider>;
}

export function useRhineAudio() {
  return useContext(RhineAudioContext);
}

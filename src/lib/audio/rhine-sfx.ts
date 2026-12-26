/**
 * Lightweight Web Audio API Sound Effects Manager for Rhine Lab WebUI.
 * Reuses authentic Rhine Lab `.wav` cues from `/sfx/rhine/*.wav` with:
 * - Lazy AudioContext creation + first-gesture unlock (iOS Safari / Chrome friendly)
 * - In-memory decoded AudioBuffer cache for zero-latency playback
 * - Per-cue cooldown to prevent double-firing on nested controls
 * - Global mute persistence (`localStorage['rhine.audio']`, default ON)
 */

export type RhineSfxKey =
  | 'click'
  | 'toggle'
  | 'confirm'
  | 'alert'
  | 'panel-open'
  | 'panel-close'
  | 'unlock'
  | 'denied'
  | 'logout'
  | 'ring-pulse';

interface CueSpec {
  file: string;
  gain: number;
  cooldownMs: number;
}

const SFX_BASE_PATH = '/sfx/rhine/';
const STORAGE_KEY = 'rhine.audio';
const MASTER_VOLUME = 0.34;

const CUE_MAP: Record<RhineSfxKey, CueSpec> = {
  click: { file: 'ui_click.wav', gain: 0.78, cooldownMs: 45 },
  toggle: { file: 'ui_toggle.wav', gain: 0.72, cooldownMs: 70 },
  confirm: { file: 'ui_confirm.wav', gain: 0.76, cooldownMs: 80 },
  alert: { file: 'ui_alert.wav', gain: 0.8, cooldownMs: 140 },
  'panel-open': { file: 'panel_open.wav', gain: 0.68, cooldownMs: 90 },
  'panel-close': { file: 'panel_close.wav', gain: 0.64, cooldownMs: 90 },
  unlock: { file: 'boot_unlock.wav', gain: 0.88, cooldownMs: 260 },
  denied: { file: 'error_braam.wav', gain: 0.85, cooldownMs: 320 },
  logout: { file: 'exit.wav', gain: 0.82, cooldownMs: 320 },
  'ring-pulse': { file: 'ring_pulse.wav', gain: 0.62, cooldownMs: 160 },
};

const CORE_PRELOAD_CUES: RhineSfxKey[] = [
  'click',
  'toggle',
  'confirm',
  'panel-open',
  'panel-close',
];

let audioCtx: AudioContext | null = null;
let masterGain: GainNode | null = null;
let audioEnabledState: boolean | null = null;
let warmed = false;
const bufferCache = new Map<RhineSfxKey, Promise<AudioBuffer | null>>();
const lastPlayedAt = new Map<RhineSfxKey, number>();

function getAudioContextCtor(): (new () => AudioContext) | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: new () => AudioContext;
    webkitAudioContext?: new () => AudioContext;
  };
  return w.AudioContext || w.webkitAudioContext || null;
}

export function readRhineAudioEnabled(): boolean {
  if (audioEnabledState !== null) return audioEnabledState;
  if (typeof window === 'undefined') return true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    audioEnabledState = raw === null ? true : raw !== '0' && raw !== 'off' && raw !== 'false';
  } catch {
    audioEnabledState = true;
  }
  syncAudioDataset(audioEnabledState);
  return audioEnabledState;
}

function syncAudioDataset(enabled: boolean) {
  if (typeof document === 'undefined') return;
  document.documentElement.dataset.audio = enabled ? 'on' : 'off';
}

export function setRhineAudioEnabled(enabled: boolean): void {
  audioEnabledState = enabled;
  syncAudioDataset(enabled);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, enabled ? '1' : '0');
    } catch {
      // Ignore storage errors
    }
    window.dispatchEvent(new CustomEvent('rhine:audio', { detail: { on: enabled } }));
  }
  if (enabled) {
    unlockRhineAudio();
  }
}

function ensureContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = getAudioContextCtor();
  if (!Ctor) return null;
  try {
    if (!audioCtx || audioCtx.state === 'closed') {
      audioCtx = new Ctor();
      masterGain = audioCtx.createGain();
      masterGain.gain.value = MASTER_VOLUME;
      masterGain.connect(audioCtx.destination);
    }
    if (audioCtx.state === 'suspended') {
      void audioCtx.resume().catch(() => {});
    }
    return audioCtx;
  } catch {
    return null;
  }
}

function loadBuffer(key: RhineSfxKey, ctx: AudioContext): Promise<AudioBuffer | null> {
  const existing = bufferCache.get(key);
  if (existing) return existing;

  const spec = CUE_MAP[key];
  const pending = fetch(`${SFX_BASE_PATH}${spec.file}`, { cache: 'force-cache' })
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.arrayBuffer();
    })
    .then((buf) => ctx.decodeAudioData(buf))
    .catch(() => {
      bufferCache.delete(key);
      return null;
    });

  bufferCache.set(key, pending);
  return pending;
}

export function unlockRhineAudio(): void {
  if (!readRhineAudioEnabled()) return;
  const ctx = ensureContext();
  if (!ctx) return;
  if (!warmed) {
    warmed = true;
    for (const key of CORE_PRELOAD_CUES) {
      void loadBuffer(key, ctx);
    }
  }
}

export function playRhineSfx(key: RhineSfxKey, options?: { volume?: number; force?: boolean }): void {
  if (typeof window === 'undefined') return;
  if (typeof document !== 'undefined' && document.hidden) return;
  if (!options?.force && !readRhineAudioEnabled()) return;

  const spec = CUE_MAP[key];
  if (!spec) return;

  const now = performance.now();
  const prev = lastPlayedAt.get(key) ?? 0;
  if (now - prev < spec.cooldownMs) return;
  lastPlayedAt.set(key, now);

  const ctx = ensureContext();
  if (!ctx || !masterGain) return;

  void loadBuffer(key, ctx).then((buffer) => {
    if (!buffer || !masterGain || ctx.state === 'closed') return;
    if (!options?.force && !readRhineAudioEnabled()) return;
    if (typeof document !== 'undefined' && document.hidden) return;

    const trigger = () => {
      if (!masterGain || ctx.state !== 'running') return;
      try {
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        const gainNode = ctx.createGain();
        gainNode.gain.value = spec.gain * (options?.volume ?? 1);
        src.connect(gainNode);
        gainNode.connect(masterGain);
        // Disconnect audio graph nodes immediately upon playback end to prevent graph accumulation
        src.onended = () => {
          try {
            src.disconnect();
            gainNode.disconnect();
          } catch {
            // Ignore already-disconnected nodes
          }
        };
        src.start(0);
      } catch {
        // Never block UI on audio playback failure
      }
    };

    if (ctx.state === 'running') {
      trigger();
    } else {
      void ctx.resume().then(trigger).catch(() => {});
    }
  });
}

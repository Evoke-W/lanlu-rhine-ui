export type RhineLoginPhase = 'ready' | 'verifying' | 'denied' | 'granted';

export type RhineExitStage = 'idle' | 'ring' | 'shockwave' | 'welcome' | 'fadeout';

export type WebglMode = 'pending' | 'webgl' | 'fallback';

export interface CommandLogEntry {
  id: number;
  text: string;
}

export interface Point2D {
  x: number;
  y: number;
}

export interface ProjectedAnchors {
  a: Point2D;
  b: Point2D;
  centre: Point2D;
}

export interface RhineSculptureHandle {
  triggerPulse: () => void;
  playDissolve: (durationMs?: number) => void;
}

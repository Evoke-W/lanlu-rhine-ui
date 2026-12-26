'use client';

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { detectRhineGpuCapabilities, type RhineGpuCapabilities } from '@/lib/utils/gpu-capabilities';
import { RhineLiquidGlassFilterHost } from '@/components/rhine-ui/RhineLiquidGlassFilterHost';

export const RHINE_PANEL_BLUR_STORAGE_KEY = 'rhine.ui.panelBlurLevel';
export const RHINE_OVERLAY_BLUR_STORAGE_KEY = 'rhine.ui.overlayBlurLevel';
export const RHINE_TINT_STORAGE_KEY = 'rhine.ui.tintLevel';
export const RHINE_OVERLAY_TINT_STORAGE_KEY = 'rhine.ui.overlayTintLevel';
export const RHINE_DISPERSION_STORAGE_KEY = 'rhine.ui.dispersionLevel';
export const RHINE_SPECULAR_STORAGE_KEY = 'rhine.ui.specularLevel';
export const RHINE_CORNER_STORAGE_KEY = 'rhine.ui.cornerLevel';
export const RHINE_ADAPTIVE_LUMINANCE_STORAGE_KEY = 'rhine.ui.adaptiveLuminance';
export const RHINE_GPU_PROFILE_STORAGE_KEY = 'rhine.ui.gpuProfile';
export const RHINE_DPR_CAP_STORAGE_KEY = 'rhine.ui.dprCap';
export const RHINE_CATEGORY_ROWS_PAGE_SIZE_STORAGE_KEY = 'rhine.ui.categoryRowsPageSize';
export const RHINE_COVER_CROP_STORAGE_KEY = 'rhine.ui.coverCrop';
const RHINE_DEFAULTS_VERSION_KEY = 'rhine.ui.defaultsVersion';
const CURRENT_DEFAULTS_VERSION = '6';

export type RhineGpuProfile = 'auto' | 'high' | 'balanced' | 'lite';
export type RhineDprCap = 0.75 | 1 | 1.5 | 2;

export const DEFAULT_CATEGORY_ROWS_PAGE_SIZE = 35;
export const MIN_CATEGORY_ROWS_PAGE_SIZE = 5;
export const MAX_CATEGORY_ROWS_PAGE_SIZE = 200;
export const DEFAULT_COVER_CROP = false;

export const DEFAULT_PANEL_BLUR_LEVEL = 22;
export const DEFAULT_OVERLAY_BLUR_LEVEL = 52;
export const DEFAULT_TINT_LEVEL = 15;
export const DEFAULT_OVERLAY_TINT_LEVEL = 85;
export const DEFAULT_DISPERSION_LEVEL = 25;
export const DEFAULT_SPECULAR_LEVEL = 75;
export const DEFAULT_CORNER_LEVEL = 0;
export const DEFAULT_ADAPTIVE_LUMINANCE = true;
export const DEFAULT_GPU_PROFILE: RhineGpuProfile = 'auto';
export const DEFAULT_DPR_CAP: RhineDprCap = 1.5;

export const DEFAULT_PANEL_BLUR_DETENT = DEFAULT_PANEL_BLUR_LEVEL;
export const DEFAULT_OVERLAY_BLUR_DETENT = DEFAULT_OVERLAY_BLUR_LEVEL;
export const DEFAULT_TINT_DETENT = DEFAULT_TINT_LEVEL;
export const DEFAULT_OVERLAY_TINT_DETENT = DEFAULT_OVERLAY_TINT_LEVEL;
export const DEFAULT_DISPERSION_DETENT = DEFAULT_DISPERSION_LEVEL;
export const APPLE_CORNER_DETENT = 60;

export interface RhineGlassMetrics {
  panelBlurPx: number;
  overlayBlurPx: number;
  panelBlurLabelZh: string;
  panelBlurLabelEn: string;
  overlayBlurLabelZh: string;
  overlayBlurLabelEn: string;
  dispersionPx: number;
  dispersionLabelZh: string;
  dispersionLabelEn: string;
  saturationPct: number;
  specularAlpha: number;
  brightnessFactor: number;
  contrastFactor: number;
}

export interface RhineTintMetrics {
  panelAlphaLight: number;
  panelAlphaDark: number;
  navAlphaLight: number;
  navAlphaDark: number;
  cardAlphaLight: number;
  cardAlphaDark: number;
  inputAlphaLight: number;
  inputAlphaDark: number;
  modeLabelZh: string;
  modeLabelEn: string;
}

export interface RhineOverlayTintMetrics {
  overlayAlphaLight: number;
  overlayAlphaDark: number;
  overlayInputAlphaLight: number;
  overlayInputAlphaDark: number;
  modeLabelZh: string;
  modeLabelEn: string;
}

export interface RhineCornerMetrics {
  mode: 'chamfer' | 'rounded';
  sheetPx: number;
  panelPx: number;
  cardPx: number;
  controlPx: number;
  chipPx: number;
  logoRx: number;
  modeLabelZh: string;
  modeLabelEn: string;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function computeAdaptiveLuminanceCompensation(luminance: number): {
  brightnessFactor: number;
  contrastFactor: number;
  blurMultiplier: number;
} {
  const rawL = clamp(luminance * 2 - 1, -1, 1);
  const shapedL = Math.sign(rawL) * rawL * rawL;
  const brightnessFactor = Number(clamp(1.0 - shapedL * 0.06, 0.92, 1.08).toFixed(3));
  const contrastFactor = Number(clamp(1.0 + Math.abs(shapedL) * 0.05, 0.96, 1.08).toFixed(3));
  const blurMultiplier = Number(clamp(1.0 + Math.abs(shapedL) * 0.1, 0.95, 1.12).toFixed(3));
  return { brightnessFactor, contrastFactor, blurMultiplier };
}

function describeBlurLevel(level: number): { zh: string; en: string } {
  if (level === 0) return { zh: '纯净无雾', en: 'Crystal Clear' };
  if (level <= 30) return { zh: '轻透微磨', en: 'Light Frost' };
  if (level <= 68) return { zh: '经典磨砂', en: 'Frosted' };
  return { zh: '深度雾化', en: 'Deep Frost' };
}

export function computeGlassMetrics(options?: {
  panelBlurLevel?: number;
  overlayBlurLevel?: number;
  dispersionLevel?: number;
  specularLevel?: number;
  adaptiveLuminance?: boolean;
  backdropLuminance?: number;
  gpuProfile?: RhineGpuProfile;
}): RhineGlassMetrics {
  const pBlur = clamp(Math.round(options?.panelBlurLevel ?? DEFAULT_PANEL_BLUR_LEVEL), 0, 100);
  const oBlur = clamp(Math.round(options?.overlayBlurLevel ?? DEFAULT_OVERLAY_BLUR_LEVEL), 0, 100);
  const disp = clamp(Math.round(options?.dispersionLevel ?? DEFAULT_DISPERSION_LEVEL), 0, 100);
  const spec = clamp(Math.round(options?.specularLevel ?? DEFAULT_SPECULAR_LEVEL), 0, 100) / 100;
  const gpuProfile = options?.gpuProfile ?? DEFAULT_GPU_PROFILE;

  const adaptive = options?.adaptiveLuminance
    ? computeAdaptiveLuminanceCompensation(options?.backdropLuminance ?? 0.72)
    : { brightnessFactor: 1, contrastFactor: 1, blurMultiplier: 1 };

  const profileBlurCap = gpuProfile === 'lite' ? 10 : gpuProfile === 'balanced' ? 16 : 24;
  const calcBlurPx = (lvl: number) =>
    lvl === 0 ? 0 : Number(clamp(Math.pow(lvl / 100, 1.12) * 24 * adaptive.blurMultiplier, 0, profileBlurCap).toFixed(1));

  const panelBlurPx = calcBlurPx(pBlur);
  const overlayBlurPx = calcBlurPx(oBlur);

  const maxBlurNorm = Math.max(pBlur, oBlur) / 100;
  const saturationPct = Math.round(lerp(100, 165, Math.max(maxBlurNorm * 0.75, (disp / 100) * 0.45)));
  const specularAlpha = Number(clamp(lerp(0.0, 0.95, spec), 0.0, 0.96).toFixed(2));

  // Direct global chromatic dispersion split (0% => 0px off, 1..100% => 0.35px..3.8px clean RGB split)
  const dispersionPx = disp === 0 ? 0 : Number(lerp(0.35, 3.8, Math.pow(disp / 100, 1.05)).toFixed(2));

  const pLabel = describeBlurLevel(pBlur);
  const oLabel = describeBlurLevel(oBlur);

  let dispersionLabelZh = '轻柔色散';
  let dispersionLabelEn = 'Subtle';
  if (disp === 0) {
    dispersionLabelZh = '关闭色散';
    dispersionLabelEn = 'Off';
  } else if (disp <= 35) {
    dispersionLabelZh = '轻柔色散';
    dispersionLabelEn = 'Subtle';
  } else if (disp <= 72) {
    dispersionLabelZh = '清晰色散';
    dispersionLabelEn = 'Balanced';
  } else {
    dispersionLabelZh = '强烈棱镜';
    dispersionLabelEn = 'Vivid';
  }

  return {
    panelBlurPx,
    overlayBlurPx,
    panelBlurLabelZh: pLabel.zh,
    panelBlurLabelEn: pLabel.en,
    overlayBlurLabelZh: oLabel.zh,
    overlayBlurLabelEn: oLabel.en,
    dispersionPx,
    dispersionLabelZh,
    dispersionLabelEn,
    saturationPct,
    specularAlpha,
    brightnessFactor: adaptive.brightnessFactor,
    contrastFactor: adaptive.contrastFactor,
  };
}

export function computeTintMetrics(rawLevel: number): RhineTintMetrics {
  const level = clamp(Math.round(rawLevel), 0, 100);
  const t = level / 100;

  // Strictly 0.00 alpha at 0% so crystal-clear glass has ZERO grey backing fog
  const panelAlphaLight = Number(lerp(0.0, 0.94, t).toFixed(3));
  const panelAlphaDark = Number(lerp(0.0, 0.92, t).toFixed(3));
  const navAlphaLight = panelAlphaLight;
  const navAlphaDark = panelAlphaDark;
  const cardAlphaLight = panelAlphaLight;
  const cardAlphaDark = panelAlphaDark;
  const inputAlphaLight = level === 0 ? 0.04 : Number(clamp(panelAlphaLight + 0.08, 0.04, 0.94).toFixed(3));
  const inputAlphaDark = level === 0 ? 0.04 : Number(clamp(panelAlphaDark + 0.08, 0.04, 0.92).toFixed(3));

  let modeLabelZh = '默认清透';
  let modeLabelEn = 'Default Airy';
  if (level <= 4) {
    modeLabelZh = '纯透无底';
    modeLabelEn = 'Ultra Clear';
  } else if (Math.abs(level - DEFAULT_TINT_DETENT) <= 8) {
    modeLabelZh = '默认清透';
    modeLabelEn = 'Default Airy';
  } else if (level < 76) {
    modeLabelZh = '均衡底色';
    modeLabelEn = 'Balanced Tint';
  } else {
    modeLabelZh = '高实底色';
    modeLabelEn = 'Solid Backing';
  }

  return {
    panelAlphaLight,
    panelAlphaDark,
    navAlphaLight,
    navAlphaDark,
    cardAlphaLight,
    cardAlphaDark,
    inputAlphaLight,
    inputAlphaDark,
    modeLabelZh,
    modeLabelEn,
  };
}

export function computeOverlayTintMetrics(rawLevel: number): RhineOverlayTintMetrics {
  const level = clamp(Math.round(rawLevel), 0, 100);
  const t = level / 100;

  const overlayAlphaLight = Number(lerp(0.0, 0.96, t).toFixed(3));
  const overlayAlphaDark = Number(lerp(0.0, 0.95, t).toFixed(3));
  const overlayInputAlphaLight = level === 0 ? 0.06 : Number(clamp(overlayAlphaLight + 0.08, 0.06, 0.97).toFixed(3));
  const overlayInputAlphaDark = level === 0 ? 0.06 : Number(clamp(overlayAlphaDark + 0.08, 0.06, 0.96).toFixed(3));

  let modeLabelZh = '推荐清晰';
  let modeLabelEn = 'Recommended';
  if (level <= 4) {
    modeLabelZh = '纯透浮层';
    modeLabelEn = 'Clear Overlay';
  } else if (level < 68) {
    modeLabelZh = '半透浮层';
    modeLabelEn = 'Medium Overlay';
  } else if (level < 95) {
    modeLabelZh = '推荐清晰';
    modeLabelEn = 'Recommended';
  } else {
    modeLabelZh = '实底浮层';
    modeLabelEn = 'Solid Overlay';
  }

  return {
    overlayAlphaLight,
    overlayAlphaDark,
    overlayInputAlphaLight,
    overlayInputAlphaDark,
    modeLabelZh,
    modeLabelEn,
  };
}

export function computeCornerMetrics(rawLevel: number): RhineCornerMetrics {
  const level = clamp(Math.round(rawLevel), 0, 100);
  if (level === 0) {
    return {
      mode: 'chamfer',
      sheetPx: 0,
      panelPx: 16,
      cardPx: 2,
      controlPx: 2,
      chipPx: 2,
      logoRx: 2,
      modeLabelZh: '莱茵缺角（初始）',
      modeLabelEn: 'Rhine Chamfer (Default)',
    };
  }

  const interp = (at1: number, at60: number, at100: number): number => {
    if (level <= APPLE_CORNER_DETENT) {
      const t = (level - 1) / (APPLE_CORNER_DETENT - 1);
      return Math.round(lerp(at1, at60, t));
    }
    const t = (level - APPLE_CORNER_DETENT) / (100 - APPLE_CORNER_DETENT);
    return Math.round(lerp(at60, at100, t));
  };

  const sheetPx = interp(0, 26, 36);
  const panelPx = interp(0, 20, 28);
  const cardPx = interp(0, 16, 24);
  const controlPx = interp(0, 12, 20);
  const chipPx = level >= 92 ? 9999 : interp(0, 8, 16);
  const logoRx = interp(0, 8, 12);

  let modeLabelZh = '同心圆角';
  let modeLabelEn = 'Concentric';
  if (level <= 8) {
    modeLabelZh = '极简直角';
    modeLabelEn = 'Sharp Rect';
  } else if (Math.abs(level - APPLE_CORNER_DETENT) <= 3) {
    modeLabelZh = 'Apple HIG 规范 (26/20/16pt)';
    modeLabelEn = 'Apple HIG Standard';
  } else if (level < APPLE_CORNER_DETENT) {
    modeLabelZh = '柔和圆角';
    modeLabelEn = 'Soft Rounded';
  } else if (level >= 90) {
    modeLabelZh = '胶囊圆润';
    modeLabelEn = 'Max Capsule';
  } else {
    modeLabelZh = '深度圆润';
    modeLabelEn = 'Deep Rounded';
  }

  return {
    mode: 'rounded',
    sheetPx,
    panelPx,
    cardPx,
    controlPx,
    chipPx,
    logoRx,
    modeLabelZh,
    modeLabelEn,
  };
}

interface RhineAppearanceContextValue {
  panelBlurLevel: number;
  overlayBlurLevel: number;
  tintLevel: number;
  overlayTintLevel: number;
  dispersionLevel: number;
  specularLevel: number;
  cornerLevel: number;
  adaptiveLuminance: boolean;
  gpuProfile: RhineGpuProfile;
  dprCap: RhineDprCap;
  categoryRowsPageSize: number;
  coverCrop: boolean;
  sampledLuminance: number;
  gpuCapabilities: RhineGpuCapabilities | null;
  glassMetrics: RhineGlassMetrics;
  tintMetrics: RhineTintMetrics;
  overlayTintMetrics: RhineOverlayTintMetrics;
  cornerMetrics: RhineCornerMetrics;
  setPanelBlurLevel: (level: number) => void;
  setOverlayBlurLevel: (level: number) => void;
  setTintLevel: (level: number) => void;
  setOverlayTintLevel: (level: number) => void;
  setDispersionLevel: (level: number) => void;
  setSpecularLevel: (level: number) => void;
  setCornerLevel: (level: number) => void;
  setAdaptiveLuminance: (enabled: boolean) => void;
  setGpuProfile: (profile: RhineGpuProfile) => void;
  setDprCap: (cap: RhineDprCap) => void;
  setCategoryRowsPageSize: (size: number) => void;
  setCoverCrop: (enabled: boolean) => void;
  resetAppearance: () => void;
}

const RhineAppearanceContext = createContext<RhineAppearanceContextValue | null>(null);

function applyAppearanceToDocument(
  glass: RhineGlassMetrics,
  tint: RhineTintMetrics,
  overlayTint: RhineOverlayTintMetrics,
  corner: RhineCornerMetrics,
  optics: {
    adaptiveLuminance: boolean;
    gpuProfile: RhineGpuProfile;
    dprCap: RhineDprCap;
  }
) {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;

  root.style.setProperty('--rhine-glass-panel-alpha-light', String(tint.panelAlphaLight));
  root.style.setProperty('--rhine-glass-panel-alpha-dark', String(tint.panelAlphaDark));
  root.style.setProperty('--rhine-glass-card-alpha-light', String(tint.cardAlphaLight));
  root.style.setProperty('--rhine-glass-card-alpha-dark', String(tint.cardAlphaDark));
  root.style.setProperty('--rhine-glass-nav-alpha-light', String(tint.navAlphaLight));
  root.style.setProperty('--rhine-glass-nav-alpha-dark', String(tint.navAlphaDark));
  root.style.setProperty('--rhine-glass-input-alpha-light', String(tint.inputAlphaLight));
  root.style.setProperty('--rhine-glass-input-alpha-dark', String(tint.inputAlphaDark));
  root.style.setProperty('--rhine-glass-overlay-alpha-light', String(overlayTint.overlayAlphaLight));
  root.style.setProperty('--rhine-glass-overlay-alpha-dark', String(overlayTint.overlayAlphaDark));
  root.style.setProperty('--rhine-glass-overlay-input-alpha-light', String(overlayTint.overlayInputAlphaLight));
  root.style.setProperty('--rhine-glass-overlay-input-alpha-dark', String(overlayTint.overlayInputAlphaDark));

  root.style.setProperty('--rhine-glass-panel-blur', `${glass.panelBlurPx}px`);
  root.style.setProperty('--rhine-glass-overlay-blur', `${glass.overlayBlurPx}px`);
  root.style.setProperty('--rhine-glass-blur', `${glass.panelBlurPx}px`);
  root.style.setProperty('--rhine-glass-sat', `${glass.saturationPct}%`);
  root.style.setProperty('--rhine-glass-specular', String(glass.specularAlpha));
  root.style.setProperty('--rhine-glass-brightness', String(glass.brightnessFactor));
  root.style.setProperty('--rhine-glass-contrast', String(glass.contrastFactor));

  const nextDispersion = glass.dispersionPx >= 0.2 ? 'on' : 'off';
  if (root.dataset.rhineGlassDispersion !== nextDispersion) {
    root.dataset.rhineGlassDispersion = nextDispersion;
  }
  const nextAdaptive = optics.adaptiveLuminance ? 'on' : 'off';
  if (root.dataset.rhineAdaptiveLuminance !== nextAdaptive) {
    root.dataset.rhineAdaptiveLuminance = nextAdaptive;
  }
  if (root.dataset.rhineGpuProfile !== optics.gpuProfile) {
    root.dataset.rhineGpuProfile = optics.gpuProfile;
  }
  const effectiveDpr =
    optics.gpuProfile === 'lite' ? Math.min(1, optics.dprCap) : optics.dprCap;
  const nextDprStr = String(effectiveDpr);
  if (root.dataset.rhineDprCap !== nextDprStr) {
    root.dataset.rhineDprCap = nextDprStr;
  }

  if (root.dataset.rhineCornerMode !== corner.mode) {
    root.dataset.rhineCornerMode = corner.mode;
  }
  const nextRound = corner.sheetPx >= 8 ? 'true' : 'false';
  if (root.dataset.rhineCornerRound !== nextRound) {
    root.dataset.rhineCornerRound = nextRound;
  }
  root.style.setProperty('--rhine-r-sheet', `${corner.sheetPx}px`);
  root.style.setProperty('--rhine-r-dialog', `${corner.mode === 'chamfer' ? 16 : corner.sheetPx}px`);
  root.style.setProperty('--rhine-r-panel', `${corner.panelPx}px`);
  root.style.setProperty('--rhine-r-card', `${corner.cardPx}px`);
  root.style.setProperty('--rhine-r-control', `${corner.controlPx}px`);
  root.style.setProperty('--rhine-r-chip', corner.chipPx >= 999 ? '9999px' : `${corner.chipPx}px`);
  root.style.setProperty('--rhine-logo-rx', String(corner.logoRx));
}

function normalizeGpuProfile(raw: string | null): RhineGpuProfile {
  if (raw === 'high' || raw === 'balanced' || raw === 'lite' || raw === 'auto') return raw;
  return DEFAULT_GPU_PROFILE;
}

function normalizeDprCap(raw: string | null): RhineDprCap {
  const num = Number(raw);
  if (num === 0.75 || num === 1 || num === 1.5 || num === 2) return num;
  return DEFAULT_DPR_CAP;
}

export function normalizeCategoryRowsPageSize(raw: unknown): number {
  const num = Number(raw);
  if (!Number.isFinite(num)) return DEFAULT_CATEGORY_ROWS_PAGE_SIZE;
  return clamp(Math.round(num), MIN_CATEGORY_ROWS_PAGE_SIZE, MAX_CATEGORY_ROWS_PAGE_SIZE);
}

export function RhineAppearanceProvider({ children }: { children: React.ReactNode }) {
  const [panelBlurLevel, setPanelBlurLevelState] = useState<number>(DEFAULT_PANEL_BLUR_LEVEL);
  const [overlayBlurLevel, setOverlayBlurLevelState] = useState<number>(DEFAULT_OVERLAY_BLUR_LEVEL);
  const [tintLevel, setTintLevelState] = useState<number>(DEFAULT_TINT_LEVEL);
  const [overlayTintLevel, setOverlayTintLevelState] = useState<number>(DEFAULT_OVERLAY_TINT_LEVEL);
  const [dispersionLevel, setDispersionLevelState] = useState<number>(DEFAULT_DISPERSION_LEVEL);
  const [specularLevel, setSpecularLevelState] = useState<number>(DEFAULT_SPECULAR_LEVEL);
  const [cornerLevel, setCornerLevelState] = useState<number>(DEFAULT_CORNER_LEVEL);
  const [adaptiveLuminance, setAdaptiveLuminanceState] = useState<boolean>(DEFAULT_ADAPTIVE_LUMINANCE);
  const [gpuProfile, setGpuProfileState] = useState<RhineGpuProfile>(DEFAULT_GPU_PROFILE);
  const [dprCap, setDprCapState] = useState<RhineDprCap>(DEFAULT_DPR_CAP);
  const [categoryRowsPageSize, setCategoryRowsPageSizeState] = useState<number>(DEFAULT_CATEGORY_ROWS_PAGE_SIZE);
  const [coverCrop, setCoverCropState] = useState<boolean>(DEFAULT_COVER_CROP);
  const [sampledLuminance, setSampledLuminance] = useState<number>(0.84);
  const [gpuCapabilities, setGpuCapabilities] = useState<RhineGpuCapabilities | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const rafId = window.requestAnimationFrame(() => {
      try {
        const storedVer = window.localStorage.getItem(RHINE_DEFAULTS_VERSION_KEY);
        const readNum = (key: string, setter: (v: number) => void) => {
          const raw = window.localStorage.getItem(key);
          if (raw !== null) {
            const num = Number(raw);
            if (Number.isFinite(num)) setter(clamp(Math.round(num), 0, 100));
          }
        };

        if (storedVer === CURRENT_DEFAULTS_VERSION) {
          readNum(RHINE_PANEL_BLUR_STORAGE_KEY, setPanelBlurLevelState);
          readNum(RHINE_OVERLAY_BLUR_STORAGE_KEY, setOverlayBlurLevelState);
          readNum(RHINE_TINT_STORAGE_KEY, setTintLevelState);
          readNum(RHINE_OVERLAY_TINT_STORAGE_KEY, setOverlayTintLevelState);
          readNum(RHINE_DISPERSION_STORAGE_KEY, setDispersionLevelState);
          readNum(RHINE_SPECULAR_STORAGE_KEY, setSpecularLevelState);

          const rawAdaptive = window.localStorage.getItem(RHINE_ADAPTIVE_LUMINANCE_STORAGE_KEY);
          if (rawAdaptive !== null) setAdaptiveLuminanceState(rawAdaptive === '1' || rawAdaptive === 'true');

          setGpuProfileState(normalizeGpuProfile(window.localStorage.getItem(RHINE_GPU_PROFILE_STORAGE_KEY)));
          setDprCapState(normalizeDprCap(window.localStorage.getItem(RHINE_DPR_CAP_STORAGE_KEY)));
        } else if (storedVer === '5') {
          // v6 defaults migration: preserve user's optical settings & corner choice, update DPR cap default to 1.5
          readNum(RHINE_PANEL_BLUR_STORAGE_KEY, setPanelBlurLevelState);
          readNum(RHINE_OVERLAY_BLUR_STORAGE_KEY, setOverlayBlurLevelState);
          readNum(RHINE_TINT_STORAGE_KEY, setTintLevelState);
          readNum(RHINE_OVERLAY_TINT_STORAGE_KEY, setOverlayTintLevelState);
          readNum(RHINE_DISPERSION_STORAGE_KEY, setDispersionLevelState);
          readNum(RHINE_SPECULAR_STORAGE_KEY, setSpecularLevelState);
          readNum(RHINE_CORNER_STORAGE_KEY, setCornerLevelState);
          const rawAdaptive = window.localStorage.getItem(RHINE_ADAPTIVE_LUMINANCE_STORAGE_KEY);
          if (rawAdaptive !== null) setAdaptiveLuminanceState(rawAdaptive === '1' || rawAdaptive === 'true');
          setDprCapState(DEFAULT_DPR_CAP);
          setGpuProfileState(normalizeGpuProfile(window.localStorage.getItem(RHINE_GPU_PROFILE_STORAGE_KEY)));
        } else {
          // Fresh / legacy defaults migration: corner=0, dprCap=1.5, adaptiveLuminance=true
          readNum(RHINE_PANEL_BLUR_STORAGE_KEY, setPanelBlurLevelState);
          readNum(RHINE_OVERLAY_BLUR_STORAGE_KEY, setOverlayBlurLevelState);
          readNum(RHINE_TINT_STORAGE_KEY, setTintLevelState);
          readNum(RHINE_OVERLAY_TINT_STORAGE_KEY, setOverlayTintLevelState);
          readNum(RHINE_DISPERSION_STORAGE_KEY, setDispersionLevelState);
          readNum(RHINE_SPECULAR_STORAGE_KEY, setSpecularLevelState);
          setCornerLevelState(DEFAULT_CORNER_LEVEL);
          setDprCapState(DEFAULT_DPR_CAP);
          setAdaptiveLuminanceState(DEFAULT_ADAPTIVE_LUMINANCE);
          setGpuProfileState(normalizeGpuProfile(window.localStorage.getItem(RHINE_GPU_PROFILE_STORAGE_KEY)));
        }
        window.localStorage.setItem(RHINE_DEFAULTS_VERSION_KEY, CURRENT_DEFAULTS_VERSION);
        if (storedVer === CURRENT_DEFAULTS_VERSION) {
          readNum(RHINE_CORNER_STORAGE_KEY, setCornerLevelState);
        }
        const rawCatPageSize = window.localStorage.getItem(RHINE_CATEGORY_ROWS_PAGE_SIZE_STORAGE_KEY);
        if (rawCatPageSize !== null) {
          setCategoryRowsPageSizeState(normalizeCategoryRowsPageSize(rawCatPageSize));
        }
        const rawCoverCrop = window.localStorage.getItem(RHINE_COVER_CROP_STORAGE_KEY);
        if (rawCoverCrop !== null) {
          setCoverCropState(rawCoverCrop === '1' || rawCoverCrop === 'true');
        }
      } catch {
        // Ignore storage access errors
      }
      setGpuCapabilities(detectRhineGpuCapabilities());
      setHydrated(true);
    });
    return () => window.cancelAnimationFrame(rafId);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const syncLuminance = () => {
      const isDark = document.documentElement.classList.contains('dark');
      setSampledLuminance(isDark ? 0.14 : 0.86);
    };
    syncLuminance();
    const observer = new MutationObserver(syncLuminance);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    return () => observer.disconnect();
  }, []);

  const glassMetrics = useMemo(
    () =>
      computeGlassMetrics({
        panelBlurLevel,
        overlayBlurLevel,
        dispersionLevel,
        specularLevel,
        adaptiveLuminance,
        backdropLuminance: sampledLuminance,
        gpuProfile,
      }),
    [adaptiveLuminance, dispersionLevel, gpuProfile, overlayBlurLevel, panelBlurLevel, sampledLuminance, specularLevel]
  );
  const tintMetrics = useMemo(() => computeTintMetrics(tintLevel), [tintLevel]);
  const overlayTintMetrics = useMemo(() => computeOverlayTintMetrics(overlayTintLevel), [overlayTintLevel]);
  const cornerMetrics = useMemo(() => computeCornerMetrics(cornerLevel), [cornerLevel]);

  useEffect(() => {
    applyAppearanceToDocument(glassMetrics, tintMetrics, overlayTintMetrics, cornerMetrics, {
      adaptiveLuminance,
      gpuProfile,
      dprCap,
    });
    if (!hydrated || typeof window === 'undefined') return;
    try {
      window.localStorage.setItem(RHINE_PANEL_BLUR_STORAGE_KEY, String(panelBlurLevel));
      window.localStorage.setItem(RHINE_OVERLAY_BLUR_STORAGE_KEY, String(overlayBlurLevel));
      window.localStorage.setItem(RHINE_TINT_STORAGE_KEY, String(tintLevel));
      window.localStorage.setItem(RHINE_OVERLAY_TINT_STORAGE_KEY, String(overlayTintLevel));
      window.localStorage.setItem(RHINE_DISPERSION_STORAGE_KEY, String(dispersionLevel));
      window.localStorage.setItem(RHINE_SPECULAR_STORAGE_KEY, String(specularLevel));
      window.localStorage.setItem(RHINE_CORNER_STORAGE_KEY, String(cornerLevel));
      window.localStorage.setItem(RHINE_ADAPTIVE_LUMINANCE_STORAGE_KEY, adaptiveLuminance ? '1' : '0');
      window.localStorage.setItem(RHINE_GPU_PROFILE_STORAGE_KEY, gpuProfile);
      window.localStorage.setItem(RHINE_DPR_CAP_STORAGE_KEY, String(dprCap));
      window.localStorage.setItem(RHINE_CATEGORY_ROWS_PAGE_SIZE_STORAGE_KEY, String(categoryRowsPageSize));
      window.localStorage.setItem(RHINE_COVER_CROP_STORAGE_KEY, coverCrop ? '1' : '0');
    } catch {
      // Ignore storage access errors
    }
  }, [
    adaptiveLuminance,
    categoryRowsPageSize,
    cornerLevel,
    cornerMetrics,
    coverCrop,
    dispersionLevel,
    dprCap,
    glassMetrics,
    gpuProfile,
    hydrated,
    overlayBlurLevel,
    overlayTintLevel,
    overlayTintMetrics,
    panelBlurLevel,
    specularLevel,
    tintLevel,
    tintMetrics,
  ]);

  const setPanelBlurLevel = useCallback((next: number) => setPanelBlurLevelState(clamp(Math.round(next), 0, 100)), []);
  const setOverlayBlurLevel = useCallback((next: number) => setOverlayBlurLevelState(clamp(Math.round(next), 0, 100)), []);
  const setTintLevel = useCallback((next: number) => setTintLevelState(clamp(Math.round(next), 0, 100)), []);
  const setOverlayTintLevel = useCallback((next: number) => setOverlayTintLevelState(clamp(Math.round(next), 0, 100)), []);
  const setDispersionLevel = useCallback((next: number) => setDispersionLevelState(clamp(Math.round(next), 0, 100)), []);
  const setSpecularLevel = useCallback((next: number) => setSpecularLevelState(clamp(Math.round(next), 0, 100)), []);
  const setCornerLevel = useCallback((next: number) => setCornerLevelState(clamp(Math.round(next), 0, 100)), []);
  const setAdaptiveLuminance = useCallback((enabled: boolean) => setAdaptiveLuminanceState(Boolean(enabled)), []);
  const setGpuProfile = useCallback((profile: RhineGpuProfile) => setGpuProfileState(profile), []);
  const setDprCap = useCallback((cap: RhineDprCap) => setDprCapState(cap), []);
  const setCategoryRowsPageSize = useCallback(
    (size: number) => setCategoryRowsPageSizeState(normalizeCategoryRowsPageSize(size)),
    []
  );
  const setCoverCrop = useCallback((enabled: boolean) => setCoverCropState(Boolean(enabled)), []);

  const resetAppearance = useCallback(() => {
    setPanelBlurLevelState(DEFAULT_PANEL_BLUR_LEVEL);
    setOverlayBlurLevelState(DEFAULT_OVERLAY_BLUR_LEVEL);
    setTintLevelState(DEFAULT_TINT_LEVEL);
    setOverlayTintLevelState(DEFAULT_OVERLAY_TINT_LEVEL);
    setDispersionLevelState(DEFAULT_DISPERSION_LEVEL);
    setSpecularLevelState(DEFAULT_SPECULAR_LEVEL);
    setCornerLevelState(DEFAULT_CORNER_LEVEL);
    setAdaptiveLuminanceState(DEFAULT_ADAPTIVE_LUMINANCE);
    setGpuProfileState(DEFAULT_GPU_PROFILE);
    setDprCapState(DEFAULT_DPR_CAP);
    setCategoryRowsPageSizeState(DEFAULT_CATEGORY_ROWS_PAGE_SIZE);
    setCoverCropState(DEFAULT_COVER_CROP);
  }, []);

  const value = useMemo<RhineAppearanceContextValue>(
    () => ({
      panelBlurLevel,
      overlayBlurLevel,
      tintLevel,
      overlayTintLevel,
      dispersionLevel,
      specularLevel,
      cornerLevel,
      adaptiveLuminance,
      gpuProfile,
      dprCap,
      categoryRowsPageSize,
      coverCrop,
      sampledLuminance,
      gpuCapabilities,
      glassMetrics,
      tintMetrics,
      overlayTintMetrics,
      cornerMetrics,
      setPanelBlurLevel,
      setOverlayBlurLevel,
      setTintLevel,
      setOverlayTintLevel,
      setDispersionLevel,
      setSpecularLevel,
      setCornerLevel,
      setAdaptiveLuminance,
      setGpuProfile,
      setDprCap,
      setCategoryRowsPageSize,
      setCoverCrop,
      resetAppearance,
    }),
    [
      adaptiveLuminance,
      categoryRowsPageSize,
      cornerLevel,
      cornerMetrics,
      coverCrop,
      dispersionLevel,
      dprCap,
      glassMetrics,
      gpuCapabilities,
      gpuProfile,
      overlayBlurLevel,
      overlayTintLevel,
      overlayTintMetrics,
      panelBlurLevel,
      resetAppearance,
      sampledLuminance,
      setAdaptiveLuminance,
      setCategoryRowsPageSize,
      setCornerLevel,
      setCoverCrop,
      setDispersionLevel,
      setDprCap,
      setGpuProfile,
      setOverlayBlurLevel,
      setOverlayTintLevel,
      setPanelBlurLevel,
      setSpecularLevel,
      setTintLevel,
      specularLevel,
      tintLevel,
      tintMetrics,
    ]
  );

  return (
    <RhineAppearanceContext.Provider value={value}>
      <RhineLiquidGlassFilterHost
        enabled={hydrated && gpuProfile !== 'lite'}
        dispersionPx={glassMetrics.dispersionPx}
      />
      {children}
    </RhineAppearanceContext.Provider>
  );
}

const FALLBACK_VALUE: RhineAppearanceContextValue = {
  panelBlurLevel: DEFAULT_PANEL_BLUR_LEVEL,
  overlayBlurLevel: DEFAULT_OVERLAY_BLUR_LEVEL,
  tintLevel: DEFAULT_TINT_LEVEL,
  overlayTintLevel: DEFAULT_OVERLAY_TINT_LEVEL,
  dispersionLevel: DEFAULT_DISPERSION_LEVEL,
  specularLevel: DEFAULT_SPECULAR_LEVEL,
  cornerLevel: DEFAULT_CORNER_LEVEL,
  adaptiveLuminance: DEFAULT_ADAPTIVE_LUMINANCE,
  gpuProfile: DEFAULT_GPU_PROFILE,
  dprCap: DEFAULT_DPR_CAP,
  categoryRowsPageSize: DEFAULT_CATEGORY_ROWS_PAGE_SIZE,
  coverCrop: DEFAULT_COVER_CROP,
  sampledLuminance: 0.84,
  gpuCapabilities: null,
  glassMetrics: computeGlassMetrics(),
  tintMetrics: computeTintMetrics(DEFAULT_TINT_LEVEL),
  overlayTintMetrics: computeOverlayTintMetrics(DEFAULT_OVERLAY_TINT_LEVEL),
  cornerMetrics: computeCornerMetrics(DEFAULT_CORNER_LEVEL),
  setPanelBlurLevel: () => {},
  setOverlayBlurLevel: () => {},
  setTintLevel: () => {},
  setOverlayTintLevel: () => {},
  setDispersionLevel: () => {},
  setSpecularLevel: () => {},
  setCornerLevel: () => {},
  setAdaptiveLuminance: () => {},
  setGpuProfile: () => {},
  setDprCap: () => {},
  setCategoryRowsPageSize: () => {},
  setCoverCrop: () => {},
  resetAppearance: () => {},
};

export function useRhineAppearance(): RhineAppearanceContextValue {
  const ctx = useContext(RhineAppearanceContext);
  return ctx ?? FALLBACK_VALUE;
}

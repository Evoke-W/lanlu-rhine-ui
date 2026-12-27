'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Sparkles,
  RotateCcw,
  Layers,
  Droplets,
  PanelTop,
  SquareRoundCorner,
  SunMedium,
  Cpu,
  Aperture,
  Sliders,
  CloudFog,
  Crop,
  LayoutGrid,
  Minus,
  Plus,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Switch } from '@/components/ui/switch';
import {
  APPLE_CORNER_DETENT,
  DEFAULT_CATEGORY_ROWS_PAGE_SIZE,
  DEFAULT_DISPERSION_DETENT,
  DEFAULT_OVERLAY_BLUR_DETENT,
  DEFAULT_OVERLAY_TINT_DETENT,
  DEFAULT_PANEL_BLUR_DETENT,
  DEFAULT_TINT_DETENT,
  MAX_CATEGORY_ROWS_PAGE_SIZE,
  MIN_CATEGORY_ROWS_PAGE_SIZE,
  useRhineAppearance,
  type RhineDprCap,
  type RhineGpuProfile,
} from '@/contexts/RhineAppearanceContext';
import { RhineElevationRulerSlider } from '@/components/settings/RhineElevationRulerSlider';
import {
  RhineLiquidPresetBar,
  RhineLiquidSegmentedControl,
} from '@/components/settings/RhineLiquidPresetBar';
import { RhineLiveGlassPreview } from '@/components/settings/RhineLiveGlassPreview';
import { RhineUiUpdateCard } from '@/components/settings/RhineUiUpdateCard';
import { useLanguage } from '@/contexts/LanguageContext';
import { playRhineSfx } from '@/lib/audio/rhine-sfx';

type StudioTabId = 'material' | 'optics' | 'geometry';

const PANEL_BLUR_PRESETS = [
  { value: 0, zh: '纯净无雾', en: 'Clear' },
  { value: DEFAULT_PANEL_BLUR_DETENT, zh: '轻透微磨', en: 'Light' },
  { value: 52, zh: '经典磨砂', en: 'Frosted' },
  { value: 100, zh: '深度雾化', en: 'Heavy' },
] as const;

const OVERLAY_BLUR_PRESETS = [
  { value: 0, zh: '纯净无雾', en: 'Clear' },
  { value: 24, zh: '轻柔微磨', en: 'Light' },
  { value: DEFAULT_OVERLAY_BLUR_DETENT, zh: '推荐磨砂', en: 'Default' },
  { value: 100, zh: '重度雾化', en: 'Heavy' },
] as const;

const TINT_PRESETS = [
  { value: 0, zh: '纯透无底', en: 'Clear' },
  { value: DEFAULT_TINT_DETENT, zh: '默认清透', en: 'Default' },
  { value: 50, zh: '均衡底色', en: 'Balanced' },
  { value: 100, zh: '高实底色', en: 'Solid' },
] as const;

const OVERLAY_TINT_PRESETS = [
  { value: 0, zh: '纯透浮层', en: 'Clear' },
  { value: 45, zh: '半透浮层', en: 'Medium' },
  { value: DEFAULT_OVERLAY_TINT_DETENT, zh: '推荐清晰', en: 'Default' },
  { value: 100, zh: '实底浮层', en: 'Solid' },
] as const;

const DISPERSION_PRESETS = [
  { value: 0, zh: '关闭色散', en: 'Off' },
  { value: 25, zh: '轻柔色散', en: 'Subtle' },
  { value: 60, zh: '清晰色散', en: 'Balanced' },
  { value: DEFAULT_DISPERSION_DETENT, zh: '强烈棱镜', en: 'Vivid' },
] as const;

const SPECULAR_PRESETS = [
  { value: 0, zh: '关闭高光', en: 'Off' },
  { value: 45, zh: '柔和高光', en: 'Soft' },
  { value: 75, zh: '标准菲涅', en: 'Fresnel' },
  { value: 100, zh: '晶体锐光', en: 'Crystal' },
] as const;

const CORNER_PRESETS = [
  { value: 0, zh: '莱茵缺角', en: 'Chamfer' },
  { value: 1, zh: '极简直角', en: 'Sharp Rect' },
  { value: APPLE_CORNER_DETENT, zh: '苹果规范', en: 'Apple HIG' },
  { value: 100, zh: '极致圆润', en: 'Capsule' },
] as const;

const CATEGORY_ROWS_PAGE_SIZE_PRESETS = [
  { value: 20, zh: '20 / 页', en: '20 / pg' },
  { value: DEFAULT_CATEGORY_ROWS_PAGE_SIZE, zh: '35 (默认)', en: '35 (Default)' },
  { value: 50, zh: '50 / 页', en: '50 / pg' },
  { value: 70, zh: '70 / 页', en: '70 / pg' },
  { value: 100, zh: '100 / 页', en: '100 / pg' },
] as const;

export function RhineWebUiAppearancePanel() {
  const { language } = useLanguage();
  const isZh = language === 'zh';
  const [activeStudioTab, setActiveStudioTab] = useState<StudioTabId>('material');
  const [previewToggleOn, setPreviewToggleOn] = useState(true);

  const {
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
  } = useRhineAppearance();
  const [pageSizeDraft, setPageSizeDraft] = useState<string | null>(null);
  const displayedPageSize = pageSizeDraft ?? String(categoryRowsPageSize);
  const pageSizePresetContainerRef = useRef<HTMLDivElement | null>(null);
  const pageSizePresetProbeRef = useRef<HTMLDivElement | null>(null);
  const [hidePageSize100Preset, setHidePageSize100Preset] = useState(false);

  useEffect(() => {
    const container = pageSizePresetContainerRef.current;
    const probe = pageSizePresetProbeRef.current;
    if (!container || !probe) return;

    const syncPresetFit = () => {
      const available = container.clientWidth;
      const required = Math.ceil(probe.scrollWidth);
      if (available <= 0 || required <= 0) return;
      setHidePageSize100Preset(required > available);
    };

    syncPresetFit();
    if (typeof ResizeObserver === 'undefined') return;
    const ro = new ResizeObserver(syncPresetFit);
    ro.observe(container);
    ro.observe(probe);
    return () => ro.disconnect();
  }, [language]);

  const visibleCategoryRowsPageSizePresets = useMemo(
    () =>
      hidePageSize100Preset
        ? CATEGORY_ROWS_PAGE_SIZE_PRESETS.filter((preset) => preset.value !== 100)
        : CATEGORY_ROWS_PAGE_SIZE_PRESETS,
    [hidePageSize100Preset]
  );

  const commitCategoryRowsPageSizeDraft = () => {
    if (pageSizeDraft === null) return;
    const parsed = Number.parseInt(pageSizeDraft, 10);
    if (!Number.isFinite(parsed)) {
      setPageSizeDraft(null);
      return;
    }
    const clamped = Math.min(MAX_CATEGORY_ROWS_PAGE_SIZE, Math.max(MIN_CATEGORY_ROWS_PAGE_SIZE, parsed));
    setCategoryRowsPageSize(clamped);
    setPageSizeDraft(null);
  };

  const studioTabs: ReadonlyArray<{ value: StudioTabId; content: React.ReactNode }> = [
    {
      value: 'material',
      content: (
        <span className="inline-flex items-center gap-1.5">
          <Layers className="h-3.5 w-3.5" />
          <span>{isZh ? '磨砂与底色' : 'Blur & Tint'}</span>
        </span>
      ),
    },
    {
      value: 'optics',
      content: (
        <span className="inline-flex items-center gap-1.5">
          <Aperture className="h-3.5 w-3.5" />
          <span>{isZh ? '色散与高光' : 'Dispersion & Rim'}</span>
        </span>
      ),
    },
    {
      value: 'geometry',
      content: (
        <span className="inline-flex items-center gap-1.5">
          <SquareRoundCorner className="h-3.5 w-3.5" />
          <span>{isZh ? '圆角与性能' : 'Geometry & GPU'}</span>
        </span>
      ),
    },
  ];

  return (
    <div
      data-testid="webui-appearance-controls"
      className="rhine-radius-card space-y-4 border border-foreground/15 bg-background/35 p-4 sm:p-5"
    >
      {/* Panel Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border/75 pb-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="rhine-radius-chip flex h-7 w-7 shrink-0 items-center justify-center bg-foreground text-rhine-accent">
            <Sparkles className="h-4 w-4" />
          </span>
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-bold tracking-tight text-foreground">
                {isZh ? '界面光学玻璃与同心圆角' : 'Optical Glass & Concentric Geometry'}
              </h3>
              <Badge variant="outline" className="rhine-field text-[10px]">
                LIVE DOM
              </Badge>
              {gpuCapabilities ? (
                <Badge variant="outline" className="rhine-field text-[10px] text-muted-foreground">
                  {gpuCapabilities.backendLabel}
                </Badge>
              ) : null}
            </div>
            <p className="text-xs text-muted-foreground mt-0.5">
              {isZh
                ? '实时生效并自动保存至本机浏览器，预览框即全站真实渲染效果'
                : 'Applies live in this browser — preview uses exact live site CSS glass'}
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => {
            playRhineSfx('toggle');
            resetAppearance();
          }}
          className="rhine-radius-control h-8 gap-1.5 text-xs"
        >
          <RotateCcw className="h-3.5 w-3.5" />
          <span>{isZh ? '恢复默认' : 'Reset'}</span>
        </Button>
      </div>

      {/* Sticky Neutral-Frame Live DOM Optical Glass Preview */}
      <div
        data-testid="webui-glass-sticky-preview"
        className="sticky top-0 z-20 -mx-1 px-1 py-0.5"
      >
        <div className="rhine-radius-card relative overflow-hidden border border-foreground/20 bg-card/95 p-1.5 shadow-md space-y-1">
          <RhineLiveGlassPreview
            panelBlurPx={glassMetrics.panelBlurPx}
            overlayBlurPx={glassMetrics.overlayBlurPx}
            panelTintPct={tintLevel}
            overlayTintPct={overlayTintLevel}
            isZh={isZh}
          />

          <div className="flex items-center justify-between gap-2 px-0.5 min-h-[20px]">
            <div className="min-w-0 flex-1 overflow-hidden whitespace-nowrap font-mono text-[9.5px] sm:text-[10px] text-muted-foreground tabular-nums truncate">
              <span className="sm:hidden">
                {isZh
                  ? `磨砂 ${glassMetrics.panelBlurPx}/${glassMetrics.overlayBlurPx}px · 色散 ${glassMetrics.dispersionPx}px · 圆角 ${cornerLevel}%`
                  : `Blur ${glassMetrics.panelBlurPx}/${glassMetrics.overlayBlurPx} · Disp ${glassMetrics.dispersionPx} · R ${cornerLevel}%`}
              </span>
              <span className="hidden sm:inline-flex items-center gap-x-3">
                <span>
                  {isZh ? `主磨砂 ${glassMetrics.panelBlurPx}px` : `Panel ${glassMetrics.panelBlurPx}px`}
                </span>
                <span>
                  {isZh ? `浮层磨砂 ${glassMetrics.overlayBlurPx}px` : `Overlay ${glassMetrics.overlayBlurPx}px`}
                </span>
                <span>
                  {isZh ? `色散 ${glassMetrics.dispersionPx}px` : `Disp ${glassMetrics.dispersionPx}px`}
                </span>
                <span>
                  {isZh ? `高光 ${specularLevel}%` : `Rim ${specularLevel}%`}
                </span>
                <span>
                  {isZh ? `圆角 ${cornerLevel}%` : `R ${cornerLevel}%`}
                </span>
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <span className="text-[10px] font-semibold text-muted-foreground whitespace-nowrap">
                <span className="sm:hidden">{isZh ? '圆钮' : 'Toggle'}</span>
                <span className="hidden sm:inline">{isZh ? '液态圆钮开关' : 'Liquid Toggle'}</span>
              </span>
              <Switch
                checked={previewToggleOn}
                onCheckedChange={(v) => {
                  playRhineSfx('toggle');
                  setPreviewToggleOn(v);
                }}
                aria-label="Preview Liquid Glass Toggle"
                className="scale-75 origin-right shrink-0"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Compact Studio Sub-Navigation */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <RhineLiquidSegmentedControl
          testId="webui-studio-tabs"
          value={activeStudioTab}
          onSelect={setActiveStudioTab}
          layoutKey={language}
          items={studioTabs}
          buttonClassName="px-3 py-1.5 text-[11.5px] font-semibold"
        />
        <span className="rhine-field hidden sm:inline-flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
          <Sliders className="h-3 w-3" />
          <span>
            {adaptiveLuminance
              ? `ADAPTIVE L=${sampledLuminance.toFixed(2)}`
              : `DPR ${dprCap}x · ${gpuProfile.toUpperCase()}`}
          </span>
        </span>
      </div>

      {/* Tab 1: Independent Panel/Overlay Blur & Panel/Overlay Backing Tint */}
      {activeStudioTab === 'material' ? (
        <div className="space-y-4 pt-1">
          {/* 1. Main Panel & Sidebar Frosted Blur */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CloudFog className="h-4 w-4 text-rhine-accent shrink-0" />
                <span className="text-xs font-bold tracking-wide text-foreground">
                  {isZh ? '主面板与侧栏磨砂程度' : 'Panel & Sidebar Frosted Blur'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="rhine-radius-chip bg-muted/80 px-2 py-0.5 text-[11px] font-medium text-foreground">
                  {isZh ? glassMetrics.panelBlurLabelZh : glassMetrics.panelBlurLabelEn}
                </span>
                <span className="rhine-field w-10 text-right text-xs font-bold tabular-nums text-foreground">
                  {panelBlurLevel}%
                </span>
              </div>
            </div>

            <RhineElevationRulerSlider
              value={panelBlurLevel}
              min={0}
              max={100}
              detentValue={DEFAULT_PANEL_BLUR_DETENT}
              detentLabel={isZh ? `默认 · ${DEFAULT_PANEL_BLUR_DETENT}%` : `Std · ${DEFAULT_PANEL_BLUR_DETENT}%`}
              minLabel={isZh ? '0% 纯透无雾' : '0% Crystal'}
              maxLabel={isZh ? '100% 深度雾化' : '100% Heavy'}
              ariaLabel={isZh ? '主面板与侧栏磨砂程度' : 'Panel & Sidebar Frosted Blur'}
              testId="panel-blur-level-slider"
              onChange={setPanelBlurLevel}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <RhineLiquidPresetBar
                options={PANEL_BLUR_PRESETS}
                value={panelBlurLevel}
                isZh={isZh}
                onSelect={setPanelBlurLevel}
              />
              <span className="rhine-field text-[10px] text-muted-foreground tabular-nums">
                PANEL BLUR {glassMetrics.panelBlurPx}px
              </span>
            </div>
          </div>

          <div className="h-px bg-border/60" />

          {/* 2. Main Panel & Sidebar Backing Tint */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Droplets className="h-4 w-4 text-rhine-accent shrink-0" />
                <span className="text-xs font-bold tracking-wide text-foreground">
                  {isZh ? '主面板与侧栏底色不透明度' : 'Panel & Sidebar Backing Tint'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="rhine-radius-chip bg-muted/80 px-2 py-0.5 text-[11px] font-medium text-foreground">
                  {isZh ? tintMetrics.modeLabelZh : tintMetrics.modeLabelEn}
                </span>
                <span className="rhine-field w-10 text-right text-xs font-bold tabular-nums text-foreground">
                  {tintLevel}%
                </span>
              </div>
            </div>

            <RhineElevationRulerSlider
              value={tintLevel}
              min={0}
              max={100}
              detentValue={DEFAULT_TINT_DETENT}
              detentLabel={isZh ? `默认 · ${DEFAULT_TINT_DETENT}%` : `Default · ${DEFAULT_TINT_DETENT}%`}
              minLabel={isZh ? '0% 纯透' : '0% Clear'}
              maxLabel={isZh ? '100% 实底' : '100% Solid'}
              ariaLabel={isZh ? '主面板与侧栏底色不透明度' : 'Panel & Sidebar Backing Tint'}
              testId="tint-level-slider"
              onChange={setTintLevel}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <RhineLiquidPresetBar
                options={TINT_PRESETS}
                value={tintLevel}
                isZh={isZh}
                onSelect={setTintLevel}
              />
              <span className="rhine-field text-[10px] text-muted-foreground tabular-nums">
                PANEL ALPHA {Math.round(tintMetrics.panelAlphaLight * 100)}%
              </span>
            </div>
          </div>

          <div className="h-px bg-border/60" />

          {/* 3. Overlay & Secondary Menu Frosted Blur */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <CloudFog className="h-4 w-4 text-rhine-accent shrink-0" />
                <span className="text-xs font-bold tracking-wide text-foreground">
                  {isZh ? '浮层与次级菜单磨砂程度' : 'Overlay & Menu Frosted Blur'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="rhine-radius-chip bg-muted/80 px-2 py-0.5 text-[11px] font-medium text-foreground">
                  {isZh ? glassMetrics.overlayBlurLabelZh : glassMetrics.overlayBlurLabelEn}
                </span>
                <span className="rhine-field w-10 text-right text-xs font-bold tabular-nums text-foreground">
                  {overlayBlurLevel}%
                </span>
              </div>
            </div>

            <RhineElevationRulerSlider
              value={overlayBlurLevel}
              min={0}
              max={100}
              detentValue={DEFAULT_OVERLAY_BLUR_DETENT}
              detentLabel={isZh ? `默认 · ${DEFAULT_OVERLAY_BLUR_DETENT}%` : `Std · ${DEFAULT_OVERLAY_BLUR_DETENT}%`}
              minLabel={isZh ? '0% 纯透无雾' : '0% Crystal'}
              maxLabel={isZh ? '100% 重度雾化' : '100% Heavy'}
              ariaLabel={isZh ? '浮层与次级菜单磨砂程度' : 'Overlay & Menu Frosted Blur'}
              testId="overlay-blur-level-slider"
              onChange={setOverlayBlurLevel}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <RhineLiquidPresetBar
                options={OVERLAY_BLUR_PRESETS}
                value={overlayBlurLevel}
                isZh={isZh}
                onSelect={setOverlayBlurLevel}
              />
              <span className="rhine-field text-[10px] text-muted-foreground tabular-nums">
                OVERLAY BLUR {glassMetrics.overlayBlurPx}px
              </span>
            </div>
          </div>

          <div className="h-px bg-border/60" />

          {/* 4. Overlay & Secondary Menu Backing Tint */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <PanelTop className="h-4 w-4 text-rhine-accent shrink-0" />
                <span className="text-xs font-bold tracking-wide text-foreground">
                  {isZh ? '浮层与次级菜单底色不透明度' : 'Overlay & Menu Backing Tint'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="rhine-radius-chip bg-muted/80 px-2 py-0.5 text-[11px] font-medium text-foreground">
                  {isZh ? overlayTintMetrics.modeLabelZh : overlayTintMetrics.modeLabelEn}
                </span>
                <span className="rhine-field w-10 text-right text-xs font-bold tabular-nums text-foreground">
                  {overlayTintLevel}%
                </span>
              </div>
            </div>

            <RhineElevationRulerSlider
              value={overlayTintLevel}
              min={0}
              max={100}
              detentValue={DEFAULT_OVERLAY_TINT_DETENT}
              detentLabel={isZh ? `默认 · ${DEFAULT_OVERLAY_TINT_DETENT}%` : `Default · ${DEFAULT_OVERLAY_TINT_DETENT}%`}
              minLabel={isZh ? '0% 纯透' : '0% Clear'}
              maxLabel={isZh ? '100% 实底' : '100% Solid'}
              ariaLabel={isZh ? '浮层与次级菜单底色不透明度' : 'Overlay & Menu Backing Tint'}
              testId="overlay-tint-level-slider"
              onChange={setOverlayTintLevel}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <RhineLiquidPresetBar
                options={OVERLAY_TINT_PRESETS}
                value={overlayTintLevel}
                isZh={isZh}
                onSelect={setOverlayTintLevel}
              />
              <span className="rhine-field text-[10px] text-muted-foreground tabular-nums">
                OVERLAY ALPHA {Math.round(overlayTintMetrics.overlayAlphaLight * 100)}%
              </span>
            </div>
          </div>
        </div>
      ) : null}

      {/* Tab 2: Global Chromatic Dispersion (always active directly via slider) & Fresnel Rim Highlight */}
      {activeStudioTab === 'optics' ? (
        <div className="space-y-4 pt-1">
          {/* 1. Global Chromatic Dispersion (NO toggle needed — 0% = off, >0% = live RGB dispersion) */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Aperture className="h-4 w-4 text-rhine-accent shrink-0" />
                <span className="text-xs font-bold tracking-wide text-foreground">
                  {isZh ? '全局色散散射强度' : 'Global Chromatic Dispersion'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="rhine-radius-chip bg-muted/80 px-2 py-0.5 text-[11px] font-medium text-foreground">
                  {isZh ? glassMetrics.dispersionLabelZh : glassMetrics.dispersionLabelEn}
                </span>
                <span className="rhine-field w-10 text-right text-xs font-bold tabular-nums text-foreground">
                  {dispersionLevel}%
                </span>
              </div>
            </div>

            <RhineElevationRulerSlider
              value={dispersionLevel}
              min={0}
              max={100}
              detentValue={DEFAULT_DISPERSION_DETENT}
              detentLabel={isZh ? `推荐 · ${DEFAULT_DISPERSION_DETENT}%` : `Std · ${DEFAULT_DISPERSION_DETENT}%`}
              minLabel={isZh ? '0% 关闭' : '0% Off'}
              maxLabel={isZh ? '100% 强色散' : '100% Vivid'}
              ariaLabel={isZh ? '全局色散散射强度' : 'Global Chromatic Dispersion'}
              testId="dispersion-level-slider"
              onChange={setDispersionLevel}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <RhineLiquidPresetBar
                options={DISPERSION_PRESETS}
                value={dispersionLevel}
                isZh={isZh}
                onSelect={setDispersionLevel}
              />
              <span className="rhine-field text-[10px] text-muted-foreground tabular-nums">
                RGB SPLIT ±{glassMetrics.dispersionPx}px
              </span>
            </div>
          </div>

          <div className="h-px bg-border/60" />

          {/* 2. Fresnel Rim Specular Highlight */}
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-rhine-accent shrink-0" />
                <span className="text-xs font-bold tracking-wide text-foreground">
                  {isZh ? '菲涅耳边缘高光强度' : 'Fresnel Specular Highlight'}
                </span>
              </div>
              <span className="rhine-field w-10 text-right text-xs font-bold tabular-nums text-foreground">
                {specularLevel}%
              </span>
            </div>

            <RhineElevationRulerSlider
              value={specularLevel}
              min={0}
              max={100}
              detentValue={75}
              detentLabel={isZh ? '菲涅 · 75%' : 'Fresnel · 75%'}
              minLabel={isZh ? '0% 关闭' : '0% Off'}
              maxLabel={isZh ? '100% 锐亮' : '100% Bright'}
              ariaLabel={isZh ? '菲涅耳边缘高光强度' : 'Fresnel Specular Highlight'}
              testId="specular-level-slider"
              onChange={setSpecularLevel}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <RhineLiquidPresetBar
                options={SPECULAR_PRESETS}
                value={specularLevel}
                isZh={isZh}
                onSelect={setSpecularLevel}
              />
              <span className="rhine-field text-[10px] text-muted-foreground tabular-nums">
                RIM ALPHA {Math.round(glassMetrics.specularAlpha * 100)}%
              </span>
            </div>
          </div>
        </div>
      ) : null}

      {/* Tab 3: Geometry & GPU Performance */}
      {activeStudioTab === 'geometry' ? (
        <div className="space-y-4 pt-1">
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <SquareRoundCorner className="h-4 w-4 text-rhine-accent shrink-0" />
                <span className="text-xs font-bold tracking-wide text-foreground">
                  {isZh ? '缺角-圆角切换' : 'Chamfer / Corner Radius'}
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="rhine-radius-chip bg-muted/80 px-2 py-0.5 text-[11px] font-medium text-foreground">
                  {isZh ? cornerMetrics.modeLabelZh : cornerMetrics.modeLabelEn}
                </span>
                <span className="rhine-field w-10 text-right text-xs font-bold tabular-nums text-foreground">
                  {cornerLevel}%
                </span>
              </div>
            </div>

            <RhineElevationRulerSlider
              value={cornerLevel}
              min={0}
              max={100}
              detentValue={APPLE_CORNER_DETENT}
              detentLabel={isZh ? 'Apple · 60%' : 'Apple · 60%'}
              minLabel={isZh ? '0% 莱茵缺角' : '0% Chamfer'}
              maxLabel={isZh ? '100% 胶囊圆润' : '100% Capsule'}
              ariaLabel={isZh ? '缺角-圆角切换调节' : 'Chamfer / Corner Radius'}
              testId="corner-level-slider"
              onChange={setCornerLevel}
            />

            <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
              <RhineLiquidPresetBar
                options={CORNER_PRESETS}
                value={cornerLevel}
                isZh={isZh}
                onSelect={setCornerLevel}
              />
              <span className="rhine-field text-[10px] text-muted-foreground tabular-nums">
                {cornerMetrics.mode === 'chamfer'
                  ? 'CHAMFER 14px · GALLERY SQUARE'
                  : `SHEET ${cornerMetrics.sheetPx} · PANEL ${cornerMetrics.panelPx} · CARD ${cornerMetrics.cardPx}px`}
              </span>
            </div>
          </div>

          <div className="h-px bg-border/60" />

          <div className="rhine-radius-control flex items-center justify-between gap-3 border border-border/75 bg-card/45 px-3.5 py-2.5">
            <div className="flex items-start gap-2.5 min-w-0">
              <SunMedium className="mt-0.5 h-4 w-4 shrink-0 text-rhine-accent" />
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-bold text-foreground">
                    {isZh ? '自适应玻璃亮度调节' : 'Adaptive Glass Luminance'}
                  </span>
                  <Badge variant="outline" className="rhine-field text-[9px] px-1.5 py-0">
                    LAB · EXP
                  </Badge>
                </div>
                <p className="text-[11px] text-muted-foreground mt-0.5">
                  {isZh
                    ? '按昼/夜背景亮度自动微调玻璃明暗、对比度与磨砂强度'
                    : 'Dynamically adapts glass brightness, contrast, and blur to theme luminance'}
                </p>
              </div>
            </div>
            <Switch
              data-testid="adaptive-luminance-switch"
              checked={adaptiveLuminance}
              onCheckedChange={(checked) => {
                playRhineSfx('toggle');
                setAdaptiveLuminance(checked);
              }}
              aria-label={isZh ? '自适应玻璃亮度调节' : 'Adaptive Glass Luminance'}
            />
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rhine-radius-control space-y-2 border border-border/75 bg-card/45 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-foreground">
                  <Cpu className="mr-1.5 inline h-3.5 w-3.5 text-rhine-accent" />
                  {isZh ? 'GPU 渲染性能档位' : 'GPU Render Profile'}
                </span>
                <span className="rhine-field text-[10px] text-muted-foreground uppercase">
                  {gpuProfile}
                </span>
              </div>
              <RhineLiquidSegmentedControl
                value={gpuProfile}
                onSelect={(val) => setGpuProfile(val as RhineGpuProfile)}
                layoutKey={language}
                items={[
                  { value: 'auto', content: isZh ? '自动' : 'Auto' },
                  { value: 'high', content: isZh ? '高画质' : 'High' },
                  { value: 'balanced', content: isZh ? '均衡' : 'Mid' },
                  { value: 'lite', content: isZh ? '省电' : 'Lite' },
                ]}
                buttonClassName="px-2.5 py-1 text-[11px]"
              />
            </div>

            <div className="rhine-radius-control space-y-2 border border-border/75 bg-card/45 p-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-foreground">
                  {isZh ? '渲染像素比上限 (DPR)' : 'Canvas DPR Cap'}
                </span>
                <span className="rhine-field text-[10px] text-muted-foreground tabular-nums">
                  {dprCap}x / {gpuCapabilities?.deviceDpr ?? 1}x
                </span>
              </div>
              <RhineLiquidSegmentedControl
                value={String(dprCap)}
                onSelect={(val) => setDprCap(Number(val) as RhineDprCap)}
                items={[
                  { value: '0.75', content: '0.75x' },
                  { value: '1', content: '1.0x' },
                  { value: '1.5', content: '1.5x' },
                  { value: '2', content: '2.0x' },
                ]}
                buttonClassName="px-2.5 py-1 text-[11px] tabular-nums"
              />
            </div>
          </div>
        </div>
      ) : null}

      {/* 分区行模式分页设置（常驻显示于 WebUI 设置中） */}
      <div className="h-px bg-border/60" />
      <div
        data-testid="webui-category-rows-pagination-control"
        className="rhine-radius-control space-y-3 border border-border/75 bg-card/45 p-3.5 sm:p-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5 min-w-0">
            <LayoutGrid className="mt-0.5 h-4 w-4 shrink-0 text-rhine-accent" />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-xs font-bold text-foreground">
                  {isZh ? '分区行模式单页画廊数量' : 'Section Rows Items Per Page'}
                </span>
                <Badge variant="outline" className="rhine-field text-[9px] px-1.5 py-0 tabular-nums">
                  {categoryRowsPageSize} / {isZh ? '页' : 'PG'}
                </Badge>
              </div>
              <p className="text-[11px] text-muted-foreground mt-0.5">
                {isZh
                  ? `分区行模式下选择具体文件夹时，每页最多显示的漫画画廊数量（默认 ${DEFAULT_CATEGORY_ROWS_PAGE_SIZE}，范围 ${MIN_CATEGORY_ROWS_PAGE_SIZE}–${MAX_CATEGORY_ROWS_PAGE_SIZE}）`
                  : `Maximum galleries shown per page when viewing a specific folder in Section Rows mode (default ${DEFAULT_CATEGORY_ROWS_PAGE_SIZE}, range ${MIN_CATEGORY_ROWS_PAGE_SIZE}–${MAX_CATEGORY_ROWS_PAGE_SIZE})`}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="rhine-radius-control h-8 w-8 border-border/80 bg-background/70"
              disabled={categoryRowsPageSize <= MIN_CATEGORY_ROWS_PAGE_SIZE}
              onClick={() => {
                playRhineSfx('click');
                setCategoryRowsPageSize(categoryRowsPageSize - 5);
              }}
              aria-label={isZh ? '减少每页数量' : 'Decrease page size'}
            >
              <Minus className="h-3.5 w-3.5" />
            </Button>
            <Input
              type="number"
              inputMode="numeric"
              min={MIN_CATEGORY_ROWS_PAGE_SIZE}
              max={MAX_CATEGORY_ROWS_PAGE_SIZE}
              value={displayedPageSize}
              data-testid="category-rows-page-size-input"
              onChange={(e) => setPageSizeDraft(e.target.value)}
              onBlur={commitCategoryRowsPageSizeDraft}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  commitCategoryRowsPageSizeDraft();
                }
              }}
              className="rhine-radius-control h-8 w-16 px-2 text-center font-mono text-xs font-bold tabular-nums"
              aria-label={isZh ? '分区行模式每页显示数量' : 'Section rows items per page'}
            />
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="rhine-radius-control h-8 w-8 border-border/80 bg-background/70"
              disabled={categoryRowsPageSize >= MAX_CATEGORY_ROWS_PAGE_SIZE}
              onClick={() => {
                playRhineSfx('click');
                setCategoryRowsPageSize(categoryRowsPageSize + 5);
              }}
              aria-label={isZh ? '增加每页数量' : 'Increase page size'}
            >
              <Plus className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>

        <RhineElevationRulerSlider
          value={Math.min(120, Math.max(10, categoryRowsPageSize))}
          min={10}
          max={120}
          detentValue={DEFAULT_CATEGORY_ROWS_PAGE_SIZE}
          detentLabel={isZh ? `默认 · ${DEFAULT_CATEGORY_ROWS_PAGE_SIZE}` : `Default · ${DEFAULT_CATEGORY_ROWS_PAGE_SIZE}`}
          minLabel="10"
          maxLabel="120"
          ariaLabel={isZh ? '分区行模式单页画廊数量滑块' : 'Section Rows Page Size Slider'}
          testId="category-rows-page-size-slider"
          onChange={setCategoryRowsPageSize}
        />

        <div
          ref={pageSizePresetContainerRef}
          data-testid="category-rows-page-size-preset-row"
          className="relative flex w-full flex-wrap items-center justify-between gap-2 pt-0.5"
        >
          {/* Hidden clipped single-row width probe for all 5 presets so narrow screens hide 100 without overflow or oscillation */}
          <div
            aria-hidden="true"
            className="pointer-events-none invisible absolute inset-x-0 top-0 h-0 overflow-hidden"
          >
            <div
              ref={pageSizePresetProbeRef}
              data-testid="category-rows-page-size-preset-probe"
              className="inline-flex flex-nowrap items-center gap-1 border border-transparent p-1"
            >
              {CATEGORY_ROWS_PAGE_SIZE_PRESETS.map((preset) => (
                <span
                  key={preset.value}
                  className="inline-flex items-center justify-center px-2 sm:px-2.5 py-1 text-[11px] font-medium whitespace-nowrap"
                >
                  {isZh ? preset.zh : preset.en}
                </span>
              ))}
            </div>
          </div>

          <RhineLiquidPresetBar
            testId="category-rows-page-size-preset-bar"
            options={visibleCategoryRowsPageSizePresets}
            value={categoryRowsPageSize}
            isZh={isZh}
            onSelect={setCategoryRowsPageSize}
            className="flex-nowrap gap-1 max-w-full"
            buttonClassName="px-2 sm:px-2.5 py-1 text-[11px] font-medium whitespace-nowrap"
          />
          <span className="rhine-field text-[10px] text-muted-foreground tabular-nums">
            PAGINATED FOLDER · {categoryRowsPageSize} ITEMS
          </span>
        </div>
      </div>

      {/* 封面裁剪设置（常驻显示于 WebUI 设置最底部） */}
      <div
        data-testid="webui-cover-crop-control"
        className="rhine-radius-control flex items-center justify-between gap-3 border border-border/75 bg-card/45 px-3.5 py-3 sm:px-4"
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <Crop className="mt-0.5 h-4 w-4 shrink-0 text-rhine-accent" />
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="text-xs font-bold text-foreground">
                {isZh ? '封面裁剪' : 'Cover Crop'}
              </span>
              <Badge variant="outline" className="rhine-field text-[9px] px-1.5 py-0">
                {coverCrop ? '3:4 · LEFT' : isZh ? '默认' : 'OFF'}
              </Badge>
            </div>
            <p className="text-[11px] text-muted-foreground mt-0.5">
              {isZh
                ? '开启后，主界面所有横向（宽大于高）漫画缩略图封面将统一裁剪为竖向长方形，保留原图左侧区域；竖图封面保持原样'
                : 'When enabled, landscape comic covers (width > height) on the home screen are cropped to a vertical 3:4 frame from the left side'}
            </p>
          </div>
        </div>
        <Switch
          data-testid="cover-crop-switch"
          checked={coverCrop}
          onCheckedChange={(checked) => {
            playRhineSfx('toggle');
            setCoverCrop(checked);
          }}
          aria-label={isZh ? '封面裁剪' : 'Cover Crop'}
        />
      </div>

      {/* 莱茵皮肤版本与检查更新（常驻显示于外观设置最底部） */}
      <RhineUiUpdateCard />
    </div>
  );
}

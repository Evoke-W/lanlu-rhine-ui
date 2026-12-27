import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RhineElevationRulerSlider } from '../RhineElevationRulerSlider';
import { RhineLiveGlassPreview } from '../RhineLiveGlassPreview';
import { RhineWebUiAppearancePanel } from '../RhineWebUiAppearancePanel';
import zhMessages from '../../../../messages/zh.json';
import enMessages from '../../../../messages/en.json';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    language: 'zh',
    setLanguage: vi.fn(),
    t: (key: string) => key,
    messages: zhMessages,
  }),
}));

vi.mock('@/contexts/RhineAppearanceContext', () => ({
  APPLE_CORNER_DETENT: 60,
  DEFAULT_CATEGORY_ROWS_PAGE_SIZE: 35,
  DEFAULT_DISPERSION_DETENT: 90,
  DEFAULT_OVERLAY_BLUR_DETENT: 65,
  DEFAULT_OVERLAY_TINT_DETENT: 82,
  DEFAULT_PANEL_BLUR_DETENT: 18,
  DEFAULT_TINT_DETENT: 15,
  MAX_CATEGORY_ROWS_PAGE_SIZE: 120,
  MIN_CATEGORY_ROWS_PAGE_SIZE: 10,
  useRhineAppearance: () => ({
    panelBlurLevel: 18,
    overlayBlurLevel: 65,
    tintLevel: 15,
    overlayTintLevel: 82,
    dispersionLevel: 90,
    specularLevel: 75,
    cornerLevel: 60,
    adaptiveLuminance: false,
    gpuProfile: 'auto',
    dprCap: 1.5,
    categoryRowsPageSize: 35,
    coverCrop: false,
    sampledLuminance: 0.5,
    gpuCapabilities: { backendLabel: 'WEBGL2', deviceDpr: 2 },
    glassMetrics: {
      panelBlurPx: 2.2,
      overlayBlurPx: 11,
      dispersionPx: 1.8,
      specularAlpha: 0.75,
      panelBlurLabelZh: '轻透微磨',
      panelBlurLabelEn: 'Light',
      overlayBlurLabelZh: '推荐磨砂',
      overlayBlurLabelEn: 'Default',
      dispersionLabelZh: '强烈棱镜',
      dispersionLabelEn: 'Vivid',
    },
    tintMetrics: { modeLabelZh: '默认清透', modeLabelEn: 'Default', panelAlphaLight: 0.1 },
    overlayTintMetrics: { modeLabelZh: '推荐清晰', modeLabelEn: 'Default', overlayAlphaLight: 0.72 },
    cornerMetrics: { mode: 'apple', modeLabelZh: '苹果规范', modeLabelEn: 'Apple HIG', sheetPx: 22, panelPx: 16, cardPx: 12 },
    setPanelBlurLevel: vi.fn(),
    setOverlayBlurLevel: vi.fn(),
    setTintLevel: vi.fn(),
    setOverlayTintLevel: vi.fn(),
    setDispersionLevel: vi.fn(),
    setSpecularLevel: vi.fn(),
    setCornerLevel: vi.fn(),
    setAdaptiveLuminance: vi.fn(),
    setGpuProfile: vi.fn(),
    setDprCap: vi.fn(),
    setCategoryRowsPageSize: vi.fn(),
    setCoverCrop: vi.fn(),
    resetAppearance: vi.fn(),
  }),
}));

vi.mock('@/components/settings/RhineUiUpdateCard', () => ({
  RhineUiUpdateCard: () => <div data-testid="mock-update-card" />,
}));

vi.mock('@/lib/audio/rhine-sfx', () => ({
  playRhineSfx: vi.fn(),
}));

describe('WebUI settings preview, slider labels, gallery presets, and source i18n', () => {
  let observers: Array<{ callback: ResizeObserverCallback; targets: Set<Element> }> = [];
  const originalResizeObserver = globalThis.ResizeObserver;

  beforeEach(() => {
    observers = [];
    class MockResizeObserver {
      private record: { callback: ResizeObserverCallback; targets: Set<Element> };
      constructor(callback: ResizeObserverCallback) {
        this.record = { callback, targets: new Set() };
        observers.push(this.record);
      }
      observe(target: Element) {
        this.record.targets.add(target);
      }
      unobserve(target: Element) {
        this.record.targets.delete(target);
      }
      disconnect() {
        this.record.targets.clear();
      }
    }
    globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
  });

  afterEach(() => {
    globalThis.ResizeObserver = originalResizeObserver;
    vi.restoreAllMocks();
  });

  const triggerResize = () => {
    act(() => {
      for (const obs of observers) {
        obs.callback([], {} as ResizeObserver);
      }
    });
  };

  it('renders compact live glass preview with the 3D Rhine Lab infinity model backdrop', () => {
    render(
      <RhineLiveGlassPreview
        panelBlurPx={2.2}
        overlayBlurPx={11}
        panelTintPct={15}
        overlayTintPct={82}
        isZh
      />
    );

    const preview = screen.getByTestId('webui-live-dom-glass-preview');
    expect(preview.className).toContain('h-[62px]');
    expect(screen.getByTestId('preview-rhine-3d-infinity')).toBeInTheDocument();
    expect(screen.getByTestId('preview-lens-label-panel')).toBeInTheDocument();
    expect(screen.getByTestId('preview-lens-label-overlay')).toBeInTheDocument();
  });

  it('abbreviates slider endpoint labels to percentages on narrow widths to avoid detent overlap', () => {
    let sliderWidth = 520;
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(() => sliderWidth);

    render(
      <RhineElevationRulerSlider
        value={15}
        min={0}
        max={100}
        detentValue={15}
        detentLabel="默认 · 15%"
        minLabel="0% 纯透"
        maxLabel="100% 实底"
        ariaLabel="底色不透明度"
        onChange={vi.fn()}
      />
    );

    expect(screen.getByText('0% 纯透')).toBeInTheDocument();
    expect(screen.getByText('100% 实底')).toBeInTheDocument();

    sliderWidth = 320;
    triggerResize();

    expect(screen.queryByText('0% 纯透')).not.toBeInTheDocument();
    expect(screen.queryByText('100% 实底')).not.toBeInTheDocument();
    expect(screen.getByText('0%')).toBeInTheDocument();
    expect(screen.getByText('100%')).toBeInTheDocument();
    expect(screen.getByText('默认 · 15%')).toBeInTheDocument();
  });

  it('hides the 100-item gallery preset when all 5 presets cannot fit on a single row', () => {
    let availableWidth = 420;
    const probeRequiredWidth = 330;

    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
      if (this.dataset?.testid === 'category-rows-page-size-preset-row') {
        return availableWidth;
      }
      return 500;
    });
    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
      if (this.dataset?.testid === 'category-rows-page-size-preset-probe') {
        return probeRequiredWidth;
      }
      return 200;
    });

    render(<RhineWebUiAppearancePanel />);

    const presetBar = screen.getByTestId('category-rows-page-size-preset-bar');
    expect(presetBar).toHaveTextContent('100 / 页');

    availableWidth = 280;
    triggerResize();

    expect(presetBar).not.toHaveTextContent('100 / 页');
    expect(presetBar).toHaveTextContent('20 / 页');
    expect(presetBar).toHaveTextContent('35 (默认)');
    expect(presetBar).toHaveTextContent('50 / 页');
    expect(presetBar).toHaveTextContent('70 / 页');
  });

  it('provides complete English and Chinese translation keys for the Online Sources page', () => {
    const zhSourceKeys = Object.keys(zhMessages.source).sort();
    const enSourceKeys = Object.keys(enMessages.source).sort();

    expect(enSourceKeys).toEqual(zhSourceKeys);
    expect(enMessages.source.title).toBe('Online Sources');
    expect(enMessages.source.selectPlugin).toBe('Select online source');
    expect(enMessages.source.confirmDownload).toBe('Confirm Download');
  });
});

import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { PluginCard } from '../PluginCard';
import type { Plugin } from '@/lib/services/plugin-service';

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({
    t: (key: string) => {
      const map: Record<string, string> = {
        'settings.pluginNamespace': '命名空间',
        'settings.enabled': '已启用',
        'settings.disabled': '已禁用',
        'settings.pluginAuthor': '作者',
        'settings.pluginVersion': '版本',
        'settings.pluginDescription': '描述',
        'settings.pluginCheckUpdate': '检查更新',
        'settings.pluginUpdate': '更新插件',
        'settings.pluginDelete': '删除插件',
        'settings.configure': '配置',
      };
      return map[key] ?? key;
    },
  }),
}));

const basePlugin: Plugin = {
  id: 1,
  name: 'EhTag Plugin',
  namespace: 'ehtag',
  version: '1.0.0',
  description: 'Test plugin description',
  author: 'tester',
  plugin_type: 'metadata',
  enabled: true,
  installed: true,
  update_url: 'https://example.com/plugin.json',
  parameters: [],
  has_schema: true,
  tags: '',
  permissions: [],
  icon: '',
  created_at: '',
  updated_at: '',
};

type ResizeCallback = ResizeObserverCallback;

describe('PluginCard adaptive action bar', () => {
  let observers: Array<{ callback: ResizeCallback; targets: Set<Element> }> = [];
  let footerWidth = 300;
  let requiredWidth = 240;
  const originalResizeObserver = globalThis.ResizeObserver;

  beforeEach(() => {
    observers = [];
    footerWidth = 300;
    requiredWidth = 240;

    class MockResizeObserver {
      private record: { callback: ResizeCallback; targets: Set<Element> };

      constructor(callback: ResizeCallback) {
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

    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
      if (this.hasAttribute('data-actions-layout')) {
        return footerWidth;
      }
      return 0;
    });

    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
      if (this.getAttribute('data-testid') === 'plugin-actions-measure') {
        return requiredWidth;
      }
      return 0;
    });

    vi.spyOn(HTMLElement.prototype, 'scrollWidth', 'get').mockImplementation(function (this: HTMLElement) {
      if (this.getAttribute('data-testid') === 'plugin-actions-measure') {
        return requiredWidth;
      }
      return 0;
    });
  });

  afterEach(() => {
    globalThis.ResizeObserver = originalResizeObserver;
    vi.restoreAllMocks();
  });

  function triggerResize() {
    act(() => {
      for (const obs of observers) {
        obs.callback([], {} as ResizeObserver);
      }
    });
  }

  function renderCard(plugin: Plugin = basePlugin) {
    const onOpenConfig = vi.fn();
    const utils = render(
      <PluginCard
        plugin={plugin}
        onToggleStatus={vi.fn()}
        onOpenConfig={onOpenConfig}
        onDelete={vi.fn()}
        onUpdate={vi.fn()}
        onCheckUpdate={vi.fn()}
        getPluginTypeColor={() => ''}
        getPluginTypeLabel={(type) => type}
      />
    );
    return { ...utils, onOpenConfig };
  }

  it('keeps expanded pill configure button when card width fits cleanly, and collapses to evenly spaced centered icons when narrow', () => {
    footerWidth = 280;
    requiredWidth = 240;

    const { container, onOpenConfig } = renderCard();
    const footer = container.querySelector('[data-actions-layout]') as HTMLElement;
    expect(footer).toHaveAttribute('data-actions-layout', 'expanded');

    const configButton = screen.getByRole('button', { name: '配置' });
    expect(configButton).toHaveTextContent('配置');
    expect(configButton.className).toContain('border-input');

    // Narrow the card below the expanded requirement -> collapses to icon-only ghost + evenly spaced centered row
    footerWidth = 220;
    triggerResize();

    expect(footer).toHaveAttribute('data-actions-layout', 'compact');
    expect(configButton).not.toHaveTextContent('配置');
    expect(configButton).toHaveAttribute('title', '配置');
    expect(configButton.className).not.toContain('border-input');
    expect(footer.querySelector('.justify-evenly')).not.toBeNull();

    fireEvent.click(configButton);
    expect(onOpenConfig).toHaveBeenCalledWith(basePlugin);

    // Within hysteresis band (240..245): stays compact to avoid edge jitter
    footerWidth = 244;
    triggerResize();
    expect(footer).toHaveAttribute('data-actions-layout', 'compact');

    // Once viewport shrinks/expands into a wider column (>= 246): restores expanded pill state
    footerWidth = 250;
    triggerResize();
    expect(footer).toHaveAttribute('data-actions-layout', 'expanded');
    expect(configButton).toHaveTextContent('配置');
    expect(configButton.className).toContain('border-input');
  });

  it('renders immediately in compact mode when initially mounted at a narrow card width', () => {
    footerWidth = 190;
    requiredWidth = 240;

    const { container } = renderCard();
    const footer = container.querySelector('[data-actions-layout]') as HTMLElement;
    const configButton = screen.getByRole('button', { name: '配置' });

    expect(footer).toHaveAttribute('data-actions-layout', 'compact');
    expect(configButton).not.toHaveTextContent('配置');
    expect(screen.getAllByRole('button')).toHaveLength(4);
  });
});

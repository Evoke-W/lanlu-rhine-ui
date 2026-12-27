import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Book } from 'lucide-react';
import { ReaderFloatingControls } from '../ReaderFloatingControls';
import { ReaderTopBar } from '../ReaderTopBar';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), prefetch: vi.fn() }),
}));

vi.mock('@/contexts/LanguageContext', () => ({
  useLanguage: () => ({ language: 'zh', t: (key: string) => key }),
}));

vi.mock('@/components/theme/theme-toggle', () => ({
  ThemeButton: ({ className }: { className?: string }) => (
    <button type="button" data-testid="mock-theme-button" className={className}>
      theme
    </button>
  ),
}));

vi.mock('@/lib/services/tag-service', () => ({
  TagService: {
    getTranslations: vi.fn().mockResolvedValue({}),
  },
}));

describe('Reader navigation bar glass, morphing, and page download', () => {
  let mediaListeners: Array<(event: MediaQueryListEvent) => void> = [];
  let matchesMobile = false;

  beforeEach(() => {
    mediaListeners = [];
    matchesMobile = false;
    Object.defineProperty(window, 'matchMedia', {
      writable: true,
      value: vi.fn().mockImplementation((query: string) => ({
        get matches() {
          return query.includes('max-width: 639px') ? matchesMobile : false;
        },
        media: query,
        onchange: null,
        addEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) => {
          mediaListeners.push(listener);
        },
        removeEventListener: (_: string, listener: (event: MediaQueryListEvent) => void) => {
          mediaListeners = mediaListeners.filter((l) => l !== listener);
        },
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });
  });

  const baseFloatingProps = {
    showToolbar: true,
    currentPage: 2,
    totalPages: 24,
    onChangePage: vi.fn(),
    progressLanes: [],
    expandedLaneId: 'book',
    onToggleLane: vi.fn(),
    settingsOpen: false,
    onSettingsOpenChange: vi.fn(),
    archiveTitle: 'Test Manga',
    archiveMetadata: null,
    metadataTags: [],
    id: 'arc-1',
    onNavigateToArchive: vi.fn(),
    settingButtons: [],
    autoPlayMode: false,
    autoPlayInterval: 3,
    onAutoPlayIntervalChange: vi.fn(),
    preloadCount: 3,
    onPreloadCountChange: vi.fn(),
    isFavorited: false,
    onToggleFavorite: vi.fn(),
    onDownloadCurrentPage: vi.fn(),
    canDownloadCurrentPage: true,
    isDownloadingPage: false,
    t: (key: string) => key,
  };

  it('keeps a single persistent bottom bar across the 640px breakpoint and avoids parent opacity/transform backdrop roots', () => {
    const { container } = render(<ReaderFloatingControls {...baseFloatingProps} />);

    const outerWrapper = container.querySelector('[data-reader-overlay="true"]') as HTMLElement;
    const progressPill = screen.getByTestId('reader-progress-pill');

    expect(outerWrapper).toBeTruthy();
    expect(outerWrapper.style.opacity).toBe('');
    expect(outerWrapper.style.transform).toBe('');
    expect(progressPill.style.transform).toBe('translate3d(0, 0, 0)');
    expect(progressPill.style.opacity).toBe('');

    // Simulate resizing across 640px breakpoint — the DOM node must stay mounted (morph, never remount)
    act(() => {
      matchesMobile = true;
      mediaListeners.forEach((fn) => fn({ matches: true } as MediaQueryListEvent));
    });

    expect(screen.getByTestId('reader-progress-pill')).toBe(progressPill);
  });

  it('places a circular download button to the right of settings and before favorite, firing onDownloadCurrentPage', () => {
    const onDownloadCurrentPage = vi.fn();
    render(
      <ReaderFloatingControls
        {...baseFloatingProps}
        onDownloadCurrentPage={onDownloadCurrentPage}
      />
    );

    const row = screen.getByTestId('reader-mobile-bottom-row');
    const directChildren = Array.from(row.children) as HTMLElement[];
    // Order: [ProgressPill, SettingsPill, DownloadPill, FavoritePill]
    expect(directChildren).toHaveLength(4);

    const settingsPill = directChildren[1];
    const downloadPill = directChildren[2];
    const favoritePill = directChildren[3];

    expect(settingsPill.querySelector('button[title="reader.settings"]')).toBeTruthy();
    expect(downloadPill.className).toContain('rounded-full');
    const downloadBtn = screen.getByTestId('reader-download-page-btn');
    expect(downloadPill.contains(downloadBtn)).toBe(true);
    expect(favoritePill.querySelector('button[title="reader.favorite"]')).toBeTruthy();

    fireEvent.click(downloadBtn);
    expect(onDownloadCurrentPage).toHaveBeenCalledTimes(1);
  });

  it('disables the download button when the current page cannot be downloaded or is already downloading', () => {
    const { rerender } = render(
      <ReaderFloatingControls {...baseFloatingProps} canDownloadCurrentPage={false} />
    );
    expect(screen.getByTestId('reader-download-page-btn')).toBeDisabled();

    rerender(
      <ReaderFloatingControls {...baseFloatingProps} canDownloadCurrentPage={true} isDownloadingPage={true} />
    );
    expect(screen.getByTestId('reader-download-page-btn')).toBeDisabled();
  });

  it('renders ReaderTopBar without opacity backdrop root and with smooth pill-label collapse wrappers', () => {
    const { container } = render(
      <ReaderTopBar
        showToolbar={true}
        archiveTitle="Rhine Comic"
        onBack={vi.fn()}
        onOpenArchiveDetail={vi.fn()}
        onToggleSidebar={vi.fn()}
        onToggleReadingMode={vi.fn()}
        readingModeIcon={<Book className="h-4 w-4" />}
        readingModeText="单页"
        t={(key) => key}
      />
    );

    const topBar = container.querySelector('[data-reader-overlay="true"]') as HTMLElement;
    expect(topBar.style.opacity).toBe('');
    expect(topBar.style.transform).toBe('translate3d(0, 0, 0)');

    const collapsibleLabels = container.querySelectorAll('.rhine-pill-label-collapse');
    expect(collapsibleLabels.length).toBe(2);
  });
});

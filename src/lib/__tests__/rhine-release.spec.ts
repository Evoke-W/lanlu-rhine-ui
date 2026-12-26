import { describe, expect, it } from 'vitest';
import {
  compareSemver,
  formatAssetSize,
  pickWebUiZipAsset,
} from '@/lib/rhine-release';

describe('rhine-release helpers', () => {
  it('compares semver versions accurately with or without v prefix', () => {
    expect(compareSemver('v1.0.0', '1.0.0')).toBe(0);
    expect(compareSemver('v1.0.1', '1.0.0')).toBe(1);
    expect(compareSemver('v1.0.10', '1.0.2')).toBe(1);
    expect(compareSemver('v2.0.0', '1.9.9')).toBe(1);
    expect(compareSemver('v0.9.9', '1.0.0')).toBe(-1);
  });

  it('prefers lanlu-rhine-webui zip asset over generic zips', () => {
    const asset = pickWebUiZipAsset([
      { name: 'notes.txt', browser_download_url: 'https://example.com/notes.txt' },
      { name: 'other.zip', browser_download_url: 'https://example.com/other.zip' },
      {
        name: 'lanlu-rhine-webui-v1.1.0.zip',
        size: 33_000_000,
        browser_download_url: 'https://example.com/lanlu-rhine-webui-v1.1.0.zip',
      },
    ]);
    expect(asset?.name).toBe('lanlu-rhine-webui-v1.1.0.zip');
  });

  it('formats asset byte sizes cleanly', () => {
    expect(formatAssetSize(32_894_225)).toBe('31.4 MB');
    expect(formatAssetSize(5120)).toBe('5 KB');
    expect(formatAssetSize(null)).toBe('');
  });
});

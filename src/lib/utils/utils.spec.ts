import { describe, expect, it } from 'vitest';
import { formatArchiveSizeMb } from './utils';

describe('formatArchiveSizeMb', () => {
  it('returns null for missing, zero, negative, or non-finite values', () => {
    expect(formatArchiveSizeMb(undefined)).toBeNull();
    expect(formatArchiveSizeMb(null)).toBeNull();
    expect(formatArchiveSizeMb(0)).toBeNull();
    expect(formatArchiveSizeMb(-1024)).toBeNull();
    expect(formatArchiveSizeMb(Number.NaN)).toBeNull();
  });

  it('rounds archive bytes to integer MB with minimum 1 MB for small non-empty archives', () => {
    expect(formatArchiveSizeMb(300 * 1024)).toBe('1 MB');
    expect(formatArchiveSizeMb(Math.round(1.4 * 1024 * 1024))).toBe('1 MB');
    expect(formatArchiveSizeMb(Math.round(1.5 * 1024 * 1024))).toBe('2 MB');
    expect(formatArchiveSizeMb(Math.round(43.11 * 1024 * 1024))).toBe('43 MB');
    expect(formatArchiveSizeMb(1200 * 1024 * 1024)).toBe('1200 MB');
  });
});

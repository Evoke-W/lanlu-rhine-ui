import { afterEach, describe, expect, it } from 'vitest';
import {
  clearArchiveDetailParentStack,
  clearReaderOriginHomeCover,
  getReaderOriginHomeCover,
  markReaderChainedRelated,
  popArchiveDetailParent,
  pushArchiveDetailParent,
  resolveHomeReturnCoverId,
  setReaderOriginHomeCoverId,
} from './home-state-cache';

describe('home-state-cache origin cover fallback & parent stack', () => {
  afterEach(() => {
    clearReaderOriginHomeCover();
    clearArchiveDetailParentStack();
  });

  it('returns fallbackId when no origin Home cover is recorded', () => {
    expect(resolveHomeReturnCoverId('arc_b')).toBe('arc_b');
  });

  it('preserves origin Home cover across Reader -> EndPage Related -> Detail -> Home', () => {
    setReaderOriginHomeCoverId('arc_a');
    markReaderChainedRelated();

    expect(getReaderOriginHomeCover()?.coverId).toBe('arc_a');
    expect(getReaderOriginHomeCover()?.chained).toBe(true);
    expect(resolveHomeReturnCoverId('arc_b')).toBe('arc_a');

    clearReaderOriginHomeCover();
    expect(resolveHomeReturnCoverId('arc_b')).toBe('arc_b');
  });

  it('returns origin Tankoubon cover id even without chained related jump', () => {
    setReaderOriginHomeCoverId('tank_1');
    expect(resolveHomeReturnCoverId('arc_child_1')).toBe('tank_1');
  });

  it('keeps parent detail stack separate from Home origin until cleared on return to Home', () => {
    setReaderOriginHomeCoverId('arc_a');
    pushArchiveDetailParent('arc_b', 'arc_a');
    pushArchiveDetailParent('arc_c', 'arc_b');

    expect(popArchiveDetailParent('arc_c')).toBe('arc_b');
    expect(resolveHomeReturnCoverId('arc_b')).toBe('arc_a');

    clearArchiveDetailParentStack();
    expect(popArchiveDetailParent('arc_b')).toBeNull();
  });
});

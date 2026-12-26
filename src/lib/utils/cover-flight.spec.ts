import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  armRouteCoverFlight,
  cancelActiveRouteCoverFlight,
  completeRouteCoverFlight,
  hasActiveRouteCoverFlight,
  notifyRouteCoverFlightReady,
} from '@/lib/utils/cover-flight';

function installMockAnimate() {
  const calls: Array<{ keyframes: Keyframe[]; options: KeyframeAnimationOptions }> = [];
  const controllers: Array<{ resolve: () => void; cancel: ReturnType<typeof vi.fn> }> = [];

  HTMLElement.prototype.animate = vi.fn((keyframes, options) => {
    let resolveFinished!: () => void;
    const finished = new Promise<Animation>((resolve) => {
      resolveFinished = () => resolve(anim);
    });
    const cancel = vi.fn();
    const anim = {
      finished,
      cancel,
      playState: 'running',
      effect: { setKeyframes: vi.fn() },
    } as unknown as Animation;
    calls.push({
      keyframes: keyframes as Keyframe[],
      options: (options ?? {}) as KeyframeAnimationOptions,
    });
    controllers.push({ resolve: resolveFinished, cancel });
    return anim;
  });

  return { calls, controllers };
}

describe('cover-flight slow NAS HDD wait & progressive dissolve', () => {
  const originalAnimate = HTMLElement.prototype.animate;

  beforeEach(() => {
    vi.useFakeTimers();
    document.body.innerHTML = '<div class="rhine-reader-stage"></div>';
    delete document.documentElement.dataset.rhineFlightActive;
  });

  afterEach(() => {
    cancelActiveRouteCoverFlight(undefined, { immediate: true });
    HTMLElement.prototype.animate = originalAnimate;
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('keeps parked thumbnail visible past 2.4s until full image decodes, then progressively dissolves', async () => {
    const { calls, controllers } = installMockAnimate();

    armRouteCoverFlight({
      target: 'reader',
      id: 'arc-slow-hdd',
      src: '/thumb.webp',
      fromRect: { left: 20, top: 40, width: 180, height: 260 },
      fromNaturalAspect: 180 / 260,
    });

    const onMidpointReveal = vi.fn();
    const onComplete = vi.fn();
    const launched = completeRouteCoverFlight({
      target: 'reader',
      id: 'arc-slow-hdd',
      resolveToRect: () => ({ left: 200, top: 20, width: 540, height: 780 }),
      durationMs: 420,
      waitForReady: true,
      waitTimeoutMs: 30000,
      revealOnLand: true,
      onMidpointReveal,
      onComplete,
    });

    expect(launched).toBe(true);
    expect(document.documentElement.dataset.rhineFlightActive).toBe('true');

    // Finish the 420ms move animation while the NAS HDD is still spinning up
    controllers[0].resolve();
    await Promise.resolve();

    expect(onMidpointReveal).toHaveBeenCalledTimes(1);
    expect(onComplete).not.toHaveBeenCalled();
    // GPU flight-pause flag should release once stationary so UI glass renders normally
    expect(document.documentElement.dataset.rhineFlightActive).toBeUndefined();

    // Advance 10 seconds (well past old 2400ms cutoff) — thumbnail MUST remain parked on screen
    vi.advanceTimersByTime(10000);
    expect(hasActiveRouteCoverFlight('reader')).toBe(true);
    expect(document.querySelector('[data-rhine-route-cover-flight="reader"]')).not.toBeNull();
    expect(calls).toHaveLength(1);

    // Real full-res image finally finishes loading & decoding at t=10s
    notifyRouteCoverFlightReady('reader', { left: 202, top: 20, width: 540, height: 780 });
    expect(onComplete).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(2);
    expect(calls[1].options.duration).toBe(240);
    expect(calls[1].options.easing).toBe('cubic-bezier(0.23, 1, 0.32, 1)');

    // Complete dissolve
    controllers[1].resolve();
    await Promise.resolve();
    expect(hasActiveRouteCoverFlight('reader')).toBe(false);
    expect(document.querySelector('[data-rhine-route-cover-flight="reader"]')).toBeNull();
  });

  it('cleans up immediately on cancelActiveRouteCoverFlight without leaking flight flag', () => {
    installMockAnimate();

    armRouteCoverFlight({
      target: 'reader',
      id: 'arc-abort',
      src: '/thumb.webp',
      fromRect: { left: 10, top: 10, width: 120, height: 180 },
    });

    expect(document.documentElement.dataset.rhineFlightActive).toBe('true');
    cancelActiveRouteCoverFlight('reader', { immediate: true });

    expect(hasActiveRouteCoverFlight('reader')).toBe(false);
    expect(document.documentElement.dataset.rhineFlightActive).toBeUndefined();
    expect(document.querySelector('[data-rhine-route-cover-flight="reader"]')).toBeNull();
  });
});

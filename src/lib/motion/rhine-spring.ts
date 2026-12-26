/**
 * Analytical damped harmonic oscillator spring & on-demand rAF runner,
 * modeled on YHMX `kinetics.js` for ultra-responsive, zero-idle-cost tactile physics.
 */

export function clampValue(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

export class RhineSpring {
  value: number;
  target: number;
  velocity: number;
  hz: number;
  damping: number;
  epsilon: number;

  constructor(value = 0, hz = 4, damping = 0.68, epsilon = 0.0005) {
    this.hz = hz;
    this.damping = damping;
    this.epsilon = epsilon;
    this.value = value;
    this.target = value;
    this.velocity = 0;
  }

  get moving(): boolean {
    return this.value !== this.target || this.velocity !== 0;
  }

  snap(value = this.target): number {
    this.target = value;
    this.value = value;
    this.velocity = 0;
    return value;
  }

  step(dt: number): number {
    if (!this.moving || dt <= 0) return this.value;
    const w = this.hz * 2 * Math.PI;
    const z = this.damping;
    const a = w * z;
    const x = this.value - this.target;
    const v = this.velocity;

    let f: number;
    let g: number;
    if (z < 0.99999) {
      const b = w * Math.sqrt(1 - z * z);
      const e = Math.exp(-a * dt);
      f = e * Math.cos(b * dt);
      g = (e * Math.sin(b * dt)) / b;
    } else if (z > 1.00001) {
      const b = w * Math.sqrt(z * z - 1);
      const one = Math.exp((-a + b) * dt);
      const two = Math.exp((-a - b) * dt);
      f = (one + two) * 0.5;
      g = (one - two) / (2 * b);
    } else {
      f = Math.exp(-w * dt);
      g = dt * f;
    }

    const dx = x * f + (v + a * x) * g;
    this.velocity = v * f - (a * v + w * w * x) * g;
    if (Math.abs(dx) < this.epsilon && Math.abs(this.velocity) < w * this.epsilon) {
      return this.snap();
    }
    this.value = this.target + dx;
    return this.value;
  }
}

export interface SpringRunner {
  (): void;
  stop: () => void;
}

export function createSpringRunner(draw: (dt: number, time: number) => boolean): SpringRunner {
  let handle = 0;
  let prev = 0;

  const tick = (time: number) => {
    const dt = Math.min(0.08, Math.max(0.001, (time - prev) * 0.001));
    prev = time;
    handle = 0;
    if (draw(dt, time) && !handle) {
      handle = window.requestAnimationFrame(tick);
    }
  };

  const wake = (() => {
    if (typeof window === 'undefined') return;
    if (!handle) {
      prev = performance.now();
      handle = window.requestAnimationFrame(tick);
    }
  }) as SpringRunner;

  wake.stop = () => {
    if (handle && typeof window !== 'undefined') {
      window.cancelAnimationFrame(handle);
      handle = 0;
    }
  };

  return wake;
}

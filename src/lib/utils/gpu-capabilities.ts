'use client';

export interface RhineGpuCapabilities {
  hasWebGPU: boolean;
  hasWebGL2: boolean;
  hasWebGL1: boolean;
  backendLabel: string;
  rendererLabel: string;
  deviceDpr: number;
  recommendedDprCap: number;
  isLowPowerHint: boolean;
}

let cachedCapabilities: RhineGpuCapabilities | null = null;

/**
 * Single-shot, zero-leak GPU capability probe.
 * Immediately releases the temporary probe WebGL context via `WEBGL_lose_context`
 * so repeated visits NEVER exhaust Chrome's 16-context WebGL pool.
 */
export function detectRhineGpuCapabilities(): RhineGpuCapabilities {
  if (cachedCapabilities) return cachedCapabilities;

  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return {
      hasWebGPU: false,
      hasWebGL2: false,
      hasWebGL1: false,
      backendLabel: 'Canvas 2D',
      rendererLabel: 'SSR',
      deviceDpr: 1,
      recommendedDprCap: 1.5,
      isLowPowerHint: false,
    };
  }

  const deviceDpr = Number((window.devicePixelRatio || 1).toFixed(2));
  const hasWebGPU = typeof navigator !== 'undefined' && 'gpu' in navigator && Boolean((navigator as Navigator & { gpu?: unknown }).gpu);
  let hasWebGL2 = false;
  let hasWebGL1 = false;
  let rendererLabel = 'Integrated GPU';

  try {
    const probeCanvas = document.createElement('canvas');
    probeCanvas.width = 1;
    probeCanvas.height = 1;
    const gl2 = probeCanvas.getContext('webgl2', {
      powerPreference: 'high-performance',
      failIfMajorPerformanceCaveat: false,
    }) as WebGL2RenderingContext | null;
    const gl = gl2 || (probeCanvas.getContext('webgl') as WebGLRenderingContext | null);
    hasWebGL2 = Boolean(gl2);
    hasWebGL1 = Boolean(gl);

    if (gl) {
      const dbg = gl.getExtension('WEBGL_debug_renderer_info');
      if (dbg) {
        const raw = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '').trim();
        if (raw) {
          rendererLabel = raw.replace(/^ANGLE\s*\(([^)]+)\).*$/i, '$1').slice(0, 48);
        }
      }
      const loseExt = gl.getExtension('WEBGL_lose_context');
      loseExt?.loseContext();
    }
    probeCanvas.width = 0;
    probeCanvas.height = 0;
  } catch {
    // Fallback cleanly if GPU probe is restricted
  }

  const lowerRenderer = rendererLabel.toLowerCase();
  const isSoftwareRenderer =
    lowerRenderer.includes('swiftshader') ||
    lowerRenderer.includes('llvmpipe') ||
    lowerRenderer.includes('microsoft basic render');
  const hwThreads = typeof navigator !== 'undefined' ? navigator.hardwareConcurrency || 4 : 4;
  const isLowPowerHint = isSoftwareRenderer || hwThreads <= 4 || (!hasWebGL2 && !hasWebGPU);

  const backendLabel = hasWebGPU && hasWebGL2
    ? 'WebGPU + WebGL2'
    : hasWebGL2
      ? 'WebGL2'
      : hasWebGL1
        ? 'WebGL1'
        : 'Canvas 2D';

  const recommendedDprCap = isLowPowerHint ? 1 : deviceDpr > 1.5 ? 1.5 : Math.min(2, deviceDpr);

  cachedCapabilities = {
    hasWebGPU,
    hasWebGL2,
    hasWebGL1,
    backendLabel,
    rendererLabel,
    deviceDpr,
    recommendedDprCap,
    isLowPowerHint,
  };
  return cachedCapabilities;
}

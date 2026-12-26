'use client';

import React, { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react';
import type * as THREE_NS from 'three';
import { playRhineSfx } from '@/lib/audio/rhine-sfx';
import { detectRhineGpuCapabilities } from '@/lib/utils/gpu-capabilities';
import type { ProjectedAnchors, RhineLoginPhase, RhineSculptureHandle, WebglMode } from './types';

interface RhineSculptureStageProps {
  phase: RhineLoginPhase;
  darkPalette: boolean;
  dissolving?: boolean;
  assembleActive?: boolean;
  pointer: { x: number; y: number };
  onModeChange?: (mode: WebglMode) => void;
  onAnchorsFrame?: (anchors: ProjectedAnchors) => void;
}

const GLSL_COMMON = /* glsl */ `
float rl_hash11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
vec3 rl_rotateAxis(vec3 v, vec3 axis, float a) {
  float s = sin(a), c = cos(a);
  return v * c + cross(axis, v) * s + axis * dot(axis, v) * (1.0 - c);
}
vec3 rl_toLinear(vec3 c) {
  return c * (c * (c * 0.305306011 + 0.682171111) + 0.012522878);
}
`;

const FIN_UNIFORMS_GLSL = /* glsl */ `
uniform float uTime, uFlow, uCount, uRadius, uAspect, uDepth, uTwist, uSpin;
uniform float uThickness, uLean, uCorner, uWidth, uHeight;
uniform float uAssemble, uVerify, uDenied, uAlign, uDisorder, uDissolve;
uniform float uPulseT[16];
uniform float uPulseO[16];
varying vec3 vLocal;
varying float vSeed;
varying float vPulse;
varying float vParam;
varying float vTip;
`;

const FIN_VERTEX_GLSL = /* glsl */ `
attribute float aIndex;

vec3 rl_curve(float t) {
  float s = sin(t), c = cos(t);
  return vec3(uRadius * c, uRadius * uAspect * s * c, uDepth * s);
}

float rl_easeOutBack(float x) {
  float c1 = 1.70158, c3 = c1 + 1.0;
  return 1.0 + c3 * pow(x - 1.0, 3.0) + c1 * pow(x - 1.0, 2.0);
}

void rl_finTransform(in vec3 lp, in vec3 nrm, out vec3 worldPos, out vec3 worldNrm) {
  float idx = aIndex;
  float seed = rl_hash11(idx * 1.618 + 4.7);
  float tRaw = 6.2831853 * fract((idx + uFlow) / uCount);
  // Arc-length equalization widens spacing at the 4 corners (t = +-pi/4, +-3pi/4)
  float t = tRaw - 0.04 * sin(4.0 * tRaw);
  float cornerFactor = pow(abs(sin(2.0 * t)), 2.0);

  vec3 p = rl_curve(t);
  vec3 T = normalize(rl_curve(t + 0.002) - rl_curve(t - 0.002));
  vec3 ref = vec3(0.0, 0.0, 1.0);
  vec3 N0 = normalize(ref - dot(ref, T) * T);
  vec3 B0 = cross(T, N0);

  float pulse = 0.0;
  for (int i = 0; i < 16; ++i) {
    float age = uTime - uPulseT[i];
    if (age >= 0.0 && age < 2.6) {
      float front = fract(uPulseO[i] + age * 0.32);
      float d = abs(fract(t / 6.2831853 - front + 0.5) - 0.5);
      float life = smoothstep(0.0, 0.08, age) * exp(-age * 1.5) * (1.0 - smoothstep(2.0, 2.6, age));
      pulse += exp(-d * d * 900.0) * life;
    }
  }
  pulse = min(pulse, 1.4);

  float wave = sin(2.0 * t - uTime * 0.55) * 0.36 + sin(5.0 * t + uTime * 0.31) * 0.06;
  float phi = uTwist * t + wave + uSpin + pulse * 1.3;
  phi = mix(phi, 1.5707963, uAlign);
  phi += (seed - 0.5) * uDisorder * 3.0 + sin(uTime * 9.0 + seed * 40.0) * uDisorder * 0.2;

  vec3 W = cos(phi) * N0 + sin(phi) * B0;
  vec3 H = cross(T, W);
  float lean = mix(uLean, uLean * 0.62, cornerFactor) + sin(t * 3.0 + uTime * 0.4) * 0.08;
  vec3 Tl = cos(lean) * T + sin(lean) * H;
  H = cross(Tl, W);
  T = Tl;

  float along = fract(t / 6.2831853 - 0.25);
  float win = 0.085;
  float local = clamp((uAssemble * (1.0 + win) - along) / win, 0.0, 1.0);
  float settle = 1.0 - pow(1.0 - local, 3.0);
  float grow = local > 0.0 ? rl_easeOutBack(local) : 0.0;
  float swing = (1.0 - settle) * 1.1;
  W = rl_rotateAxis(W, T, swing);
  H = rl_rotateAxis(H, T, swing);

  float centerDist = clamp(length(p.xy) / max(uRadius, 1.0), 0.0, 1.0);
  float peel = clamp(uDissolve * 1.85 - centerDist * 0.62 - seed * 0.20, 0.0, 1.0);
  float peelE = peel * peel * (3.0 - 2.0 * peel);
  vec3 axis = normalize(vec3(seed - 0.5, 0.6, 0.3 + seed));
  W = rl_rotateAxis(W, axis, peelE * (2.0 + seed * 4.0));
  H = rl_rotateAxis(H, axis, peelE * (2.0 + seed * 4.0));
  vec3 Tt = cross(W, H);

  float cornerScale = mix(1.0, 0.90, cornerFactor);
  vec3 sz = vec3(uThickness, uWidth * cornerScale * (1.0 + pulse * 0.35), uHeight * cornerScale * (1.0 + pulse * 0.9)) * grow;
  sz *= 1.0 - peelE * 0.94;

  float xyLen = length(p.xy);
  vec3 radial = xyLen > 12.0
    ? normalize(vec3(p.x, p.y * 1.45, p.z + 110.0))
    : normalize(vec3(cos(seed * 6.2831853), sin(seed * 6.2831853), 0.45));
  vec3 centre = p + H * (pulse * 7.0 + (1.0 - settle) * 16.0)
              + (radial * 560.0 + vec3(0.0, 0.0, 360.0)) * peelE * (0.65 + seed);

  worldPos = centre + Tt * lp.x * sz.x + W * lp.y * sz.y + H * lp.z * sz.z;
  worldNrm = normalize(Tt * nrm.x + W * nrm.y + H * nrm.z);

  float dt = along - uAssemble * (1.0 + win) + win * 0.5;
  vTip = exp(-dt * dt * 2600.0) * (1.0 - smoothstep(0.9, 1.0, uAssemble));
  vLocal = lp;
  vSeed = seed;
  vPulse = pulse;
  vParam = t / 6.2831853;
}
`;

const FIN_CARVE_GLSL = /* glsl */ `
{
  vec2 rc = max(abs(vLocal.yz) - vec2(0.5 - uCorner), 0.0);
  if (length(rc) > uCorner) discard;
}
`;

const FIN_SURFACE_GLSL = /* glsl */ `
  vec2 rq = abs(vLocal.yz) * 2.0;
  float rm = max(rq.x, rq.y);
  float onFace = step(0.49, abs(vLocal.x));
  float bevel = smoothstep(0.86, 1.0, rm);
  float rim = onFace * smoothstep(0.90, 0.94, rm) * (1.0 - smoothstep(0.97, 0.995, rm));

  vec3 rlPaper = rl_toLinear(vec3(0.958, 0.946, 0.922));
  vec3 rlGraphite = rl_toLinear(vec3(0.07, 0.072, 0.08));
  vec3 rlBody = mix(rlPaper, rlGraphite, uDenied) * (0.94 + vSeed * 0.08);
`;

const FIN_EMISSIVE_GLSL = /* glsl */ `
{
  vec3 orange = rl_toLinear(vec3(1.0, 0.482, 0.0));
  vec3 lime = rl_toLinear(vec3(0.725, 0.894, 0.196));
  vec3 glow = vec3(0.0);
  float scan = smoothstep(0.55, 1.0, sin(vParam * 6.2831853 * 3.0 - uTime * 2.4));
  glow += rim * orange * (0.28 + 1.65 * scan) * uDenied;
  glow += vPulse * rim * mix(lime * 0.95, orange * 1.4, uDenied);
  glow += uVerify * rim * orange * 0.85 * step(0.55, fract(vParam * 18.0 - uTime * 1.2));
  glow += vTip * rim * vec3(1.0, 0.92, 0.8) * 1.4;
  totalEmissiveRadiance = glow;
}
`;

function createInstancedFinGeometry(THREE: typeof THREE_NS, count: number) {
  const base = new THREE.BoxGeometry(1, 1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = base.index;
  g.setAttribute('position', base.getAttribute('position'));
  g.setAttribute('normal', base.getAttribute('normal'));
  g.setAttribute('uv', base.getAttribute('uv'));
  const idx = new Float32Array(count);
  for (let i = 0; i < count; i += 1) {
    idx[i] = i;
  }
  g.setAttribute('aIndex', new THREE.InstancedBufferAttribute(idx, 1));
  g.instanceCount = count;
  base.dispose();
  return g;
}

function hasUsableWebGL(): boolean {
  const caps = detectRhineGpuCapabilities();
  return caps.hasWebGL2 || caps.hasWebGL1;
}

function RhineSculptureFallback({
  phase,
  darkPalette,
  dissolving,
  assembleActive,
  pulseSeq,
}: {
  phase: RhineLoginPhase;
  darkPalette: boolean;
  dissolving: boolean;
  assembleActive: boolean;
  pulseSeq: number;
}) {
  const isAlert = phase === 'denied';
  const isVerify = phase === 'verifying';
  const isGranted = phase === 'granted';
  const strokeMain = isAlert || darkPalette ? 'rgba(242, 240, 235, 0.22)' : 'rgba(17, 18, 20, 0.16)';
  const strokeAccent = isAlert ? '#ff7b00' : isVerify ? '#ff7b00' : isGranted ? '#b9e432' : darkPalette ? '#ff7b00' : '#b9e432';

  return (
    <div
      data-testid="rhine-sculpture-fallback"
      aria-hidden="true"
      className={`pointer-events-none fixed inset-0 z-[10] flex items-center justify-center overflow-hidden transition-all duration-700 ease-out lg:justify-start lg:pl-[7%] ${
        dissolving ? 'scale-125 opacity-0' : assembleActive ? 'scale-100 opacity-100' : 'scale-95 opacity-0'
      }`}
    >
      <svg
        viewBox="0 0 600 300"
        className="w-[92vw] max-w-[780px] opacity-80 transition-transform duration-500"
        style={{
          transform: `scale(${pulseSeq % 2 === 1 ? 1.015 : 1})`,
        }}
      >
        <defs>
          <linearGradient id="rl-fallback-grad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor={strokeMain} />
            <stop offset="50%" stopColor={strokeAccent} stopOpacity="0.65" />
            <stop offset="100%" stopColor={strokeMain} />
          </linearGradient>
        </defs>
        <g className="rl-fallback-orbit" opacity="0.35">
          <circle
            cx="300"
            cy="150"
            r="118"
            fill="none"
            stroke={strokeAccent}
            strokeWidth="1"
            strokeDasharray="6 14"
          />
        </g>
        {[-12, -6, 0, 6, 12].map((offset) => (
          <path
            key={offset}
            d={`M 140 ${150 + offset * 0.4} C 140 ${78 + offset}, 250 ${78 + offset}, 300 150 C 350 ${222 - offset}, 460 ${222 - offset}, 460 ${150 - offset * 0.4} C 460 ${78 - offset}, 350 ${78 - offset}, 300 150 C 250 ${222 + offset}, 140 ${222 + offset}, 140 ${150 + offset * 0.4} Z`}
            fill="none"
            stroke={offset === 0 ? 'url(#rl-fallback-grad)' : strokeMain}
            strokeWidth={offset === 0 ? 3 : 1}
          />
        ))}
      </svg>
    </div>
  );
}

export const RhineSculptureStage = forwardRef<RhineSculptureHandle, RhineSculptureStageProps>(
  function RhineSculptureStage({ phase, darkPalette, dissolving = false, assembleActive = true, pointer, onModeChange, onAnchorsFrame }, ref) {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const [mode, setMode] = useState<WebglMode>('pending');
    const [pulseSeq, setPulseSeq] = useState(0);

    const targetsRef = useRef({
      verify: 0,
      denied: 0,
      disorderTarget: 0,
      granted: 0,
      assembleActive,
      parallaxX: 0,
      parallaxY: 0,
    });
    const onModeChangeRef = useRef(onModeChange);
    const onAnchorsFrameRef = useRef(onAnchorsFrame);
    useEffect(() => {
      onModeChangeRef.current = onModeChange;
      onAnchorsFrameRef.current = onAnchorsFrame;
    }, [onModeChange, onAnchorsFrame]);

    const pulseApiRef = useRef<{ trigger: () => void } | null>(null);
    const dissolveApiRef = useRef<{ start: (durationMs: number) => void } | null>(null);

    useEffect(() => {
      targetsRef.current.verify = phase === 'verifying' ? 1 : 0;
      targetsRef.current.denied = phase === 'denied' || darkPalette ? 1 : 0;
      targetsRef.current.disorderTarget = phase === 'denied' ? 0.14 : 0;
      targetsRef.current.granted = phase === 'granted' ? 1 : 0;
      targetsRef.current.assembleActive = assembleActive;
    }, [assembleActive, phase, darkPalette]);

    useEffect(() => {
      targetsRef.current.parallaxX = (pointer.x - 0.5) * 2;
      targetsRef.current.parallaxY = (pointer.y - 0.5) * 2;
    }, [pointer.x, pointer.y]);

    useImperativeHandle(
      ref,
      () => ({
        triggerPulse() {
          pulseApiRef.current?.trigger();
          setPulseSeq((n) => (n + 1) % 1000);
        },
        playDissolve(durationMs = 1650) {
          dissolveApiRef.current?.start(durationMs);
        },
      }),
      []
    );

    useEffect(() => {
      const updateMode = (next: WebglMode) => {
        setMode(next);
        onModeChangeRef.current?.(next);
      };

      if (typeof window === 'undefined') {
        return;
      }

      const reducedMotion =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;

      const canvas = canvasRef.current;
      if (!canvas || reducedMotion || !hasUsableWebGL()) {
        updateMode('fallback');
        return;
      }

      let disposed = false;
      let rafId = 0;
      let resizeObserver: ResizeObserver | null = null;
      let resizeListener: (() => void) | null = null;
      let pointerDownListener: ((event: PointerEvent) => void) | null = null;
      let pointerMoveListener: ((event: PointerEvent) => void) | null = null;
      let pointerUpListener: ((event: PointerEvent) => void) | null = null;
      let renderer: THREE_NS.WebGLRenderer | null = null;
      let pmremTarget: THREE_NS.WebGLRenderTarget | null = null;
      let scene: THREE_NS.Scene | null = null;

      const handleContextLost = (event: Event) => {
        event.preventDefault();
        if (!disposed) {
          updateMode('fallback');
        }
      };
      canvas.addEventListener('webglcontextlost', handleContextLost);

      (async () => {
        try {
          const [THREE, { RoomEnvironment }] = await Promise.all([
            import('three'),
            import('three/examples/jsm/environments/RoomEnvironment.js'),
          ]);

          if (disposed) return;

          renderer = new THREE.WebGLRenderer({
            canvas,
            alpha: true,
            antialias: true,
            stencil: false,
            depth: true,
            powerPreference: 'high-performance',
          });
          const isNarrow = window.innerWidth < 768;
          const dpr = window.devicePixelRatio || 1;
          const configuredDprCap = Number(document.documentElement.dataset.rhineDprCap || '2') || 2;
          const gpuProfile = document.documentElement.dataset.rhineGpuProfile || 'auto';
          const effectiveDpr = Math.min(dpr, configuredDprCap, isNarrow ? 1.5 : 2);
          renderer.setPixelRatio(effectiveDpr);
          renderer.shadowMap.enabled = !isNarrow && gpuProfile !== 'lite';
          renderer.setClearColor(0x000000, 0);
          renderer.toneMapping = THREE.ACESFilmicToneMapping;
          renderer.toneMappingExposure = 1.15;
          renderer.outputColorSpace = THREE.SRGBColorSpace;
          renderer.shadowMap.type = THREE.PCFShadowMap;

          scene = new THREE.Scene();
          const camera = new THREE.PerspectiveCamera(30, 16 / 9, 20, 6000);
          camera.rotation.order = 'YXZ';

          const pmrem = new THREE.PMREMGenerator(renderer);
          const roomEnv = new RoomEnvironment();
          pmremTarget = pmrem.fromScene(roomEnv, 0.04);
          scene.environment = pmremTarget.texture;
          scene.environmentIntensity = 0.72;
          roomEnv.dispose();
          pmrem.dispose();

          const keyLight = new THREE.DirectionalLight(0xfff6ea, 2.5);
          keyLight.position.set(-0.379, 0.788, 0.485).multiplyScalar(1200);
          keyLight.castShadow = !isNarrow;
          keyLight.shadow.mapSize.set(2048, 2048);
          const shadowCam = keyLight.shadow.camera as THREE_NS.OrthographicCamera;
          shadowCam.left = -520;
          shadowCam.right = 520;
          shadowCam.top = 420;
          shadowCam.bottom = -420;
          shadowCam.near = 400;
          shadowCam.far = 2000;
          keyLight.shadow.bias = -0.0004;
          keyLight.shadow.normalBias = 0.6;
          scene.add(keyLight, keyLight.target);

          const fillLight = new THREE.DirectionalLight(0xdfe8ff, 0.65);
          fillLight.position.set(0.853, 0.174, -0.4925).multiplyScalar(1200);
          scene.add(fillLight, fillLight.target);

          const finCount = isNarrow ? 220 : 360;
          const pulseT = new Float32Array(16).fill(-99);
          const pulseO = new Float32Array(16).fill(0.25);
          let pulseSlot = 0;

          const finUniforms = {
            uTime: { value: 0 },
            uFlow: { value: 0 },
            uCount: { value: finCount },
            uRadius: { value: 290 },
            uAspect: { value: 0.95 },
            uDepth: { value: 102 },
            // Exact integer twist eliminates the 180deg Mobius seam at t = 0 / 2pi
            uTwist: { value: 2.0 },
            uSpin: { value: 0 },
            uThickness: { value: 2.6 },
            uLean: { value: 0.44 },
            uCorner: { value: 0.14 },
            uWidth: { value: 78 },
            uHeight: { value: 78 },
            uAssemble: { value: 0 },
            uVerify: { value: 0 },
            uDenied: { value: 0 },
            uAlign: { value: 0 },
            uDisorder: { value: 0 },
            uDissolve: { value: 0 },
            uPulseT: { value: pulseT },
            uPulseO: { value: pulseO },
          };

          const finGeo = createInstancedFinGeometry(THREE, finCount);
          const finMat = new THREE.MeshStandardMaterial({
            metalness: 0.04,
            roughness: 0.48,
            side: THREE.DoubleSide,
          });
          finMat.onBeforeCompile = (shader) => {
            Object.assign(shader.uniforms, finUniforms);
            shader.vertexShader = shader.vertexShader
              .replace(
                '#include <common>',
                `#include <common>\n${GLSL_COMMON}\n${FIN_UNIFORMS_GLSL}\n${FIN_VERTEX_GLSL}`
              )
              .replace(
                '#include <beginnormal_vertex>',
                'vec3 rlPos; vec3 rlNrm; rl_finTransform(position, normal, rlPos, rlNrm);\nvec3 objectNormal = rlNrm;'
              )
              .replace('#include <begin_vertex>', 'vec3 transformed = rlPos;');
            shader.fragmentShader = shader.fragmentShader
              .replace('#include <common>', `#include <common>\n${GLSL_COMMON}\n${FIN_UNIFORMS_GLSL}`)
              .replace(
                '#include <clipping_planes_fragment>',
                `#include <clipping_planes_fragment>\n${FIN_CARVE_GLSL}\n${FIN_SURFACE_GLSL}`
              )
              .replace('#include <color_fragment>', 'diffuseColor.rgb = rlBody;')
              .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(0.55, 0.36, bevel);')
              .replace('#include <emissivemap_fragment>', FIN_EMISSIVE_GLSL);
          };

          const finDepth = new THREE.MeshDepthMaterial({
            depthPacking: THREE.RGBADepthPacking,
          });
          finDepth.onBeforeCompile = (shader) => {
            Object.assign(shader.uniforms, finUniforms);
            shader.vertexShader = shader.vertexShader
              .replace(
                '#include <common>',
                `#include <common>\n${GLSL_COMMON}\n${FIN_UNIFORMS_GLSL}\n${FIN_VERTEX_GLSL}`
              )
              .replace(
                '#include <begin_vertex>',
                'vec3 rlPos; vec3 rlNrm; rl_finTransform(position, normal, rlPos, rlNrm);\nvec3 transformed = rlPos;'
              );
            shader.fragmentShader = shader.fragmentShader
              .replace('#include <common>', `#include <common>\n${FIN_UNIFORMS_GLSL}`)
              .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${FIN_CARVE_GLSL}`);
          };

          const fins = new THREE.Mesh(finGeo, finMat);
          fins.customDepthMaterial = finDepth;
          fins.frustumCulled = false;
          fins.castShadow = !isNarrow;
          fins.receiveShadow = !isNarrow;

          const sculpture = new THREE.Group();
          sculpture.add(fins);
          scene.add(sculpture);

          let simTime = 0;
          let flow = 0;
          let dragFlowVelocity = 0;
          let dragState: {
            pointerId: number;
            lastX: number;
            lastY: number;
            lastTime: number;
            currentU: number;
          } | null = null;
          let spin = 0;
          let verifyBlend = 0;
          let deniedBlend = targetsRef.current.denied;
          let disorder = 0;
          let dolly = 0;
          let px = 0;
          let py = 0;
          let assemble = 0;
          let dissolve = 0;
          let dissolveAnim: { t0: number; dur: number; from: number } | null = null;

          pulseApiRef.current = {
            trigger() {
              pulseT[pulseSlot] = simTime;
              pulseO[pulseSlot] = ((pulseSlot * 0.37 + 0.12) % 1);
              pulseSlot = (pulseSlot + 1) % 16;
            },
          };

          dissolveApiRef.current = {
            start(durationMs: number) {
              if (dissolveAnim) return;
              dissolveAnim = {
                t0: simTime,
                dur: Math.max(0.25, durationMs / 1000),
                from: dissolve,
              };
            },
          };

          let lastCanvasW = 0;
          let lastCanvasH = 0;

          const syncSize = () => {
            if (!renderer || disposed) return;
            const w = Math.max(1, canvas.clientWidth || window.innerWidth);
            const h = Math.max(1, canvas.clientHeight || window.innerHeight);
            // Ignore mobile browser URL-bar height jitter during scroll so backbuffer stays flicker-free
            if (w < 1024 && lastCanvasW === w && Math.abs(h - lastCanvasH) < 150) {
              return;
            }
            lastCanvasW = w;
            lastCanvasH = h;
            renderer.setSize(w, h, false);
            camera.aspect = w / h;
            camera.updateProjectionMatrix();
            sculpture.position.set(0, 0, 0);
            sculpture.scale.setScalar(w >= 1024 ? 1 : 0.76);
            if (scene) {
              renderer.render(scene, camera);
            }
          };

          syncSize();
          if (typeof ResizeObserver !== 'undefined') {
            resizeObserver = new ResizeObserver(syncSize);
            resizeObserver.observe(canvas);
          } else {
            resizeListener = syncSize;
            window.addEventListener('resize', syncSize);
          }

          updateMode('webgl');

          const clock = new THREE.Clock();
          const deg = Math.PI / 180;
          const projVec = new THREE.Vector3();

          const projectCurvePoint = (u: number, w: number, h: number) => {
            const t = u * Math.PI * 2;
            const r = finUniforms.uRadius.value;
            const a = finUniforms.uAspect.value;
            const d = finUniforms.uDepth.value;
            projVec.set(r * Math.cos(t), r * a * Math.sin(t) * Math.cos(t), d * Math.sin(t));
            sculpture.localToWorld(projVec);
            projVec.project(camera);
            return {
              x: (projVec.x * 0.5 + 0.5) * w,
              y: (-projVec.y * 0.5 + 0.5) * h,
            };
          };

          const findNearestCurveParam = (pxClick: number, pyClick: number, w: number, h: number) => {
            let bestU = 0;
            let bestDistSq = Number.POSITIVE_INFINITY;
            const samples = 96;
            for (let i = 0; i < samples; i += 1) {
              const u = i / samples;
              const pt = projectCurvePoint(u, w, h);
              const dx = pt.x - pxClick;
              const dy = pt.y - pyClick;
              const distSq = dx * dx + dy * dy;
              if (distSq < bestDistSq) {
                bestDistSq = distSq;
                bestU = u;
              }
            }
            return { bestU, bestDistSq };
          };

          // Click/tap for gentle localized vibration + press-and-drag along ∞ curve with inertial resistance
          pointerDownListener = (event: PointerEvent) => {
            if (disposed || assemble < 0.35 || dissolve > 0.05) return;
            const target = event.target as HTMLElement | null;
            if (target?.closest('input, textarea, button, a, label, .rl-panel-glass')) {
              return;
            }
            const rect = canvas.getBoundingClientRect();
            const w = Math.max(1, rect.width || window.innerWidth);
            const h = Math.max(1, rect.height || window.innerHeight);
            const pxClick = event.clientX - rect.left;
            const pyClick = event.clientY - rect.top;

            const { bestU, bestDistSq } = findNearestCurveParam(pxClick, pyClick, w, h);
            const hitRadius = w >= 1024 ? 88 : 66;
            if (bestDistSq <= hitRadius * hitRadius) {
              // Emit the exact same soft propagating pulse wave as password typing, starting right at clicked fin
              playRhineSfx('ring-pulse', { volume: 0.48 });
              pulseT[pulseSlot] = simTime;
              pulseO[pulseSlot] = bestU;
              pulseSlot = (pulseSlot + 1) % 16;
              dragState = {
                pointerId: event.pointerId,
                lastX: pxClick,
                lastY: pyClick,
                lastTime: performance.now(),
                currentU: bestU,
              };
            }
          };

          pointerMoveListener = (event: PointerEvent) => {
            if (!dragState || event.pointerId !== dragState.pointerId || disposed) return;
            const rect = canvas.getBoundingClientRect();
            const w = Math.max(1, rect.width || window.innerWidth);
            const h = Math.max(1, rect.height || window.innerHeight);
            const curX = event.clientX - rect.left;
            const curY = event.clientY - rect.top;
            const dx = curX - dragState.lastX;
            const dy = curY - dragState.lastY;
            if (dx * dx + dy * dy < 0.5) return;

            // Project pointer motion onto local screen-space tangent of the ∞ lemniscate
            const u0 = dragState.currentU;
            const pPrev = projectCurvePoint((u0 - 0.008 + 1) % 1, w, h);
            const pNext = projectCurvePoint((u0 + 0.008) % 1, w, h);
            const tx = pNext.x - pPrev.x;
            const ty = pNext.y - pPrev.y;
            const tLen = Math.hypot(tx, ty) || 1;
            const signedArcPx = (dx * tx + dy * ty) / tLen;

            // Convert screen arc pixels into fin index delta along the ∞ curve
            const pxPerFin = Math.max(4, (w >= 1024 ? 2200 : 1400) / finCount);
            const deltaFins = signedArcPx / pxPerFin;
            flow = ((flow + deltaFins) % finCount + finCount) % finCount;

            const nowMs = performance.now();
            const moveDt = Math.max(0.008, (nowMs - dragState.lastTime) / 1000);
            const instantVel = Math.max(-140, Math.min(140, deltaFins / moveDt));
            dragFlowVelocity = dragFlowVelocity * 0.45 + instantVel * 0.55;

            const { bestU } = findNearestCurveParam(curX, curY, w, h);
            dragState.currentU = bestU;
            dragState.lastX = curX;
            dragState.lastY = curY;
            dragState.lastTime = nowMs;
          };

          pointerUpListener = (event: PointerEvent) => {
            if (dragState && event.pointerId === dragState.pointerId) {
              dragState = null;
            }
          };

          window.addEventListener('pointerdown', pointerDownListener);
          window.addEventListener('pointermove', pointerMoveListener);
          window.addEventListener('pointerup', pointerUpListener);
          window.addEventListener('pointercancel', pointerUpListener);

          const renderLoop = () => {
            if (disposed || !renderer || !scene) return;
            rafId = window.requestAnimationFrame(renderLoop);
            if (document.hidden) {
              clock.getDelta();
              return;
            }

            const rawDt = clock.getDelta();
            const dt = Math.min(rawDt, 0.05);
            simTime += dt;

            const T = targetsRef.current;
            const kFast = 1 - Math.exp(-dt * 5.2);
            const kSlow = 1 - Math.exp(-dt * 3.0);

            verifyBlend += (T.verify - verifyBlend) * kFast;
            deniedBlend += (T.denied - deniedBlend) * kSlow;
            disorder += (T.disorderTarget - disorder) * kSlow;
            const dollyTarget = T.granted > 0.5 ? 24 : T.verify * 70;
            dolly += (dollyTarget - dolly) * (1 - Math.exp(-dt * 2.2));
            if (T.granted > 0.5 || T.verify > 0.5) {
              px += (0 - px) * kFast;
              py += (0 - py) * kFast;
            } else {
              px += (T.parallaxX - px) * kFast;
              py += (T.parallaxY - py) * kFast;
            }

            if (T.assembleActive && assemble < 1) {
              assemble = Math.min(1, assemble + dt * 0.72);
            } else if (!T.assembleActive && assemble > 0) {
              assemble = 0;
            }
            if (T.granted < 0.5 && dissolveAnim) {
              dissolveAnim = null;
            }
            if (dissolveAnim) {
              const x = Math.min(1, (simTime - dissolveAnim.t0) / dissolveAnim.dur);
              const eased = x * x * (3 - 2 * x);
              dissolve = Math.max(dissolve, dissolveAnim.from + (1 - dissolveAnim.from) * eased);
            } else if (T.granted < 0.5) {
              dissolve = Math.max(0, dissolve - dt * 2.0);
            }

            if (!dragState) {
              // Apply inertial drag momentum decaying smoothly under viscous resistance back into gentle ambient drift
              const ambientSpeed = 1.6 + verifyBlend * 4.0;
              flow = ((flow + dt * (ambientSpeed + dragFlowVelocity)) % finCount + finCount) % finCount;
              dragFlowVelocity *= Math.exp(-dt * 2.2);
              if (Math.abs(dragFlowVelocity) < 0.05) {
                dragFlowVelocity = 0;
              }
            }
            spin += dt * (0.05 + verifyBlend * 1.4);

            const intro = 1 - Math.pow(1 - assemble, 3);

            finUniforms.uTime.value = simTime;
            finUniforms.uFlow.value = flow;
            finUniforms.uSpin.value = spin;
            finUniforms.uAssemble.value = assemble;
            finUniforms.uVerify.value = verifyBlend;
            finUniforms.uDenied.value = deniedBlend;
            finUniforms.uAlign.value = verifyBlend * 0.5;
            finUniforms.uDisorder.value = disorder;
            finUniforms.uDissolve.value = dissolve;

            camera.position.set(px * 36, py * 22, 1080 + (1 - intro) * 300 - dolly);
            camera.lookAt(0, 0, 0);

            sculpture.rotation.order = 'YXZ';
            sculpture.rotation.set(
              (16 + Math.sin(simTime * 0.11) * 3) * deg,
              (Math.sin(simTime * 0.07) * 9 - (1 - intro) * 32) * deg,
              -2 * deg
            );
            sculpture.updateMatrixWorld(true);
            camera.updateMatrixWorld(true);

            scene.environmentIntensity = (isNarrow ? 0.88 : 0.74) * (1 - deniedBlend * 0.52);
            renderer.render(scene, camera);

            const anchorCb = onAnchorsFrameRef.current;
            if (anchorCb) {
              const w = Math.max(1, canvas.clientWidth || window.innerWidth);
              const h = Math.max(1, canvas.clientHeight || window.innerHeight);
              projVec.set(0, 0, 0);
              sculpture.localToWorld(projVec);
              projVec.project(camera);
              const centre = {
                x: (projVec.x * 0.5 + 0.5) * w,
                y: (-projVec.y * 0.5 + 0.5) * h,
              };
              anchorCb({
                a: projectCurvePoint(0.65, w, h),
                b: projectCurvePoint(0.36, w, h),
                centre,
              });
            }
          };

          rafId = window.requestAnimationFrame(renderLoop);
        } catch {
          if (!disposed) {
            updateMode('fallback');
          }
        }
      })();

      return () => {
        disposed = true;
        pulseApiRef.current = null;
        dissolveApiRef.current = null;
        canvas.removeEventListener('webglcontextlost', handleContextLost);
        if (rafId) window.cancelAnimationFrame(rafId);
        resizeObserver?.disconnect();
        if (resizeListener) window.removeEventListener('resize', resizeListener);
        if (pointerDownListener) window.removeEventListener('pointerdown', pointerDownListener);
        if (pointerMoveListener) window.removeEventListener('pointermove', pointerMoveListener);
        if (pointerUpListener) {
          window.removeEventListener('pointerup', pointerUpListener);
          window.removeEventListener('pointercancel', pointerUpListener);
        }
        if (scene) {
          const mats = new Set<THREE_NS.Material>();
          scene.traverse((obj) => {
            const mesh = obj as THREE_NS.Mesh;
            if (!mesh.isMesh) return;
            mesh.geometry?.dispose();
            const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const m of list) {
              if (m) mats.add(m);
            }
            if (mesh.customDepthMaterial) mats.add(mesh.customDepthMaterial);
          });
          for (const m of mats) m.dispose();
          scene.environment = null;
        }
        pmremTarget?.dispose();
        if (renderer) {
          try {
            renderer.forceContextLoss();
          } catch {
            // Ignore if context already lost
          }
          renderer.dispose();
        }
      };
    }, []);

    return (
      <>
        <canvas
          ref={canvasRef}
          aria-hidden="true"
          className={`rl-sculpture-canvas pointer-events-none fixed left-0 top-0 z-[10] block transition-opacity duration-500 ${
            mode === 'webgl' ? 'opacity-100' : 'opacity-0'
          }`}
        />
        {mode === 'fallback' ? (
          <RhineSculptureFallback
            phase={phase}
            darkPalette={darkPalette}
            dissolving={dissolving}
            assembleActive={assembleActive}
            pulseSeq={pulseSeq}
          />
        ) : null}
      </>
    );
  }
);

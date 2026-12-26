'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { clampValue, createSpringRunner, RhineSpring } from '@/lib/motion/rhine-spring';
import { RhineDefaultAvatar } from '@/components/rhine-login/RhineDefaultAvatar';
import { RhineLogo } from '@/components/rhine-login/RhineLogo';
import { RhineMobius2DLogo } from '@/components/rhine-ui/RhineMobiusLogos';
import { prefersReducedMotion } from '@/lib/utils/view-transition';
import { playRhineSfx } from '@/lib/audio/rhine-sfx';
import { RotateCw } from 'lucide-react';
import { cn } from '@/lib/utils/utils';

interface RhineOperatorIdBadgeProps {
  username?: string;
  userId?: number | string;
  isAdmin?: boolean;
  avatarAssetId?: number | null;
  className?: string;
}

const BADGE_W = 176;
const BADGE_H = 250;
const STRAP_DROP = 44;

// ============================================================================
// Exact YHMX `suspension.js` 9-link dual-cord Verlet physics + rigid body
// (adapted to support persistent rail docking along the horizontal slide track)
// ============================================================================
const LINKS = 9;
const SUB_DT = 1 / 120;
const GRAVITY = 9.34;
const INV_INERTIA = 12 / (1 + 0.69 * 0.69);
const HOOK = 0.545;

interface Bead {
  x: number;
  y: number;
  bx: number;
  by: number;
  inv: number;
}

interface BodyBead extends Bead {
  angle: number;
  ba: number;
}

function makeBead(x: number, y: number, inv = 1): Bead {
  return { x, y, bx: x, by: y, inv };
}

function moveBead(p: Bead, drag: number) {
  const x = p.x;
  const y = p.y;
  p.x += (x - p.bx) * drag;
  p.y += (y - p.by) * drag + GRAVITY * SUB_DT * SUB_DT;
  p.bx = x;
  p.by = y;
}

function projectBeads(a: Bead, b: Bead, len: number, weight = 1) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const d = Math.hypot(dx, dy) || 1e-7;
  const s = (weight * (d - len)) / ((a.inv + b.inv) * d);
  a.x += a.inv * dx * s;
  a.y += a.inv * dy * s;
  b.x -= b.inv * dx * s;
  b.y -= b.inv * dy * s;
}

function attachCordToBody(node: Bead, body: BodyBead, len: number) {
  const sn = Math.sin(body.angle);
  const cs = Math.cos(body.angle);
  const x = body.x + sn * HOOK - node.x;
  const y = body.y - cs * HOOK - node.y;
  const d = Math.hypot(x, y) || 1e-7;
  const nx = x / d;
  const ny = y / d;
  const da = HOOK * (nx * cs + ny * sn);
  const shift = (d - len) / (node.inv + 1 + INV_INERTIA * da * da);
  node.x += node.inv * nx * shift;
  node.y += node.inv * ny * shift;
  body.x -= nx * shift;
  body.y -= ny * shift;
  body.angle -= INV_INERTIA * da * shift;
}

class RhineSuspension {
  body: BodyBead = { ...makeBead(0, 0), angle: 0, ba: 0 };
  rail = new RhineSpring(0, 3.1, 0.72, 0.00025);
  feed = new RhineSpring(0, 3.45, 0.78, 0.00025);
  cords: [Bead[], Bead[]] = [[], []];
  minX = -1.6;
  maxX = 0.08;
  top = 0.74;
  span = 0.19;
  length = 0.28;
  dockX = 0;
  time = 0;
  age = 0;
  awake = false;
  grip: { x: number; y: number; u: number; v: number } | null = null;

  constructor() {
    this.reset(0.72, -1.5, 0.08);
  }

  reset(topRatio: number, minX: number, maxX: number, keepDock = false) {
    this.time = 0;
    this.age = 0;
    this.grip = null;
    this.minX = minX;
    this.maxX = maxX;
    this.top = Math.max(0.71, topRatio);
    this.span = clampValue((this.top - HOOK) * 0.64, 0.145, 0.25);
    this.length = Math.hypot(this.span, this.top - HOOK);
    const dx = keepDock ? clampValue(this.dockX, minX, maxX) : 0;
    this.dockX = dx;
    this.rail.snap(dx);
    this.feed.snap(0);
    this.body = { ...makeBead(dx, 0), angle: 0, ba: 0 };
    this.cords = [-1, 1].map((dir) =>
      Array.from({ length: LINKS }, (_, i) => {
        const ratio = i / LINKS;
        return makeBead(
          dx + dir * this.span * (1 - ratio),
          -this.top + (this.top - HOOK) * ratio,
          i ? 12 : 0
        );
      })
    ) as [Bead[], Bead[]];
    this.awake = false;
  }

  pin() {
    const b = this.body;
    return {
      x: b.x + HOOK * Math.sin(b.angle),
      y: b.y - HOOK * Math.cos(b.angle),
    };
  }

  grab(x: number, y: number) {
    this.rail.hz = 3.2;
    this.rail.damping = 0.72;
    this.feed.hz = 3.45;
    const b = this.body;
    const dx = x - b.x;
    const dy = y - b.y;
    const u = dx * Math.cos(b.angle) + dy * Math.sin(b.angle);
    const v = dy * Math.cos(b.angle) - dx * Math.sin(b.angle);
    this.grip = { x, y, u, v };
    this.follow(x, y);
  }

  follow(x: number, y: number) {
    const g = this.grip;
    if (!g) return;
    this.awake = true;
    this.age = 0;
    const clampedTargetX = clampValue(x - g.u, this.minX, this.maxX);
    g.x = clampedTargetX + g.u;
    g.y = clampValue(y - g.v, -0.34, 0.26) + g.v;
    this.dockX = clampedTargetX;
    this.rail.target = clampedTargetX;
    const pull = g.y - g.v;
    this.feed.target = Math.max(-0.4 * this.length, pull * (pull < 0 ? 0.72 : 0.85));
  }

  release() {
    if (!this.grip) return;
    this.grip = null;
    this.age = 0;
    this.awake = true;
    this.rail.hz = 1.65;
    this.rail.damping = 0.78;
    this.feed.hz = 1.97;
    this.rail.target = this.dockX;
    this.feed.target = 0;
    const b = this.body;
    b.bx = b.x - clampValue(b.x - b.bx, -0.031, 0.031);
    b.by = b.y - clampValue(b.y - b.by, -0.024, 0.024);
    b.ba = b.angle - clampValue(b.angle - b.ba, -0.049, 0.049);
  }

  dockTo(targetX: number) {
    this.dockX = clampValue(targetX, this.minX, this.maxX);
    this.rail.hz = 2.0;
    this.rail.damping = 0.76;
    this.rail.target = this.dockX;
    this.feed.target = 0;
    this.awake = true;
    this.age = 0;
  }

  bounce(velocity = 1) {
    if (this.grip) return;
    this.awake = true;
    this.age = 0;
    const b = this.body;
    b.bx = b.x - SUB_DT * velocity;
    b.by = b.y - SUB_DT * 0.2;
    b.ba = b.angle + SUB_DT * velocity * 1.68;
  }

  integrate() {
    const b = this.body;
    const g = this.grip;
    const angle = b.angle;
    const slider = this.rail.step(SUB_DT);
    const feed = this.feed.step(SUB_DT);

    moveBead(b, g ? 0.713 : 0.977);
    b.angle += (angle - b.ba) * (g ? 0.824 : 0.97);
    b.ba = angle;

    if (g) {
      const u = g.u * Math.cos(b.angle) - g.v * Math.sin(b.angle);
      const v = g.v * Math.cos(b.angle) + g.u * Math.sin(b.angle);
      const dx = g.x - u - b.x;
      const dy = g.y - v - b.y;
      b.x += 0.049 * dx;
      b.y += 0.049 * dy;
      b.angle += 0.137 * (u * dy - v * dx) - 0.006 * b.angle;
    }

    for (let j = 0; j < 2; j++) {
      const cord = this.cords[j];
      cord[0].x = (j ? 1 : -1) * this.span + slider;
      cord[0].y = -this.top;
      for (let i = 1; i < LINKS; i++) {
        moveBead(cord[i], 0.95);
      }
    }

    const step = Math.max(0.015, (this.length + feed) / LINKS);
    for (let pass = 0; pass < 15; pass++) {
      for (let j = 0; j < 2; j++) {
        const cord = this.cords[(j + pass) % 2];
        if (pass % 3 === 0) {
          for (let i = 2; i < LINKS; i++) {
            projectBeads(cord[i - 2], cord[i], step * 2, 0.38);
          }
        }
        if (pass % 2) {
          attachCordToBody(cord[LINKS - 1], b, step);
          for (let i = LINKS - 1; i > 0; i--) {
            projectBeads(cord[i - 1], cord[i], step);
          }
        } else {
          for (let i = 1; i < LINKS; i++) {
            projectBeads(cord[i - 1], cord[i], step);
          }
          attachCordToBody(cord[LINKS - 1], b, step);
        }
      }
      b.angle = clampValue(b.angle, -0.82, 0.82);
      b.x = clampValue(b.x, this.minX - 0.15, this.maxX + 0.15);
      b.y = clampValue(b.y, -0.45, 0.36);
    }
    // Gentle progressive settling when idle after release: smoothly guides the badge & cords
    // to their exact rest posture without EVER abruptly teleporting/snapping on timeout!
    if (!g && this.age > 2.2) {
      const settleT = clampValue((this.age - 2.2) / 4.2, 0, 1);
      const ease = settleT * settleT;
      const pull = 0.004 + 0.048 * ease;
      const velDamp = 1 - (0.015 + 0.14 * ease);

      b.x += (this.dockX - b.x) * pull;
      b.y += (0 - b.y) * pull;
      b.angle += (0 - b.angle) * pull;
      b.bx = b.x - (b.x - b.bx) * velDamp;
      b.by = b.y - (b.y - b.by) * velDamp;
      b.ba = b.angle - (b.angle - b.ba) * velDamp;

      for (let j = 0; j < 2; j++) {
        const dir = j ? 1 : -1;
        const cord = this.cords[j];
        for (let i = 1; i < LINKS; i++) {
          const ratio = i / LINKS;
          const restX = this.dockX + dir * this.span * (1 - ratio);
          const restY = -this.top + (this.top - HOOK) * ratio;
          const p = cord[i];
          p.x += (restX - p.x) * pull;
          p.y += (restY - p.y) * pull;
          p.bx = p.x - (p.x - p.bx) * velDamp;
          p.by = p.y - (p.y - p.by) * velDamp;
        }
      }
    }
  }

  step(seconds: number) {
    if (!this.awake) return;
    this.time += Math.min(0.071, seconds);
    this.age += seconds;
    while (this.time >= SUB_DT) {
      this.integrate();
      this.time -= SUB_DT;
    }
    const b = this.body;
    if (!this.grip && this.age > 1.8 && !this.rail.moving && !this.feed.moving) {
      const bodyErr = Math.hypot(b.x - this.dockX, b.y, b.angle);
      const bodyVel = Math.hypot(b.x - b.bx, b.y - b.by, b.angle - b.ba);
      let maxCordErr = 0;
      for (let j = 0; j < 2; j++) {
        const dir = j ? 1 : -1;
        const cord = this.cords[j];
        for (let i = 1; i < LINKS; i++) {
          const ratio = i / LINKS;
          const restX = this.dockX + dir * this.span * (1 - ratio);
          const restY = -this.top + (this.top - HOOK) * ratio;
          const err = Math.hypot(cord[i].x - restX, cord[i].y - restY);
          if (err > maxCordErr) maxCordErr = err;
        }
      }
      // Only sleep once body & cords have smoothly glided within sub-pixel tolerance (zero snap!)
      if (bodyErr < 0.0008 && bodyVel < 0.00008 && maxCordErr < 0.0012) {
        this.awake = false;
      } else if (this.age > 11.5) {
        this.awake = false;
      }
    }
  }
}

// ============================================================================
// Exact YHMX `weave.js` woven lanyard texture & Catmull-Rom strap renderer
// (Colors kept strictly in Rhine Lab Lime/Black [light] & Orange/Black [dark])
// ============================================================================
function buildFabricTexture(isAccent: boolean, isDarkTheme: boolean): HTMLCanvasElement {
  const image = document.createElement('canvas');
  image.width = 1536;
  image.height = 136;
  const c = image.getContext('2d');
  if (!c) return image;

  const accentFill = isDarkTheme ? '#ff7b00' : '#b9e432';
  const accentTwill = isDarkTheme ? 'rgba(90, 32, 0, 0.32)' : 'rgba(42, 68, 0, 0.28)';
  const accentStitch = isDarkTheme ? 'rgba(110, 42, 0, 0.62)' : 'rgba(54, 82, 0, 0.56)';
  const ink = isAccent ? '#16191d' : '#e8e9e6';

  c.fillStyle = isAccent ? accentFill : '#212327';
  c.fillRect(0, 0, 1536, 136);

  // Woven branding + chevron marks along the lanyard ribbon
  c.fillStyle = ink;
  c.font = '900 72px "Montserrat", "Chakra Petch", Arial, sans-serif';
  c.textBaseline = 'middle';
  c.textAlign = 'center';
  for (let k = 0; k < 2; k++) {
    const origin = k * 768;
    c.fillText('RHINE LAB', origin + 335, 72);
    c.save();
    c.translate(origin + 558, 31);
    for (let j = 0; j < 3; j++) {
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(32, 0);
      c.lineTo(54, 37);
      c.lineTo(32, 74);
      c.lineTo(0, 74);
      c.lineTo(22, 37);
      c.fill();
      c.translate(45, 0);
    }
    c.restore();
    c.fillRect(origin + 43, 30, 6, 76);
    c.fillRect(origin + 63, 30, 14, 76);
    c.fillRect(origin + 94, 30, 4, 76);
  }

  // Diagonal woven nylon twill texture
  for (let i = -150; i < 1536; i += 4) {
    c.beginPath();
    c.moveTo(i, 0);
    c.lineTo(i + 62, 136);
    c.strokeStyle = isAccent ? accentTwill : 'rgba(214, 219, 229, 0.17)';
    c.lineWidth = 1.7;
    c.stroke();
  }
  for (let y = 0; y < 136; y += 3) {
    c.fillStyle = y % 2 === 0 ? 'rgba(0,0,0,0.13)' : 'rgba(255,255,255,0.09)';
    c.fillRect(0, y, 1536, 1.5);
  }

  // Soft cylindrical ribbon edge highlight & depth sheen
  const sheen = c.createLinearGradient(0, 0, 0, 136);
  const stops: Array<[number, string]> = [
    [0, 'rgba(11,18,25,0.5)'],
    [0.043, 'rgba(255,255,255,0.19)'],
    [0.093, 'rgba(20,24,30,0.2)'],
    [0.2, 'rgba(255,255,255,0.03)'],
    [0.75, 'rgba(0,0,0,0.01)'],
    [0.89, 'rgba(28,30,33,0.23)'],
    [0.93, 'rgba(255,255,255,0.22)'],
    [1, 'rgba(22,25,29,0.67)'],
  ];
  for (const [v, col] of stops) sheen.addColorStop(v, col);
  c.fillStyle = sheen;
  c.fillRect(0, 0, 1536, 136);

  // Stitched dashed edge threads
  c.setLineDash([9, 5]);
  for (const y of [8, 128]) {
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(1536, y);
    c.lineWidth = 2;
    c.strokeStyle = isAccent ? accentStitch : 'rgba(213, 213, 216, 0.4)';
    c.stroke();
  }
  return image;
}

function smoothCordPath(cord: Array<{ x: number; y: number }>) {
  let pts = cord;
  for (let k = 0; k < 3; k++) {
    const last = pts;
    pts = last.map((p, i) =>
      i && i + 1 < last.length
        ? {
            x: p.x * 0.5 + (last[i - 1].x + last[i + 1].x) * 0.25,
            y: p.y * 0.5 + (last[i - 1].y + last[i + 1].y) * 0.25,
          }
        : p
    );
  }
  const list: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[Math.max(0, i - 1)];
    const b = pts[i];
    const c = pts[i + 1];
    const d = pts[Math.min(i + 2, pts.length - 1)];
    for (let j = 0; j < 5; j++) {
      const t = j / 5;
      const blend = (k: 'x' | 'y') =>
        b[k] +
        0.5 *
          t *
          (c[k] -
            a[k] +
            t *
              (2 * a[k] -
                5 * b[k] +
                4 * c[k] -
                d[k] +
                t * (3 * (b[k] - c[k]) + d[k] - a[k])));
      list.push({ x: blend('x'), y: blend('y') });
    }
  }
  list.push(pts[pts.length - 1]);
  return list;
}

function drawWovenStrip(
  c: CanvasRenderingContext2D,
  texture: HTMLCanvasElement,
  list: Array<{ x: number; y: number }>,
  size: number,
  dir: number,
  offset: number,
  isDarkTheme: boolean
) {
  const points = smoothCordPath(list);
  const width = 0.087 * size;
  c.lineJoin = 'round';
  c.lineCap = 'butt';
  c.lineWidth = width * 0.869;
  c.strokeStyle = dir === 1 ? '#1d1f22' : isDarkTheme ? '#d16500' : '#96bd22';
  c.beginPath();
  for (const p of points) c.lineTo(p.x * size, p.y * size);
  c.stroke();

  const offsets: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < points.length; i++) {
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(points.length - 1, i + 1)];
    const nx = prev.y - next.y;
    const ny = next.x - prev.x;
    const r =
      (width * 0.5 * (1 - 0.088 * Math.sin((i * 5) / (points.length - 1) + dir))) /
      (Math.hypot(nx, ny) || 1e-7);
    offsets.push({ x: nx * r, y: ny * r });
  }

  let cursor = offset;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const t = i / (points.length - 1);
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = Math.hypot(dx, dy) * size;
    if (length < 0.05) continue;

    c.save();
    c.translate(a.x * size, a.y * size);
    c.rotate(Math.atan2(dy, dx));
    const gauge = width * (1 - 0.088 * Math.sin(t * 5 + dir));
    const skew = (r: { x: number; y: number }) => Math.abs(((r.x * dx + r.y * dy) * size) / length);
    const pad = Math.max(skew(offsets[i]), skew(offsets[i + 1]));
    const span = (texture.height * length) / width;
    const u = ((cursor % texture.width) + texture.width) % texture.width;
    const sample = Math.min(span, texture.width - u);
    const over = 0.73 + Math.min(gauge * 0.52, pad);
    c.drawImage(
      texture,
      u,
      0,
      sample,
      texture.height,
      -over,
      -gauge / 2,
      (length * sample) / span + over * 2,
      gauge
    );
    if (sample < span) {
      c.drawImage(
        texture,
        0,
        0,
        span - sample,
        texture.height,
        (length * sample) / span - over,
        -gauge / 2,
        length * (1 - sample / span) + over * 2,
        gauge
      );
    }
    const shade = 0.048 + 0.22 * (0.5 + 0.5 * Math.sin(9 * t + Math.atan2(dy, dx) * 2 + dir)) ** 3;
    c.fillStyle = `rgba(10,13,20,${shade.toFixed(3)})`;
    c.fillRect(0, -gauge * 0.5, length, gauge);
    c.restore();
    cursor += span;
  }
}

/**
 * Interactive YHMX-physics hanging Rhine Lab Operator ID Badge:
 * - Authentic YHMX 9-link Verlet suspension + woven canvas dual lanyard straps (Rhine Lime/Black & Orange/Black)
 * - Exact YHMX brushed-metal `pass-clip.svg` lanyard clasp
 * - Enlarged front operator avatar + full RhineLab infinity logo holographic seal
 * - Continuously animated RhinE 2.4.4 2D Möbius pulse logo centered on the dark back face
 */
export function RhineOperatorIdBadge({
  username = 'OPERATOR',
  userId = 1,
  isAdmin = false,
  avatarAssetId,
  className,
}: RhineOperatorIdBadgeProps) {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const carrierRef = useRef<HTMLDivElement | null>(null);
  const sleeveRef = useRef<HTMLDivElement | null>(null);
  const frontFaceRef = useRef<HTMLDivElement | null>(null);
  const backFaceRef = useRef<HTMLDivElement | null>(null);
  const trolleyRef = useRef<HTMLDivElement | null>(null);

  const [flipped, setFlipped] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [avatarFailed, setAvatarFailed] = useState(false);

  const displayName = (username || 'OPERATOR').trim() || 'OPERATOR';
  const avatarSrc = avatarAssetId && !avatarFailed ? `/api/assets/${avatarAssetId}` : '';
  const serialCode = `RL-${String(userId ?? 1).padStart(2, '0')}`;

  const rigRef = useRef<RhineSuspension | null>(null);
  if (rigRef.current == null) {
    rigRef.current = new RhineSuspension();
  }
  const leanRef = useRef(new RhineSpring(0, 3.42, 0.69, 0.002));
  const pitchRef = useRef(new RhineSpring(0, 3.31, 0.75, 0.002));
  const flipRef = useRef(new RhineSpring(0, 2.28, 0.615, 0.001));

  const fabricsRef = useRef<{ darkTheme: boolean; back: HTMLCanvasElement; front: HTMLCanvasElement } | null>(null);
  const layoutRef = useRef({ ox: 0, oy: STRAP_DROP + BADGE_H / 2, ratio: 1, w: 0, h: STRAP_DROP + BADGE_H + 36 });
  const dragPointRef = useRef<{ pointerId: number; startX: number; startY: number; moved: boolean } | null>(null);
  const blockNextClickRef = useRef(false);

  const barcodeBars = useMemo(() => {
    const seed = `${displayName}:${userId ?? 1}`;
    const bars: Array<{ x: number; w: number }> = [];
    let x = 2;
    for (let i = 0; i < 24; i++) {
      const code = seed.charCodeAt(i % seed.length) + i * 17;
      const w = code % 3 === 0 ? 3 : code % 2 === 0 ? 2 : 1;
      if (x + w > 88) break;
      bars.push({ x, w });
      x += w + (code % 2 === 0 ? 2 : 1.5);
    }
    return bars;
  }, [displayName, userId]);

  const paint = useCallback(() => {
    const rig = rigRef.current;
    if (!rig) return;
    const { ox, oy, ratio } = layoutRef.current;
    const b = rig.body;
    const tx = b.x * BADGE_H;
    const ty = b.y * BADGE_H;
    const angle = b.angle;
    const lean = leanRef.current.value;
    const pitch = pitchRef.current.value;
    const flip = flipRef.current.value;

    // Anchor trolley & badge strictly to the stationary RIGHT edge of the settings pane so
    // collapsing/expanding the left Control Terminal sidebar causes ZERO horizontal pull or jitter!
    if (trolleyRef.current) {
      const trolleyShiftPx = rig.rail.value * BADGE_H;
      trolleyRef.current.style.transform = `translate3d(${trolleyShiftPx.toFixed(2)}px, 0, 0)`;
    }

    if (carrierRef.current) {
      carrierRef.current.style.transform = `translate3d(${tx.toFixed(2)}px, ${(STRAP_DROP + ty).toFixed(2)}px, 0) rotate(${angle.toFixed(4)}rad)`;
    }

    if (sleeveRef.current || frontFaceRef.current || backFaceRef.current) {
      let rotY = flip * 180 + lean * 9.5;
      // Avoid exact ±90° singular projection plane in Chromium GPU compositor
      const mod180 = ((rotY % 180) + 180) % 180;
      if (Math.abs(mod180 - 90) < 0.65) {
        rotY += mod180 >= 90 ? 0.65 : -0.65;
      }
      const rotX = -pitch * 7;
      const gloss = 51 + 38 * lean + angle * 47 + 31 * Math.sin(flip * Math.PI);
      const glint = gloss * 4.4;
      const light = 0.22 + 0.56 * Math.abs(Math.sin((rotY * Math.PI) / 180));
      const cosY = Math.cos((rotY * Math.PI) / 180);
      const showFront = cosY >= 0;

      if (sleeveRef.current) {
        sleeveRef.current.style.setProperty('--rhine-shine', `${gloss.toFixed(1)}%`);
        sleeveRef.current.style.setProperty('--rhine-glint', `${glint.toFixed(1)}deg`);
        sleeveRef.current.style.setProperty('--rhine-light', light.toFixed(3));
      }
      // Apply perspective directly per-face WITHOUT `transform-style: preserve-3d`
      // so Blink never allocates a 3D sorting render-pass over the scrolling settings surface (eliminates 1-frame white flash).
      if (frontFaceRef.current) {
        frontFaceRef.current.style.transform = `perspective(660px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg)`;
        frontFaceRef.current.style.visibility = showFront ? 'visible' : 'hidden';
      }
      if (backFaceRef.current) {
        backFaceRef.current.style.transform = `perspective(660px) rotateX(${rotX.toFixed(2)}deg) rotateY(${(rotY + 180).toFixed(2)}deg)`;
        backFaceRef.current.style.visibility = showFront ? 'hidden' : 'visible';
      }
    }

    // Render woven canvas lanyard ribbons via YHMX `weave.js` algorithm
    const canvas = canvasRef.current;
    if (canvas) {
      const ctx = canvas.getContext('2d');
      if (ctx) {
        const isDark = document.documentElement.classList.contains('dark');
        if (!fabricsRef.current || fabricsRef.current.darkTheme !== isDark) {
          fabricsRef.current = {
            darkTheme: isDark,
            back: buildFabricTexture(false, isDark),
            front: buildFabricTexture(true, isDark),
          };
        }
        const pin = rig.pin();
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        ctx.setTransform(ratio, 0, 0, ratio, ox * ratio, oy * ratio);
        // Back obsidian woven strap first, then Rhine accent front woven strap
        drawWovenStrip(ctx, fabricsRef.current.back, [...rig.cords[1], pin], BADGE_H, 1, 721, isDark);
        drawWovenStrip(ctx, fabricsRef.current.front, [...rig.cords[0], pin], BADGE_H, -1, 648, isDark);
      }
    }
  }, []);

  const runnerRef = useRef<ReturnType<typeof createSpringRunner> | null>(null);

  const wake = useCallback(() => {
    const rig = rigRef.current;
    if (!rig) return;
    if (prefersReducedMotion()) {
      leanRef.current.snap(0);
      pitchRef.current.snap(0);
      flipRef.current.snap();
      rig.reset(rig.top, rig.minX, rig.maxX, true);
      paint();
      return;
    }
    runnerRef.current?.();
  }, [paint]);

  const syncLayout = useCallback(
    (preserveDock = true) => {
      const stage = stageRef.current;
      const canvas = canvasRef.current;
      const rig = rigRef.current;
      if (!stage || !rig) return;
      const w = stage.clientWidth;
      const h = STRAP_DROP + BADGE_H + 36;
      if (w < 40) return;

      const ox = Math.max(BADGE_W / 2 + 16, w - BADGE_W / 2 - 18);
      const oy = STRAP_DROP + BADGE_H / 2;
      const dprCap = Number(document.documentElement.dataset.rhineDprCap || '2') || 2;
      const ratio = Math.min(dprCap, window.devicePixelRatio || 1);
      layoutRef.current = { ox, oy, ratio, w, h };

      if (canvas) {
        const nextPxW = Math.max(1, Math.round(w * ratio));
        const nextPxH = Math.max(1, Math.round(h * ratio));
        if (canvas.width !== nextPxW || canvas.height !== nextPxH) {
          canvas.width = nextPxW;
          canvas.height = nextPxH;
        }
        canvas.style.width = `${w}px`;
        canvas.style.height = `${h}px`;
      }

      const minAnchor = BADGE_W / 2 + 14;
      const maxAnchor = Math.max(minAnchor, w - BADGE_W / 2 - 14);
      const minX = (minAnchor - ox) / BADGE_H;
      const maxX = (maxAnchor - ox) / BADGE_H;
      const topRatio = oy / BADGE_H;
      if (preserveDock) {
        // Keep rigid body & cords completely continuous on resize (never snap/reset!)
        rig.minX = minX;
        rig.maxX = maxX;
        rig.dockX = clampValue(rig.dockX, minX, maxX);
        rig.rail.target = clampValue(rig.rail.target, minX, maxX);
      } else {
        rig.reset(topRatio, minX, maxX, false);
      }
      paint();
    },
    [paint]
  );

  useEffect(() => {
    runnerRef.current = createSpringRunner((dt) => {
      const rig = rigRef.current;
      const stage = stageRef.current;
      if (!rig || !stage || stage.offsetParent === null) return false;
      const ln = leanRef.current;
      const pt = pitchRef.current;
      const fl = flipRef.current;

      ln.step(dt);
      pt.step(dt);
      fl.step(dt);
      for (let s = dt; s > 0 && rig.awake; s -= 0.06) {
        rig.step(Math.min(0.06, s));
      }

      paint();
      return rig.awake || ln.moving || pt.moving || fl.moving;
    });

    syncLayout(false);

    if (!prefersReducedMotion()) {
      rigRef.current?.bounce(0.95);
      wake();
    }

    const onResize = () => syncLayout(true);
    window.addEventListener('resize', onResize);

    // Observe the stage element directly so collapsing/expanding the left Control Terminal sidebar
    // immediately recalculates canvas pixel width & anchor without horizontally stretching the strap!
    let stageResizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined' && stageRef.current) {
      let lastObservedWidth = Math.round(stageRef.current.clientWidth);
      stageResizeObserver = new ResizeObserver((entries) => {
        const entry = entries[0];
        if (!entry) return;
        const nextW = Math.round(entry.contentRect.width);
        if (nextW >= 40 && Math.abs(nextW - lastObservedWidth) >= 1) {
          lastObservedWidth = nextW;
          syncLayout(true);
        }
      });
      stageResizeObserver.observe(stageRef.current);
    }

    // Re-weave lanyard color instantly when Light (Lime/Black) <-> Dark (Orange/Black) toggles
    const themeObserver = new MutationObserver(() => {
      fabricsRef.current = null;
      paint();
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });

    return () => {
      window.removeEventListener('resize', onResize);
      stageResizeObserver?.disconnect();
      themeObserver.disconnect();
      runnerRef.current?.stop();
    };
  }, [paint, syncLayout, wake]);

  const handleToggleFlip = useCallback(() => {
    setFlipped((prev) => {
      const next = !prev;
      flipRef.current.target = next ? 1 : 0;
      if (!prefersReducedMotion()) {
        rigRef.current?.bounce(next ? 0.52 : -0.46);
      }
      playRhineSfx('toggle', { volume: 0.45 });
      wake();
      return next;
    });
  }, [wake]);

  const toRigCoords = (clientX: number, clientY: number) => {
    const stage = stageRef.current;
    if (!stage) return { x: 0, y: 0 };
    const rect = stage.getBoundingClientRect();
    const { ox, oy } = layoutRef.current;
    return {
      x: (clientX - rect.left - ox) / BADGE_H,
      y: (clientY - rect.top - oy) / BADGE_H,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0 || !e.isPrimary) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    blockNextClickRef.current = false;
    dragPointRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      moved: false,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = dragPointRef.current;
    if (!pt) {
      if (e.pointerType === 'touch' || prefersReducedMotion()) return;
      const rect = e.currentTarget.getBoundingClientRect();
      const nx = clampValue(((e.clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2, -1, 1);
      const ny = clampValue(((e.clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2, -1, 1);
      leanRef.current.target = nx;
      pitchRef.current.target = ny;
      wake();
      return;
    }

    if (pt.pointerId !== e.pointerId) return;
    if (!pt.moved && Math.hypot(e.clientX - pt.startX, e.clientY - pt.startY) < 6) return;

    const rig = rigRef.current;
    if (!rig) return;

    if (!pt.moved) {
      pt.moved = true;
      blockNextClickRef.current = true;
      setDragging(true);
      if (!prefersReducedMotion()) {
        const startRig = toRigCoords(pt.startX, pt.startY);
        rig.grab(startRig.x, startRig.y);
      }
      playRhineSfx('click', { volume: 0.35 });
    }

    if (prefersReducedMotion()) return;
    const cur = toRigCoords(e.clientX, e.clientY);
    rig.follow(cur.x, cur.y);
    leanRef.current.target = clampValue(((e.clientX - pt.startX) * 1.8) / BADGE_H, -1.45, 1.45);
    pitchRef.current.target = clampValue(((e.clientY - pt.startY) * 2.4) / BADGE_H, -1.35, 1.35);
    wake();
  };

  const finishDrag = (e: React.PointerEvent<HTMLDivElement>) => {
    const pt = dragPointRef.current;
    if (!pt || pt.pointerId !== e.pointerId) return;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (e.type !== 'pointerup' || pt.moved) {
      blockNextClickRef.current = true;
    }
    dragPointRef.current = null;
    setDragging(false);
    rigRef.current?.release();
    leanRef.current.target = 0;
    pitchRef.current.target = 0;
    wake();
  };

  const handleResetRail = () => {
    rigRef.current?.dockTo(0);
    rigRef.current?.bounce(1.1);
    playRhineSfx('click', { volume: 0.35 });
    wake();
  };

  return (
    <div
      ref={stageRef}
      className={cn(
        'pointer-events-none relative w-full overflow-visible select-none',
        className
      )}
      style={{ height: `${STRAP_DROP + BADGE_H + 36}px`, isolation: 'isolate' }}
    >
      {/* Top machined horizontal slide rail */}
      <div
        aria-hidden="true"
        className="absolute inset-x-0 top-0 h-[2px] bg-border/90"
      >
        <div
          className="h-full w-full opacity-50"
          style={{
            backgroundImage:
              'repeating-linear-gradient(90deg, hsl(var(--foreground) / 0.55) 0 1px, transparent 1px 16px)',
          }}
        />
        <span className="absolute -top-[3px] left-0 h-2 w-2 rotate-45 border border-foreground/60 bg-background" />
        <span className="absolute -top-[3px] right-0 h-2 w-2 rotate-45 border border-foreground/60 bg-background" />
      </div>

      {/* Sliding rail anchor mount pinned to right edge so left sidebar collapse never shifts/jitters badge */}
      <div
        ref={trolleyRef}
        aria-hidden="true"
        className="absolute top-[-5px] z-[12] flex h-[10px] w-[92px] items-center justify-between border border-foreground/80 bg-foreground px-1.5 shadow-sm"
        style={{ right: `${BADGE_W / 2 + 18 - 46}px` }}
      >
        <span className="h-1.5 w-1.5 bg-rhine-accent" />
        <span className="h-[1px] flex-1 mx-2 bg-background/40" />
        <span className="h-1.5 w-1.5 bg-rhine-accent" />
      </div>

      {/* Authentic YHMX woven nylon dual lanyard canvas (right-anchored, explicit pixel size, ZERO CSS stretching!) */}
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="pointer-events-none absolute right-0 top-0 z-[11] drop-shadow-[4px_6px_5px_rgba(18,23,30,0.28)]"
      />

      {/* Suspended rigid ID badge carrier pinned to right edge */}
      <div
        ref={carrierRef}
        className="absolute top-0 z-[14] will-change-transform"
        style={{
          right: '18px',
          width: `${BADGE_W}px`,
          height: `${BADGE_H}px`,
          transformOrigin: '50% 50%',
        }}
      >
        {/* Exact YHMX `pass-clip.svg` brushed-metal clasp gripping the badge slot */}
        <svg
          aria-hidden="true"
          viewBox="0 0 190 200"
          className="pointer-events-none absolute left-1/2 top-[-11.2%] z-[16] h-[19.3%] -translate-x-1/2 drop-shadow-[1px_2.7px_1.5px_rgba(0,0,0,0.45)]"
          style={{ aspectRatio: '19 / 20' }}
        >
          <defs>
            <linearGradient id="rhine-clasp-silver" x2="1" y2="0.2">
              <stop stopColor="#585f67" />
              <stop offset="0.08" stopColor="#c3c8c9" />
              <stop offset="0.14" stopColor="#fff" />
              <stop offset="0.29" stopColor="#6f7781" />
              <stop offset="0.35" stopColor="#fafbf9" />
              <stop offset="0.42" stopColor="#a9b0b5" />
              <stop offset="0.64" stopColor="#eef0ed" />
              <stop offset="0.73" stopColor="#6a737b" />
              <stop offset="0.84" stopColor="#d6d8d9" />
              <stop offset="0.9" stopColor="#fafaf7" />
              <stop offset="1" stopColor="#6c717b" />
            </linearGradient>
            <linearGradient id="rhine-clasp-dark" x1="0" y1="0" x2="0.22" y2="1">
              <stop stopColor="#858e92" />
              <stop offset="0.05" stopColor="#484d53" />
              <stop offset="0.34" stopColor="#24292f" />
              <stop offset="0.75" stopColor="#14161a" />
              <stop offset="1" stopColor="#30343a" />
            </linearGradient>
            <linearGradient id="rhine-clasp-round" x2="0" y2="1">
              <stop stopColor="#15191e" />
              <stop offset="0.2" stopColor="#fafcfb" />
              <stop offset="0.41" stopColor="#b0b4ba" />
              <stop offset="0.6" stopColor="#6c747e" />
              <stop offset="0.75" stopColor="#e6e9e9" />
              <stop offset="1" stopColor="#3a4149" />
            </linearGradient>
            <pattern id="rhine-clasp-rib" width="5" height="2" patternUnits="userSpaceOnUse">
              <path d="M1 0v2" stroke="#080b0f" strokeWidth="3" />
            </pattern>
          </defs>
          <g strokeWidth="2.4" stroke="#1b1e22">
            <path
              d="M52 13H138Q155 13 155 32V65Q155 92 120 98H70Q35 92 35 65V32Q35 13 52 13ZM55 24Q46 24 46 33V64Q46 81 73 87H117Q144 81 144 64V33Q144 24 135 24Z"
              fillRule="evenodd"
              fill="url(#rhine-clasp-silver)"
            />
            <rect x="42" y="12" width="106" height="61" rx="8" fill="url(#rhine-clasp-dark)" />
            <rect x="49" y="17" width="92" height="32" rx="2" strokeWidth="1.5" fill="url(#rhine-clasp-rib)" />
            <path d="M52 57H138" stroke="#777c83" strokeWidth="2" />
            <rect x="69" y="72" width="52" height="33" rx="10" fill="url(#rhine-clasp-silver)" />
            <rect x="82" y="91" width="26" height="54" rx="5" fill="url(#rhine-clasp-silver)" />
            <rect x="71" y="95" width="48" height="17" rx="4" fill="url(#rhine-clasp-round)" />
            <path
              d="M67 116Q62 116 62 124L68 172Q70 184 83 184H107Q120 184 122 172L128 124Q128 116 123 116Z"
              fill="url(#rhine-clasp-dark)"
            />
            <path
              d="M71 163V128H119V163Q118 178 106 178H84Q72 178 71 163Z"
              fill="url(#rhine-clasp-silver)"
            />
            <circle cx="95" cy="151" r="13" fill="url(#rhine-clasp-round)" />
            <circle cx="95" cy="151" r="6" fill="#434a53" />
            <path d="M88 158l14-14" stroke="#171c21" strokeWidth="3" />
            <path d="M67 125H123" stroke="#bfc4c7" />
          </g>
        </svg>

        {/* Interactive 3D badge surface */}
        <div
          role="button"
          tabIndex={0}
          aria-pressed={flipped}
          aria-label="莱茵生命干员工卡，左右拖动滑动摇摆，点击翻面，双击复位"
          title="左右拖动沿轨道滑动 · 点击翻面 · 双击归位"
          data-sfx="none"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={finishDrag}
          onPointerCancel={finishDrag}
          onLostPointerCapture={finishDrag}
          onPointerLeave={() => {
            if (!dragPointRef.current) {
              leanRef.current.target = 0;
              pitchRef.current.target = 0;
              wake();
            }
          }}
          onClick={(e) => {
            if (blockNextClickRef.current && e.detail !== 0) {
              blockNextClickRef.current = false;
              return;
            }
            handleToggleFlip();
          }}
          onDoubleClick={(e) => {
            e.stopPropagation();
            handleResetRail();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              handleToggleFlip();
            }
          }}
          className={cn(
            'pointer-events-auto relative h-full w-full touch-none outline-none focus-visible:ring-2 focus-visible:ring-rhine-accent',
            dragging ? 'cursor-grabbing' : 'cursor-grab'
          )}
        >
          <div
            ref={sleeveRef}
            className="relative h-full w-full"
          >
            {/* FRONT FACE — Paper Lab White × Rhine Lab Operator Card */}
            <div
              ref={frontFaceRef}
              className="absolute inset-0 overflow-hidden rounded-[9px] border border-[#596065]/65 bg-gradient-to-br from-[#fafaf8] via-[#e4e7e6] to-[#f4f5f2] text-[#14171a] shadow-[0_14px_26px_-8px_rgba(0,0,0,0.42),0_4px_8px_-2px_rgba(0,0,0,0.24),inset_0_0_0_1px_rgba(255,255,255,0.85)] will-change-transform"
              style={{
                transformOrigin: '50% 6%',
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
              }}
            >
              {/* Punch slot */}
              <span
                aria-hidden="true"
                className="absolute left-1/2 top-[7px] h-[5px] w-[36px] -translate-x-1/2 rounded-full bg-[#1a1e22] shadow-[0_1px_0_#fff,inset_0_2px_2px_#000]"
              />

              {/* Inner laminated paper sheet */}
              <div className="absolute inset-[19px_5px_5px_5px] flex flex-col overflow-hidden rounded-[5px] border border-[#1a1d21]/20 bg-[#f6f5f2]">
                {/* Top header */}
                <div className="flex h-[24px] items-center justify-between border-b border-[#14171a]/15 px-2">
                  <div className="flex items-center gap-1">
                    <span className="inline-block h-2 w-2 bg-rhine-accent" />
                    <span className="font-mono text-[8px] font-extrabold tracking-[0.12em] uppercase">
                      RHINE LAB
                    </span>
                  </div>
                  <span className="font-mono text-[8px] font-bold tracking-[0.06em] text-[#14171a]/75">
                    {serialCode}
                  </span>
                </div>

                {/* Enlarged portrait field */}
                <div className="relative flex flex-1 items-center justify-center overflow-hidden border-b border-[#14171a]/20 bg-gradient-to-br from-[#e7e8e5] via-[#f7f7f4] to-[#dfe2df]">
                  {/* Accent halo ring */}
                  <div
                    aria-hidden="true"
                    className="absolute left-1/2 top-1/2 h-[104px] w-[104px] -translate-x-1/2 -translate-y-1/2 rounded-full border border-[#14171a]/65 bg-rhine-accent/85 shadow-[0_0_0_3px_rgba(255,255,255,0.78)]"
                  />

                  {/* Enlarged Operator portrait */}
                  <div className="relative z-[2] h-[94px] w-[94px] overflow-hidden rounded-full border-2 border-[#14171a] bg-[#15171a] shadow-md">
                    {avatarSrc ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={avatarSrc}
                        alt={displayName}
                        draggable={false}
                        onError={() => setAvatarFailed(true)}
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <RhineDefaultAvatar label={displayName} className="h-full w-full" />
                    )}
                  </div>

                  {/* Vertical clearance ribbon */}
                  <span
                    aria-hidden="true"
                    className="absolute bottom-1.5 left-1 bg-white/90 px-1 py-0.5 font-mono text-[7px] font-bold tracking-[0.1em] text-[#14171a]"
                    style={{ writingMode: 'vertical-rl', transform: 'rotate(180deg)' }}
                  >
                    {isAdmin ? 'ADMIN' : 'STAFF'}
                  </span>

                  {/* Right hazard stripe */}
                  <span
                    aria-hidden="true"
                    className="absolute inset-y-0 right-0 w-[8px]"
                    style={{
                      background:
                        'repeating-linear-gradient(125deg, #15171a 0 3.5px, transparent 3.5px 6.5px), hsl(var(--rhine-accent))',
                    }}
                  />

                  {/* Enlarged holographic foil seal with FULL Rhine Lab infinity logo (+ / -) */}
                  <span
                    aria-hidden="true"
                    className="absolute bottom-1.5 right-3 z-[3] grid h-[26px] w-[38px] rotate-[6deg] place-items-center border border-[#14171a]/50 shadow-xs"
                    style={{
                      clipPath:
                        'polygon(10% 0, 90% 0, 100% 16%, 100% 84%, 90% 100%, 10% 100%, 0 84%, 0 16%)',
                      background:
                        'conic-gradient(from var(--rhine-glint, 20deg), #d5f8ce, #93ded4, #d3ebfd, #d9afea, #fff5b2, #bcf9d9, #cdf5be)',
                    }}
                  >
                    <RhineLogo width={28} color="#14171a" draw={1} animate={false} caption={false} />
                  </span>
                </div>

                {/* Operator name & spec line */}
                <div className="px-2.5 py-2">
                  <div className="truncate font-display text-[17px] font-black leading-none tracking-[-0.03em] text-[#14171a]">
                    {displayName}
                  </div>
                  <div className="mt-1 flex items-center justify-between font-mono text-[7px] font-semibold tracking-[0.08em] text-[#14171a]/70 uppercase">
                    <span>{isAdmin ? 'CLEARANCE LV.5' : 'CLEARANCE LV.2'}</span>
                    <span className="inline-block h-1 w-1 bg-[#14171a]" />
                    <span>ACTIVE</span>
                  </div>
                </div>

                {/* Barcode footer */}
                <div className="flex h-[24px] items-center justify-between bg-[#15171a] px-2 text-white">
                  <svg viewBox="0 0 90 14" className="h-[12px] w-[72px]" aria-hidden="true">
                    {barcodeBars.map((bar, idx) => (
                      <rect key={idx} x={bar.x} y={1} width={bar.w} height={12} fill="#f6f5f2" />
                    ))}
                  </svg>
                  <span className="font-mono text-[7.5px] tracking-[0.12em] text-white/85">
                    莱茵生命
                  </span>
                </div>
              </div>

              {/* Dynamic specular sheen overlay */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-[inherit]"
                style={{
                  opacity: 'var(--rhine-light, 0.24)',
                  background:
                    'linear-gradient(116deg, transparent calc(var(--rhine-shine, 50%) - 20%), rgba(255,255,255,0.45) calc(var(--rhine-shine, 50%) - 10%), transparent var(--rhine-shine, 50%), rgba(255,255,255,0.85) calc(var(--rhine-shine, 50%) + 4%), transparent calc(var(--rhine-shine, 50%) + 12%))',
                }}
              />
            </div>

            {/* BACK FACE — Night Obsidian Rhine Lab Tactical Credential with LIVE animated RhinE 2.4.4 2D Möbius logo */}
            <div
              ref={backFaceRef}
              className="absolute inset-0 overflow-hidden rounded-[9px] border border-white/20 bg-gradient-to-br from-[#23272d] via-[#13161a] to-[#1b1f25] text-[#f4f5f2] shadow-[0_14px_26px_-8px_rgba(0,0,0,0.48),0_4px_8px_-2px_rgba(0,0,0,0.28),inset_0_0_0_1px_rgba(255,255,255,0.12)] will-change-transform"
              style={{
                transformOrigin: '50% 6%',
                backfaceVisibility: 'hidden',
                WebkitBackfaceVisibility: 'hidden',
                transform: 'perspective(660px) rotateY(180deg)',
                visibility: 'hidden',
              }}
            >
              <span
                aria-hidden="true"
                className="absolute left-1/2 top-[7px] h-[5px] w-[36px] -translate-x-1/2 rounded-full bg-[#090b0d] shadow-[0_1px_0_rgba(255,255,255,0.25)]"
              />

              <div className="absolute inset-[19px_5px_5px_5px] flex flex-col justify-between overflow-hidden rounded-[5px] border border-white/15 bg-[#121519] p-2.5">
                <div className="flex items-center gap-1.5 font-mono text-[8px] font-bold tracking-[0.12em]">
                  <span className="text-rhine-accent">ANALYSIS OS</span>
                  <span className="h-[1px] flex-1 bg-white/30" />
                  <span>{serialCode}</span>
                </div>

                {/* Enlarged continuously animated RhinE 2.4.4 2D Möbius pulse logo */}
                <div className="relative mx-auto my-0.5 flex flex-1 w-full items-center justify-center">
                  {/* Subtle corner registration brackets */}
                  <span aria-hidden="true" className="pointer-events-none absolute left-0.5 top-1 h-2.5 w-2.5 border-l border-t border-white/25" />
                  <span aria-hidden="true" className="pointer-events-none absolute right-0.5 top-1 h-2.5 w-2.5 border-r border-t border-white/25" />
                  <span aria-hidden="true" className="pointer-events-none absolute bottom-1 left-0.5 h-2.5 w-2.5 border-b border-l border-white/25" />
                  <span aria-hidden="true" className="pointer-events-none absolute bottom-1 right-0.5 h-2.5 w-2.5 border-b border-r border-white/25" />
                  <RhineMobius2DLogo width={144} surface="obsidian" accent="orange" active />
                </div>

                <div className="space-y-1 border-t border-white/15 pt-1.5 font-mono text-[7.5px] leading-tight text-white/75">
                  <div className="flex justify-between">
                    <span>OPERATOR</span>
                    <span className="truncate max-w-[88px] text-white font-semibold">{displayName}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>AUTH NODE</span>
                    <span className="text-rhine-accent">VERIFIED</span>
                  </div>
                </div>

                <div className="-mx-2.5 -mb-2.5 mt-1.5 flex h-[22px] items-center gap-2 bg-rhine-accent px-2 text-[#111316]">
                  <span className="font-mono text-[9px] font-black tracking-wider">{serialCode}</span>
                  <span
                    className="h-[9px] flex-1"
                    style={{
                      background:
                        'repeating-linear-gradient(121deg, #111316 0 2.5px, transparent 2.5px 5px)',
                    }}
                  />
                  <RotateCw className="h-3 w-3" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { useEffect, useRef } from "react";
import { cn } from "@/lib/cn";

/**
 * The live-call orb: a translucent 3D plasma sphere painted on canvas.
 *
 * Depth comes from an actual rotating particle volume — ~500 points fill
 * the sphere (fibonacci shell + inner sparks), rotate around a tilted
 * axis and are perspective-projected, so nearer points are larger and
 * brighter and the far side ghosts through the glassy body. Lighting
 * follows a real model: offset radial falloff, a terminator shadow band,
 * fresnel rim light strongest toward the key light, a specular highlight,
 * subsurface bounce at the base and a soft floor shadow.
 *
 * Colours are derived from the active theme's --accent every frame with
 * a desaturated, cinematic ramp (highlight → core → deep shade), so the
 * orb matches any Proxima palette without going neon. `getLevel` supplies
 * live microphone energy while listening; the speaking pulse is
 * synthesized because TTS audio can't be routed through an analyser.
 */

export type VoiceOrbState = "idle" | "listening" | "thinking" | "speaking" | "muted";

type Rgb = { r: number; g: number; b: number };

/** Proxima's default violet, used only if the theme accent can't be parsed. */
const FALLBACK_ACCENT: Rgb = { r: 109, g: 40, b: 217 };
const WHITE: Rgb = { r: 255, g: 255, b: 255 };
const BLACK: Rgb = { r: 0, g: 0, b: 0 };
const INK: Rgb = { r: 7, g: 7, b: 18 };
const MUTED_GRAY: Rgb = { r: 122, g: 122, b: 130 };

/**
 * Parses the CSS colour spellings themes use: #rgb, #rrggbb,
 * rgb()/rgba() (comma or space syntax), hsl()/hsla().
 */
export function parseCssColor(value: string): Rgb | null {
  const v = value.trim().toLowerCase();
  const hex = v.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (hex) {
    let h = hex[1];
    if (h.length === 3) h = h.split("").map((c) => c + c).join("");
    return {
      r: parseInt(h.slice(0, 2), 16),
      g: parseInt(h.slice(2, 4), 16),
      b: parseInt(h.slice(4, 6), 16),
    };
  }
  const fn = v.match(/^(rgba?|hsla?)\(([^)]+)\)$/);
  if (!fn) return null;
  const parts = fn[2]
    .replace("/", " ")
    .split(/[\s,]+/)
    .filter(Boolean)
    .map((token) => parseFloat(token));
  if (parts.length < 3 || parts.some((n) => Number.isNaN(n))) return null;
  if (fn[1].startsWith("rgb")) {
    return { r: clamp255(parts[0]), g: clamp255(parts[1]), b: clamp255(parts[2]) };
  }
  const h = (((parts[0] % 360) + 360) % 360) / 360;
  const s = clamp01(parts[1] / 100);
  const l = clamp01(parts[2] / 100);
  if (s === 0) {
    const gray = Math.round(l * 255);
    return { r: gray, g: gray, b: gray };
  }
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
  const p = 2 * l - q;
  const channel = (t: number) => {
    let x = t;
    if (x < 0) x += 1;
    if (x > 1) x -= 1;
    if (x < 1 / 6) return p + (q - p) * 6 * x;
    if (x < 1 / 2) return q;
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6;
    return p;
  };
  return {
    r: Math.round(channel(h + 1 / 3) * 255),
    g: Math.round(channel(h) * 255),
    b: Math.round(channel(h - 1 / 3) * 255),
  };
}

function clamp01(n: number): number {
  return Math.min(1, Math.max(0, n));
}

function clamp255(n: number): number {
  return Math.min(255, Math.max(0, Math.round(n)));
}

function mix(a: Rgb, b: Rgb, t: number): Rgb {
  return {
    r: Math.round(a.r + (b.r - a.r) * t),
    g: Math.round(a.g + (b.g - a.g) * t),
    b: Math.round(a.b + (b.b - a.b) * t),
  };
}

/** t > 0 lightens toward white, t < 0 darkens toward black. */
function shade(c: Rgb, t: number): Rgb {
  return t >= 0 ? mix(c, WHITE, t) : mix(c, BLACK, -t);
}

function luminance(c: Rgb): Rgb {
  const g = Math.round(0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b);
  return { r: g, g, b: g };
}

function rgba(c: Rgb, alpha: number): string {
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${clamp01(alpha).toFixed(3)})`;
}

/* ── Particle volume ──────────────────────────────────────────────────── */

type Particle = {
  /** unit direction */
  x: number;
  y: number;
  z: number;
  /** radial distance factor from the centre, 0..1 */
  rf: number;
  /** base size in css px at radius 1 */
  size: number;
  phase: number;
  /** 0..1 colour pick between highlight and core */
  mixT: number;
};

function mulberry32(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildParticles(): Particle[] {
  const rand = mulberry32(20261227);
  const particles: Particle[] = [];
  const golden = Math.PI * (1 + Math.sqrt(5));
  const shellCount = 340;
  for (let i = 0; i < shellCount; i++) {
    const y = 1 - (i / (shellCount - 1)) * 2;
    const ring = Math.sqrt(Math.max(0, 1 - y * y));
    const theta = golden * i;
    particles.push({
      x: Math.cos(theta) * ring,
      y,
      z: Math.sin(theta) * ring,
      rf: 0.8 + rand() * 0.2,
      size: 0.65 + rand() * 1.05,
      phase: rand() * Math.PI * 2,
      mixT: rand(),
    });
  }
  // Inner sparks give the core its plasma depth.
  for (let i = 0; i < 160; i++) {
    const u = rand() * 2 - 1;
    const theta = rand() * Math.PI * 2;
    const ring = Math.sqrt(Math.max(0, 1 - u * u));
    particles.push({
      x: Math.cos(theta) * ring,
      y: u,
      z: Math.sin(theta) * ring,
      rf: 0.25 + rand() * 0.5,
      size: 0.55 + rand() * 1.15,
      phase: rand() * Math.PI * 2,
      mixT: rand(),
    });
  }
  return particles;
}

const PARTICLES = buildParticles();

/* ── Drawing ──────────────────────────────────────────────────────────── */

function wobbleAt(a: number, t: number, speed: number, level: number): number {
  return (
    Math.sin(a * 3 + t * 1.25 * speed) * 0.55 +
    Math.sin(a * 5 - t * 1.7 * speed) * 0.35 +
    Math.sin(a * 2 + t * 2.4 * speed) * level * 0.65
  );
}

function drawOrb(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  state: VoiceOrbState,
  level: number,
  reduced: boolean,
  rotY: number,
  rotX: number,
) {
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2;
  const cy = h / 2 - h * 0.02;
  const R = Math.min(w, h) * 0.34 * (1 + level * 0.04);

  // Cinematic palette derived from the theme accent, re-read every frame.
  const styles = getComputedStyle(document.documentElement);
  const accent = parseCssColor(styles.getPropertyValue("--accent")) ?? FALLBACK_ACCENT;
  const soft = parseCssColor(styles.getPropertyValue("--accent-soft")) ?? mix(accent, WHITE, 0.8);
  const grayAmt = state === "muted" ? 0.78 : 0;
  // Tame the raw accent first (desaturate a touch), then ramp it.
  const base = mix(mix(accent, luminance(accent), 0.14), MUTED_GRAY, grayAmt);
  const hi = mix(shade(base, 0.52), MUTED_GRAY, grayAmt * 0.5);
  const core = mix(shade(base, 0.06), MUTED_GRAY, grayAmt * 0.5);
  const deep = mix(mix(base, INK, 0.58), MUTED_GRAY, grayAmt * 0.55);
  const rim = mix(shade(base, 0.34), MUTED_GRAY, grayAmt * 0.5);
  const softC = mix(soft, MUTED_GRAY, grayAmt * 0.6);

  const speed = state === "thinking" ? 1.6 : state === "speaking" ? 2 : 1;
  const motion = reduced ? 0.2 : 1;
  const amp =
    ((state === "speaking" ? 0.05 : state === "thinking" ? 0.032 : 0.01) + level * 0.05) * motion;
  const energy = state === "muted" ? 0.1 : 0.25 + level * 0.75;

  // Ambient halo.
  const haloR = R * 1.85;
  const halo = ctx.createRadialGradient(cx, cy, R * 0.4, cx, cy, haloR);
  halo.addColorStop(0, rgba(core, (0.09 + level * 0.14) * (state === "muted" ? 0.35 : 1)));
  halo.addColorStop(0.55, rgba(core, 0.045 + level * 0.05));
  halo.addColorStop(1, rgba(core, 0));
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(cx, cy, haloR, 0, Math.PI * 2);
  ctx.fill();

  // Floor shadow — shrinks and lifts as the orb swells with energy.
  const lift = level * 0.35;
  const shadowY = cy + R * (1.14 + lift * 0.25);
  const shadowRX = R * (1.02 - lift * 0.28);
  const shadow = ctx.createRadialGradient(cx, shadowY, 0, cx, shadowY, shadowRX);
  shadow.addColorStop(0, `rgba(0, 0, 0, ${0.2 - lift * 0.06})`);
  shadow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.ellipse(cx, shadowY, shadowRX, R * 0.24, 0, 0, Math.PI * 2);
  ctx.fill();

  // Project the particle volume. Points are bucketed front/back so the
  // far side can ghost through the translucent body.
  const cosY = Math.cos(rotY);
  const sinY = Math.sin(rotY);
  const cosX = Math.cos(rotX);
  const sinX = Math.sin(rotX);
  type Dot = { sx: number; sy: number; pr: number; z: number; p: Particle };
  const dots: Dot[] = [];
  for (const p of PARTICLES) {
    const churn =
      state === "speaking" ? 1 + level * 0.07 * Math.sin(t * 6 + p.phase * 3) : 1;
    const r = p.rf * churn;
    const x1 = p.x * cosY + p.z * sinY;
    const z1 = -p.x * sinY + p.z * cosY;
    const y2 = p.y * cosX - z1 * sinX;
    const z2 = p.y * sinX + z1 * cosX;
    const persp = 1 / (1 - z2 * 0.3);
    let sx = cx + x1 * r * R * persp;
    let sy = cy + y2 * r * R * persp;
    if (amp > 0.001) {
      const dx = sx - cx;
      const dy = sy - cy;
      const d = Math.hypot(dx, dy) || 1;
      const m = 1 + amp * wobbleAt(Math.atan2(dy, dx), t, speed, level) * (d / R) * 0.5;
      sx = cx + dx * m;
      sy = cy + dy * m;
    }
    dots.push({ sx, sy, pr: persp, z: z2 * r, p });
  }

  const paintDot = (d: Dot, front: boolean) => {
    const frontness = clamp01((d.z + 1) / 2);
    const twinkle = reduced ? 1 : 0.78 + 0.22 * Math.sin(t * 2.1 + d.p.phase);
    const a = front
      ? (0.07 + 0.44 * frontness * frontness) * energy * twinkle
      : 0.1 * energy * twinkle;
    const col = mix(hi, core, d.p.mixT);
    const bright = front ? mix(col, WHITE, frontness * 0.3) : col;
    ctx.fillStyle = rgba(bright, a);
    const rr = d.p.size * d.pr * (0.55 + level * 0.35);
    ctx.beginPath();
    ctx.arc(d.sx, d.sy, rr, 0, Math.PI * 2);
    ctx.fill();
  };

  // Far side first — mostly hidden by the body, faintly visible through it.
  for (const d of dots) if (d.z < 0.02) paintDot(d, false);

  // Wobbling sphere outline, smoothed through segment midpoints.
  const steps = 72;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const r = R * (1 + amp * wobbleAt(a, t, speed, level));
    pts.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  const path = new Path2D();
  const mid = (p: [number, number], q: [number, number]): [number, number] => [
    (p[0] + q[0]) / 2,
    (p[1] + q[1]) / 2,
  ];
  const start = mid(pts[steps - 1], pts[0]);
  path.moveTo(start[0], start[1]);
  for (let i = 0; i < steps; i++) {
    const p = pts[i];
    const m = mid(p, pts[(i + 1) % steps]);
    path.quadraticCurveTo(p[0], p[1], m[0], m[1]);
  }
  path.closePath();

  // Glassy body: light falls from the upper left toward a deep terminator.
  const body = ctx.createRadialGradient(cx - R * 0.34, cy - R * 0.42, R * 0.06, cx, cy, R * 1.22);
  body.addColorStop(0, rgba(hi, 0.88));
  body.addColorStop(0.42, rgba(core, 0.84));
  body.addColorStop(0.82, rgba(deep, 0.94));
  body.addColorStop(1, rgba(deep, 0.97));
  ctx.fillStyle = body;
  ctx.fill(path);

  ctx.save();
  ctx.clip(path);

  // Terminator: the unlit hemisphere falls off toward the deep ink colour.
  const term = ctx.createLinearGradient(cx + R * 0.72, cy + R * 0.78, cx - R * 0.62, cy - R * 0.58);
  term.addColorStop(0, "rgba(5, 5, 14, 0.55)");
  term.addColorStop(0.52, "rgba(5, 5, 14, 0.18)");
  term.addColorStop(1, "rgba(5, 5, 14, 0)");
  ctx.fillStyle = term;
  ctx.fill(path);

  // Two slow internal currents keep the volume feeling alive.
  for (let j = 0; j < 2; j++) {
    const a = t * (0.32 + j * 0.19) * speed * motion + j * 2.4;
    const bx = cx + Math.cos(a) * R * 0.4;
    const by = cy + Math.sin(a * 1.25 + j * 1.7) * R * 0.28;
    const br = R * (0.62 - j * 0.18);
    const blob = ctx.createRadialGradient(bx, by, 0, bx, by, br);
    blob.addColorStop(0, rgba(mix(hi, softC, 0.4), 0.1 + level * 0.09));
    blob.addColorStop(1, rgba(mix(hi, softC, 0.4), 0));
    ctx.fillStyle = blob;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }

  // Subsurface bounce along the base.
  const bounce = ctx.createRadialGradient(cx + R * 0.18, cy + R * 0.82, 0, cx + R * 0.18, cy + R * 0.82, R * 0.8);
  bounce.addColorStop(0, rgba(softC, 0.17));
  bounce.addColorStop(1, rgba(softC, 0));
  ctx.fillStyle = bounce;
  ctx.beginPath();
  ctx.arc(cx + R * 0.18, cy + R * 0.82, R * 0.8, 0, Math.PI * 2);
  ctx.fill();

  // Specular highlight — broad sheen plus a tight core.
  const sheenX = cx - R * 0.36;
  const sheenY = cy - R * 0.42;
  const sheen = ctx.createRadialGradient(sheenX, sheenY, 0, sheenX, sheenY, R * 0.42);
  sheen.addColorStop(0, `rgba(255, 255, 255, ${state === "muted" ? 0.16 : 0.42})`);
  sheen.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = sheen;
  ctx.beginPath();
  ctx.arc(sheenX, sheenY, R * 0.42, 0, Math.PI * 2);
  ctx.fill();
  const coreSpec = ctx.createRadialGradient(sheenX, sheenY, 0, sheenX, sheenY, R * 0.13);
  coreSpec.addColorStop(0, `rgba(255, 255, 255, ${state === "muted" ? 0.3 : 0.7})`);
  coreSpec.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = coreSpec;
  ctx.beginPath();
  ctx.arc(sheenX, sheenY, R * 0.13, 0, Math.PI * 2);
  ctx.fill();

  // Fresnel rim: brightest toward the key light (top-left), fading down-right.
  const rimGrad = ctx.createLinearGradient(cx - R, cy - R, cx + R, cy + R);
  rimGrad.addColorStop(0, rgba(rim, 0.55 + level * 0.3));
  rimGrad.addColorStop(0.42, rgba(rim, 0.16 + level * 0.1));
  rimGrad.addColorStop(1, rgba(deep, 0.04));
  ctx.strokeStyle = rimGrad;
  ctx.lineWidth = R * 0.1;
  ctx.stroke(path);
  ctx.restore();

  // Near-side particles, additive so they glow inside the glass.
  ctx.globalCompositeOperation = "lighter";
  for (const d of dots) if (d.z >= 0.02) paintDot(d, true);
  ctx.globalCompositeOperation = "source-over";

  // Hairline edge to crisp the silhouette.
  ctx.strokeStyle = rgba(hi, 0.22 + level * 0.16);
  ctx.lineWidth = Math.max(1, R * 0.008);
  ctx.stroke(path);
}

export function VoiceOrb({
  state,
  getLevel,
  className,
}: {
  state: VoiceOrbState;
  /** Live microphone energy 0..1 (listening only). */
  getLevel?: () => number;
  className?: string;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef(state);
  const getLevelRef = useRef(getLevel);
  useEffect(() => {
    stateRef.current = state;
    getLevelRef.current = getLevel;
  });

  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return; // jsdom / very old browsers: the orb simply stays blank

    const reduced =
      typeof window.matchMedia === "function" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let w = 0;
    let h = 0;
    const resize = () => {
      const rect = wrap.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      w = rect.width;
      h = rect.height;
      canvas.width = Math.max(1, Math.round(w * dpr));
      canvas.height = Math.max(1, Math.round(h * dpr));
      canvas.style.width = `${w}px`;
      canvas.style.height = `${h}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    ro?.observe(wrap);

    let raf = 0;
    let level = 0;
    let rotY = 0.6;
    let last = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!w || !h) return;
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const t = now / 1000;
      const st = stateRef.current;

      let target: number;
      if (st === "listening") {
        target = 0.12 + clamp01(getLevelRef.current?.() ?? 0) * 0.88;
      } else if (st === "speaking") {
        target =
          0.52 +
          0.3 * Math.sin(t * 6.7) * Math.sin(t * 2.9 + 1.3) +
          0.14 * Math.sin(t * 13.1 + 0.6);
      } else if (st === "thinking") {
        target = 0.3 + 0.1 * Math.sin(t * 1.6);
      } else if (st === "muted") {
        target = 0.04;
      } else {
        target = 0.14 + 0.05 * Math.sin(t * 0.9);
      }
      // Fast attack (react to voice), gentle release.
      const rate = target > level ? 16 : 5;
      level += (clamp01(target) - level) * (1 - Math.exp(-dt * rate));

      // The volume turns slowly at rest and churns with vocal energy.
      const baseSpeed =
        st === "thinking" ? 0.55 : st === "speaking" ? 0.5 : st === "listening" ? 0.3 : st === "muted" ? 0.06 : 0.14;
      const lively = st === "listening" || st === "speaking";
      rotY += dt * baseSpeed * (lively ? 1 + level * 1.7 : 1) * (reduced ? 0.15 : 1);
      const rotX = -0.38 + (reduced ? 0 : 0.055 * Math.sin(t * 0.23));

      drawOrb(ctx, w, h, t, st, level, reduced, rotY, rotX);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
    };
  }, []);

  return (
    <div ref={wrapRef} className={cn("relative aspect-square w-full", className)} aria-hidden>
      <canvas ref={canvasRef} className="block" />
    </div>
  );
}

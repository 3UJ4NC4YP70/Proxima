"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { useEffect, useRef } from "react";
import { cn } from "@/lib/cn";

/**
 * The live-call orb: a soft 3D sphere painted on canvas.
 *
 * - Colours come from the active theme's --accent / --accent-soft tokens,
 *   re-read every frame, so the orb always matches Proxima's current theme
 *   (built-in palettes and custom themes alike).
 * - A wobbling rim, orbiting inner light-blobs, a specular highlight and a
 *   floor shadow sell the sphere; the deformation follows the call state —
 *   breathing when idle, swelling with your voice while listening, rippling
 *   while speaking, swirling while thinking.
 * - `getLevel` supplies live audio energy (0..1) from the microphone while
 *   listening; the speaking ripple is synthesized because TTS audio can't
 *   be routed through an analyser.
 */

export type VoiceOrbState = "idle" | "listening" | "thinking" | "speaking" | "muted";

type Rgb = { r: number; g: number; b: number };

/** Proxima's default violet, used only if the theme accent can't be parsed. */
const FALLBACK_ACCENT: Rgb = { r: 109, g: 40, b: 217 };
const WHITE: Rgb = { r: 255, g: 255, b: 255 };
const BLACK: Rgb = { r: 0, g: 0, b: 0 };
const GRAY: Rgb = { r: 128, g: 132, b: 140 };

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

function rgba(c: Rgb, alpha: number): string {
  return `rgba(${c.r}, ${c.g}, ${c.b}, ${clamp01(alpha)})`;
}

function drawOrb(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  t: number,
  state: VoiceOrbState,
  level: number,
  reduced: boolean,
) {
  ctx.clearRect(0, 0, w, h);
  const cx = w / 2;
  const cy = h / 2 - h * 0.015;
  const R = Math.min(w, h) * 0.355 * (1 + level * 0.045);

  // Resolve theme colours every frame so switching palettes mid-call works.
  const styles = getComputedStyle(document.documentElement);
  const accent = parseCssColor(styles.getPropertyValue("--accent")) ?? FALLBACK_ACCENT;
  const soft = parseCssColor(styles.getPropertyValue("--accent-soft")) ?? mix(accent, WHITE, 0.8);
  const grayAmt = state === "muted" ? 0.7 : 0;
  const base = mix(accent, GRAY, grayAmt);
  const hi = mix(shade(base, 0.62), GRAY, grayAmt * 0.6);
  const lo = mix(shade(base, -0.3), GRAY, grayAmt * 0.6);
  const softC = mix(soft, GRAY, grayAmt * 0.5);

  const speed = state === "thinking" ? 1.7 : state === "speaking" ? 2.1 : 1;
  const motion = reduced ? 0.25 : 1;
  const amp =
    ((state === "speaking" ? 0.085 : state === "thinking" ? 0.05 : 0.016) + level * 0.085) * motion;

  // Outer glow behind the sphere.
  const glowR = R * 1.9;
  const glow = ctx.createRadialGradient(cx, cy, R * 0.5, cx, cy, glowR);
  glow.addColorStop(0, rgba(base, (0.13 + level * 0.17) * (state === "muted" ? 0.4 : 1)));
  glow.addColorStop(1, rgba(base, 0));
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.arc(cx, cy, glowR, 0, Math.PI * 2);
  ctx.fill();

  // Soft floor shadow.
  const shadowY = cy + R * 1.16;
  const shadow = ctx.createRadialGradient(cx, shadowY, 0, cx, shadowY, R * 1.05);
  shadow.addColorStop(0, `rgba(0, 0, 0, ${0.16 + level * 0.05})`);
  shadow.addColorStop(1, "rgba(0, 0, 0, 0)");
  ctx.fillStyle = shadow;
  ctx.beginPath();
  ctx.ellipse(cx, shadowY, R * 1.05, R * 0.26, 0, 0, Math.PI * 2);
  ctx.fill();

  // Wobbling sphere outline, smoothed through segment midpoints.
  const steps = 72;
  const pts: Array<[number, number]> = [];
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const wob =
      Math.sin(a * 3 + t * 1.35 * speed) * 0.6 +
      Math.sin(a * 5 - t * 1.85 * speed) * 0.4 +
      Math.sin(a * 2 + t * 2.7 * speed) * level * 0.7;
    const r = R * (1 + amp * wob);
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

  // Sphere body: light from the upper left.
  const body = ctx.createRadialGradient(cx - R * 0.35, cy - R * 0.42, R * 0.08, cx, cy, R * 1.18);
  body.addColorStop(0, rgba(hi, 0.98));
  body.addColorStop(0.45, rgba(base, 0.96));
  body.addColorStop(0.85, rgba(lo, 0.97));
  body.addColorStop(1, rgba(lo, 0.92));
  ctx.fillStyle = body;
  ctx.fill(path);

  // Inner light, clipped to the sphere: orbiting blobs + specular + bounce.
  ctx.save();
  ctx.clip(path);
  for (let j = 0; j < 3; j++) {
    const a = t * (0.45 + j * 0.22) * speed * motion + j * 2.1;
    const bx = cx + Math.cos(a) * R * 0.42;
    const by = cy + Math.sin(a * 1.3 + j) * R * 0.3;
    const br = R * (0.58 - j * 0.11);
    const blob = ctx.createRadialGradient(bx, by, 0, bx, by, br);
    blob.addColorStop(0, rgba(mix(hi, softC, 0.45), 0.26 + level * 0.08));
    blob.addColorStop(1, rgba(mix(hi, softC, 0.45), 0));
    ctx.fillStyle = blob;
    ctx.beginPath();
    ctx.arc(bx, by, br, 0, Math.PI * 2);
    ctx.fill();
  }
  const bounce = ctx.createRadialGradient(cx + R * 0.25, cy + R * 0.8, 0, cx + R * 0.25, cy + R * 0.8, R * 0.85);
  bounce.addColorStop(0, rgba(softC, 0.2));
  bounce.addColorStop(1, rgba(softC, 0));
  ctx.fillStyle = bounce;
  ctx.beginPath();
  ctx.arc(cx + R * 0.25, cy + R * 0.8, R * 0.85, 0, Math.PI * 2);
  ctx.fill();

  const spec = ctx.createRadialGradient(cx - R * 0.38, cy - R * 0.44, 0, cx - R * 0.38, cy - R * 0.44, R * 0.52);
  spec.addColorStop(0, `rgba(255, 255, 255, ${state === "muted" ? 0.25 : 0.5})`);
  spec.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = spec;
  ctx.beginPath();
  ctx.arc(cx - R * 0.38, cy - R * 0.44, R * 0.52, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Rim light.
  ctx.strokeStyle = rgba(hi, 0.32 + level * 0.22);
  ctx.lineWidth = Math.max(1, R * 0.018);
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
        target = 0.1 + clamp01(getLevelRef.current?.() ?? 0) * 0.9;
      } else if (st === "speaking") {
        target =
          0.52 +
          0.3 * Math.sin(t * 6.7) * Math.sin(t * 2.9 + 1.3) +
          0.14 * Math.sin(t * 13.1 + 0.6);
      } else if (st === "thinking") {
        target = 0.24 + 0.09 * Math.sin(t * 1.6);
      } else if (st === "muted") {
        target = 0.03;
      } else {
        target = 0.12 + 0.05 * Math.sin(t * 0.9);
      }
      // Fast attack (react to voice), gentle release.
      const rate = target > level ? 16 : 5;
      level += (clamp01(target) - level) * (1 - Math.exp(-dt * rate));

      drawOrb(ctx, w, h, t, st, level, reduced);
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

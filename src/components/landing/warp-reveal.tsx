"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { useEffect, useRef, useState } from "react";

/**
 * The arrival half of the Start chatting warp. When the button's warp
 * finishes it sets WARP_SESSION_KEY and navigates to /login; this
 * component (mounted once in the root layout) sees the flag and plays
 * the warp in reverse — stars converging through a fading veil of the
 * page background — so the login page feels like the destination the
 * button travelled to, not a hard cut. One-shot, then gone. Skipped
 * entirely under reduced motion or without the flag (normal visits).
 */
export const WARP_SESSION_KEY = "proxima-warp";

const REVEAL_MS = 750;

/** "#rrggbb" or "rgb(r, g, b)" -> "r,g,b" for rgba() strings. */
export function toRgbTriplet(value: string, fallback: string): string {
  const v = value.trim();
  if (/^#[0-9a-f]{6}$/i.test(v)) {
    const n = parseInt(v.slice(1), 16);
    return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`;
  }
  const m = v.match(/\d+/g);
  if (m && m.length >= 3) return `${m[0]},${m[1]},${m[2]}`;
  return fallback;
}

export function WarpReveal() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [active, setActive] = useState(false);

  useEffect(() => {
    let flagged = false;
    try {
      flagged = window.sessionStorage.getItem(WARP_SESSION_KEY) === "1";
      if (flagged) window.sessionStorage.removeItem(WARP_SESSION_KEY);
    } catch {
      flagged = false;
    }
    if (!flagged) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rafId = requestAnimationFrame(() => setActive(true));
    return () => cancelAnimationFrame(rafId);
  }, []);

  useEffect(() => {
    if (!active) return;
    // Hard stop guards against a throttled rAF (background tab) leaving
    // the veil up; the canvas loop below normally finishes first.
    const hardStop = window.setTimeout(() => setActive(false), REVEAL_MS + 400);

    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return () => window.clearTimeout(hardStop);

    const dark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    const style = getComputedStyle(document.documentElement);
    const fg = toRgbTriplet(style.getPropertyValue("--fg"), dark ? "243,237,224" : "33,27,18");
    const bg = toRgbTriplet(style.getPropertyValue("--bg"), dark ? "20,18,16" : "250,246,238");
    const width = window.innerWidth;
    const height = window.innerHeight;
    const cx = width / 2;
    const cy = height / 2;
    const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.scale(dpr, dpr);
    ctx.lineCap = "round";

    const maxDist = Math.hypot(width, height) / 2 + 80;
    const spawn = () => ({
      angle: Math.random() * Math.PI * 2,
      dist: maxDist * (0.45 + Math.random() * 0.6),
      speed: 0.5 + Math.random() * 0.9,
      size: 0.6 + Math.random() * 1.4,
      alpha: 0.35 + Math.random() * 0.65,
    });
    const stars = Array.from({ length: 160 }, spawn);

    let raf = 0;
    let last = performance.now();
    const t0 = last;
    const tick = (now: number) => {
      const t = (now - t0) / REVEAL_MS;
      if (t >= 1) {
        ctx.clearRect(0, 0, width, height);
        setActive(false);
        return;
      }
      const dt = Math.min(50, now - last) / 16.667;
      last = now;
      const ease = t * t * (3 - 2 * t);
      const base = (2 + ease * 34) * dt;

      // Veil: the destination page materialises as the warp settles.
      ctx.fillStyle = `rgba(${bg},${(Math.pow(1 - t, 1.4) * 0.98).toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);

      for (const st of stars) {
        const prevX = cx + Math.cos(st.angle) * st.dist;
        const prevY = cy + Math.sin(st.angle) * st.dist;
        st.dist -= base * st.speed * (0.6 + st.dist / 280);
        const x = cx + Math.cos(st.angle) * st.dist;
        const y = cy + Math.sin(st.angle) * st.dist;
        const alpha = st.alpha * (0.35 + 0.65 * Math.min(1, st.dist / 160)) * (1 - t * 0.55);
        ctx.strokeStyle = `rgba(${fg},${alpha.toFixed(3)})`;
        ctx.lineWidth = st.size;
        ctx.beginPath();
        ctx.moveTo(prevX, prevY);
        ctx.lineTo(x, y);
        ctx.stroke();
        if (st.dist < 12) Object.assign(st, spawn());
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(hardStop);
    };
  }, [active]);

  if (!active) return null;
  return (
    <canvas
      ref={canvasRef}
      data-warp-reveal
      aria-hidden
      className="pointer-events-none fixed inset-0 z-[90] h-full w-full"
    />
  );
}

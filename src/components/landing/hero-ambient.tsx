/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
"use client";

import { useEffect, useRef, useState } from "react";
import { useTheme } from "@/components/theme/theme-provider";

type Dot = { x: number; y: number; vx: number; vy: number; r: number; a: number; phase: number; tw: number };

/**
 * The hero's ambient layer, built to be felt rather than watched:
 *  - A soft light (a faint radial lift in the ink colour, never a coloured
 *    blob) that follows the pointer with a lag, lerped every frame.
 *  - A sparse dot field that drifts slowly, twinkles, brightens near the
 *    pointer and steps gently aside from it — interactive, not random float.
 *
 * Guarded like the rest of the landing page: desktop pointers only, starts
 * on idle, pauses off-screen or hidden, drawn once under reduced motion,
 * and never mounted under a live media theme.
 */
export function HeroAmbient() {
  const { theme } = useTheme();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const lightRef = useRef<HTMLDivElement>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const small = window.matchMedia("(max-width: 767px)").matches;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (small) return;
    if (reduced) {
      // Static frame, drawn once by the main effect — arrive next frame.
      const id = requestAnimationFrame(() => setReady(true));
      return () => cancelAnimationFrame(id);
    }
    if ("requestIdleCallback" in window) {
      const id = window.requestIdleCallback(() => setReady(true), { timeout: 2500 });
      return () => window.cancelIdleCallback(id);
    }
    const id = setTimeout(() => setReady(true), 1200);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    const light = lightRef.current;
    const root = rootRef.current;
    if (!ready || !canvas || !root) return;
    const ctx = canvas.getContext("2d", { alpha: true });
    if (!ctx) return;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const finePointer = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    let width = 0;
    let height = 0;
    let dots: Dot[] = [];
    let raf = 0;
    let lastTick = 0;
    let running = true;
    let dark: boolean | null = null;
    let rgb = "15,23,42";

    // Light position (element px, from the hero's top-left) + pointer target.
    const lightPos = { x: 0, y: 0 };
    const pointer = { x: -9999, y: -9999, seen: false };

    const seed = () => {
      const count = Math.max(24, Math.min(64, Math.round(width / 22)));
      dots = Array.from({ length: count }, () => ({
        x: Math.random() * width,
        y: Math.random() * height,
        vx: (Math.random() - 0.5) * 0.12,
        vy: (Math.random() - 0.5) * 0.12,
        r: Math.random() * 1.4 + 0.3,
        a: Math.random() * 0.45 + 0.12,
        phase: Math.random() * Math.PI * 2,
        tw: 0.4 + Math.random() * 0.8,
      }));
    };

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (dots.length === 0) seed();
      if (lightPos.x === 0 && lightPos.y === 0) {
        lightPos.x = width / 2;
        lightPos.y = height * 0.38;
      }
    };

    const draw = (now: number) => {
      const isDark = document.documentElement.classList.contains("dark");
      if (isDark !== dark) {
        dark = isDark;
        rgb = isDark ? "255,255,255" : "15,23,42";
      }
      ctx.clearRect(0, 0, width, height);
      for (const d of dots) {
        let alpha = d.a * (reduced ? 1 : 0.72 + 0.28 * Math.sin(now * 0.001 * d.tw + d.phase));
        if (pointer.seen && !reduced) {
          const dx = d.x - pointer.x;
          const dy = d.y - pointer.y;
          const dist = Math.hypot(dx, dy);
          if (dist < 120 && dist > 0.01) {
            const push = ((120 - dist) / 120) * 0.7;
            d.x += (dx / dist) * push;
            d.y += (dy / dist) * push;
            alpha *= 1 + (1 - dist / 120) * 0.9;
          }
        }
        ctx.beginPath();
        ctx.arc(d.x, d.y, d.r, 0, Math.PI * 2);
        ctx.fillStyle = `rgba(${rgb},${Math.min(1, alpha)})`;
        ctx.fill();
      }
    };

    const move = (step: number) => {
      if (reduced) return;
      for (const d of dots) {
        d.x += d.vx * step;
        d.y += d.vy * step;
        if (d.x < -5) d.x = width + 5;
        else if (d.x > width + 5) d.x = -5;
        if (d.y < -5) d.y = height + 5;
        else if (d.y > height + 5) d.y = -5;
      }
    };

    const paintLight = () => {
      if (!light) return;
      const s = light.clientWidth;
      light.style.transform = `translate3d(${lightPos.x - s / 2}px, ${lightPos.y - s / 2}px, 0)`;
    };

    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      if (!running || document.hidden) return;
      // Frame-rate independent smoothing: the same ease on 60Hz and 120Hz.
      const dt = lastTick === 0 ? 16.7 : Math.min(50, Math.max(0, now - lastTick));
      lastTick = now;
      const step = dt / 16.7;
      // Light eases toward the pointer (or centre) — lag is the craft.
      const tx = pointer.seen ? pointer.x : width / 2;
      const ty = pointer.seen ? pointer.y : height * 0.38;
      const k = 1 - Math.pow(1 - 0.08, step);
      lightPos.x += (tx - lightPos.x) * k;
      lightPos.y += (ty - lightPos.y) * k;
      paintLight();
      move(step);
      draw(now);
    };

    const onPointer = (e: PointerEvent) => {
      if (!finePointer || reduced) return;
      const rect = root.getBoundingClientRect();
      pointer.x = e.clientX - rect.left;
      pointer.y = e.clientY - rect.top;
      pointer.seen = true;
    };
    const onLeave = () => {
      pointer.seen = false;
    };

    resize();
    paintLight();
    if (reduced) {
      draw(0);
    } else {
      raf = requestAnimationFrame(tick);
      window.addEventListener("pointermove", onPointer, { passive: true });
      document.documentElement.addEventListener("pointerleave", onLeave);
    }
    const io = new IntersectionObserver(
      (entries) => {
        running = entries.some((e) => e.isIntersecting);
      },
      { threshold: 0 },
    );
    io.observe(root);
    window.addEventListener("resize", resize);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", onPointer);
      document.documentElement.removeEventListener("pointerleave", onLeave);
    };
  }, [ready]);

  if (theme.media) return null;

  return (
    <div ref={rootRef} aria-hidden className="ambient-in pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <div
        ref={lightRef}
        className="absolute top-0 left-0 size-[54vmax] rounded-full bg-[radial-gradient(circle,var(--glow)_0%,transparent_62%)] opacity-90 will-change-transform"
      />
      <canvas
        ref={canvasRef}
        className="absolute inset-0 size-full [mask-image:linear-gradient(to_bottom,black_55%,transparent)]"
      />
    </div>
  );
}

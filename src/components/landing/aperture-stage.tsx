"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { useEffect, useRef, useState } from "react";
import { APERTURE, finLengthAt } from "@/components/three/aperture-profile";
import { cn } from "@/lib/cn";
import type { ApertureController, ApertureTier } from "@/components/three/aperture-scene";

type IdleWindow = Window & {
  requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
  cancelIdleCallback?: (handle: number) => void;
};

/**
 * ─── APERTURE STAGE ─────────────────────────────────────────────────────────
 *
 * Hosts the WebGL instrument behind the hero, and does so without ever putting
 * the page at its mercy:
 *
 *  1. The static composition (`ApertureStatic`) is server-rendered and always
 *     present. It is a real drawing of the same instrument: if WebGL is
 *     blocked, unavailable, loses its context, or the device prefers reduced
 *     motion, the hero still looks finished.
 *  2. `three` is imported dynamically, on idle, and only when the hero is on
 *     screen. Nothing about it is in the first-load bundle.
 *  3. Scroll choreography uses GSAP ScrollTrigger on the hero section. It is
 *     imported in the same deferred step, so a phone that gets the `still`
 *     tier never downloads it.
 *  4. The canvas is `aria-hidden` and takes no pointer events: the aperture is
 *     an instrument, not a control. Pressing anything marked
 *     `data-aperture-pulse` (the primary CTA) sends one pulse of light through
 *     the membrane — a real response to a real click, and the page works
 *     exactly the same if it never arrives.
 *  5. Visitors who ask for reduced motion, or who are on a phone-class GPU, get
 *     the drawing and *nothing else*: `three` is never fetched for them.
 */
export function ApertureStage({ className }: { className?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [painting, setPainting] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    const stage = stageRef.current;
    if (!host || !stage) return;

    let disposed = false;
    let controller: ApertureController | null = null;
    let killScroll: (() => void) | null = null;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const coarse = window.matchMedia("(max-width: 900px), (pointer: coarse)").matches;
    const cores = navigator.hardwareConcurrency ?? 8;
    const tier: ApertureTier = reducedMotion || coarse ? "still" : cores <= 4 ? "medium" : "high";

    // Reduced motion and phone-class devices keep the server-rendered drawing
    // and never download the 3D runtime at all.
    if (tier === "still") return;

    const mount = async () => {
      const { mountAperture } = await import("@/components/three/aperture-scene");
      if (disposed) return;
      controller = mountAperture(host, {
        tier,
        reducedMotion,
        // The drawing steps back only when there is a rendered frame to stand in
        // for it, so the hero is never empty for a moment.
        onReady: () => setPainting(true),
        onFail: () => setFailed(true),
      });
      if (!controller) return;

      // A lost context (GPU reset, driver crash) falls back to the drawing
      // instead of leaving an empty rectangle.
      const canvas = host.querySelector("canvas");
      const onContextLost = () => {
        setFailed(true);
        controller?.dispose();
        controller = null;
      };
      canvas?.addEventListener("webglcontextlost", onContextLost);

      // Pressing anything marked `data-aperture-pulse` sends one pulse of light
      // through the membrane. The page never depends on it happening.
      const onPulseClick = (event: MouseEvent) => {
        const target = event.target instanceof Element ? event.target : null;
        if (target?.closest("[data-aperture-pulse]")) controller?.pulse(1);
      };
      document.addEventListener("click", onPulseClick);

      // Pause the loop when the hero is off screen.
      if ("IntersectionObserver" in window) {
        const visibility = new IntersectionObserver(
          (entries) => controller?.setVisible(entries.some((entry) => entry.isIntersecting)),
          { threshold: 0.01 },
        );
        visibility.observe(stage);
        const previous = controller.dispose;
        controller.dispose = () => {
          visibility.disconnect();
          canvas?.removeEventListener("webglcontextlost", onContextLost);
          document.removeEventListener("click", onPulseClick);
          previous();
        };
      }

      const scrollTarget = stage.closest<HTMLElement>("[data-aperture-scroll]") ?? stage;
      try {
        const [{ gsap }, { ScrollTrigger }] = await Promise.all([
          import("gsap"),
          import("gsap/ScrollTrigger"),
        ]);
        if (disposed) return;
        gsap.registerPlugin(ScrollTrigger);
        const trigger = ScrollTrigger.create({
          trigger: scrollTarget,
          start: "top top",
          end: "bottom top",
          // Lenis keeps native scroll position authoritative, so ScrollTrigger
          // reads the same value it would with a plain page: no second scroll
          // system, no hijacking.
          scrub: true,
          onUpdate: (self) => controller?.setProgress(self.progress),
          onToggle: (self) => controller?.setVisible(self.isActive),
        });
        killScroll = () => trigger.kill();
      } catch {
        /* ScrollTrigger is an enhancement: the hero is complete without it. */
      }
    };

    // Only spend any of this once the hero is actually near the viewport.
    const start = () => {
      const browser = window as IdleWindow;
      if (browser.requestIdleCallback) {
        browser.requestIdleCallback(() => void mount(), { timeout: 1500 });
      } else {
        window.setTimeout(() => void mount(), 260);
      }
    };

    let idleStarted = false;
    const startOnce = () => {
      if (idleStarted) return;
      idleStarted = true;
      start();
    };

    let observer: IntersectionObserver | null = null;
    if ("IntersectionObserver" in window) {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            startOnce();
            observer?.disconnect();
          }
        },
        { rootMargin: "300px 0px" },
      );
      observer.observe(stage);
    } else {
      startOnce();
    }

    return () => {
      disposed = true;
      observer?.disconnect();
      killScroll?.();
      controller?.dispose();
      controller = null;
    };
  }, []);

  return (
    <div ref={stageRef} className={cn("relative isolate", className)} aria-hidden>
      <ApertureStatic hidden={painting || failed} />
      <div ref={hostRef} className="absolute inset-0 z-10 [contain:paint]" />
    </div>
  );
}

/**
 * The still aperture: an SVG drawing of the same instrument, built from the
 * same fin profile. It paints in the HTML response (no JavaScript, no images),
 * and it is what reduced-motion, low-power and no-WebGL visitors keep.
 */
export function ApertureStatic({ hidden = false }: { hidden?: boolean }) {
  const fins = Array.from({ length: APERTURE.fallbackFins }, (_, i) => {
    const angle = (i / APERTURE.fallbackFins) * Math.PI * 2 - Math.PI / 2;
    const length = 5 + finLengthAt(angle, i) * 17;
    const inner = 100 + 0.5;
    const x1 = 100 + Math.cos(angle) * inner;
    const y1 = 100 + Math.sin(angle) * inner;
    const x2 = 100 + Math.cos(angle) * (inner + length);
    const y2 = 100 + Math.sin(angle) * (inner + length);
    const warmth = (Math.sin(angle) + 1) / 2;
    return { x1, y1, x2, y2, warmth, key: i };
  });

  const armStart = APERTURE.arm.start;
  const armEnd = armStart + APERTURE.arm.length;
  const arcPoint = (angle: number, radius: number) => ({
    x: 100 + Math.cos(angle) * radius,
    y: 100 + Math.sin(angle) * radius,
  });
  const a1 = arcPoint(armStart, 96);
  const a2 = arcPoint(armEnd, 96);

  return (
    <div
      className={cn(
        "absolute inset-0 overflow-hidden transition-opacity duration-[900ms] ease-premium",
        hidden ? "opacity-0" : "opacity-100",
      )}
    >
      {/* Atmospheric light: warm key, cool rim, both very low. */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 38% 42%, var(--light-key) 0%, transparent 46%), radial-gradient(circle at 68% 62%, var(--light-rim) 0%, transparent 52%)",
        }}
      />
      <svg
        viewBox="0 0 200 200"
        className="absolute top-1/2 left-1/2 w-[min(148%,1180px)] -translate-x-1/2 -translate-y-1/2 text-fg"
        role="presentation"
        focusable="false"
      >
        <defs>
          <radialGradient id="aperture-core" cx="50%" cy="50%" r="50%">
            <stop offset="0%" stopColor="var(--accent)" stopOpacity="0.5" />
            <stop offset="34%" stopColor="var(--accent)" stopOpacity="0.13" />
            <stop offset="72%" stopColor="var(--accent)" stopOpacity="0.03" />
            <stop offset="100%" stopColor="var(--accent)" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="aperture-fin" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.5" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0.16" />
          </linearGradient>
        </defs>

        <circle cx="100" cy="100" r="99" fill="url(#aperture-core)" />

        {/* Fins: warmer at the top of the ring, cooler at the bottom. */}
        <g stroke="url(#aperture-fin)" strokeWidth="0.32" strokeLinecap="round">
          {fins.map((fin) => (
            <line
              key={fin.key}
              x1={fin.x1}
              y1={fin.y1}
              x2={fin.x2}
              y2={fin.y2}
              opacity={0.35 + fin.warmth * 0.55}
            />
          ))}
        </g>

        {/* Bezel + graduated rings. */}
        <circle cx="100" cy="100" r="100.4" fill="none" stroke="currentColor" strokeOpacity="0.22" strokeWidth="0.3" />
        <circle cx="100" cy="100" r="100" fill="none" stroke="currentColor" strokeOpacity="0.1" strokeWidth="0.16" />
        <circle cx="100" cy="100" r="90" fill="none" stroke="currentColor" strokeOpacity="0.18" strokeWidth="0.22" strokeDasharray="0.7 3.4" />

        {/* The index arm: the one accent stroke in the drawing. */}
        <path
          d={`M ${a1.x} ${a1.y} A 96 96 0 0 1 ${a2.x} ${a2.y}`}
          fill="none"
          stroke="var(--accent)"
          strokeOpacity="0.85"
          strokeWidth="0.85"
          strokeLinecap="round"
        />
        {/* A single bright point where the arm ends: the instrument's "you are here". */}
        <circle cx={a2.x} cy={a2.y} r="1.5" fill="var(--accent)" fillOpacity="0.9" />
      </svg>
    </div>
  );
}

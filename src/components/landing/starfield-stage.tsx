"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/cn";
import type { StarfieldController, StarfieldTier } from "@/components/three/starfield-scene";

type IdleWindow = Window & {
  requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
  cancelIdleCallback?: (handle: number) => void;
};

/**
 * ─── STARFIELD STAGE ───────────────────────────────────────────────────────
 *
 * A fixed, full-viewport field of three.js stars behind the whole landing
 * page — the atmosphere the aperture sits in. It follows the same contract as
 * the aperture stage:
 *
 *  1. A CSS fallback (`StarfieldFallback`) is always present and paints with
 *     the HTML response. If WebGL is blocked, unavailable, loses its context,
 *     or the device prefers reduced motion, the page still reads as "under
 *     stars" without any JavaScript.
 *  2. `three` is imported dynamically, on idle, and only when the page is on
 *     screen. Nothing about it is in the first-load bundle.
 *  3. Phone-class devices and reduced-motion visitors get the fallback and
 *     *nothing else*: `three` is never fetched for them.
 *  4. The canvas is `aria-hidden` and takes no pointer events: it is
 *     atmosphere, not a control.
 *  5. A lost context falls back to the drawing instead of an empty rectangle.
 */
export function StarfieldStage({ className }: { className?: string }) {
  const canvasRef = useRef<HTMLDivElement>(null);
  const [failed, setFailed] = useState(false);
  const [painting, setPainting] = useState(false);

  useEffect(() => {
    const host = canvasRef.current;
    if (!host) return;

    let disposed = false;
    let controller: StarfieldController | null = null;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const coarse = window.matchMedia("(max-width: 900px), (pointer: coarse)").matches;
    const cores = navigator.hardwareConcurrency ?? 8;
    const tier: StarfieldTier = reducedMotion || coarse ? "still" : cores <= 4 ? "medium" : "high";

    // Reduced motion and phone-class devices keep the CSS fallback and never
    // download the 3D runtime at all.
    if (tier === "still") return;

    const mount = async () => {
      const { mountStarfield } = await import("@/components/three/starfield-scene");
      if (disposed) return;
      controller = mountStarfield(host, {
        tier,
        reducedMotion,
        // The drawing steps back only when there is a rendered frame to stand
        // in for it, so the page is never bare for a moment.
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

      const previous = controller.dispose;
      controller.dispose = () => {
        canvas?.removeEventListener("webglcontextlost", onContextLost);
        previous();
      };

      // The field drifts with the page: one slow parallax pass from top to
      // bottom. A rAF-throttled scroll handler keeps it to one read per frame.
      const onScroll = () => {
        const max = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
        controller?.setProgress(Math.min(1, Math.max(0, window.scrollY / max)));
      };
      window.addEventListener("scroll", onScroll, { passive: true });
      onScroll();

      const wrapDispose = controller.dispose;
      controller.dispose = () => {
        window.removeEventListener("scroll", onScroll);
        wrapDispose();
      };
    };

    // Only spend any of this once the page is actually near the viewport.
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
      observer.observe(host);
    } else {
      startOnce();
    }

    return () => {
      disposed = true;
      observer?.disconnect();
      controller?.dispose();
      controller = null;
    };
  }, []);

  return (
    <div
      className={cn(
        "pointer-events-none fixed inset-0 z-0 isolate overflow-hidden",
        className,
      )}
      aria-hidden
    >
      <StarfieldFallback hidden={painting && !failed} />
      <div
        ref={canvasRef}
        className={cn(
          "absolute inset-0 z-10 [contain:paint] transition-opacity duration-[1100ms] ease-premium",
          painting && !failed ? "opacity-100" : "opacity-0",
        )}
      />
    </div>
  );
}

/**
 * The still starfield: layered radial-gradient dots painted in the HTML
 * response (no JavaScript, no images). It is what reduced-motion, low-power
 * and no-WebGL visitors keep.
 */
export function StarfieldFallback({ hidden = false }: { hidden?: boolean }) {
  return (
    <div
      className="starfield-fallback transition-opacity duration-[1100ms] ease-premium"
      style={{ opacity: hidden ? 0 : 0.45 }}
    />
  );
}

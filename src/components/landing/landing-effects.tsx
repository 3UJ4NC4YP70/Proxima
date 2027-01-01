"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import type Lenis from "lenis";
import { useEffect } from "react";

/**
 * Landing page pointer + reveal behaviour. Sections stay server-rendered and
 * mark elements with data attributes:
 *
 *   data-reveal      → fades in when scrolled into view (still CSS)
 *   data-header      → gets data-scrolled after you scroll a bit
 *
 * There is deliberately **no custom cursor**: hiding the system pointer is a
 * usability cost (and an accessibility one) in exchange for decoration. The
 * smooth-scroll instance (Lenis) is the only scroll system on the page.
 */
export function LandingEffects() {
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const desktop = window.matchMedia("(hover: hover) and (pointer: fine)").matches;
    // Cheap laptops (≤4 threads) skip the extras: smooth scrolling and the
    // trailing cursor ring both eat frame budget for very little gain.
    const capable = (navigator.hardwareConcurrency ?? 8) > 4;
    const rich = desktop && !reduced && capable;
    const cleanups: (() => void)[] = [];

    // 1) Scroll reveals ------------------------------------------------------
    const revealTargets = document.querySelectorAll<HTMLElement>("[data-reveal]");
    if (!reduced && "IntersectionObserver" in window) {
      const io = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            entry.target.setAttribute("data-revealed", "");
            io.unobserve(entry.target);
          }
        },
        { rootMargin: "0px 0px -8% 0px", threshold: 0 },
      );
      revealTargets.forEach((el) => io.observe(el));
      cleanups.push(() => io.disconnect());
    } else {
      revealTargets.forEach((el) => el.setAttribute("data-revealed", ""));
    }

    // 1b) Section highlight — the nav follows what you're reading ----------
    // Colour only (no motion), so it costs one observer and nothing else.
    const spySections = ["capabilities", "how", "demo", "faq"]
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    if (spySections.length > 0 && "IntersectionObserver" in window) {
      const navLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]'));
      const visible = new Set<Element>();
      const setCurrent = (id: string) => {
        for (const link of navLinks) {
          const on = id !== "" && link.getAttribute("href") === `#${id}`;
          if (link.hasAttribute("data-current") === on) continue;
          link.toggleAttribute("data-current", on);
          if (on) link.setAttribute("aria-current", "location");
          else link.removeAttribute("aria-current");
        }
      };
      // A thin band across the middle of the viewport: whichever section
      // crosses it is the one being read, in both the header and the footer.
      const spy = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) visible.add(entry.target);
            else visible.delete(entry.target);
          }
          setCurrent(spySections.find((section) => visible.has(section))?.id ?? "");
        },
        { rootMargin: "-45% 0px -45% 0px", threshold: 0 },
      );
      spySections.forEach((section) => spy.observe(section));
      cleanups.push(() => spy.disconnect());
    }

    // 2) Header state (one rAF-throttled scroll handler) ----------------------
    const header = document.querySelector<HTMLElement>("[data-header]");
    let ticking = false;
    const onScroll = () => {
      if (ticking) return;
      ticking = true;
      requestAnimationFrame(() => {
        ticking = false;
        header?.toggleAttribute("data-scrolled", window.scrollY > 8);
      });
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    onScroll();
    cleanups.push(() => window.removeEventListener("scroll", onScroll));

    if (!rich) return () => cleanups.forEach((fn) => fn());

    // 3) Smooth scrolling (Lenis) — desktop only, paused over live media themes
    // so native OS compositor scrolling never fights video decoding for frames.
    const isMediaScene = () => document.documentElement.dataset.scene === "media";
    let lenis: Lenis | null = null;
    let disposed = false;

    const mountLenis = () => {
      if (disposed || lenis || isMediaScene()) return;
      void import("lenis").then(({ default: LenisClass }) => {
        if (disposed || lenis || isMediaScene()) return;
        lenis = new LenisClass({
          autoRaf: true,
          lerp: 0.12,
          anchors: { offset: -88 },
          stopInertiaOnNavigate: true,
        });
      });
    };

    const destroyLenis = () => {
      if (!lenis) return;
      lenis.destroy();
      lenis = null;
    };

    const syncSceneEffects = () => {
      if (isMediaScene()) destroyLenis();
      else mountLenis();
    };

    const sceneObserver = new MutationObserver(syncSceneEffects);
    sceneObserver.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ["data-scene"],
    });
    cleanups.push(() => {
      disposed = true;
      sceneObserver.disconnect();
      destroyLenis();
    });

    // 4) Initial sync on next frame (starts Lenis unless a media theme is active)
    const initFrame = requestAnimationFrame(syncSceneEffects);
    cleanups.push(() => cancelAnimationFrame(initFrame));

    return () => cleanups.forEach((fn) => fn());
  }, []);

  return null;
}

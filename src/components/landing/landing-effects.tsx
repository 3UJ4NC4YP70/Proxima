"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { useEffect } from "react";

/**
 * Lightweight homepage behaviour kept out of the first-load bundle:
 *   data-reveal   → one-shot CSS reveal when scrolled into view
 *   section spy   → nav highlights the section being read
 *   data-header   → header picks up a subtle background once scrolled
 *
 * No pointer tracking, magnetic buttons or smooth-scroll hijacking: motion on
 * this page lives in the Framer Motion components and answers real actions.
 */
export function LandingEffects() {
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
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

    // 2) Section highlight for navigation -----------------------------------
    const spySections = ["skills", "how", "faq"]
      .map((id) => document.getElementById(id))
      .filter((el): el is HTMLElement => el !== null);
    if (spySections.length > 0 && "IntersectionObserver" in window) {
      const navLinks = Array.from(document.querySelectorAll<HTMLAnchorElement>('a[href^="#"]'));
      const visible = new Set<Element>();
      const spy = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            if (entry.isIntersecting) visible.add(entry.target);
            else visible.delete(entry.target);
          }
          const current = spySections.find((section) => visible.has(section))?.id ?? "";
          for (const link of navLinks) {
            const on = current !== "" && link.getAttribute("href") === `#${current}`;
            if (link.hasAttribute("data-current") === on) continue;
            link.toggleAttribute("data-current", on);
            if (on) link.setAttribute("aria-current", "location");
            else link.removeAttribute("aria-current");
          }
        },
        { rootMargin: "-45% 0px -45% 0px", threshold: 0 },
      );
      spySections.forEach((section) => spy.observe(section));
      cleanups.push(() => spy.disconnect());
    }

    // 3) Header state (one rAF-throttled scroll listener) -------------------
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

    return () => cleanups.forEach((fn) => fn());
  }, []);

  return null;
}

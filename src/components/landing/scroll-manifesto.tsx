/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
"use client";

import { useEffect, useRef } from "react";

/**
 * One statement, filled in word by word as you scroll. Each word's opacity is
 * pure CSS (.manifesto-word in globals.css) driven by a single --p custom
 * property that this component writes (rAF-throttled, only while the section
 * is on screen). Without JS — or with reduced motion — --p is never set and
 * the fallback renders every word at full ink, so nothing is ever hidden.
 */
const TEXT =
  "Why does this code work on my machine, but not on the server?";
const WORDS = TEXT.split(" ");

export function ScrollManifesto() {
  const ref = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let active = false;
    let raf = 0;
    let shown = 0;
    let target = 0;

    // The fill eases toward the scroll position instead of tracking it 1:1,
    // so fast scrolling glides rather than snapping word to word.
    let lastTs = 0;
    const loop = (now: number) => {
      const step = lastTs === 0 ? 1 : Math.min(50, Math.max(0, now - lastTs)) / 16.7;
      lastTs = now;
      shown += (target - shown) * (1 - Math.pow(1 - 0.12, step));
      if (Math.abs(target - shown) < 0.001) shown = target;
      const next = shown.toFixed(3);
      if (el.dataset.p !== next) {
        el.dataset.p = next;
        el.style.setProperty("--p", next);
      }
      if (active && shown !== target) raf = requestAnimationFrame(loop);
      else raf = 0;
    };
    const kick = () => {
      if (!raf) raf = requestAnimationFrame(loop);
    };
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const vh = window.innerHeight;
      // Fill starts as the statement reaches the lower viewport and completes
      // after scrolling through ~60% of a viewport height.
      target = Math.min(1, Math.max(0, (vh * 0.92 - rect.top) / (vh * 0.6)));
      kick();
    };
    const onScroll = () => {
      if (active) measure();
    };

    let io: IntersectionObserver | null = null;
    if ("IntersectionObserver" in window) {
      io = new IntersectionObserver(
        (entries) => {
          active = entries.some((e) => e.isIntersecting);
          if (active) measure();
        },
        { rootMargin: "0px 0px -10% 0px" },
      );
      io.observe(el);
    } else {
      active = true;
    }
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    measure();

    return () => {
      io?.disconnect();
      cancelAnimationFrame(raf);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
    };
  }, []);

  return (
    <section aria-labelledby="manifesto-title" className="px-5 py-28 sm:px-8 sm:py-36">
      <h2
        id="manifesto-title"
        ref={ref}
        style={{ "--n": WORDS.length } as React.CSSProperties}
        className="mx-auto max-w-4xl text-center text-[clamp(1.55rem,4.4vw,2.9rem)] leading-[1.18] font-bold tracking-tight text-balance"
      >
        {WORDS.map((word, i) => (
          <span
            key={i}
            className="manifesto-word"
            style={{ "--i": i } as React.CSSProperties}
          >
            {word}
            {i < WORDS.length - 1 ? " " : ""}
          </span>
        ))}
      </h2>
    </section>
  );
}

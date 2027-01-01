"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { m, useScroll, useSpring } from "motion/react";

/**
 * Scroll effects, driven by motion values — never by React state.
 *
 *   <ScrollFx />          a hairline reading-progress bar
 *
 * This used to also blur the hero and footer while scrolling fast. That was the
 * most expensive thing on the page (a `filter` on a full-width layer forces a
 * re-rasterise every frame), so it is gone — measured details in README →
 * Performance. The progress bar is one transform, which costs nothing.
 */
export function ScrollFx() {
  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 140, damping: 28 });

  return (
    <m.div
      aria-hidden
      className="pointer-events-none fixed inset-x-0 top-0 z-[60] h-0.5 origin-left bg-fg/50"
      style={{ scaleX: progress }}
    />
  );
}

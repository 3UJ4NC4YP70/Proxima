"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { useCallback, useEffect, useRef } from "react";

const BOTTOM_TOLERANCE = 32;

/**
 * Follow new activity only inside the entry's own viewport. User scrolling
 * releases the follower; no window, document, or parent scroller is touched.
 */
export function useThinkingScroll({ enabled = true, smooth = true } = {}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<number | null>(null);
  const resetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pinnedRef = useRef(true);
  const programmaticRef = useRef(false);

  const cancel = useCallback(() => {
    if (frameRef.current !== null && typeof window !== "undefined") {
      window.cancelAnimationFrame(frameRef.current);
    }
    frameRef.current = null;
    if (resetTimerRef.current !== null) clearTimeout(resetTimerRef.current);
    resetTimerRef.current = null;
    programmaticRef.current = false;
  }, []);

  const follow = useCallback(() => {
    if (!enabled || !pinnedRef.current) return;
    if (frameRef.current !== null) return;

    const scroll = () => {
      frameRef.current = null;
      const element = viewportRef.current;
      if (!element || !enabled || !pinnedRef.current) return;
      const top = Math.max(0, element.scrollHeight - element.clientHeight);
      if (top <= 0) {
        programmaticRef.current = false;
        return;
      }

      const reduced =
        typeof window !== "undefined" &&
        typeof window.matchMedia === "function" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      programmaticRef.current = true;
      if (typeof element.scrollTo === "function") {
        element.scrollTo({
          top,
          behavior: smooth && !reduced ? "smooth" : "auto",
        });
      } else {
        // Older browsers still get internal, throttled scrolling only.
        element.scrollTop = top;
        programmaticRef.current = false;
      }
      if (resetTimerRef.current !== null) clearTimeout(resetTimerRef.current);
      resetTimerRef.current = setTimeout(() => {
        programmaticRef.current = false;
        resetTimerRef.current = null;
      }, 450);
    };

    if (
      typeof window !== "undefined" &&
      typeof window.requestAnimationFrame === "function"
    ) {
      frameRef.current = window.requestAnimationFrame(scroll);
    } else {
      scroll();
    }
  }, [enabled, smooth]);

  const onScroll = useCallback(() => {
    const element = viewportRef.current;
    if (!element) return;
    const distance =
      element.scrollHeight - element.scrollTop - element.clientHeight;
    const atBottom = distance <= BOTTOM_TOLERANCE;
    if (programmaticRef.current) {
      if (atBottom) {
        programmaticRef.current = false;
        pinnedRef.current = true;
      }
      return;
    }
    pinnedRef.current = atBottom;
  }, []);

  const onUserScroll = useCallback(() => {
    // Wheel/touch intent wins over a pending animation frame. A later scroll
    // event at the bottom re-arms following without any page-level scrolling.
    pinnedRef.current = false;
    cancel();
  }, [cancel]);

  useEffect(() => {
    if (!enabled) cancel();
  }, [cancel, enabled]);

  useEffect(() => cancel, [cancel]);

  return { viewportRef, follow, onScroll, onUserScroll, cancel };
}

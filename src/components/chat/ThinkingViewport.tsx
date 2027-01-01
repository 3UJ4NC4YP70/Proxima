"use client";

import { Brain } from "@phosphor-icons/react";
import { memo, useCallback, useEffect, useRef } from "react";
import { MODE_CONFIG, type ChatMode } from "@/lib/ai/modes";
import { formatThinkingElapsed, useThinkingElapsed } from "@/lib/chat/client/use-thinking-elapsed";

const FOLLOW_TOLERANCE_PX = 6;

export type ThinkingViewportProps = {
  /** Explicit public summary or progress text supplied by the backend. */
  text?: string;
  /** Answer style used for the waiting label; Fast never shows this viewport. */
  mode?: ChatMode;
  /** Collapse the details when the visible answer starts arriving. */
  hasAnswer?: boolean;
  streaming?: boolean;
};

/**
 * The visual thinking viewport. It owns only its local scroll position; chat
 * state and the rest of the conversation do not need to know about scrolling.
 */
export const ThinkingViewport = memo(function ThinkingViewport({
  text = "",
  mode,
  hasAnswer = false,
  streaming = true,
}: ThinkingViewportProps) {
  const scrollerRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<number | null>(null);
  const frameIsTimeoutRef = useRef(false);
  const followRef = useRef(true);

  const cancelScheduledFrame = useCallback(() => {
    if (frameRef.current === null) return;
    if (
      frameIsTimeoutRef.current ||
      typeof window.cancelAnimationFrame !== "function"
    ) {
      window.clearTimeout(frameRef.current);
    } else {
      window.cancelAnimationFrame(frameRef.current);
    }
    frameRef.current = null;
  }, []);

  const followLatest = useCallback(() => {
    frameRef.current = null;
    const scroller = scrollerRef.current;
    if (!scroller || !followRef.current) return;
    // Coalesce bursts into one scroll write per frame. In particular, do not
    // start a new smooth-scroll animation for every token: that queues
    // animations and makes long streams feel jittery.
    scroller.scrollTop = Math.max(
      0,
      scroller.scrollHeight - scroller.clientHeight,
    );
  }, []);

  const scheduleFollow = useCallback(() => {
    if (frameRef.current !== null) return;
    if (typeof window.requestAnimationFrame === "function") {
      frameIsTimeoutRef.current = false;
      frameRef.current = window.requestAnimationFrame(followLatest);
    } else {
      // jsdom and a few embedded browsers do not provide rAF. The fallback
      // keeps the same cleanup path without adding a dependency or timer loop.
      frameIsTimeoutRef.current = true;
      frameRef.current = window.setTimeout(followLatest, 16);
    }
  }, [followLatest]);

  useEffect(() => {
    if (!streaming || !text || hasAnswer) {
      cancelScheduledFrame();
      return;
    }
    scheduleFollow();
  }, [cancelScheduledFrame, hasAnswer, scheduleFollow, streaming, text]);

  useEffect(() => () => cancelScheduledFrame(), [cancelScheduledFrame]);

  const handleScroll = useCallback(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const distance =
      scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
    // A reader who scrolls up keeps their place. Returning to the bottom
    // explicitly re-enables following, including when no new token arrives.
    followRef.current = distance <= FOLLOW_TOLERANCE_PX;
    if (followRef.current) scheduleFollow();
  }, [scheduleFollow]);

  const elapsedMs = useThinkingElapsed(streaming && !hasAnswer && mode !== "fast");
  const elapsedLabel = formatThinkingElapsed(elapsedMs);

  if (!streaming || mode === "fast") return null;
  const hasText = Boolean(text.trim());
  const label = hasAnswer
    ? "Responding..."
    : mode
      ? `${MODE_CONFIG[mode].waiting}...`
      : "Thinking...";

  return (
    <section
      className={`thinking-viewport${hasAnswer ? " thinking-viewport--compact" : ""}`}
      role="status"
      aria-live="polite"
      aria-atomic="false"
      aria-label="Thinking activity"
      aria-busy={streaming}
    >
      <div className="thinking-viewport__header">
        <Brain className="thinking-viewport__icon" weight="bold" aria-hidden />
        <span className="thinking-viewport__label">{label}</span>
        <span className="thinking-viewport__elapsed" role="timer" aria-live="off">
          {elapsedLabel} elapsed
        </span>
        <span className="thinking-viewport__dot" aria-hidden="true" />
      </div>
      <div
        ref={scrollerRef}
        className="thinking-viewport__scroll"
        data-lenis-prevent
        role="region"
        aria-label="Thinking details"
        aria-hidden={hasAnswer || undefined}
        tabIndex={hasAnswer ? -1 : 0}
        onScroll={handleScroll}
      >
        {hasText ? (
          <p className="thinking-viewport__text">{text}</p>
        ) : (
          <div className="thinking-viewport__placeholder" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
        )}
      </div>
    </section>
  );
});

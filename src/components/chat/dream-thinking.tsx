"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { CaretDown, Sparkle } from "@phosphor-icons/react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { memo, useEffect, useId, useMemo, useRef, useState } from "react";
import { EASE } from "@/lib/motion/tokens";

export type DreamThinkingProps = {
  /** Explicit provider-owned public summary; never raw reasoning. */
  summary?: string;
  streaming: boolean;
  /** Session-only time from sending to the first answer word. */
  thoughtMs?: number;
  /** Whether the final answer has started, used to collapse an empty box. */
  hasAnswer?: boolean;
};

/** A quiet, theme-derived waiting surface and an expandable summary after reply. */
export const DreamThinking = memo(function DreamThinking({
  summary = "",
  streaming,
  thoughtMs,
  hasAnswer = false,
}: DreamThinkingProps) {
  const reduced = useReducedMotion();
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  const hasSummary = summary.length > 0;
  const expandedStream = streaming && (!hasAnswer || hasSummary);
  const canCollapse = thoughtMs !== undefined || hasSummary || !streaming;

  // Older messages and non-Dream status updates do not acquire a filler label.
  if (!streaming && thoughtMs === undefined && !hasSummary) return null;
  if (!expandedStream && !canCollapse) return null;

  const seconds = Math.max(1, Math.round((thoughtMs ?? 0) / 1000));

  if (expandedStream) {
    return (
      <section className="dream-thinking" aria-label="Reasoning summary">
        <DreamAmbience />
        <Sparkle className="dream-thinking__sparkle" weight="fill" aria-hidden />
        <div className="dream-thinking__body">
          {hasSummary ? (
            <DreamSummary text={summary} streaming reduced={Boolean(reduced)} />
          ) : (
            <div className="dream-thinking__waiting" aria-hidden>
              <span />
            </div>
          )}
        </div>
      </section>
    );
  }

  return (
    <section className="dream-thinking dream-thinking--collapsed">
      <button
        type="button"
        className="dream-thinking__toggle"
        aria-expanded={expanded}
        aria-controls={panelId}
        onClick={() => setExpanded((value) => !value)}
      >
        <Sparkle className="dream-thinking__toggle-sparkle" weight="fill" aria-hidden />
        <span>Thought for {seconds}s</span>
        <CaretDown
          className="dream-thinking__chevron"
          weight="bold"
          aria-hidden
        />
      </button>
      <AnimatePresence initial={false}>
        {expanded && (
          <m.div
            id={panelId}
            key="dream-summary"
            className="dream-thinking__expanded"
            initial={reduced ? { opacity: 1 } : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: "auto" }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, height: 0 }}
            transition={{ duration: reduced ? 0 : 0.28, ease: EASE }}
          >
            <div className="dream-thinking__body">
              {hasSummary ? (
                <DreamSummary text={summary} streaming={false} reduced={Boolean(reduced)} />
              ) : (
                // No summary is available from this provider. Keep the panel
                // visual and empty rather than inventing a status or thought.
                <div className="dream-thinking__waiting" aria-hidden>
                  <span />
                </div>
              )}
            </div>
          </m.div>
        )}
      </AnimatePresence>
    </section>
  );
});

function DreamAmbience() {
  return (
    <div className="dream-thinking__ambient" aria-hidden>
      <span className="dream-thinking__mist" />
      <span className="dream-thinking__shimmer" />
      <span className="dream-thinking__particles">
        <span />
        <span />
        <span />
      </span>
    </div>
  );
}

const DreamSummary = memo(function DreamSummary({
  text,
  streaming,
  reduced,
}: {
  text: string;
  streaming: boolean;
  reduced: boolean;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const lines = useMemo(() => text.split("\n"), [text]);

  // Scroll only the summary viewport. Never scroll the page or a parent Lenis
  // scroller when a new token arrives.
  useEffect(() => {
    const scroll = () => {
      const element = scrollRef.current;
      if (!element) return;
      const top = element.scrollHeight;
      if (typeof element.scrollTo === "function") {
        element.scrollTo({ top, behavior: reduced ? "auto" : "smooth" });
      } else {
        element.scrollTop = top;
      }
    };
    if (typeof window.requestAnimationFrame !== "function") {
      scroll();
      return;
    }
    const frame = window.requestAnimationFrame(scroll);
    return () => window.cancelAnimationFrame(frame);
  }, [text, reduced, streaming]);

  return (
    <div
      ref={scrollRef}
      className="dream-thinking__summary"
      data-lenis-prevent
      aria-live={streaming ? "off" : "polite"}
      aria-label="Provider reasoning summary"
    >
      {lines.map((line, index) => (
        <DreamLine
          key={index}
          line={line}
          age={lines.length - index - 1}
          reduced={reduced}
        />
      ))}
    </div>
  );
});

const DreamLine = memo(function DreamLine({
  line,
  age,
  reduced,
}: {
  line: string;
  age: number;
  reduced: boolean;
}) {
  const parts = useMemo(() => line.split(/(\s+)/).filter(Boolean), [line]);
  const opacity = reduced ? 1 : Math.max(0.32, 1 - age * 0.16);
  const blur = reduced ? 0 : Math.min(age * 0.25, 0.8);

  return (
    <p
      className="dream-thinking__line"
      style={{ opacity, filter: blur ? `blur(${blur}px)` : undefined }}
    >
      {parts.length > 0 ? (
        parts.map((part, index) => (
          <span className="dream-thinking__word" key={index}>
            {part}
          </span>
        ))
      ) : (
        <span className="dream-thinking__word"> </span>
      )}
    </p>
  );
});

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
  /** Provider-owned public summary, used when no opt-in reasoning is available. */
  summary?: string;
  /** Raw reasoning supplied only by the existing Settings → Show reasoning channel. */
  reasoning?: string;
  streaming: boolean;
  /** Session-only time from sending to the first answer word. */
  thoughtMs?: number;
  /** Whether the final answer has started, used to collapse an empty box. */
  hasAnswer?: boolean;
};

/** A quiet, theme-derived waiting surface and an expandable summary after reply. */
export const DreamThinking = memo(function DreamThinking({
  summary = "",
  reasoning = "",
  streaming,
  thoughtMs,
  hasAnswer = false,
}: DreamThinkingProps) {
  const reduced = useReducedMotion();
  const [expanded, setExpanded] = useState(false);
  const panelId = useId();
  // Opt-in reasoning takes precedence; public summaries remain the fallback.
  const hasReasoning = reasoning.trim().length > 0;
  const text = hasReasoning ? reasoning : summary;
  const hasText = text.trim().length > 0;
  const expandedStream = streaming && (!hasAnswer || hasText);
  const canCollapse = thoughtMs !== undefined || hasText || !streaming;

  // Once an answer starts, an empty reasoning panel must not collapse into a
  // timer or status label while the answer is still arriving.
  if (streaming && hasAnswer && !hasText) return null;
  // Older messages and non-Dream status updates do not acquire a filler label.
  if (!streaming && thoughtMs === undefined && !hasText) return null;
  if (!expandedStream && !canCollapse) return null;

  const hasThoughtTime = thoughtMs !== undefined;
  const seconds = hasThoughtTime ? Math.max(1, Math.round(thoughtMs / 1000)) : 0;

  if (expandedStream) {
    return (
      <section
        className="dream-thinking"
        aria-label={hasReasoning ? "Reasoning" : "Reasoning summary"}
      >
        <DreamAmbience />
        <Sparkle className="dream-thinking__sparkle" weight="fill" aria-hidden />
        <div className="dream-thinking__body">
          {hasText ? (
            <DreamSummary
              text={text}
              streaming
              reduced={Boolean(reduced)}
              label={hasReasoning ? "Reasoning text" : "Provider reasoning summary"}
            />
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
        <span>{hasThoughtTime ? `Thought for ${seconds}s` : "Reasoning"}</span>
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
              {hasText ? (
                <DreamSummary
                  text={text}
                  streaming={false}
                  reduced={Boolean(reduced)}
                  label={hasReasoning ? "Reasoning text" : "Provider reasoning summary"}
                />
              ) : (
                // No reasoning text is available from this provider. Keep the
                // panel visual and empty rather than inventing a status or thought.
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

const DREAM_LINE_WIDTH = 64;

/** Wrap long reasoning into readable lines while preserving every word. */
export function splitDreamLines(text: string): string[] {
  const paragraphs = text.replace(/\r\n?/g, "\n").split("\n");
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    let remaining = paragraph;
    if (remaining.length <= DREAM_LINE_WIDTH) {
      lines.push(remaining);
      continue;
    }

    while (remaining.length > DREAM_LINE_WIDTH) {
      const candidate = remaining.slice(0, DREAM_LINE_WIDTH + 1);
      // Prefer the last whitespace in the candidate; hard-wrap only a long word.
      const whitespace = candidate.match(/\s(?=\S*$)/);
      const breakAt = whitespace?.index ?? DREAM_LINE_WIDTH;
      const line = remaining.slice(0, breakAt).trimEnd();
      if (line) lines.push(line);
      remaining = remaining.slice(breakAt).trimStart();
    }
    lines.push(remaining);
  }

  return lines;
}

const DreamSummary = memo(function DreamSummary({
  text,
  streaming,
  reduced,
  label,
}: {
  text: string;
  streaming: boolean;
  reduced: boolean;
  label: string;
}) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const lines = useMemo(() => splitDreamLines(text), [text]);

  // Scroll only the reasoning viewport. Never scroll the page or a parent Lenis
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
      aria-label={label}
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

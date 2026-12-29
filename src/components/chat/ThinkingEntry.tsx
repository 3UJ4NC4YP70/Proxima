"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import {
  Brain,
  CaretDown,
  MagnifyingGlass,
  Wrench,
} from "@phosphor-icons/react";
import { AnimatePresence, m, useReducedMotion } from "motion/react";
import { memo, useEffect, useId } from "react";
import { useThinkingScroll } from "@/lib/chat/client/useThinkingScroll";
import {
  thinkingEntryLabel,
  type ThinkingEvent,
} from "@/lib/chat/client/thinkingEvents";
import { ThinkingViewport } from "./ThinkingViewport";

export type ThinkingEntryProps = {
  event: ThinkingEvent;
  expanded: boolean;
  onToggle: () => void;
  thoughtMs?: number;
  latencyMs?: number | null;
};

const icons = {
  thinking: Brain,
  search: MagnifyingGlass,
  tool: Wrench,
} as const;

/** One chronological row. Only its details scroll; the row itself never does. */
export const ThinkingEntry = memo(function ThinkingEntry({
  event,
  expanded,
  onToggle,
  thoughtMs,
  latencyMs,
}: ThinkingEntryProps) {
  const detailsId = useId();
  const reduced = useReducedMotion();
  const streaming = event.status === "streaming";
  const { viewportRef, follow, onScroll, onUserScroll } = useThinkingScroll({
    enabled: expanded && streaming,
  });

  useEffect(() => {
    if (expanded && streaming) follow();
  }, [event.text, expanded, follow, streaming]);

  const Icon = icons[event.kind];
  const label = thinkingEntryLabel(event, thoughtMs, latencyMs);

  return (
    <div
      className={`thinking-entry thinking-entry--${event.kind}`}
      data-kind={event.kind}
      data-status={event.status}
    >
      <button
        type="button"
        className="thinking-entry__toggle"
        aria-expanded={expanded}
        aria-controls={detailsId}
        onClick={(click) => {
          click.stopPropagation();
          onToggle();
        }}
      >
        <Icon className="thinking-entry__icon" weight="bold" aria-hidden />
        <span className="thinking-entry__label">{label}</span>
        <CaretDown
          className="thinking-entry__chevron"
          weight="bold"
          aria-hidden
        />
      </button>

      <AnimatePresence initial={false}>
        {expanded && (
          <m.div
            id={detailsId}
            key="thinking-entry-details"
            className="thinking-entry__details"
            initial={reduced ? { opacity: 1 } : { height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { height: 0, opacity: 0 }}
            transition={{
              duration: reduced ? 0 : 0.2,
              ease: [0.16, 1, 0.3, 1],
            }}
          >
            <ThinkingViewport
              ref={viewportRef}
              aria-label={`${label} details`}
              onScroll={onScroll}
              onWheel={onUserScroll}
              onTouchMove={onUserScroll}
            >
              <p className="thinking-entry__text">{event.text ?? ""}</p>
            </ThinkingViewport>
          </m.div>
        )}
      </AnimatePresence>
    </div>
  );
});

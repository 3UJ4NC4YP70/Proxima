"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { memo, useEffect, useRef, useState } from "react";
import type { ThinkingEvent } from "@/lib/chat/client/thinkingEvents";
import { ThinkingEntry } from "./ThinkingEntry";

export type ThinkingTimelineProps = {
  events: ThinkingEvent[];
  thoughtMs?: number;
  latencyMs?: number | null;
  className?: string;
};

/** Chronological, independently expandable activity rows. */
export const ThinkingTimeline = memo(function ThinkingTimeline({
  events,
  thoughtMs,
  latencyMs,
  className = "",
}: ThinkingTimelineProps) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const previousStatuses = useRef(new Map<string, ThinkingEvent["status"]>());

  useEffect(() => {
    const previous = previousStatuses.current;
    previousStatuses.current = new Map(
      events.map((event) => [event.id, event.status]),
    );
    setExpanded((current) => {
      const next = { ...current };
      let changed = false;
      for (const event of events) {
        if (!(event.id in next)) {
          next[event.id] = event.status === "streaming";
          changed = true;
        } else if (
          event.kind === "thinking" &&
          previous.get(event.id) === "streaming" &&
          event.status !== "streaming"
        ) {
          // A completed thought collapses smoothly unless the user explicitly
          // reopened it after it completed.
          next[event.id] = false;
          changed = true;
        }
      }
      return changed ? next : current;
    });
  }, [events]);

  return (
    <div
      className={`thinking-timeline ${className}`.trim()}
      aria-label="Thinking activity"
    >
      {events.map((event) => (
        <ThinkingEntry
          key={event.id}
          event={event}
          thoughtMs={thoughtMs}
          latencyMs={latencyMs}
          expanded={expanded[event.id] ?? event.status === "streaming"}
          onToggle={() =>
            setExpanded((current) => ({
              ...current,
              [event.id]: !(current[event.id] ?? event.status === "streaming"),
            }))
          }
        />
      ))}
    </div>
  );
});

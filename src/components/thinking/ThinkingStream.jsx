"use client";

import { forwardRef } from "react";
import ThinkingGradient from "./ThinkingGradient";
import ThinkingSummary from "./ThinkingSummary";
import ThinkingTimeline from "./ThinkingTimeline";

/** Scrollable public activity stream. No private reasoning is accepted here. */
export const ThinkingStream = forwardRef(function ThinkingStream(
  {
    activities = [],
    summary = "",
    text,
    streaming = true,
    hasAnswer = false,
    onScroll,
    onTextChange,
  },
  ref,
) {
  const hasText = typeof text === "string" && text.length > 0;
  const hasSummary = typeof summary === "string" && summary.trim().length > 0;
  const hasActivities = Array.isArray(activities) && activities.length > 0;
  const empty = !hasText && !hasSummary && !hasActivities;
  return (
    <div
      ref={ref}
      className="thinking-viewport__scroll"
      data-lenis-prevent
      role="region"
      aria-label="Thinking details"
      aria-hidden={hasAnswer || undefined}
      tabIndex={hasAnswer ? -1 : 0}
      onScroll={onScroll}
    >
      <div className="thinking-stream__content">
        <ThinkingSummary
          summary={hasText ? text : summary}
          streaming={streaming}
          onTextChange={onTextChange}
        />
        {!hasText && hasActivities ? <ThinkingTimeline activities={activities} /> : null}
        {empty ? <div className="thinking-viewport__placeholder" aria-hidden="true" /> : null}
      </div>
      {streaming && !hasAnswer ? <ThinkingGradient /> : null}
    </div>
  );
});

export default ThinkingStream;

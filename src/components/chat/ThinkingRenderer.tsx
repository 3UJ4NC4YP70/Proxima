"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { memo } from "react";
import { useThinkingStream } from "@/lib/chat/client/useThinkingStream";
import type {
  ThinkingEvent,
  ThinkingStreamMessage,
} from "@/lib/chat/client/thinkingEvents";
import { ThinkingTimeline } from "./ThinkingTimeline";

export type ThinkingRendererProps = {
  message?: ThinkingStreamMessage;
  events?: ThinkingEvent[];
  /** Convenience for consumers that already have a public summary string. */
  summary?: string;
  streaming?: boolean;
  hasAnswer?: boolean;
  thoughtMs?: number;
  latencyMs?: number | null;
  className?: string;
};

/**
 * Minimal inline thinking presentation. Raw `reasoning` is intentionally not
 * an input: this viewport only receives public summaries and real activity.
 */
export const ThinkingRenderer = memo(function ThinkingRenderer({
  message,
  events,
  summary,
  streaming,
  hasAnswer = false,
  thoughtMs,
  latencyMs,
  className = "",
}: ThinkingRendererProps) {
  const sourceMessage =
    message ??
    (summary !== undefined
      ? {
          reasoningSummary: summary,
          status: streaming ? ("streaming" as const) : undefined,
        }
      : undefined);
  const isStreaming = streaming ?? message?.status === "streaming";
  const stream = useThinkingStream({
    message: sourceMessage,
    events,
    streaming: isStreaming,
  });
  const quietWaiting =
    stream.events.length === 1 &&
    stream.events[0]?.kind === "thinking" &&
    !stream.events[0].text &&
    stream.events[0].status === "streaming";

  // Once prose starts, an empty waiting surface must not leave filler behind.
  if (!stream.events.length || (isStreaming && hasAnswer && quietWaiting))
    return null;

  return (
    <section
      className={`thinking-renderer ${className}`.trim()}
      aria-label="Thinking activity"
    >
      <ThinkingTimeline
        events={stream.events}
        thoughtMs={thoughtMs ?? message?.thoughtMs}
        latencyMs={latencyMs ?? message?.latencyMs}
      />
    </section>
  );
});

"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { useMemo } from "react";
import {
  thinkingEventsFromMessage,
  type ThinkingEvent,
  type ThinkingStreamMessage,
} from "./thinkingEvents";

export type UseThinkingStreamOptions = {
  message?: ThinkingStreamMessage;
  /** Reducer-owned events take precedence over legacy transient fields. */
  events?: ThinkingEvent[];
  /** Allows a quiet waiting placeholder without inventing progress text. */
  streaming?: boolean;
};

/**
 * Adapt the existing chat message/SSE state to the timeline. This hook does
 * not create thoughts or status messages; it only normalizes genuine events.
 */
export function useThinkingStream({
  message,
  events,
  streaming,
}: UseThinkingStreamOptions): {
  events: ThinkingEvent[];
  activeEvent?: ThinkingEvent;
  hasStreaming: boolean;
} {
  const messageKey = message?.thinkingEvents;
  const normalized = useMemo(() => {
    if (events?.length) return events;
    if (messageKey?.length) return messageKey;
    return thinkingEventsFromMessage({
      ...message,
      status:
        streaming === undefined
          ? message?.status
          : streaming
            ? "streaming"
            : message?.status === "streaming"
              ? undefined
              : message?.status,
      thinkingEvents: undefined,
    });
  }, [events, message, messageKey, streaming]);

  const activeEvent = normalized.findLast(
    (event) => event.status === "streaming",
  );
  return {
    events: normalized,
    activeEvent,
    hasStreaming: normalized.some((event) => event.status === "streaming"),
  };
}

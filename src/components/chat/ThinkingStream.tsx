"use client";

import { memo } from "react";
import type { ChatMode } from "@/lib/ai/modes";
import type { ThinkingSnapshot } from "@/lib/chat/client/chat-state";
import { ThinkingViewport } from "./ThinkingViewport";

export type ThinkingStreamProps = {
  /** Provider-owned public summary. Never pass raw private reasoning here. */
  summary?: string;
  /** An explicit public text stream for other chat surfaces. */
  text?: string;
  /** Real normalized activity from the shared thinking engine. */
  snapshot?: ThinkingSnapshot;
  /** Answer style; Fast intentionally has no thinking viewport. */
  mode?: ChatMode;
  /** True once visible answer text starts arriving. */
  hasAnswer?: boolean;
  streaming?: boolean;
};

/** Reusable public thinking stream for Agent, coding, and conversational modes. */
export const ThinkingStream = memo(function ThinkingStream({
  summary,
  text,
  snapshot,
  mode,
  hasAnswer = false,
  streaming = true,
}: ThinkingStreamProps) {
  if (!streaming || mode === "fast") return null;
  return (
    <ThinkingViewport
      text={snapshot ? undefined : text ?? summary}
      snapshot={snapshot}
      mode={mode}
      hasAnswer={hasAnswer}
      streaming={streaming}
    />
  );
});

"use client";

import { memo, type ComponentType } from "react";
import type { ChatMode } from "@/lib/ai/modes";
import { ThinkingViewport as ThinkingViewportComponent } from "@/components/thinking/ThinkingViewport";
import type { ThinkingSnapshot } from "@/lib/chat/client/chat-state";

type ThinkingViewportViewProps = {
  snapshot?: ThinkingSnapshot;
  text?: string;
  mode?: ChatMode;
  hasAnswer?: boolean;
  streaming?: boolean;
};

const ThinkingViewportView = ThinkingViewportComponent as unknown as ComponentType<ThinkingViewportViewProps>;

export type ThinkingViewportProps = {
  /** Explicit public summary or progress text supplied by the backend. */
  text?: string;
  /** Real normalized activity from the shared thinking engine. */
  snapshot?: ThinkingSnapshot;
  /** Answer style used for the waiting label; Fast never shows this viewport. */
  mode?: ChatMode;
  /** Answer text takes over the message bubble while the reply is streaming. */
  hasAnswer?: boolean;
  streaming?: boolean;
};

/** Compatibility entry point for existing chat surfaces. */
export const ThinkingViewport = memo(function ThinkingViewport({
  text = "",
  snapshot,
  mode,
  hasAnswer = false,
  streaming = true,
}: ThinkingViewportProps) {
  const complete = snapshot?.status === "complete";
  if ((!streaming && !complete) || mode === "fast") return null;

  return (
    <ThinkingViewportView
      snapshot={snapshot}
      text={snapshot ? undefined : text}
      mode={mode}
      hasAnswer={hasAnswer}
      streaming={streaming || complete}
    />
  );
});

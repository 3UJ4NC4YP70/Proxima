"use client";

import { memo } from "react";
import type { ChatMode } from "@/lib/ai/modes";
import { ThinkingViewport } from "./ThinkingViewport";

const EXPLICIT_ACTIVITY_PATTERNS = [
  /^\$ \S/,
  /^Writing file \d+ of \d+: \S/,
  /^Continuing \S+\.[A-Za-z0-9]+…$/,
  /^Fixing the format of .+ before continuing…$/,
  /^Step \d+ of \d+: \S/,
  /^Analyzing command output…$/,
  /^Verifying & summarizing final answer…$/,
  /^Coding Agent · real Linux workspace ready$/,
  /^Saved (?:step \d+\/\d+|the file)\./,
  /^(?:Step|The file) timed out\./,
] as const;

/**
 * Return only known, user-visible backend progress. Generic status prose,
 * waking messages, and configuration notices stay out of the thinking stream.
 */
export function explicitThinkingActivity(message?: string): string | undefined {
  if (!message) return undefined;
  const value = message.trim();
  if (!value) return undefined;
  return EXPLICIT_ACTIVITY_PATTERNS.some((pattern) => pattern.test(value))
    ? value
    : undefined;
}

/** Combine public content without ever reading the opt-in private reasoning field. */
export function thinkingStreamText(
  summary?: string,
  activity?: string,
): string {
  const publicSummary = summary?.trim() ? summary : "";
  const progress = activity?.trim() ? activity : "";
  if (!publicSummary) return progress;
  if (!progress) return publicSummary;
  return `${publicSummary}\n\n${progress}`;
}

export type ThinkingStreamProps = {
  /** Provider-owned public summary. Never pass raw private reasoning here. */
  summary?: string;
  /** An explicitly supported, server-redacted progress message. */
  activity?: string;
  /** An explicit public text stream for other chat surfaces. */
  text?: string;
  /** Answer style; Fast intentionally has no thinking viewport. */
  mode?: ChatMode;
  /** True once visible answer text starts arriving. */
  hasAnswer?: boolean;
  streaming?: boolean;
};

/** Reusable public thinking stream for Agent, coding, and conversational modes. */
export const ThinkingStream = memo(function ThinkingStream({
  summary,
  activity,
  text,
  mode,
  hasAnswer = false,
  streaming = true,
}: ThinkingStreamProps) {
  if (!streaming || mode === "fast") return null;
  const content = text ?? thinkingStreamText(summary, activity);
  return (
    <ThinkingViewport
      text={content}
      mode={mode}
      hasAnswer={hasAnswer}
      streaming={streaming}
    />
  );
});

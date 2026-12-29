"use client";

import { Brain } from "@phosphor-icons/react";
import { memo } from "react";

/**
 * Return text only for operations that are safe to show as public activity.
 * Generic planning/waking prose is deliberately ignored.
 */
export function explicitThinkingActivity(message?: string): string | undefined {
  if (!message) return undefined;
  const isCommand = message.startsWith("$ ");
  const isFileOperation =
    /^Writing file \d+ of \d+: \S/.test(message) ||
    /^Continuing \S+\.[A-Za-z0-9]+…$/.test(message);
  return isCommand || isFileOperation ? message : undefined;
}

export type InlineThinkingProps = {
  /** Provider-owned public summary. Never pass raw reasoning here. */
  summary?: string;
  /** An explicit, server-redacted command or file operation. */
  activity?: string;
  streaming?: boolean;
};

/** A compact inline thinking indicator with softly faded streamed text. */
export const InlineThinking = memo(function InlineThinking({
  summary,
  activity,
  streaming = true,
}: InlineThinkingProps) {
  if (!streaming) return null;
  const text = summary?.trim() ? summary : activity;

  return (
    <div
      className="inline-thinking"
      role="status"
      aria-live="polite"
      aria-label="Thinking activity"
    >
      <div className="inline-thinking__header">
        <Brain className="inline-thinking__icon" weight="bold" aria-hidden />
        <span className="inline-thinking__label">Thinking...</span>
      </div>
      {text ? (
        <div
          className="inline-thinking__viewport"
          data-lenis-prevent
          role="region"
          aria-label="Thinking details"
          tabIndex={0}
        >
          <p key={text} className="inline-thinking__text">
            {text}
          </p>
        </div>
      ) : null}
    </div>
  );
});

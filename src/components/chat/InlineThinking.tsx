"use client";

// Kept as a small compatibility export for existing chat surfaces. New code
// should use ThinkingStream directly; both names share the same implementation.
export {
  ThinkingStream as InlineThinking,
  explicitThinkingActivity,
  thinkingStreamText,
} from "./ThinkingStream";
export type { ThinkingStreamProps as InlineThinkingProps } from "./ThinkingStream";

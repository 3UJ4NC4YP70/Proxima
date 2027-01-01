import { formatThinkingDuration } from "./ThinkingUtils.js";

export function thinkingAccessibilityProps({ busy = true, label = "Thinking activity" } = {}) {
  return {
    role: "status",
    "aria-live": "polite",
    "aria-atomic": "false",
    "aria-busy": busy,
    "aria-label": label,
  };
}

export function thinkingReducedMotion() {
  return typeof globalThis.matchMedia === "function"
    ? globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches
    : false;
}

export function thinkingAnnouncement(status, elapsedMs = 0) {
  if (status === "complete") return `Thought for ${formatThinkingDuration(elapsedMs)}`;
  if (status === "responding") return "Responding";
  if (status === "cancelled") return "Thinking stopped";
  if (status === "error") return "Thinking could not continue";
  return "Thinking";
}

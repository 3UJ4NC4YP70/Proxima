/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * CompletionConnector — derives the viewport's completion state and the single
 * piece of completion copy the UI shows: “Thought for X seconds”. It owns the
 * duration formatting and the status→announcement mapping so the render layer
 * never has to know about elapsed-time arithmetic.
 */
import { formatCognitionDuration } from "./SharedHelpers.js";

/** The only completion copy: a quiet, natural duration summary. */
export function cognitionAnnouncement(status, elapsedMs = 0) {
  if (status === "complete") return `Thought for ${formatCognitionDuration(elapsedMs)}`;
  if (status === "responding") return "Responding";
  if (status === "cancelled") return "Thinking stopped";
  if (status === "error") return "Thinking could not continue";
  return "Thinking";
}

/** True when a snapshot represents a finished (non-error) run. */
export function isCognitionComplete(snapshot) {
  return Boolean(snapshot) && snapshot.status === "complete";
}

/** True when a snapshot is still actively working. */
export function isCognitionActive(snapshot) {
  if (!snapshot) return false;
  return snapshot.status === "thinking" || snapshot.status === "responding";
}

/**
 * Build the final completion payload for a finished session. Kept separate
 * from the snapshot so the viewport can render it without recomputing.
 */
export function buildCompletion(snapshot) {
  const elapsedMs = snapshot?.elapsedMs ?? 0;
  return {
    status: "complete",
    elapsedMs,
    announcement: cognitionAnnouncement("complete", elapsedMs),
  };
}

/** Class wrapper for callers that prefer an object-oriented API. */
export class CompletionConnector {
  announcement(status, elapsedMs) {
    return cognitionAnnouncement(status, elapsedMs);
  }

  isComplete(snapshot) {
    return isCognitionComplete(snapshot);
  }

  isActive(snapshot) {
    return isCognitionActive(snapshot);
  }

  build(snapshot) {
    return buildCompletion(snapshot);
  }
}

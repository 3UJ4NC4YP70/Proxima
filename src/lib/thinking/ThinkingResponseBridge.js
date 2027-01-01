import { thinkingActivityFromAgentStep } from "./ThinkingAgentBridge.js";
import { thinkingActivityFromStatus } from "./ThinkingActivityDetector.js";
import { thinkingActivityForCode } from "./ThinkingCodeBridge.js";
import { thinkingActivityForFile } from "./ThinkingFileBridge.js";
import { thinkingActivityForImage } from "./ThinkingImageBridge.js";
import { thinkingActivityForSearch } from "./ThinkingSearchBridge.js";
import { thinkingActivityForTool } from "./ThinkingToolBridge.js";
import {
  normalizeThinkingActivity,
  normalizeThinkingSummaryChunk,
  safeThinkingLabel,
} from "./ThinkingUtils.js";

export { thinkingActivityForFile } from "./ThinkingFileBridge.js";
export { thinkingActivityForTool } from "./ThinkingToolBridge.js";
export { thinkingActivityFromStatus } from "./ThinkingActivityDetector.js";

/** Create a safe activity for server execution hooks. */
export function createThinkingActivity(input) {
  return normalizeThinkingActivity(input);
}

function activityResult(activity) {
  return activity ? { type: "activity", activity } : null;
}

/**
 * Convert existing SSE events into the internal event contract. Raw reasoning
 * is an explicit ignored event; only provider-owned public summaries survive.
 */
export function normalizeThinkingEvent(event) {
  if (!event || typeof event !== "object") return null;
  const name = event.event ?? event.type;
  const data = event.data && typeof event.data === "object" ? event.data : event;

  if (name === "thinking-activity") {
    return activityResult(normalizeThinkingActivity(data.activity ?? data));
  }
  if (name === "status") {
    const activity = thinkingActivityFromStatus(data.message, data);
    return activity
      ? { type: "activity", activity }
      : { type: "status", state: data.state };
  }
  // Only the server's explicit public-summary event crosses the SSE boundary.
  // A legacy/raw reasoning-summary delta is not proof that its text is public.
  if (name === "thinking-summary") {
    const text = normalizeThinkingSummaryChunk(data.text);
    return text ? { type: "summary", text } : null;
  }
  if (name === "reasoning" || name === "reasoning-summary") return { type: "ignored" };
  if (name === "token") return { type: "respond" };
  if (name === "done") {
    return {
      type: "complete",
      elapsedMs: Number.isFinite(data.thinkingMs) ? data.thinkingMs : undefined,
      endedAt: Number.isFinite(data.endedAt) ? data.endedAt : undefined,
    };
  }
  if (name === "error") {
    return { type: "error", code: safeThinkingLabel(data.code, 64), error: true };
  }
  if (name === "tool-call" || name === "tool") {
    return activityResult(
      thinkingActivityForTool(data.toolName, data.callId ?? data.toolId, data.phase ?? data.status),
    );
  }
  if (name === "agent-step") {
    return activityResult(
      thinkingActivityFromAgentStep(data.step ?? data, data.index ?? 0, data.total ?? 0),
    );
  }
  if (name === "search") {
    return activityResult(
      thinkingActivityForSearch(data.phase ?? data.status, data.source === true),
    );
  }
  if (name === "file" || name === "file-preview") {
    const path = data.path ?? data.fileId;
    if (typeof path !== "string") return null;
    return activityResult(
      thinkingActivityForFile(path, data.phase ?? data.status ?? (data.text ? "progress" : "completed"), data.reading),
    );
  }
  if (name === "code") {
    return activityResult(
      thinkingActivityForCode(data.phase ?? data.status, data.fileId ?? data.id ?? "code"),
    );
  }
  if (name === "image") {
    return activityResult(
      thinkingActivityForImage(data.phase ?? data.status, data.imageId ?? data.id ?? "image"),
    );
  }
  if (name === "agent-approval" || name === "coding-continue" || name === "agent-continue") {
    return { type: "status", state: "thinking" };
  }

  // Already-normalized events are accepted for tests and non-SSE callers.
  if (name === "activity") {
    return activityResult(normalizeThinkingActivity(event.activity ?? data));
  }
  if (name === "summary") {
    const text = normalizeThinkingSummaryChunk(event.text ?? data.text);
    return text ? { type: "summary", text } : null;
  }
  if (["start", "respond", "complete", "error", "cancel"].includes(name)) {
    return { ...event, type: name };
  }
  return { type: "ignored" };
}

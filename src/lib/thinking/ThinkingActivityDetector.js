import { thinkingActivityForFile } from "./ThinkingFileBridge.js";
import { thinkingActivityForTool } from "./ThinkingToolBridge.js";
import {
  createThinkingActivityId,
  normalizeThinkingActivity,
  safeThinkingLabel,
} from "./ThinkingUtils.js";

function activity(id, kind, label, status = "progress", toolId) {
  return normalizeThinkingActivity({
    id: createThinkingActivityId(id, kind, label),
    kind,
    label,
    status,
    ...(toolId ? { toolId } : {}),
  });
}

/**
 * Recognize only statuses emitted by real Proxima execution paths. Labels are
 * fixed public phrases: commands, paths, step titles, and other raw status
 * prose are used only for matching or opaque id hashing, never rendered.
 */
function statusActivity(message, context = {}) {
  const value = safeThinkingLabel(message, 240);
  if (!value) return null;
  if (
    /^(?:Waking|Please wait)/i.test(value) ||
    /not configured|requires signing in|unavailable/i.test(value)
  ) {
    return null;
  }
  if (/^Planning\b/i.test(value)) {
    return activity(context.id ?? "planning", "plan", "Preparing the task", "started");
  }
  if (/^Writing file\b/i.test(value)) {
    return thinkingActivityForFile(context.filePath ?? value, "started");
  }
  if (/^(?:Continuing|Fixing the format)\b/i.test(value)) {
    if (typeof context.filePath === "string" && context.filePath) {
      return thinkingActivityForFile(context.filePath, "progress");
    }
    return activity(context.id ?? "code-progress", "code", "Writing code", "progress", context.fileId);
  }
  if (/^Step \d+ of \d+:/i.test(value)) {
    // Plain status prose is not enough: generic model milestones are not
    // execution events. Real agent steps carry a durable step id.
    if (typeof context.stepId !== "string" || !context.stepId) return null;
    if (typeof context.toolName === "string") {
      return thinkingActivityForTool(
        context.toolName,
        context.toolCallId ?? context.stepId,
        "started",
      );
    }
    return activity(
      context.stepId,
      "process",
      "Processing information",
      "progress",
      context.stepId,
    );
  }
  if (/^\$\s+\S/.test(value)) {
    return thinkingActivityForTool("shell_exec", context.toolId ?? value, "started");
  }
  if (/^Analyzing command output/i.test(value)) {
    return activity(context.id ?? "command-output", "process", "Processing information", "progress");
  }
  if (/^(?:Verifying|Completing the task)/i.test(value)) {
    return activity(context.id ?? "verification", "verify", "Verifying results", "progress");
  }
  if (/^Saved\b/i.test(value)) {
    return activity(context.id ?? "saved", "process", "Processing information", "completed");
  }
  if (/^(?:Step timed out|The file timed out)/i.test(value)) {
    return activity(context.id ?? "timeout", "process", "Processing information", "failed");
  }
  if (/^Coding Agent · real Linux workspace ready/i.test(value)) {
    return activity(context.id ?? "workspace", "plan", "Preparing the task", "started");
  }
  return null;
}

/** Attach the server-provided stable id when status and activity events are paired. */
export function thinkingActivityFromStatus(message, context = {}) {
  const activity = statusActivity(message, context);
  if (!activity || !context.activityId) return activity;
  return normalizeThinkingActivity({ ...activity, id: context.activityId });
}

/** Provider deltas are activity signals only; reasoning text is never returned. */
export function thinkingActivityFromProviderDelta(delta, context = {}) {
  if (!delta || typeof delta !== "object") return null;
  if (delta.type === "activity") {
    return activity(context.id ?? "provider-activity", "process", "Processing information", "progress");
  }
  return null;
}

export function detectThinkingActivity(event) {
  if (!event || typeof event !== "object") return null;
  const name = event.event ?? event.type;
  const data = event.data && typeof event.data === "object" ? event.data : event;
  if (name === "thinking-activity") {
    return normalizeThinkingActivity(data.activity ?? data);
  }
  if (name === "status") return thinkingActivityFromStatus(data.message, data);
  if (name === "activity") return thinkingActivityFromProviderDelta(data, data);
  return null;
}

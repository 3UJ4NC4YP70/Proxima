/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * ActivityResolver — converts raw SSE/AI events into the internal Cognition
 * event contract. It is the single normalisation boundary between the wire
 * and the orchestrator.
 *
 * Private reasoning is an explicit ignored event. Only provider-owned public
 * summaries and whitelisted, argument-free activities survive. Tool names,
 * commands, paths and step titles are used only for matching or opaque id
 * hashing — never rendered.
 */
import { thinkingActivityForTool as toolActivity } from "./ToolConnector.js";
import { thinkingActivityForFile as fileActivity } from "./DocumentConnector.js";
import { thinkingActivityForCode as codeActivity } from "./CodeConnector.js";
import { thinkingActivityForImage as imageActivity } from "./MediaConnector.js";
import { thinkingActivityForSearch as searchActivity } from "./SearchConnector.js";
import { thinkingActivityFromAgentStep as agentStepActivity } from "./AgentConnector.js";
import {
  normalizeCognitionActivity,
  normalizeCognitionSummaryChunk,
  safeCognitionLabel,
} from "./SharedHelpers.js";

export { thinkingActivityForFile } from "./DocumentConnector.js";
export { thinkingActivityForTool } from "./ToolConnector.js";

/** Attach the server-provided stable id when status and activity events are paired. */
export function thinkingActivityFromStatus(message, context = {}) {
  const activity = resolveStatusActivity(message, context);
  if (!activity || !context.activityId) return activity;
  return normalizeCognitionActivity({ ...activity, id: context.activityId });
}

/** Create a safe activity for server execution hooks. */
export function createCognitionActivity(input) {
  return normalizeCognitionActivity(input);
}

function activityResult(activity) {
  return activity ? { type: "activity", activity } : null;
}

/**
 * Convert an existing SSE event into the internal event contract. Raw
 * reasoning is an explicit ignored event; only provider-owned public
 * summaries survive.
 */
export function normalizeCognitionEvent(event) {
  if (!event || typeof event !== "object") return null;
  const name = event.event ?? event.type;
  const data = event.data && typeof event.data === "object" ? event.data : event;

  if (name === "thinking-activity") {
    return activityResult(normalizeCognitionActivity(data.activity ?? data));
  }
  if (name === "status") {
    const activity = resolveStatusActivity(data.message, data);
    return activity
      ? { type: "activity", activity }
      : { type: "status", state: data.state };
  }
  // Only the server's explicit public-summary event crosses the SSE boundary.
  if (name === "thinking-summary") {
    const text = normalizeCognitionSummaryChunk(data.text);
    return text ? { type: "summary", text } : null;
  }
  // Reasoning fallback: when the provider emits no public summary, the raw
  // reasoning stream is forwarded so the viewport is never empty.
  if (name === "thinking-reasoning") {
    const text = normalizeCognitionSummaryChunk(data.text);
    return text ? { type: "reasoning", text } : null;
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
    return { type: "error", code: safeCognitionLabel(data.code, 64), error: true };
  }
  if (name === "tool-call" || name === "tool") {
    return activityResult(
      toolActivity(data.toolName, data.callId ?? data.toolId, data.phase ?? data.status),
    );
  }
  if (name === "agent-step") {
    return activityResult(
      agentStepActivity(data.step ?? data, data.index ?? 0, data.total ?? 0),
    );
  }
  if (name === "search") {
    return activityResult(
      searchActivity(data.phase ?? data.status, data.source === true),
    );
  }
  if (name === "file" || name === "file-preview") {
    const path = data.path ?? data.fileId;
    if (typeof path !== "string") return null;
    return activityResult(
      fileActivity(path, data.phase ?? data.status ?? (data.text ? "progress" : "completed"), data.reading),
    );
  }
  if (name === "code") {
    return activityResult(
      codeActivity(data.phase ?? data.status, data.fileId ?? data.id ?? "code"),
    );
  }
  if (name === "image") {
    return activityResult(
      imageActivity(data.phase ?? data.status, data.imageId ?? data.id ?? "image"),
    );
  }
  if (name === "agent-approval" || name === "coding-continue" || name === "agent-continue") {
    return { type: "status", state: "thinking" };
  }

  // Already-normalized events are accepted for tests and non-SSE callers.
  if (name === "activity") {
    return activityResult(normalizeCognitionActivity(event.activity ?? data));
  }
  if (name === "summary") {
    const text = normalizeCognitionSummaryChunk(event.text ?? data.text);
    return text ? { type: "summary", text } : null;
  }
  if (["start", "respond", "complete", "error", "cancel"].includes(name)) {
    return { ...event, type: name };
  }
  return { type: "ignored" };
}

/**
 * Recognise only statuses emitted by real Proxima execution paths. Labels are
 * fixed public phrases: commands, paths, step titles and other raw status
 * prose are used only for matching or opaque id hashing, never rendered.
 */
function resolveStatusActivity(message, context = {}) {
  const value = safeCognitionLabel(message, 240);
  if (!value) return null;
  if (
    /^(?:Waking|Please wait)/i.test(value) ||
    /not configured|requires signing in|unavailable/i.test(value)
  ) {
    return null;
  }
  if (/^Planning\b/i.test(value)) {
    return makeActivity(context.id ?? "planning", "plan", "Preparing the task", "started");
  }
  if (/^Writing file\b/i.test(value)) {
    return fileActivity(context.filePath ?? value, "started");
  }
  if (/^(?:Continuing|Fixing the format)\b/i.test(value)) {
    if (typeof context.filePath === "string" && context.filePath) {
      return fileActivity(context.filePath, "progress");
    }
    return makeActivity(context.id ?? "code-progress", "code", "Writing code", "progress", context.fileId);
  }
  if (/^Step \d+ of \d+:/i.test(value)) {
    // Plain status prose is not enough: generic model milestones are not
    // execution events. Real agent steps carry a durable step id.
    if (typeof context.stepId !== "string" || !context.stepId) return null;
    if (typeof context.toolName === "string") {
      return toolActivity(context.toolName, context.toolCallId ?? context.stepId, "started");
    }
    return makeActivity(
      context.stepId,
      "process",
      "Processing information",
      "progress",
      context.stepId,
    );
  }
  if (/^\$\s+\S/.test(value)) {
    return toolActivity("shell_exec", context.toolId ?? value, "started");
  }
  if (/^Analyzing command output/i.test(value)) {
    return makeActivity(context.id ?? "command-output", "process", "Processing information", "progress");
  }
  if (/^(?:Verifying|Completing the task)/i.test(value)) {
    return makeActivity(context.id ?? "verification", "verify", "Verifying results", "progress");
  }
  if (/^Saved\b/i.test(value)) {
    return makeActivity(context.id ?? "saved", "process", "Completing operations", "completed");
  }
  if (/^(?:Step timed out|The file timed out)/i.test(value)) {
    return makeActivity(context.id ?? "timeout", "process", "Processing information", "failed");
  }
  if (/^Coding Agent · real Linux workspace ready/i.test(value)) {
    return makeActivity(context.id ?? "workspace", "plan", "Preparing the task", "started");
  }
  return null;
}

function makeActivity(id, kind, label, status, toolId) {
  return normalizeCognitionActivity({
    id,
    kind,
    label,
    status,
    ...(toolId ? { toolId } : {}),
  });
}

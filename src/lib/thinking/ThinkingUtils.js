export const THINKING_ACTIVITY_KINDS = Object.freeze([
  "request",
  "plan",
  "search",
  "source",
  "file",
  "process",
  "code",
  "tool",
  "image",
  "verify",
  "summary",
]);

export const THINKING_ACTIVITY_STATUSES = Object.freeze([
  "started",
  "progress",
  "completed",
  "failed",
  "paused",
]);

export const MAX_THINKING_ACTIVITIES = 40;

/** The only labels accepted from an external activity event. */
export const THINKING_ACTIVITY_LABELS = Object.freeze([
  "Preparing the task",
  "Processing information",
  "Verifying results",
  "Writing code",
  "Executing tools",
  "Inspecting sources",
  "Searching the web",
  "Reading files",
  "Generating images",
]);

const PUBLIC_LABELS = new Set(THINKING_ACTIVITY_LABELS);

export function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

/** Keep labels short, single-line, and free of control characters. */
export function safeThinkingLabel(value, maximum = 180) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maximum);
}

/** Public summaries may contain line breaks, but never raw reasoning fields. */
export function normalizeThinkingSummary(value, maximum = 2_000) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim()
    .slice(0, maximum);
}

/** Sanitize a summary chunk while preserving meaningful leading/trailing spaces. */
export function normalizeThinkingSummaryChunk(value, maximum = 2_000) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .slice(0, Math.max(1, maximum));
}

/** Append a provider summary chunk without trimming meaningful inner spaces. */
export function appendThinkingSummary(current, chunk, maximum = 2_000) {
  const previous = typeof current === "string" ? current : "";
  const next = normalizeThinkingSummaryChunk(chunk, maximum);
  if (!next) return previous;
  return `${previous}${next}`.slice(0, Math.max(1, maximum));
}

/** Stable non-sensitive ids for deduplication without putting text in an id. */
export function createThinkingActivityId(...parts) {
  const source = parts
    .filter((part) => typeof part === "string" && part.length > 0)
    .join(":")
    .slice(0, 240);
  let hash = 2_166_136_261;
  for (let index = 0; index < source.length; index += 1) {
    hash ^= source.charCodeAt(index);
    hash = Math.imul(hash, 16_777_619);
  }
  return `activity-${(hash >>> 0).toString(36)}`;
}

/**
 * Whitelist the public activity shape. Arguments, output, prompts, commands,
 * credentials, and reasoning fields are deliberately not copied.
 */
export function normalizeThinkingActivity(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const label = safeThinkingLabel(input.label);
  // Arbitrary provider text must never become a visible activity label.
  if (!PUBLIC_LABELS.has(label)) return null;
  const kind = THINKING_ACTIVITY_KINDS.includes(input.kind) ? input.kind : "process";
  const status = THINKING_ACTIVITY_STATUSES.includes(input.status) ? input.status : "progress";
  const toolId =
    typeof input.toolId === "string" && input.toolId.trim()
      ? input.toolId.trim().slice(0, 120)
      : undefined;
  const toolName =
    typeof input.toolName === "string" && input.toolName.trim()
      ? safeThinkingLabel(input.toolName, 80)
      : undefined;
  const at = Number.isFinite(input.at) ? input.at : undefined;
  const id =
    typeof input.id === "string" && input.id.trim()
      ? input.id.trim().slice(0, 160)
      : createThinkingActivityId(kind, toolId ?? "", toolName ?? "", label);
  return {
    id,
    kind,
    label,
    status,
    ...(toolId ? { toolId } : {}),
    ...(toolName ? { toolName } : {}),
    ...(at !== undefined ? { at } : {}),
  };
}

/** Strip internal tool metadata at the browser/server trust boundary. */
export function sanitizePublicThinkingActivity(input) {
  const activity = normalizeThinkingActivity(input);
  if (!activity) return null;
  return {
    id: activity.id,
    kind: activity.kind,
    label: activity.label,
    status: activity.status,
  };
}

/**
 * Append or update an activity. A tool keeps one row while it is running;
 * distinct tool calls remain visible concurrently. Exact duplicates are ignored.
 */
export function appendThinkingActivity(
  activities,
  input,
  maximum = MAX_THINKING_ACTIVITIES,
) {
  const activity = normalizeThinkingActivity(input);
  if (!activity || !Array.isArray(activities)) return activities;
  const duplicate = activities.some(
    (item) =>
      item.id === activity.id &&
      item.label === activity.label &&
      item.status === activity.status,
  );
  if (duplicate) return activities;
  const index = activities.findIndex((item) => item.id === activity.id);
  const next =
    index >= 0
      ? activities.map((item, itemIndex) => (itemIndex === index ? activity : item))
      : [...activities, activity];
  return next.slice(-Math.max(1, maximum));
}

export function dedupeThinkingActivities(activities, maximum = MAX_THINKING_ACTIVITIES) {
  return (Array.isArray(activities) ? activities : []).reduce(
    (result, activity) => appendThinkingActivity(result, activity, maximum),
    [],
  );
}

/** Compact elapsed label retained for compatibility with existing chat tests. */
export function formatThinkingElapsed(milliseconds) {
  const seconds = Math.max(
    0,
    Math.floor((Number.isFinite(milliseconds) ? milliseconds : 0) / 1000),
  );
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${String(seconds % 60).padStart(2, "0")}s`;
}

/** Natural completion copy: “Thought for 12 seconds”. */
export function formatThinkingDuration(milliseconds) {
  const seconds = Math.max(
    0,
    Math.floor((Number.isFinite(milliseconds) ? milliseconds : 0) / 1000),
  );
  if (seconds < 60) return `${seconds} ${seconds === 1 ? "second" : "seconds"}`;
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  const minuteLabel = `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  if (remainder === 0) return minuteLabel;
  return `${minuteLabel} ${remainder} ${remainder === 1 ? "second" : "seconds"}`;
}

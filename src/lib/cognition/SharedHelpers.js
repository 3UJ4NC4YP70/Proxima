/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * SharedHelpers — the single source of truth for the Cognition system's
 * pure utilities: label sanitising, activity/summary normalisation, stable
 * non-sensitive ids, duration formatting and small math helpers.
 *
 * Everything here is side-effect free and safe to share between the server
 * event pipeline and the browser render layer. No private reasoning, prompts,
 * tool arguments or credentials ever pass through these functions.
 */

/** The activity kinds the viewport is allowed to render. */
export const COGNITION_ACTIVITY_KINDS = Object.freeze([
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

/** The lifecycle statuses an activity may carry. */
export const COGNITION_ACTIVITY_STATUSES = Object.freeze([
  "started",
  "progress",
  "completed",
  "failed",
  "paused",
]);

/** Hard cap on retained activities per session. */
export const MAX_COGNITION_ACTIVITIES = 40;

/** The only labels accepted from an external activity event. */
export const COGNITION_ACTIVITY_LABELS = Object.freeze([
  "Understanding the request",
  "Preparing the task",
  "Searching the web",
  "Inspecting sources",
  "Reading documents",
  "Processing information",
  "Writing code",
  "Executing tools",
  "Generating images",
  "Verifying results",
  "Completing operations",
]);

const PUBLIC_LABELS = new Set(COGNITION_ACTIVITY_LABELS);

/** Clamp a number into an inclusive range. */
export function clamp(value, minimum, maximum) {
  return Math.min(maximum, Math.max(minimum, value));
}

/** True for a finite number. */
export function isFiniteNumber(value) {
  return typeof value === "number" && Number.isFinite(value);
}

/**
 * Keep labels short, single-line and free of control characters. Used for
 * every piece of text that may reach the viewport so nothing untrusted can
 * inject markup or layout-breaking sequences.
 */
export function safeCognitionLabel(value, maximum = 180) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, maximum);
}

/**
 * Public summaries may contain line breaks but never raw reasoning fields.
 * Control characters are stripped and the result is trimmed and bounded.
 */
export function normalizeCognitionSummary(value, maximum = 2_000) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .trim()
    .slice(0, maximum);
}

/**
 * Sanitize a streaming summary chunk while preserving meaningful inner
 * spaces (a chunk can legitimately start or end with a space).
 */
export function normalizeCognitionSummaryChunk(value, maximum = 2_000) {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "")
    .slice(0, Math.max(1, maximum));
}

/** Append a summary chunk without trimming meaningful inner spaces. */
export function appendCognitionSummary(current, chunk, maximum = 2_000) {
  const previous = typeof current === "string" ? current : "";
  const next = normalizeCognitionSummaryChunk(chunk, maximum);
  if (!next) return previous;
  return `${previous}${next}`.slice(0, Math.max(1, maximum));
}

/**
 * Stable, non-sensitive id for deduplication. The id never contains the
 * label text itself — only a hash of the supplied parts — so activity rows
 * can be matched without leaking their wording.
 */
export function createCognitionActivityId(...parts) {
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
 * credentials and reasoning fields are deliberately never copied — only the
 * id, kind, label, status and opaque tool identifiers survive.
 */
export function normalizeCognitionActivity(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const label = safeCognitionLabel(input.label);
  // Arbitrary provider text must never become a visible activity label.
  if (!PUBLIC_LABELS.has(label)) return null;
  const kind = COGNITION_ACTIVITY_KINDS.includes(input.kind)
    ? input.kind
    : "process";
  const status = COGNITION_ACTIVITY_STATUSES.includes(input.status)
    ? input.status
    : "progress";
  const toolId =
    typeof input.toolId === "string" && input.toolId.trim()
      ? input.toolId.trim().slice(0, 120)
      : undefined;
  const toolName =
    typeof input.toolName === "string" && input.toolName.trim()
      ? safeCognitionLabel(input.toolName, 80)
      : undefined;
  const at = isFiniteNumber(input.at) ? input.at : undefined;
  const id =
    typeof input.id === "string" && input.id.trim()
      ? input.id.trim().slice(0, 160)
      : createCognitionActivityId(kind, toolId ?? "", toolName ?? "", label);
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
export function sanitizePublicCognitionActivity(input) {
  const activity = normalizeCognitionActivity(input);
  if (!activity) return null;
  return {
    id: activity.id,
    kind: activity.kind,
    label: activity.label,
    status: activity.status,
  };
}

/**
 * Append or update an activity. A running tool keeps one row; distinct tool
 * calls stay visible concurrently. Exact duplicates are ignored.
 */
export function appendCognitionActivity(activities, input, maximum = MAX_COGNITION_ACTIVITIES) {
  const activity = normalizeCognitionActivity(input);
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

/** Deduplicate a whole activity list, preserving order. */
export function dedupeCognitionActivities(activities, maximum = MAX_COGNITION_ACTIVITIES) {
  return (Array.isArray(activities) ? activities : []).reduce(
    (result, activity) => appendCognitionActivity(result, activity, maximum),
    [],
  );
}

/** Compact elapsed label (e.g. "12s", "2m 03s"). */
export function formatCognitionElapsed(milliseconds) {
  const seconds = Math.max(
    0,
    Math.floor((isFiniteNumber(milliseconds) ? milliseconds : 0) / 1000),
  );
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${String(seconds % 60).padStart(2, "0")}s`;
}

/**
 * Natural completion copy: “Thought for 12 seconds”.
 * The only user-facing duration string the viewport ever renders.
 */
export function formatCognitionDuration(milliseconds) {
  const seconds = Math.max(
    0,
    Math.floor((isFiniteNumber(milliseconds) ? milliseconds : 0) / 1000),
  );
  if (seconds < 60) return `${seconds} ${seconds === 1 ? "second" : "seconds"}`;
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  const minuteLabel = `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  if (remainder === 0) return minuteLabel;
  return `${minuteLabel} ${remainder} ${remainder === 1 ? "second" : "seconds"}`;
}

/** Shallow, defensive clone of a plain object (never throws on null). */
export function clonePlain(value) {
  return value && typeof value === "object" && !Array.isArray(value)
    ? { ...value }
    : value;
}

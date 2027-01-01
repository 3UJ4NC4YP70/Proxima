/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * CodeConnector — produces code-generation progress without source text or
 * completion markers.
 */
import { createCognitionActivityId, normalizeCognitionActivity } from "./SharedHelpers.js";

/** Code-generation progress without source text or completion markers. */
export function thinkingActivityForCode(phase = "started", fileId = "code") {
  const status = phase === "completed" || phase === "failed" ? phase : "started";
  const label =
    phase === "verify"
      ? "Verifying results"
      : phase === "progress"
        ? "Processing information"
        : "Writing code";
  return normalizeCognitionActivity({
    id: createCognitionActivityId("code", fileId),
    kind: phase === "verify" ? "verify" : "code",
    label,
    status,
    toolId: createCognitionActivityId("code-target", fileId),
    toolName: "code_generator",
  });
}

/** Class wrapper for callers that prefer an object-oriented API. */
export class CodeConnector {
  activity(phase, fileId) {
    return thinkingActivityForCode(phase, fileId);
  }
}

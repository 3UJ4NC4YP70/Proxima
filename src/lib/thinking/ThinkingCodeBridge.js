import { createThinkingActivityId, normalizeThinkingActivity } from "./ThinkingUtils.js";

/** Code-generation progress without source text or completion markers. */
export function thinkingActivityForCode(phase = "started", fileId = "code") {
  const status = phase === "completed" || phase === "failed" ? phase : "started";
  const label = phase === "verify" ? "Verifying results" : phase === "progress" ? "Processing information" : "Writing code";
  return normalizeThinkingActivity({
    id: createThinkingActivityId("code", fileId),
    kind: phase === "verify" ? "verify" : "code",
    label,
    status,
    toolId: createThinkingActivityId("code-target", fileId),
    toolName: "code_generator",
  });
}

export class ThinkingCodeBridge {
  activity(phase, fileId) {
    return thinkingActivityForCode(phase, fileId);
  }
}

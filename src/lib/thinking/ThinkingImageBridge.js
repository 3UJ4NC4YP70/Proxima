import { createThinkingActivityId, normalizeThinkingActivity } from "./ThinkingUtils.js";

/** Image progress contains no image bytes, prompts, or generated URLs. */
export function thinkingActivityForImage(phase = "started", imageId = "image") {
  const status = phase === "completed" || phase === "failed" ? phase : "started";
  return normalizeThinkingActivity({
    id: createThinkingActivityId("image", imageId),
    kind: phase === "verify" ? "verify" : "image",
    label: phase === "verify" ? "Verifying results" : phase === "progress" ? "Processing information" : "Generating images",
    status,
    toolId: createThinkingActivityId("image-target", imageId),
    toolName: "image_generator",
  });
}

export class ThinkingImageBridge {
  activity(phase, imageId) {
    return thinkingActivityForImage(phase, imageId);
  }
}

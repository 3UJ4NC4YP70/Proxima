/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * MediaConnector — produces image-generation progress. No image bytes,
 * prompts or generated URLs ever cross the boundary.
 */
import { createCognitionActivityId, normalizeCognitionActivity } from "./SharedHelpers.js";

/** Image progress contains no image bytes, prompts, or generated URLs. */
export function thinkingActivityForImage(phase = "started", imageId = "image") {
  const status = phase === "completed" || phase === "failed" ? phase : "started";
  return normalizeCognitionActivity({
    id: createCognitionActivityId("image", imageId),
    kind: phase === "verify" ? "verify" : "image",
    label:
      phase === "verify"
        ? "Verifying results"
        : phase === "progress"
          ? "Processing information"
          : "Generating images",
    status,
    toolId: createCognitionActivityId("image-target", imageId),
    toolName: "image_generator",
  });
}

/** Class wrapper for callers that prefer an object-oriented API. */
export class MediaConnector {
  activity(phase, imageId) {
    return thinkingActivityForImage(phase, imageId);
  }
}

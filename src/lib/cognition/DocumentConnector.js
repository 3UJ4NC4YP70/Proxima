/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * DocumentConnector — produces file read/write progress. The path is used
 * only to build an opaque id; the viewport never sees the path itself.
 */
import { createCognitionActivityId, normalizeCognitionActivity } from "./SharedHelpers.js";

/** File activity uses an opaque id; paths are not needed by the viewport. */
export function thinkingActivityForFile(path, phase = "started", reading = false) {
  if (typeof path !== "string" || !path.trim()) return null;
  const status =
    phase === "completed" || phase === "failed" || phase === "paused"
      ? phase
      : phase === "progress"
        ? "progress"
        : "started";
  const toolId = createCognitionActivityId("file", path);
  return normalizeCognitionActivity({
    id: createCognitionActivityId("file", toolId),
    kind: reading ? "file" : "code",
    label: reading ? "Reading documents" : "Writing code",
    status,
    toolId,
    toolName: reading ? "file_reader" : "file_writer",
  });
}

/** Class wrapper for callers that prefer an object-oriented API. */
export class DocumentConnector {
  activity(path, phase, reading) {
    return thinkingActivityForFile(path, phase, reading);
  }
}

import { createThinkingActivityId, normalizeThinkingActivity } from "./ThinkingUtils.js";

/** File activity uses an opaque id; paths are not needed by the viewport. */
export function thinkingActivityForFile(path, phase = "started", reading = false) {
  if (typeof path !== "string" || !path.trim()) return null;
  const status = phase === "completed" || phase === "failed" || phase === "paused"
    ? phase
    : phase === "progress"
      ? "progress"
      : "started";
  const toolId = createThinkingActivityId("file", path);
  return normalizeThinkingActivity({
    id: createThinkingActivityId("file", toolId),
    kind: reading ? "file" : "code",
    label: reading ? "Reading files" : "Writing code",
    status,
    toolId,
    toolName: reading ? "file_reader" : "file_writer",
  });
}

export class ThinkingFileBridge {
  activity(path, phase, reading) {
    return thinkingActivityForFile(path, phase, reading);
  }
}

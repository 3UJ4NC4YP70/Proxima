import { createThinkingActivityId, normalizeThinkingActivity } from "./ThinkingUtils.js";

/** Safe search/source progress; queries and result bodies are never copied. */
export function thinkingActivityForSearch(phase = "started", source = false) {
  const status = phase === "completed" || phase === "failed" ? phase : "started";
  return normalizeThinkingActivity({
    id: createThinkingActivityId("search", source ? "source" : "web"),
    kind: source ? "source" : "search",
    label: source ? "Inspecting sources" : "Searching the web",
    status,
    toolId: source ? "source-reader" : "web-search",
    toolName: source ? "source_reader" : "web_search",
  });
}

export class ThinkingSearchBridge {
  activity(phase, source) {
    return thinkingActivityForSearch(phase, source);
  }
}

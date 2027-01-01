/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * SearchConnector — produces safe search/source progress activities. Queries
 * and result bodies are never copied; only the phase and an opaque source
 * identifier cross the boundary.
 */
import { createCognitionActivityId, normalizeCognitionActivity } from "./SharedHelpers.js";

/** Safe search/source progress; queries and result bodies are never copied. */
export function thinkingActivityForSearch(phase = "started", source = false) {
  const status = phase === "completed" || phase === "failed" ? phase : "started";
  return normalizeCognitionActivity({
    id: createCognitionActivityId("search", source ? "source" : "web"),
    kind: source ? "source" : "search",
    label: source ? "Inspecting sources" : "Searching the web",
    status,
    toolId: source ? "source-reader" : "web-search",
    toolName: source ? "source_reader" : "web_search",
  });
}

/** Class wrapper for callers that prefer an object-oriented API. */
export class SearchConnector {
  activity(phase, source) {
    return thinkingActivityForSearch(phase, source);
  }
}

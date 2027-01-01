/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * ProcessingKernel — tracks concurrent tool calls by their public id, never
 * by arguments or output. It lets the viewport (and diagnostics) report how
 * many tools are running at once without ever exposing what those tools are
 * doing or what they returned.
 */
import { normalizeCognitionActivity } from "./SharedHelpers.js";

/** Tracks concurrent tool calls by public id. */
export class ProcessingKernel {
  #calls = new Map();

  /** Record an activity; completed/failed calls are removed, others added. */
  track(input) {
    const activity = normalizeCognitionActivity(input);
    if (!activity?.toolId) return this.snapshot();
    const key = activity.id ?? activity.toolId;
    if (activity.status === "completed" || activity.status === "failed") {
      this.#calls.delete(key);
    } else {
      this.#calls.set(key, {
        activityId: activity.id,
        toolId: activity.toolId,
        toolName: activity.toolName ?? activity.kind,
        status: activity.status,
      });
    }
    return this.snapshot();
  }

  start(input) {
    return this.track({ ...input, status: "started" });
  }

  finish(input) {
    return this.track({ ...input, status: "completed" });
  }

  fail(input) {
    return this.track({ ...input, status: "failed" });
  }

  /** Public view of currently-running tool calls. */
  snapshot() {
    return {
      activeToolIds: [
        ...new Set(
          [...this.#calls.values()].map((call) => call.toolId).filter(Boolean),
        ),
      ],
      activeCount: this.#calls.size,
      calls: [...this.#calls.values()],
    };
  }

  clear() {
    this.#calls.clear();
  }

  dispose() {
    this.clear();
  }
}

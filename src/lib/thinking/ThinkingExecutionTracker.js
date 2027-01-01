import { normalizeThinkingActivity } from "./ThinkingUtils.js";

/** Tracks concurrent tool calls by public id, never by arguments or output. */
export class ThinkingExecutionTracker {
  #calls = new Map();

  track(input) {
    const activity = normalizeThinkingActivity(input);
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

  snapshot() {
    return {
      activeToolIds: [...new Set([...this.#calls.values()].map((call) => call.toolId).filter(Boolean))],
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

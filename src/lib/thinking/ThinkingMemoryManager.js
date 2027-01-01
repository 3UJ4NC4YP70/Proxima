import {
  dedupeThinkingActivities,
  MAX_THINKING_ACTIVITIES,
  normalizeThinkingSummary,
} from "./ThinkingUtils.js";

/** Bounds retained activity history and public summary memory. */
export class ThinkingMemoryManager {
  #maximum;
  #summaryCharacters;

  constructor({ maximum = MAX_THINKING_ACTIVITIES, summaryCharacters = 2_000 } = {}) {
    this.#maximum = Math.max(1, maximum);
    this.#summaryCharacters = Math.max(1, summaryCharacters);
  }

  compact(state) {
    if (!state || typeof state !== "object") return state;
    return {
      ...state,
      activities: dedupeThinkingActivities(state.activities, this.#maximum),
      summary: normalizeThinkingSummary(state.summary, this.#summaryCharacters),
    };
  }

  retain(activities) {
    return dedupeThinkingActivities(activities, this.#maximum);
  }

  estimate(activities) {
    if (!Array.isArray(activities)) return 0;
    return activities.reduce(
      (size, activity) => size + String(activity?.label ?? "").length + String(activity?.id ?? "").length,
      0,
    );
  }

  dispose() {
    // The manager owns no external resources; retained arrays are released by GC.
  }
}

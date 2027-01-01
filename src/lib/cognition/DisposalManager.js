/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * DisposalManager — bounds retained activity history and public summary memory
 * for a session, and disposes them when the session ends. It keeps the
 * viewport's memory footprint flat during long runs by trimming to a maximum
 * number of activities and a maximum number of summary characters.
 */
import {
  dedupeCognitionActivities,
  MAX_COGNITION_ACTIVITIES,
  normalizeCognitionSummary,
} from "./SharedHelpers.js";

/** Bounds retained activity history and public summary memory. */
export class DisposalManager {
  #maximum;
  #summaryCharacters;

  constructor({ maximum = MAX_COGNITION_ACTIVITIES, summaryCharacters = 2_000 } = {}) {
    this.#maximum = Math.max(1, maximum);
    this.#summaryCharacters = Math.max(1, summaryCharacters);
  }

  /** Compact a snapshot, trimming activities and summary to their bounds. */
  compact(state) {
    if (!state || typeof state !== "object") return state;
    return {
      ...state,
      activities: dedupeCognitionActivities(state.activities, this.#maximum),
      summary: normalizeCognitionSummary(state.summary, this.#summaryCharacters),
    };
  }

  /** Retain only the most recent activities, up to the bound. */
  retain(activities) {
    return dedupeCognitionActivities(activities, this.#maximum);
  }

  /** Rough memory estimate of a retained activity list. */
  estimate(activities) {
    if (!Array.isArray(activities)) return 0;
    return activities.reduce(
      (size, activity) =>
        size + String(activity?.label ?? "").length + String(activity?.id ?? "").length,
      0,
    );
  }

  dispose() {
    // The manager owns no external resources; retained arrays are released by GC.
  }
}

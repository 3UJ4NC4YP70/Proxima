/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * ProgressReporter — maintains bounded progress history and aggregate activity
 * counts for a session. It is the read model behind the viewport's activity
 * feed: append/update activities, compute counts, and expose a compact
 * snapshot without retaining an unbounded stream.
 */
import {
  appendCognitionActivity,
  MAX_COGNITION_ACTIVITIES,
  normalizeCognitionActivity,
} from "./SharedHelpers.js";

/** Maintains bounded progress history and aggregate activity counts. */
export class ProgressReporter {
  #activities = [];
  #maximum;

  constructor({ maximum = MAX_COGNITION_ACTIVITIES } = {}) {
    this.#maximum = Math.max(1, maximum);
  }

  /** Append or update an activity, returning the new snapshot. */
  update(input) {
    const activity = normalizeCognitionActivity(input);
    if (!activity) return this.snapshot();
    this.#activities = appendCognitionActivity(this.#activities, activity, this.#maximum);
    return this.snapshot();
  }

  /** Read-only snapshot of the retained activities and their counts. */
  snapshot() {
    const counts = {};
    for (const activity of this.#activities) {
      counts[activity.kind] = (counts[activity.kind] ?? 0) + 1;
    }
    return {
      activities: this.#activities,
      current: this.#activities.at(-1) ?? null,
      counts,
      total: this.#activities.length,
    };
  }

  reset() {
    this.#activities = [];
  }

  dispose() {
    this.reset();
  }
}

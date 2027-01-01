import {
  appendThinkingActivity,
  MAX_THINKING_ACTIVITIES,
  normalizeThinkingActivity,
} from "./ThinkingUtils.js";

/** Maintains bounded progress history and aggregate activity counts. */
export class ThinkingProgressTracker {
  #activities = [];
  #maximum;

  constructor({ maximum = MAX_THINKING_ACTIVITIES } = {}) {
    this.#maximum = Math.max(1, maximum);
  }

  update(input) {
    const activity = normalizeThinkingActivity(input);
    if (!activity) return this.snapshot();
    this.#activities = appendThinkingActivity(this.#activities, activity, this.#maximum);
    return this.snapshot();
  }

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

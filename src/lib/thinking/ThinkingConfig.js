import { clamp, MAX_THINKING_ACTIVITIES } from "./ThinkingUtils.js";

export const THINKING_CONFIG = Object.freeze({
  maxActivities: MAX_THINKING_ACTIVITIES,
  maxVisibleActivities: 8,
  maxSummaryCharacters: 2_000,
  tickMs: 1_000,
  coalesceMs: 16,
  maxLogEntries: 100,
  enableLogging: false,
});

/** Validate overrides without reading credentials or other environment secrets. */
export function resolveThinkingConfig(overrides = {}) {
  const source = overrides && typeof overrides === "object" ? overrides : {};
  const integer = (key, fallback, minimum, maximum) => {
    const value = Number(source[key]);
    return Number.isFinite(value) ? clamp(Math.floor(value), minimum, maximum) : fallback;
  };
  return {
    maxActivities: integer("maxActivities", THINKING_CONFIG.maxActivities, 1, 200),
    maxVisibleActivities: integer(
      "maxVisibleActivities",
      THINKING_CONFIG.maxVisibleActivities,
      1,
      30,
    ),
    maxSummaryCharacters: integer(
      "maxSummaryCharacters",
      THINKING_CONFIG.maxSummaryCharacters,
      1,
      10_000,
    ),
    tickMs: integer("tickMs", THINKING_CONFIG.tickMs, 250, 60_000),
    coalesceMs: integer("coalesceMs", THINKING_CONFIG.coalesceMs, 0, 1_000),
    maxLogEntries: integer("maxLogEntries", THINKING_CONFIG.maxLogEntries, 1, 1_000),
    enableLogging: source.enableLogging === true,
  };
}

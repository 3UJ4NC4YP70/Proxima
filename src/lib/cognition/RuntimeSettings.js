/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * RuntimeSettings — the Cognition system's tunable configuration, resolved
 * from explicit overrides with safe defaults. Validation never reads
 * credentials or other environment secrets.
 */
import { clamp, MAX_COGNITION_ACTIVITIES } from "./SharedHelpers.js";

/** The default Cognition configuration. */
export const COGNITION_CONFIG = Object.freeze({
  maxActivities: MAX_COGNITION_ACTIVITIES,
  maxVisibleActivities: 8,
  maxSummaryCharacters: 2_000,
  tickMs: 1_000,
  coalesceMs: 16,
  maxLogEntries: 100,
  enableLogging: false,
});

/** Validate overrides without reading credentials or other environment secrets. */
export function resolveCognitionConfig(overrides = {}) {
  const source = overrides && typeof overrides === "object" ? overrides : {};
  const integer = (key, fallback, minimum, maximum) => {
    const value = Number(source[key]);
    return Number.isFinite(value) ? clamp(Math.floor(value), minimum, maximum) : fallback;
  };
  return {
    maxActivities: integer("maxActivities", COGNITION_CONFIG.maxActivities, 1, 200),
    maxVisibleActivities: integer(
      "maxVisibleActivities",
      COGNITION_CONFIG.maxVisibleActivities,
      1,
      30,
    ),
    maxSummaryCharacters: integer(
      "maxSummaryCharacters",
      COGNITION_CONFIG.maxSummaryCharacters,
      1,
      10_000,
    ),
    tickMs: integer("tickMs", COGNITION_CONFIG.tickMs, 250, 60_000),
    coalesceMs: integer("coalesceMs", COGNITION_CONFIG.coalesceMs, 0, 1_000),
    maxLogEntries: integer("maxLogEntries", COGNITION_CONFIG.maxLogEntries, 1, 1_000),
    enableLogging: source.enableLogging === true,
  };
}

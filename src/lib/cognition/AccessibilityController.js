/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * AccessibilityController — centralises the Cognition viewport's accessibility
 * contract: the live-region props, the reduced-motion check and the
 * announcement copy. Keeping this in one place ensures screen readers get one
 * calm status line and animations respect the user's motion preference.
 */
import { formatCognitionDuration } from "./SharedHelpers.js";

/** Build the semantic props for the viewport's live region. */
export function cognitionAccessibilityProps({ busy = true, label = "Thinking activity" } = {}) {
  return {
    role: "status",
    "aria-live": "polite",
    "aria-atomic": "false",
    "aria-busy": busy,
    "aria-label": label,
  };
}

/** True when the user prefers reduced motion. */
export function cognitionReducedMotion() {
  return (
    typeof globalThis.matchMedia === "function" &&
    globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/** True when the app has disabled all effects (static-fx mode). */
export function cognitionStaticEffects() {
  return (
    typeof document !== "undefined" &&
    document.documentElement.dataset.fx === "static"
  );
}

/** True when any motion should be suppressed for this render. */
export function shouldReduceCognitionMotion() {
  return cognitionReducedMotion() || cognitionStaticEffects();
}

/** The announcement text for a given status. */
export function cognitionAnnounce(status, elapsedMs = 0) {
  if (status === "complete") return `Thought for ${formatCognitionDuration(elapsedMs)}`;
  if (status === "responding") return "Responding";
  if (status === "cancelled") return "Thinking stopped";
  if (status === "error") return "Thinking could not continue";
  return "Thinking";
}

/** Class wrapper for callers that prefer an object-oriented API. */
export class AccessibilityController {
  props(options) {
    return cognitionAccessibilityProps(options);
  }

  reducedMotion() {
    return cognitionReducedMotion();
  }

  staticEffects() {
    return cognitionStaticEffects();
  }

  shouldReduce() {
    return shouldReduceCognitionMotion();
  }

  announce(status, elapsedMs) {
    return cognitionAnnounce(status, elapsedMs);
  }
}

"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * CompletionCaption — the only completion copy the viewport shows: a quiet,
 * natural "Thought for X seconds" line. Minimal and consistent with the
 * waiting state, with no timer, no card and no extra controls.
 */
import { cognitionAnnounce } from "@/lib/cognition/AccessibilityController";

export function CompletionCaption({ elapsedMs = 0, status = "complete", className = "" }) {
  return (
    <div className={`cognition-completion ${className}`.trim()} role="status" aria-live="polite">
      {cognitionAnnounce(status, elapsedMs)}
    </div>
  );
}

export default CompletionCaption;

"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * ProgressSequence — a thin, text-only timeline of real, concise execution
 * activities. It is deliberately not a list of cards, badges or bullet
 * markers: just quiet monospace lines that fade in as they arrive.
 */
import { ActivityCaption } from "./ActivityCaption";
import { MAX_COGNITION_ACTIVITIES } from "@/lib/cognition/SharedHelpers";

/** Bounded timeline of real, concise execution activities. */
export function ProgressSequence({ activities = [], maximum = 8 }) {
  if (!Array.isArray(activities) || activities.length === 0) return null;
  const visible = activities.slice(
    -Math.max(1, Math.min(maximum, MAX_COGNITION_ACTIVITIES)),
  );
  return (
    <ol className="cognition-sequence" aria-label="Thinking activity">
      {visible.map((activity) => (
        <ActivityCaption key={activity.id ?? `${activity.kind}-${activity.label}`} activity={activity} />
      ))}
    </ol>
  );
}

export default ProgressSequence;

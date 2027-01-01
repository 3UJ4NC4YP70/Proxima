"use client";

import { MAX_THINKING_ACTIVITIES } from "@/lib/thinking/ThinkingUtils";

/** Bounded timeline of real, concise execution activities. */
export function ThinkingTimeline({ activities = [], maximum = 8 }) {
  if (!Array.isArray(activities) || activities.length === 0) return null;
  const visible = activities.slice(-Math.max(1, Math.min(maximum, MAX_THINKING_ACTIVITIES)));
  return (
    <ol className="thinking-timeline" aria-label="Thinking activity">
      {visible.map((activity, index) => (
        <li
          key={activity.id ?? `${activity.toolId ?? activity.kind}-${index}`}
          className="thinking-timeline__item"
          data-status={activity.status ?? "progress"}
          data-kind={activity.kind ?? "process"}
        >
          <span className="thinking-timeline__label">{activity.label}</span>
        </li>
      ))}
    </ol>
  );
}

export default ThinkingTimeline;

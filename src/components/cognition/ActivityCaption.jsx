"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * ActivityCaption — one concise, user-safe progress line in the activity
 * feed. It renders only the whitelisted label and a quiet status, never tool
 * arguments, paths, commands or output.
 */
export function ActivityCaption({ activity, className = "" }) {
  if (!activity) return null;
  return (
    <li
      key={activity.id ?? `${activity.kind}-${activity.label}`}
      className={`cognition-caption ${className}`.trim()}
      data-status={activity.status ?? "progress"}
      data-kind={activity.kind ?? "process"}
    >
      <span className="cognition-caption__label">{activity.label}</span>
    </li>
  );
}

export default ActivityCaption;

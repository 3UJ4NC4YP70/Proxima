"use client";

/** Provider-owned public summary only; never a raw reasoning field. */
export function ThinkingSummary({ summary = "", className = "" }) {
  if (typeof summary !== "string" || !summary.trim()) return null;
  return (
    <p className={`thinking-viewport__text thinking-summary ${className}`.trim()}>
      {summary}
    </p>
  );
}

export default ThinkingSummary;

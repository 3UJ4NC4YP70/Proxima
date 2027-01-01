"use client";

/** Small dark activity dot; animation is optional and handled in CSS. */
export function ThinkingIndicator({ active = true, className = "" }) {
  return (
    <span
      aria-hidden="true"
      data-active={active ? "true" : "false"}
      className={`thinking-viewport__dot ${active ? "is-active" : ""} ${className}`.trim()}
    />
  );
}

export default ThinkingIndicator;

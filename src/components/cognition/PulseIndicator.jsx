"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * PulseIndicator — the small dark circular indicator that sits underneath the
 * thinking viewport. A subtle, continuous pulse; animation is optional and
 * entirely CSS-driven so reduced-motion users get a calm static dot.
 */
export function PulseIndicator({ active = true, className = "" }) {
  return (
    <span
      aria-hidden="true"
      data-active={active ? "true" : "false"}
      className={`cognition-pulse ${active ? "is-active" : ""} ${className}`.trim()}
    />
  );
}

export default PulseIndicator;

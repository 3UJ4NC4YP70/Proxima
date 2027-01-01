"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * ViewportShell — the semantic outer shell of the Thinking viewport. It owns
 * the live-region accessibility contract and the status data attribute, so the
 * viewport is announced calmly to assistive technology while remaining a plain,
 * transparent container visually (no card, dashboard or background).
 */
import { cognitionAccessibilityProps } from "@/lib/cognition/AccessibilityController";

/** Shared semantic shell for the viewport and its public live region. */
export function ViewportShell({
  children,
  status = "thinking",
  streaming = true,
  className = "",
  complete = false,
}) {
  const accessibility = cognitionAccessibilityProps({
    busy: streaming && status !== "complete",
    label: "Thinking activity",
  });
  return (
    <section
      {...accessibility}
      data-status={status}
      className={`cognition-viewport ${complete ? "cognition-viewport--complete" : ""} ${className}`.trim()}
    >
      {children}
    </section>
  );
}

export default ViewportShell;

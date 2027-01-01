"use client";

import { thinkingAccessibilityProps } from "@/lib/thinking/ThinkingAccessibility";

/** Shared semantic shell for the viewport and its public live region. */
export function ThinkingContainer({
  children,
  status = "thinking",
  streaming = true,
  className = "",
}) {
  const accessibility = thinkingAccessibilityProps({
    busy: streaming && status !== "complete",
    label: "Thinking activity",
  });
  return (
    <section
      {...accessibility}
      data-status={status}
      className={`thinking-viewport ${className}`.trim()}
    >
      {children}
    </section>
  );
}

export default ThinkingContainer;

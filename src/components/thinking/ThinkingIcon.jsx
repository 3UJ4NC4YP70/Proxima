"use client";

import { Brain } from "@phosphor-icons/react";

/** The single brand mark used by the compact thinking viewport. */
export function ThinkingIcon({ className = "", ...props }) {
  return (
    <Brain
      weight="bold"
      aria-hidden="true"
      className={`thinking-viewport__icon ${className}`.trim()}
      {...props}
    />
  );
}

export default ThinkingIcon;

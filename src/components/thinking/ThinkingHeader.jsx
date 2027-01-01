"use client";

import ThinkingIcon from "./ThinkingIcon";

/** Minimal brain + Thinking header from the reference viewport. */
export function ThinkingHeader() {
  return (
    <div className="thinking-viewport__header">
      <ThinkingIcon />
      <span className="thinking-viewport__label">Thinking...</span>
    </div>
  );
}

export default ThinkingHeader;

"use client";

import { thinkingAnnouncement } from "@/lib/thinking/ThinkingAccessibility";

/** The only completion copy: a quiet, natural duration summary. */
export function ThinkingFooter({ elapsedMs = 0 }) {
  return (
    <div className="thinking-footer" role="status" aria-live="polite">
      {thinkingAnnouncement("complete", elapsedMs)}
    </div>
  );
}

export default ThinkingFooter;

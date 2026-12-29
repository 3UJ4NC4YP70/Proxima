"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { forwardRef, type HTMLAttributes, type ReactNode } from "react";

export type ThinkingViewportProps = HTMLAttributes<HTMLDivElement> & {
  children: ReactNode;
};

/** The bounded, independently scrollable text surface used by an entry. */
export const ThinkingViewport = forwardRef<
  HTMLDivElement,
  ThinkingViewportProps
>(function ThinkingViewport({ children, className = "", ...props }, ref) {
  return (
    <div
      {...props}
      ref={ref}
      data-lenis-prevent
      className={`thinking-viewport ${className}`.trim()}
      role="region"
      aria-label={props["aria-label"] ?? "Activity details"}
      tabIndex={props.tabIndex ?? 0}
    >
      {children}
    </div>
  );
});

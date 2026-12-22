"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import dynamic from "next/dynamic";
import { LazyMount } from "./lazy-mount";

/**
 * The workspace explorer sits one screen below the fold, so its chunk waits
 * until the visitor scrolls near it — same pattern as the live demo.
 */
const WorkspaceExplorer = dynamic(
  () => import("./workspace-explorer").then((mod) => mod.WorkspaceExplorer),
  {
    ssr: false,
    loading: () => (
      <div
        aria-hidden
        className="mx-auto h-[560px] w-full max-w-5xl animate-pulse rounded-[1.75rem] border border-line bg-surface-hover"
      />
    ),
  },
);

export function DeferredWorkspace() {
  return (
    <LazyMount minHeight={620} rootMargin="450px 0px">
      <WorkspaceExplorer />
    </LazyMount>
  );
}

"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import dynamic from "next/dynamic";
import { LazyMount } from "./lazy-mount";

/**
 * The mode explorer is two screens below the fold; its chunk (and the mode
 * config it renders) waits until the visitor scrolls near it.
 */
const ModesExplorer = dynamic(() => import("./modes-explorer").then((mod) => mod.ModesExplorer), {
  ssr: false,
  loading: () => (
    <div
      aria-hidden
      className="mx-auto h-[520px] w-full max-w-6xl animate-pulse rounded-3xl border border-line bg-surface-hover"
    />
  ),
});

export function DeferredModes() {
  return (
    <LazyMount minHeight={560} rootMargin="450px 0px">
      <ModesExplorer />
    </LazyMount>
  );
}

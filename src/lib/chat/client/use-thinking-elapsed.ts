"use client";

import { useEffect, useState, useSyncExternalStore } from "react";

/** Format a duration without showing misleading fractions of a second. */
export function formatThinkingElapsed(milliseconds: number): string {
  const seconds = Math.max(0, Math.floor((Number.isFinite(milliseconds) ? milliseconds : 0) / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  return `${minutes}m ${String(seconds % 60).padStart(2, "0")}s`;
}

const emptySnapshot = () => 0;

/** A tiny external clock; React subscribes instead of setting state in effects. */
function createElapsedStore() {
  let startedAt: number | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());

  return {
    start() {
      if (startedAt !== null) return;
      startedAt = Date.now();
      timer = setInterval(notify, 1000);
      notify();
    },
    stop() {
      if (timer !== null) clearInterval(timer);
      timer = null;
      startedAt = null;
      notify();
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot() {
      return startedAt === null ? 0 : Math.floor((Date.now() - startedAt) / 1000);
    },
  };
}

/**
 * A local timer for the waiting viewport. It starts when Thinking becomes
 * active, stops when the answer takes over, and never enters chat state or the
 * persisted conversation.
 */
export function useThinkingElapsed(active: boolean): number {
  const [store] = useState(createElapsedStore);

  useEffect(() => {
    if (active) store.start();
    else store.stop();
    return () => store.stop();
  }, [active, store]);

  const seconds = useSyncExternalStore(store.subscribe, store.getSnapshot, emptySnapshot);
  return active ? seconds * 1000 : 0;
}

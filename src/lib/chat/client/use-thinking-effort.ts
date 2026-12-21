"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { useCallback, useSyncExternalStore } from "react";
import {
  DEFAULT_THINKING_EFFORT,
  isThinkingEffort,
  type ThinkingEffort,
} from "@/lib/ai/modes";

/**
 * The thinking effort (low / medium / high) for the reasoning modes — the
 * Claude-style depth control. Stored in localStorage for the same reason as
 * "Show reasoning": a per-device working preference that must work for the
 * landing-page demo too, where there is no account. Synced across tabs.
 */
const KEY = "proxima:thinking-effort";
const EVENT = "proxima:effort-change";

function read(): ThinkingEffort {
  try {
    const stored = window.localStorage.getItem(KEY);
    return isThinkingEffort(stored) ? stored : DEFAULT_THINKING_EFFORT;
  } catch {
    return DEFAULT_THINKING_EFFORT; // private mode / storage disabled
  }
}

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(EVENT, callback);
  };
}

// The server can't read localStorage; it renders the documented default.
const getServerSnapshot = () => DEFAULT_THINKING_EFFORT;

export function useThinkingEffort(): [ThinkingEffort, (effort: ThinkingEffort) => void] {
  const effort = useSyncExternalStore(subscribe, read, getServerSnapshot);

  const update = useCallback((next: ThinkingEffort) => {
    try {
      window.localStorage.setItem(KEY, next);
    } catch {
      /* storage full or blocked: the choice still works for this page */
    }
    window.dispatchEvent(new Event(EVENT));
  }, []);

  return [effort, update];
}

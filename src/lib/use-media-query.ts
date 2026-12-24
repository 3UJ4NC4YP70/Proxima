"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { useCallback, useSyncExternalStore } from "react";

// `getSnapshot` runs on every render (and on every streaming token in chat).
// Calling window.matchMedia(query) each time allocates a fresh MediaQueryList,
// so reuse one per query string — browser matchMedia results stay in sync with
// viewport changes and never need to be recreated.
const queries = new WeakMap<Window, Map<string, MediaQueryList>>();

function mediaQuery(query: string): MediaQueryList {
  let byQuery = queries.get(window);
  if (!byQuery) {
    byQuery = new Map();
    queries.set(window, byQuery);
  }
  let mql = byQuery.get(query);
  if (!mql) {
    mql = window.matchMedia(query);
    byQuery.set(query, mql);
  }
  return mql;
}

/** True while a CSS media query matches, e.g. useMediaQuery("(min-width: 1024px)"). */
export function useMediaQuery(query: string, serverValue = false): boolean {
  const subscribe = useCallback(
    (callback: () => void) => {
      const media = mediaQuery(query);
      media.addEventListener("change", callback);
      return () => media.removeEventListener("change", callback);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => mediaQuery(query).matches,
    () => serverValue,
  );
}

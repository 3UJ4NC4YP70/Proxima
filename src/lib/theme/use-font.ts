"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { useCallback, useSyncExternalStore } from "react";
import {
  DEFAULT_FONT,
  FONT_EVENT,
  FONT_STORAGE_KEY,
  applyFontToDocument,
  isFontId,
  type FontId,
} from "./fonts";

/**
 * The chosen font voice, remembered on this device and synced across tabs.
 * Mirrors useChatMode / useShowReasoning: localStorage + a custom event,
 * with the documented default for the server snapshot.
 */
function read(): FontId {
  try {
    const stored = window.localStorage.getItem(FONT_STORAGE_KEY);
    return isFontId(stored) ? stored : DEFAULT_FONT;
  } catch {
    return DEFAULT_FONT; // private mode / storage disabled
  }
}

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(FONT_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(FONT_EVENT, callback);
  };
}

// The server can't read localStorage; it renders the default (no override).
const getServerSnapshot = () => DEFAULT_FONT;

export function useFont(): [FontId, (id: FontId) => void] {
  const font = useSyncExternalStore(subscribe, read, getServerSnapshot);

  const update = useCallback((next: FontId) => {
    try {
      window.localStorage.setItem(FONT_STORAGE_KEY, next);
    } catch {
      /* storage full or blocked: the choice still works for this page */
    }
    applyFontToDocument(next);
    window.dispatchEvent(new Event(FONT_EVENT));
  }, []);

  return [font, update];
}

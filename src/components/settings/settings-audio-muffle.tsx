"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { useMuffleThemeAudio } from "@/lib/theme/use-theme-audio";

/**
 * Keeps theme audio softly muffled for the whole `/settings` route segment.
 * The shared layout owns this token so moving between Settings and Memory does
 * not briefly release and reacquire the effect.
 */
export function SettingsAudioMuffle() {
  useMuffleThemeAudio(true, "settings-route");
  return null;
}

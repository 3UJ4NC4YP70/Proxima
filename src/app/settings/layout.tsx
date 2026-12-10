/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import type { ReactNode } from "react";
import { SettingsAudioMuffle } from "@/components/settings/settings-audio-muffle";

/**
 * Shared Settings shell. It stays mounted while navigating between
 * `/settings` and `/settings/memory`, which also keeps their audio-muffle
 * token stable for the whole navigation lifecycle.
 */
export default function SettingsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <SettingsAudioMuffle />
      {children}
    </>
  );
}

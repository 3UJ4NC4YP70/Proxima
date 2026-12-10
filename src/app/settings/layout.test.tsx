/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { render } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import {
  clearThemeAudioMuffles,
  isThemeAudioMuffled,
  THEME_AUDIO_FX_EVENT,
} from "@/lib/theme/use-theme-audio";
import SettingsLayout from "./layout";

describe("SettingsLayout theme-audio lifecycle", () => {
  beforeEach(() => {
    clearThemeAudioMuffles();
  });

  it("keeps one stable muffle token while navigating between Settings and Memory", () => {
    const observed: boolean[] = [];
    const listener = () => observed.push(isThemeAudioMuffled());
    window.addEventListener(THEME_AUDIO_FX_EVENT, listener);

    try {
      const { rerender } = render(
        <SettingsLayout>
          <div>Settings page</div>
        </SettingsLayout>,
      );
      expect(isThemeAudioMuffled()).toBe(true);

      rerender(
        <SettingsLayout>
          <div>Memory page</div>
        </SettingsLayout>,
      );
      expect(isThemeAudioMuffled()).toBe(true);
      // No clear/reacquire cycle: the shared layout kept the same token.
      expect(observed).toEqual([true]);

      rerender(<div>Outside Settings</div>);
      expect(isThemeAudioMuffled()).toBe(false);
      expect(observed).toEqual([true, false]);

      rerender(
        <SettingsLayout>
          <div>Settings again</div>
        </SettingsLayout>,
      );
      expect(isThemeAudioMuffled()).toBe(true);
      expect(observed).toEqual([true, false, true]);
    } finally {
      window.removeEventListener(THEME_AUDIO_FX_EVENT, listener);
    }
  });
});

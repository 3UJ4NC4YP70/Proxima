/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it } from "vitest";
import { BUILT_IN_THEME_MODES, THEME_STYLE_ID, themeStyleSheet } from "./palettes";
import { THEME_PALETTES } from "./catalog";
import { themeInitScript } from "../theme";

describe("theme server/client split", () => {
  it("keeps the pre-paint script and CSS sheet backed by the exact same palettes", () => {
    expect(BUILT_IN_THEME_MODES.proxima).toBe("dark");
    expect(BUILT_IN_THEME_MODES.daylight).toBe("light");
    expect(themeStyleSheet).toContain(`:root[data-theme="proxima"]`);
    expect(themeStyleSheet).toContain(`:root[data-theme="daylight"]`);
    expect(THEME_STYLE_ID).toBe("proxima-theme-vars");
    expect(themeInitScript).toContain("proxima-theme");
    expect(Object.keys(BUILT_IN_THEME_MODES).length).toBe(THEME_PALETTES.length);
  });
});

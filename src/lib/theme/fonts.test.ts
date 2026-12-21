/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { beforeEach, describe, expect, it } from "vitest";
import {
  DEFAULT_FONT,
  FONT_CHOICES,
  FONT_STORAGE_KEY,
  applyFontToDocument,
  fontStackFor,
  isFontId,
  readStoredFontId,
  writeStoredFontId,
} from "./fonts";
import { fontInitScript } from "./fonts-init";

describe("font choices", () => {
  it("ships a default that changes nothing plus three overrides", () => {
    expect(FONT_CHOICES).toHaveLength(4);
    expect(DEFAULT_FONT).toBe("site");
    expect(fontStackFor("site")).toBeNull();
    expect(fontStackFor("rounded")).toContain("ui-rounded");
    expect(fontStackFor("serif")).toContain("Georgia");
    expect(fontStackFor("mono")).toContain("--font-jetbrains");
  });

  it("accepts only known ids", () => {
    expect(isFontId("site")).toBe(true);
    expect(isFontId("serif")).toBe(true);
    expect(isFontId("comic")).toBe(false);
    expect(isFontId(null)).toBe(false);
    expect(isFontId(undefined)).toBe(false);
  });

  it("reads and writes the stored choice, falling back to the default", () => {
    expect(readStoredFontId()).toBe("site");
    writeStoredFontId("serif");
    expect(readStoredFontId()).toBe("serif");
    localStorage.setItem(FONT_STORAGE_KEY, "nonsense");
    expect(readStoredFontId()).toBe("site");
  });
});

describe("applyFontToDocument", () => {
  beforeEach(() => {
    document.documentElement.removeAttribute("style");
  });

  it("sets the override variables for an explicit choice", () => {
    applyFontToDocument("serif");
    expect(document.documentElement.style.getPropertyValue("--font-voice")).toContain("Georgia");
    expect(document.documentElement.style.getPropertyValue("--font-sans")).toContain("Georgia");
  });

  it("removes them for the default so the theme's own voice returns", () => {
    applyFontToDocument("mono");
    applyFontToDocument(DEFAULT_FONT);
    expect(document.documentElement.style.getPropertyValue("--font-voice")).toBe("");
    expect(document.documentElement.style.getPropertyValue("--font-sans")).toBe("");
  });
});

describe("font init script (runs before paint)", () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute("style");
  });

  it("does nothing when nothing is stored", () => {
    new Function(fontInitScript)();
    expect(document.documentElement.style.getPropertyValue("--font-voice")).toBe("");
  });

  it("paints a stored choice before React loads", () => {
    localStorage.setItem(FONT_STORAGE_KEY, "serif");
    new Function(fontInitScript)();
    expect(document.documentElement.style.getPropertyValue("--font-voice")).toContain("Georgia");
    expect(document.documentElement.style.getPropertyValue("--font-sans")).toContain("Georgia");
  });

  it("ignores an unknown stored value", () => {
    localStorage.setItem(FONT_STORAGE_KEY, "wingdings");
    new Function(fontInitScript)();
    expect(document.documentElement.style.getPropertyValue("--font-voice")).toBe("");
  });
});

/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * Theme helpers shared by the server (pre-paint script + stylesheet) and the browser.
 *
 * There are two separate choices, because they answer different questions:
 *   mode    – dark, light, or "follow the system"   (THEME_STORAGE_KEY)
 *   palette – WHICH theme, e.g. Midnight or Paper   (PALETTE_STORAGE_KEY)
 *
 * A palette belongs to a mode (Midnight is a dark theme), so picking a palette
 * also picks a mode. The sun/moon button keeps the character by switching to
 * the palette's "twin" when one exists (Midnight ⇄ Ocean).
 */
import {
  THEME_TOKEN_KEYS,
  THEME_TOKEN_VARS,
  type ThemeMode,
  type ThemePalette,
} from "./theme/catalog";
import {
  cssPropertiesFor,
  normalizeCustomThemes,
  resolveTheme,
  themeMetaColor,
} from "./theme/palettes";
export * from "./theme/palettes";
import {
  THEME_STORAGE_KEY,
  PALETTE_STORAGE_KEY,
  CUSTOM_THEMES_STORAGE_KEY,
  DEFAULT_THEME,
} from "./theme/storage";
export {
  THEME_COLORS,
  THEME_STORAGE_KEY,
  PALETTE_STORAGE_KEY,
  CUSTOM_THEMES_STORAGE_KEY,
  DEFAULT_THEME,
} from "./theme/storage";
export { THEME_STYLE_ID, themeStyleSheet, themeInitScript } from "./theme/prepaint";


export type ThemePreference = "dark" | "light" | "system";
export type ResolvedTheme = ThemeMode;

export function isThemePreference(value: unknown): value is ThemePreference {
  return value === "dark" || value === "light" || value === "system";
}

/** "dark" | "light" | "system" + the OS setting → the mode actually shown. */
export function resolveThemePreference(pref: ThemePreference, systemPrefersDark: boolean): ResolvedTheme {
  if (pref === "system") return systemPrefersDark ? "dark" : "light";
  return pref;
}

/* ── Reading and writing the two preferences ──────────────────────── */

function readString(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeString(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    /* private mode: the choice still applies to this page view */
  }
}

export function readStoredPreference(): ThemePreference {
  const value = readString(THEME_STORAGE_KEY);
  return isThemePreference(value) ? value : DEFAULT_THEME;
}

export function readStoredPaletteId(): string | null {
  return readString(PALETTE_STORAGE_KEY);
}

/** Custom themes are mirrored into localStorage so they paint before the network answers. */
export function readStoredCustomThemes(): ThemePalette[] {
  const raw = readString(CUSTOM_THEMES_STORAGE_KEY);
  if (!raw) return [];
  try {
    return normalizeCustomThemes(JSON.parse(raw));
  } catch {
    return [];
  }
}

export const writeStoredPreference = (pref: ThemePreference) => writeString(THEME_STORAGE_KEY, pref);
export const writeStoredPaletteId = (id: string) => writeString(PALETTE_STORAGE_KEY, id);
export const writeStoredCustomThemes = (themes: readonly ThemePalette[]) =>
  writeString(CUSTOM_THEMES_STORAGE_KEY, JSON.stringify(themes));

/* ── Applying a theme to the page ─────────────────────────────────── */

function setMetaThemeColor(color: string): void {
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", color);
}

/**
 * Paints `theme` on <html>. Custom themes are applied as inline CSS variables;
 * built-in themes are painted by the stylesheet (so every inline variable from
 * a previously previewed custom theme is removed first).
 */
export function applyThemeToDocument(theme: ThemePalette, resolved: ResolvedTheme): void {
  const root = document.documentElement;
  root.classList.toggle("dark", resolved === "dark");
  root.style.colorScheme = resolved;
  root.setAttribute("data-theme", theme.id);
  // Scene themes paint a slow background; others clear it.
  if (theme.scene) root.setAttribute("data-scene", theme.scene);
  else root.removeAttribute("data-scene");

  for (const key of THEME_TOKEN_KEYS) root.style.removeProperty(THEME_TOKEN_VARS[key]);
  if (theme.custom) {
    for (const [variable, value] of Object.entries(cssPropertiesFor(theme))) {
      root.style.setProperty(variable, value);
    }
  }
  setMetaThemeColor(themeMetaColor(theme));
}

/** Reads everything stored on this device and works out what to show. */
export function readThemeFromStorage(systemPrefersDark: boolean) {
  const preference = readStoredPreference();
  const resolved = resolveThemePreference(preference, systemPrefersDark);
  const customThemes = readStoredCustomThemes();
  const theme = resolveTheme(readStoredPaletteId(), resolved, customThemes);
  return { preference, resolved, customThemes, theme };
}


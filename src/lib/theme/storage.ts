/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/** Storage keys and safe localStorage access shared by the theme store and pre-paint script. */
import type { ThemeMode } from "./catalog";
import type { ThemePreference } from "../theme";

export const THEME_STORAGE_KEY = "proxima-theme";
export const PALETTE_STORAGE_KEY = "proxima-palette";
export const CUSTOM_THEMES_STORAGE_KEY = "proxima-custom-themes";
export const DEFAULT_THEME: ThemePreference = "dark";

/** Status-bar colours for the original themes (used before any theme is applied). */
export const THEME_COLORS: Record<ThemeMode, string> = {
  dark: "#0b0d12",
  light: "#f8fafc",
};

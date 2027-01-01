/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * The font voice picker — a per-device preference, like other display options or
 * the answer mode. Nothing here is a new design: the stacks reuse the fonts
 * Proxima already ships (Montserrat, JetBrains Mono) or system fonts that
 * need no download, and the default choice changes nothing at all.
 *
 * How it wins over a theme: the picker sets ONE custom property,
 * `--font-voice`, on <html> (plus `--font-sans` for the few elements that
 * use the utility directly). `body` and the heading rules check
 * `var(--font-voice, …)` first, so an explicit choice always beats the
 * theme's voice — and because the theme machinery never touches
 * `--font-voice`, switching themes can't clobber the choice.
 *
 * Storage is localStorage only (see FONT_STORAGE_KEY): a visual preference
 * belongs to the device, not the account, and it must work for the
 * landing-page demo too, where there is no account.
 */
import { THEME_FONT_STACKS } from "./palettes";

export const FONT_STORAGE_KEY = "proxima-font";
export const FONT_EVENT = "proxima:font-change";

export const FONT_CHOICES = [
  {
    id: "site",
    label: "Proxima",
    hint: "The default look",
    // null = don't set anything: each theme keeps its own voice.
    stack: null,
  },
  {
    id: "rounded",
    label: "Rounded",
    hint: "Softer & friendly",
    stack: THEME_FONT_STACKS.rounded,
  },
  {
    id: "serif",
    label: "Serif",
    hint: "Classic & editorial",
    stack: 'Georgia, "Iowan Old Style", "Times New Roman", serif',
  },
  {
    id: "mono",
    label: "Mono",
    hint: "Terminal feel",
    stack: 'var(--font-jetbrains), ui-monospace, SFMono-Regular, Menlo, Consolas, monospace',
  },
] as const;

export type FontId = (typeof FONT_CHOICES)[number]["id"];
export const DEFAULT_FONT: FontId = "site";

/** id → stack for every choice that overrides (the default never does). */
const OVERRIDES: Record<string, string> = {};
for (const choice of FONT_CHOICES) {
  if (choice.stack) OVERRIDES[choice.id] = choice.stack;
}

export function isFontId(value: unknown): value is FontId {
  return value === DEFAULT_FONT || (typeof value === "string" && value in OVERRIDES);
}

/** The CSS stack a choice sets, or null when the theme's own voice should show. */
export function fontStackFor(id: FontId): string | null {
  return OVERRIDES[id] ?? null;
}

function readString(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function readStoredFontId(): FontId {
  const value = readString(FONT_STORAGE_KEY);
  return isFontId(value) ? value : DEFAULT_FONT;
}

export function writeStoredFontId(id: FontId): void {
  try {
    localStorage.setItem(FONT_STORAGE_KEY, id);
  } catch {
    /* private mode: the choice still applies to this page view */
  }
}

/**
 * Paints the choice on <html>. The default ("site") removes the override so
 * the active theme's voice shows through again.
 */
export function applyFontToDocument(id: FontId): void {
  const root = document.documentElement;
  const stack = fontStackFor(id);
  if (stack) {
    root.style.setProperty("--font-voice", stack);
    root.style.setProperty("--font-sans", stack);
  } else {
    root.style.removeProperty("--font-voice");
    root.style.removeProperty("--font-sans");
  }
}

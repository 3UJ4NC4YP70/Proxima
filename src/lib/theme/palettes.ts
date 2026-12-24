/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * Browser-facing theme resolution, custom themes, and CSS sheet generation.
 * The large built-in palette catalog lives in ./catalog so server components
 * that only need the pre-paint script or CSS do not pull it into client JS.
 */
export * from "./catalog";
import {
  BUILT_IN_BY_ID,
  CUSTOM_THEME_LIMIT,
  CUSTOM_THEME_PREFIX,
  THEME_FONT_STACKS,
  THEME_PALETTES,
  THEME_TOKEN_KEYS,
  THEME_TOKEN_VARS,
  DEFAULT_THEME_FOR_MODE,
  deriveTokens,
  isThemeForDevice,
  type ThemeDevice,
  type ThemeMode,
  type ThemePalette,
} from "./catalog";
import { contrastRatio, isHexColor, parseHex } from "@/lib/color";

/** id → mode, used by the tiny pre-paint script in src/lib/theme.ts. */
export const BUILT_IN_THEME_MODES: Record<string, ThemeMode> = Object.fromEntries(
  THEME_PALETTES.map((t) => [t.id, t.mode]),
);

export const getBuiltInTheme = (id: string): ThemePalette | undefined => BUILT_IN_BY_ID.get(id);

export const themesForMode = (mode: ThemeMode): ThemePalette[] =>
  THEME_PALETTES.filter((t) => t.mode === mode);

export const isBuiltInThemeId = (id: unknown): id is string =>
  typeof id === "string" && BUILT_IN_BY_ID.has(id);

export const isCustomThemeId = (id: unknown): id is string =>
  typeof id === "string" && id.startsWith(CUSTOM_THEME_PREFIX);

/** Picks the theme to show. Falls back to the default when the id is unknown, the mode doesn't match, or the media is for another device. */
export function resolveTheme(
  id: string | null | undefined,
  mode: ThemeMode,
  customThemes: readonly ThemePalette[] = [],
  device?: ThemeDevice,
): ThemePalette {
  const wanted = (id && (BUILT_IN_BY_ID.get(id) ?? customThemes.find((t) => t.id === id))) || undefined;
  if (wanted && wanted.mode === mode && isThemeForDevice(wanted, device)) return wanted;
  if (wanted?.twin) {
    const twin = BUILT_IN_BY_ID.get(wanted.twin) ?? customThemes.find((t) => t.id === wanted.twin);
    if (twin && twin.mode === mode && isThemeForDevice(twin, device)) return twin;
  }
  return BUILT_IN_BY_ID.get(DEFAULT_THEME_FOR_MODE[mode])!;
}

/** The theme the sun/moon button switches to (same character in the other mode when possible). */
export function twinThemeId(theme: ThemePalette, mode: ThemeMode, device?: ThemeDevice): string {
  if (theme.twin) {
    const twin = BUILT_IN_BY_ID.get(theme.twin);
    if (twin && twin.mode === mode && isThemeForDevice(twin, device)) return twin.id;
  }
  return DEFAULT_THEME_FOR_MODE[mode];
}

/* ── The style sheet (built once per server start) ─────────────────── */

/**
 * Colours + the theme's voice. `--font-body` on <body> and `--font-display` on
 * headings come from here, so a theme can change the typeface without any
 * component knowing about it.
 */
const cssVariables = (palette: ThemePalette): string => {
  const vars = THEME_TOKEN_KEYS.map((key) => `${THEME_TOKEN_VARS[key]}:${palette.tokens[key]}`);
  const stack = THEME_FONT_STACKS[palette.display ?? "site"];
  vars.push(`--font-body:${stack}`, `--font-display:${stack}`);
  return vars.join(";");
};

/**
 * CSS for every built-in theme. Custom themes are applied as inline styles on
 * <html> instead (they change without a rebuild).
 *
 * `:root[data-theme="…"]` is more specific than `html.dark`, so a theme wins
 * over the fallback colours in globals.css whatever the order of the tags.
 */
/**
 * Every built-in theme's CSS variables, injected in <head> by app/layout.tsx.
 */
export function buildThemeCss(palettes: readonly ThemePalette[] = THEME_PALETTES): string {
  return (
    palettes
      .map(
        (palette) =>
          `:root[data-theme="${palette.id}"]{${cssVariables(palette)};color-scheme:${palette.mode}}`,
      )
      .join("\n") + "\n"
  );
}

/** The style sheet injected in <head> by app/layout.tsx. */
export const THEME_STYLE_ID = "proxima-theme-vars";
export const themeStyleSheet = buildThemeCss();

/** Inline variables for a theme (used for custom themes, and to preview one). */
export function cssPropertiesFor(theme: ThemePalette): Record<string, string> {
  const style: Record<string, string> = {};
  for (const key of THEME_TOKEN_KEYS) style[THEME_TOKEN_VARS[key]] = theme.tokens[key];
  // Custom themes only choose colours, so they keep the standard voice.
  const stack = THEME_FONT_STACKS[theme.display ?? "site"];
  style["--font-body"] = stack;
  style["--font-display"] = stack;
  return style;
}

/** The colour phones use for the status bar / browser chrome. */
export const themeMetaColor = (theme: ThemePalette): string => theme.tokens.bg;

/* ── Custom themes ─────────────────────────────────────────────────── */

export class ThemeError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ThemeError";
  }
}

export type CustomThemeColors = { bg: string; fg: string; accent: string };
export type CustomThemeInput = {
  id?: string;
  name?: unknown;
  mode?: unknown;
  colors?: { bg?: unknown; fg?: unknown; accent?: unknown };
};

const NAME_MAX = 24;

/** Removes control characters and squeezes spaces — for names shown in the picker. */
function cleanName(value: unknown): string {
  if (typeof value !== "string") return "";
  return value
    .replace(/[\u0000-\u001F\u007F]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, NAME_MAX);
}

function newCustomThemeId(): string {
  const random =
    typeof globalThis.crypto?.randomUUID === "function"
      ? globalThis.crypto.randomUUID().replace(/-/g, "").slice(0, 10)
      : Math.random().toString(36).slice(2, 12).padEnd(10, "0");
  return `${CUSTOM_THEME_PREFIX}${random}`;
}

/**
 * Validates a custom theme coming from a form (or from the database) and
 * rebuilds ALL of its colours from the three the person chose. Client-supplied
 * token maps are never trusted.
 */
export function buildCustomTheme(input: CustomThemeInput): ThemePalette {
  const name = cleanName(input.name) || "My theme";
  const mode = input.mode === "light" ? "light" : "dark";
  const colors = input.colors ?? {};

  const bg = typeof colors.bg === "string" ? colors.bg.trim() : "";
  const fg = typeof colors.fg === "string" ? colors.fg.trim() : "";
  const accent = typeof colors.accent === "string" ? colors.accent.trim() : "";
  if (!isHexColor(bg) || !isHexColor(fg) || !isHexColor(accent)) {
    throw new ThemeError("Pick a background, a text colour and an accent colour.");
  }

  const bgRgb = parseHex(bg)!;
  const fgRgb = parseHex(fg)!;
  const accentRgb = parseHex(accent)!;

  if (contrastRatio(fgRgb, bgRgb) < 4.5) {
    throw new ThemeError("Text and background are too similar — choose colours with more contrast.");
  }
  if (contrastRatio(accentRgb, bgRgb) < 2.5) {
    throw new ThemeError("That accent is too close to the background. Pick a brighter or darker one.");
  }

  const id =
    isCustomThemeId(input.id) && /^custom-[a-z0-9-]{6,40}$/.test(input.id) ? input.id : newCustomThemeId();

  const picked = { bg, fg, accent };
  const tokens = deriveTokens(mode, picked);
  return {
    id,
    name,
    description: "Your own theme",
    mode,
    swatch: [tokens.bg, tokens.surfaceSolid, tokens.accent],
    tokens,
    custom: true,
    colors: picked,
  };
}

/**
 * A stored custom theme → palette. Returns null for anything malformed.
 * Only the three source colours are kept from storage; every other colour is
 * rebuilt, so a hand-edited database row can't produce unreadable text.
 */
export function normalizeCustomTheme(value: unknown): ThemePalette | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const storedColors = (raw.colors ?? {}) as Record<string, unknown>;
  const tokens = (raw.tokens ?? {}) as Record<string, unknown>;
  const pick = (key: "bg" | "fg" | "accent") => {
    const fromColors = storedColors[key];
    if (typeof fromColors === "string") return fromColors;
    // Older rows may only have the derived colours.
    const fromTokens = tokens[key];
    return typeof fromTokens === "string" ? fromTokens : undefined;
  };
  try {
    return buildCustomTheme({
      id: typeof raw.id === "string" ? raw.id : undefined,
      name: raw.name,
      mode: raw.mode,
      colors: { bg: pick("bg") ?? "", fg: pick("fg") ?? "", accent: pick("accent") ?? "" },
    });
  } catch {
    return null;
  }
}

/** Cleans a list of custom themes (from the database or localStorage). */
export function normalizeCustomThemes(value: unknown, limit = CUSTOM_THEME_LIMIT): ThemePalette[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const out: ThemePalette[] = [];
  for (const entry of value) {
    const themeValue = normalizeCustomTheme(entry);
    if (!themeValue || seen.has(themeValue.id)) continue;
    seen.add(themeValue.id);
    out.push(themeValue);
    if (out.length >= limit) break;
  }
  return out;
}

/** The three colours of a custom theme, for the editor's colour inputs. */
export function customThemeColors(theme: ThemePalette): CustomThemeColors {
  return theme.colors ?? { bg: theme.tokens.bg, fg: theme.tokens.fg, accent: theme.tokens.accent };
}

/** The shape the API expects when saving themes (only the three source colours). */
export function customThemePayload(theme: ThemePalette) {
  return { id: theme.id, name: theme.name, mode: theme.mode, colors: customThemeColors(theme) };
}

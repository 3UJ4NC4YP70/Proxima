/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * ─── PROXIMA theme catalog ───
 *
 * A theme is a complete set of colours (background, text, accent, hairlines,
 * glass surfaces…). People can pick one of the built-in themes, or build their
 * own from three colours — everything else is worked out for them, so a custom
 * theme stays readable.
 *
 * This data-only module is safe in both the server and browser. It is kept
 * separate from ./palettes so server components that only emit the pre-paint
 * script and CSS sheet do not pull the full palette catalog into client JS.
 *
 * Nothing here touches localStorage. That lives in src/lib/theme.ts.
 */
import { ensureContrast, mix, parseHex, toHex, withAlpha, type Rgb } from "../../lib/color";

export type ThemeMode = "dark" | "light";

/** Every colour a theme defines. Keys become CSS variables (see THEME_TOKEN_VARS). */
export type ThemeTokens = {
  bg: string;
  fg: string;
  muted: string;
  subtle: string;
  line: string;
  lineStrong: string;
  surface: string;
  surfaceSolid: string;
  surfaceHover: string;
  glow: string;
  inverseBg: string;
  inverseFg: string;
  scrollbar: string;
  accent: string;
  /** Accent text/icon colour that passes AA on the base background. */
  accentText: string;
  accentSoft: string;
};

export type ThemeTokenKey = keyof ThemeTokens;

/** Token → CSS custom property. The whole app is painted through these. */
export const THEME_TOKEN_VARS: Record<ThemeTokenKey, string> = {
  bg: "--bg",
  fg: "--fg",
  muted: "--muted",
  subtle: "--subtle",
  line: "--line",
  lineStrong: "--line-strong",
  surface: "--surface",
  surfaceSolid: "--surface-solid",
  surfaceHover: "--surface-hover",
  glow: "--glow",
  inverseBg: "--inverse-bg",
  inverseFg: "--inverse-fg",
  scrollbar: "--scrollbar",
  accent: "--accent",
  accentText: "--accent-text",
  accentSoft: "--accent-soft",
};

export const THEME_TOKEN_KEYS = Object.keys(THEME_TOKEN_VARS) as ThemeTokenKey[];

/** A painted or media-backed backdrop that belongs to a theme. */
export type ThemeScene = "sky" | "ocean" | "nature" | "media";

/** Target form factor matching a media backdrop's natural aspect ratio. */
export type ThemeDevice = "mobile" | "desktop";

/** Optional ambient video or aesthetic photo backing a theme. */
export type ThemeMedia = {
  kind: "video" | "image";
  src: string;
  /** Restrict this media theme to the device whose screen matches its orientation (portrait → mobile, landscape → desktop). */
  device?: ThemeDevice;
  /** Lightweight animated WebP loop used on mobile phones to avoid video codec lag. */
  mobileSrc?: string;
  /** Standalone soundtrack so <video> stays purely muted/hardware-decoded and mobile loops keep music. */
  audioSrc?: string;
  /** Still frame shown immediately while video or mobile loop loads, or under reduced motion. */
  poster?: string;
  /** CSS object-position so key focal points stay nicely framed. */
  position?: string;
  /** Visibility of the underlying media over the solid theme background (0–1). */
  opacity?: number;
};

/** Which voice a theme uses. `site` = PROXIMA's normal Montserrat. */
export type ThemeDisplay = "geometric" | "rounded" | "site";

export type ThemePalette = {
  /** Built-in id ("midnight") or "custom-…" for themes made by a person. */
  id: string;
  name: string;
  description: string;
  mode: ThemeMode;
  /** The matching theme in the other mode; the sun/moon button swaps to it. */
  twin?: string;
  /** Animated background painted by <ThemeBackdrop />. */
  scene?: ThemeScene;
  /** Ambient video or photo wallpaper painted by <ThemeBackdrop />. */
  media?: ThemeMedia;
  /** Body/heading voice for this theme. */
  display?: ThemeDisplay;
  /** Three colours for the picker card: background, surface, accent. */
  swatch: [string, string, string];
  tokens: ThemeTokens;
  /** True for themes created by the user (they can be deleted / edited). */
  custom?: boolean;
  /** The three colours a custom theme was built from (kept so it can be edited). */
  colors?: CustomThemeColors;
};

export type CustomThemeColors = { bg: string; fg: string; accent: string };

export const CUSTOM_THEME_PREFIX = "custom-";

/** How many themes one account may create. Keeps the profile payload small. */
export const CUSTOM_THEME_LIMIT = 4;

export const DEFAULT_THEME_FOR_MODE: Record<ThemeMode, string> = {
  dark: "proxima",
  light: "daylight",
};

const WHITE: Rgb = { r: 255, g: 255, b: 255 };

type ThemeColors = { bg: string; fg: string; accent: string; solid?: string };

/**
 * Turns three colours into the full token set.
 * Muted/subtle text is nudged until it passes WCAG AA on the background, so no
 * theme (built-in or custom) can produce unreadable small print.
 */
export function deriveTokens(mode: ThemeMode, colors: ThemeColors): ThemeTokens {
  const bgRgb = parseHex(colors.bg)!;
  const fgRgb = parseHex(colors.fg)!;
  const accentRgb = parseHex(colors.accent)!;
  const solidRgb = colors.solid ? parseHex(colors.solid)! : mix(bgRgb, WHITE, mode === "dark" ? 0.03 : 0.7);
  const dark = mode === "dark";

  // Body copy stays comfortable to read (≈8.5:1 dark, ≈7:1 light, as the
  // original design system had); small labels only need AA (4.6:1).
  const muted = ensureContrast(mix(fgRgb, bgRgb, 0.32), bgRgb, dark ? 8.5 : 7, fgRgb);
  const subtle = ensureContrast(mix(fgRgb, bgRgb, 0.45), bgRgb, 4.6, fgRgb);

  return {
    bg: toHex(bgRgb),
    fg: toHex(fgRgb),
    muted: toHex(muted),
    subtle: toHex(subtle),
    line: withAlpha(fgRgb, dark ? 0.07 : 0.09),
    lineStrong: withAlpha(fgRgb, dark ? 0.16 : 0.18),
    surface: withAlpha(solidRgb, dark ? 0.62 : 0.72),
    surfaceSolid: toHex(solidRgb),
    surfaceHover: withAlpha(fgRgb, dark ? 0.06 : 0.05),
    glow: withAlpha(fgRgb, dark ? 0.1 : 0.08),
    inverseBg: toHex(fgRgb),
    inverseFg: toHex(bgRgb),
    scrollbar: withAlpha(fgRgb, dark ? 0.15 : 0.15),
    accent: toHex(accentRgb),
    // Keep the vivid accent for decoration, but use a separately derived
    // AA-safe token wherever the accent is actual text or an informative icon.
    accentText: toHex(ensureContrast(accentRgb, bgRgb, 4.6, fgRgb)),
    accentSoft: withAlpha(accentRgb, dark ? 0.22 : 0.16),
  };
}

function theme(
  id: string,
  name: string,
  description: string,
  mode: ThemeMode,
  colors: ThemeColors,
  twin?: string,
  extra: { scene?: ThemeScene; display?: ThemeDisplay; media?: ThemeMedia } = {},
): ThemePalette {
  const tokens = deriveTokens(mode, colors);
  return {
    id,
    name,
    description,
    mode,
    twin,
    scene: extra.scene ?? (extra.media ? "media" : undefined),
    media: extra.media,
    display: extra.display,
    swatch: [tokens.bg, tokens.surfaceSolid, tokens.accent],
    tokens,
  };
}

/**
 * Font stacks per voice. Nothing is downloaded for these: Sky and Nature use the
 * Montserrat that is already loaded, Ocean asks the OS for a rounded face and
 * falls back to Montserrat where there isn't one. That keeps a theme switch at
 * zero network cost (see README → Themes for why no webfont file ships).
 */
export const THEME_FONT_STACKS: Record<ThemeDisplay, string> = {
  geometric: 'var(--font-montserrat), ui-sans-serif, system-ui, "Segoe UI", Roboto, sans-serif',
  rounded:
    'ui-rounded, "SF Pro Rounded", "Nunito", "Varela Round", "Quicksand", var(--font-montserrat), ui-sans-serif, system-ui, sans-serif',
  site: 'var(--font-montserrat), ui-sans-serif, system-ui, "Segoe UI", Roboto, sans-serif',
};

/**
 * The themes that ship with PROXIMA.
 *
 * `proxima` and `daylight` are the default product palettes. The global CSS
 * values are fallbacks; this palette remains the source of truth when selected.
 */
export const THEME_PALETTES: readonly ThemePalette[] = [
  theme(
    "proxima",
    "Proxima",
    "Warm charcoal with a soft taupe accent.",
    "dark",
    {
      bg: "#141210",
      fg: "#f3ede0",
      accent: "#b3a284",
      solid: "#1c1917",
    },
    "daylight",
  ),
  theme(
    "daylight",
    "Daylight",
    "Cream white with the same warm light.",
    "light",
    {
      bg: "#faf6ee",
      fg: "#211b13",
      accent: "#8a7a5c",
    },
    "proxima",
  ),
  theme(
    "midnight",
    "Midnight",
    "Navy depth with an electric blue glow.",
    "dark",
    {
      bg: "#060b1a",
      fg: "#e8eefc",
      accent: "#60a5fa",
      solid: "#0b1224",
    },
    "ocean",
  ),
  theme(
    "ocean",
    "Ocean",
    "Cool daylight blue, easy on long reads.",
    "light",
    {
      bg: "#eef4fb",
      fg: "#0b2239",
      accent: "#0369a1",
    },
    "midnight",
    { scene: "ocean", display: "rounded" },
  ),
  theme(
    "ember",
    "Ember",
    "Warm charcoal with a firelight accent.",
    "dark",
    {
      bg: "#120806",
      fg: "#fdf0e8",
      accent: "#fb923c",
      solid: "#1c0d09",
    },
    "paper",
  ),
  theme(
    "paper",
    "Paper",
    "A warm cream page, like a good book.",
    "light",
    {
      bg: "#f7f2e8",
      fg: "#221c14",
      accent: "#b45309",
      solid: "#fffdf8",
    },
    "ember",
  ),
  theme("aurora", "Aurora", "Forest black with a green northern light.", "dark", {
    bg: "#04120e",
    fg: "#e6fff5",
    accent: "#34d399",
    solid: "#071a14",
  }),
  theme("sakura", "Sakura", "Soft blossom pink for daylight.", "light", {
    bg: "#fdf1f5",
    fg: "#2b121c",
    accent: "#be185d",
    solid: "#fffafc",
  }),
  theme("graphite", "Graphite", "Pure monochrome. The quietest option.", "dark", {
    bg: "#0a0a0a",
    fg: "#f5f5f5",
    accent: "#a3a3a3",
    solid: "#141414",
  }),
  theme("neon", "Neon", "Near-black with a sharp lime edge.", "dark", {
    bg: "#050a05",
    fg: "#eaffef",
    accent: "#a3e635",
    solid: "#0a120a",
  }),
  // ── Scene themes ────────────────────────────────────────────────────────
  // Each paints a slow background (components/theme/theme-backdrop.tsx) and
  // picks a voice. Contrast is derived by the same rules as every other theme,
  // so small print stays above 4.5:1.
  theme(
    "sky",
    "Sky",
    "Dawn light, drifting clouds and a soft sun.",
    "light",
    {
      bg: "#e9f4ff",
      fg: "#0a2540",
      accent: "#0284c7",
      solid: "#f8fcff",
    },
    "midnight",
    { scene: "sky", display: "geometric" },
  ),
  theme(
    "nature",
    "Nature",
    "Leaf light, floating pollen and a quiet, warm page.",
    "light",
    {
      bg: "#f2f7ee",
      fg: "#1b2a17",
      accent: "#3f7d20",
      solid: "#fbfdf8",
    },
    "aurora",
    { scene: "nature", display: "site" },
  ),
  // ── Aesthetic Media Themes (Live video & photo backdrops) ───────────────
  // Most media themes are split by natural aspect ratio so every device gets
  // perfectly framed artwork:
  //   • Portrait (height > width)  → device: "mobile"  (phones)
  //   • Landscape (width > height) → device: "desktop" (PC / desktop)
  // Halo Sunbeam, Cloudfall, Ink Monarch, and Moon Window omit `device` and
  // ship both a video and a phone WebP loop, so they appear on both.
  theme(
    "torn-veil",
    "Torn Veil",
    "Ink-black manga rift with luminous violet & cyan eyes.",
    "dark",
    {
      bg: "#07060d",
      fg: "#f4f3ff",
      accent: "#38e8ff",
      solid: "#11101d",
    },
    "blossom-sunbeam",
    {
      media: {
        kind: "video",
        device: "mobile",
        src: "/media/themes/torn-veil.mp4",
        mobileSrc: "/media/themes/torn-veil-mobile.webp",
        audioSrc: "/media/themes/torn-veil.m4a",
        poster: "/media/themes/torn-veil.jpg",
        position: "50% 48%",
        opacity: 0.44,
      },
      display: "geometric",
    },
  ),
  theme(
    "crimson-velvet",
    "Crimson Velvet",
    "Bold burgundy studio motion with rose-velvet energy.",
    "dark",
    {
      bg: "#14060b",
      fg: "#fff1f5",
      accent: "#fb7185",
      solid: "#200b13",
    },
    "daylight",
    {
      media: {
        kind: "video",
        device: "desktop",
        src: "/media/themes/crimson-velvet.mp4",
        audioSrc: "/media/themes/crimson-velvet.m4a",
        poster: "/media/themes/crimson-velvet.jpg",
        position: "50% 50%",
        opacity: 0.38,
      },
      display: "geometric",
    },
  ),
  theme(
    "astral-eclipse",
    "Astral Eclipse",
    "Cinematic ember glow and sapphire-lit anime horizons.",
    "dark",
    {
      bg: "#080a14",
      fg: "#eef4ff",
      accent: "#f59e0b",
      solid: "#111526",
    },
    "daylight",
    {
      media: {
        kind: "video",
        device: "desktop",
        src: "/media/themes/astral-eclipse.mp4",
        audioSrc: "/media/themes/astral-eclipse.m4a",
        poster: "/media/themes/astral-eclipse.jpg",
        position: "50% 45%",
        opacity: 0.38,
      },
      display: "geometric",
    },
  ),
  theme(
    "emerald-mirage",
    "Emerald Mirage",
    "Jade emerald studio motion with gilded highlights.",
    "dark",
    {
      bg: "#04110c",
      fg: "#ecfdf5",
      accent: "#34d399",
      solid: "#081c15",
    },
    "daylight",
    {
      media: {
        kind: "video",
        device: "desktop",
        src: "/media/themes/emerald-mirage.mp4",
        audioSrc: "/media/themes/emerald-mirage.m4a",
        poster: "/media/themes/emerald-mirage.jpg",
        position: "50% 45%",
        opacity: 0.44,
      },
      display: "geometric",
    },
  ),
  theme(
    "sapphire-stage",
    "Sapphire Stage",
    "Royal indigo spotlight and widescreen stage motion.",
    "dark",
    {
      bg: "#09081a",
      fg: "#eef2ff",
      accent: "#818cf8",
      solid: "#12102b",
    },
    "daylight",
    {
      media: {
        kind: "video",
        device: "desktop",
        src: "/media/themes/sapphire-stage.mp4",
        audioSrc: "/media/themes/sapphire-stage.m4a",
        poster: "/media/themes/sapphire-stage.jpg",
        position: "50% 42%",
        opacity: 0.44,
      },
      display: "geometric",
    },
  ),
  theme(
    "halo-sunbeam",
    "Halo Sunbeam",
    "Pink-haired halo girl in misty morning light.",
    "dark",
    {
      bg: "#171310",
      fg: "#fff4e8",
      accent: "#fda4af",
      solid: "#221b18",
    },
    "cloudfall",
    {
      media: {
        kind: "video",
        src: "/media/themes/halo-sunbeam.mp4",
        mobileSrc: "/media/themes/halo-sunbeam-mobile.webp",
        audioSrc: "/media/themes/halo-sunbeam.m4a",
        poster: "/media/themes/halo-sunbeam.jpg",
        position: "50% 38%",
        opacity: 0.42,
      },
      display: "site",
    },
  ),
  theme(
    "cloudfall",
    "Cloudfall",
    "A silver-haired girl drifting through bright cloud seas.",
    "light",
    {
      bg: "#eaf4fc",
      fg: "#0c2b45",
      accent: "#0284c7",
      solid: "#f7fbff",
    },
    "halo-sunbeam",
    {
      media: {
        kind: "video",
        src: "/media/themes/cloudfall.mp4",
        mobileSrc: "/media/themes/cloudfall-mobile.webp",
        audioSrc: "/media/themes/cloudfall.m4a",
        poster: "/media/themes/cloudfall.jpg",
        position: "57% 45%",
        opacity: 0.34,
      },
      display: "rounded",
    },
  ),
  theme(
    "ink-monarch",
    "Ink Monarch",
    "Black-and-white manga king and queen in starlight.",
    "dark",
    {
      bg: "#0a0a0b",
      fg: "#f4f4f5",
      accent: "#e4e4e7",
      solid: "#141416",
    },
    "daylight",
    {
      media: {
        kind: "video",
        src: "/media/themes/ink-monarch.mp4",
        mobileSrc: "/media/themes/ink-monarch-mobile.webp",
        audioSrc: "/media/themes/ink-monarch.m4a",
        poster: "/media/themes/ink-monarch.jpg",
        position: "85% 50%",
        opacity: 0.46,
      },
      display: "geometric",
    },
  ),
  theme(
    "moon-window",
    "Moon Window",
    "A quiet window seat under a moonlit, star-drift sky.",
    "dark",
    {
      bg: "#08171c",
      fg: "#e8f6f8",
      accent: "#67e8f9",
      solid: "#0d2229",
    },
    "daylight",
    {
      media: {
        kind: "video",
        src: "/media/themes/moon-window.mp4",
        mobileSrc: "/media/themes/moon-window-mobile.webp",
        audioSrc: "/media/themes/moon-window.m4a",
        poster: "/media/themes/moon-window.jpg",
        position: "50% 42%",
        opacity: 0.44,
      },
      display: "site",
    },
  ),
  theme(
    "rose-gaze",
    "Rose Gaze",
    "Dreamy rose-quartz & amethyst anime gaze banner.",
    "dark",
    {
      bg: "#140810",
      fg: "#fdf2f8",
      accent: "#f472b6",
      solid: "#210e1a",
    },
    "daylight",
    {
      media: {
        kind: "image",
        device: "desktop",
        src: "/media/themes/rose-gaze.jpg",
        poster: "/media/themes/rose-gaze.jpg",
        position: "50% 50%",
        opacity: 0.42,
      },
      display: "site",
    },
  ),
  theme(
    "night-drive",
    "Night Drive",
    "Late-night street glow, vintage teal steel and soft grain.",
    "dark",
    {
      bg: "#081112",
      fg: "#edf7f6",
      accent: "#2dd4bf",
      solid: "#101e20",
    },
    "azure-daydream",
    {
      media: {
        kind: "image",
        device: "mobile",
        src: "/media/themes/night-drive.jpg",
        poster: "/media/themes/night-drive.jpg",
        position: "50% 34%",
        opacity: 0.44,
      },
      display: "site",
    },
  ),
  theme(
    "azure-daydream",
    "Azure Daydream",
    "Sunlit sky bokeh, drifting clouds and soft daylight.",
    "light",
    {
      bg: "#ebf7fc",
      fg: "#0a2238",
      accent: "#0284c7",
      solid: "#f7fcff",
    },
    "midnight",
    {
      media: {
        kind: "video",
        device: "mobile",
        src: "/media/themes/azure-daydream.mp4",
        mobileSrc: "/media/themes/azure-daydream-mobile.webp",
        audioSrc: "/media/themes/azure-daydream.m4a",
        poster: "/media/themes/azure-daydream.jpg",
        position: "50% 38%",
        opacity: 0.38,
      },
      display: "rounded",
    },
  ),
  theme(
    "blossom-sunbeam",
    "Blossom Sunbeam",
    "Sakura bloom, rainbow lens flare and warm petal light.",
    "light",
    {
      bg: "#fdf3f6",
      fg: "#2b101b",
      accent: "#be185d",
      solid: "#fff9fb",
    },
    "torn-veil",
    {
      media: {
        kind: "video",
        device: "mobile",
        src: "/media/themes/blossom-sunbeam.mp4",
        mobileSrc: "/media/themes/blossom-sunbeam-mobile.webp",
        audioSrc: "/media/themes/blossom-sunbeam.m4a",
        poster: "/media/themes/blossom-sunbeam.jpg",
        position: "50% 36%",
        opacity: 0.36,
      },
      display: "site",
    },
  ),
] as const;

/** Aesthetic themes backed by a live video or photo backdrop. */
export const MEDIA_THEMES: readonly ThemePalette[] = THEME_PALETTES.filter((t) => Boolean(t.media));

/** True when a theme's artwork orientation fits the given device (or is device-agnostic). */
export const isThemeForDevice = (palette: ThemePalette, device?: ThemeDevice): boolean =>
  !device || !palette.media?.device || palette.media.device === device;

/** Aesthetic media themes filtered to the ones that fit this device's screen orientation. */
export const mediaThemesForDevice = (device: ThemeDevice): ThemePalette[] =>
  MEDIA_THEMES.filter((palette) => isThemeForDevice(palette, device));

/** scene per built-in theme, for the pre-paint script and <html data-scene>. */
export const BUILT_IN_THEME_SCENES: Record<string, ThemeScene> = Object.fromEntries(
  THEME_PALETTES.filter((theme) => theme.scene).map((theme) => [theme.id, theme.scene!]),
);

export const BUILT_IN_BY_ID = new Map(THEME_PALETTES.map((t) => [t.id, t]));


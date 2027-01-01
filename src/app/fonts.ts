/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import localFont from "next/font/local";

/**
 * Self-hosted variable fonts (files live in ./fonts, licensed under OFL).
 * No request to Google at runtime or build time. One file per family covers
 * every weight (100–900), and next/font adds size-adjusted fallbacks so the
 * text doesn't jump when the font loads (protects CLS).
 */
export const montserrat = localFont({
  src: "./fonts/Montserrat-Variable.woff2",
  variable: "--font-montserrat",
  weight: "100 900",
  display: "swap",
  preload: true,
  fallback: ["ui-sans-serif", "system-ui", "Segoe UI", "Roboto", "Arial", "sans-serif"],
});

/**
 * The editorial voice. Instrument Serif is a high-contrast display face with a
 * single weight: used only for statements (hero line, section statements, the
 * footer wordmark). It is *not* the UI font — that stays Montserrat — so the
 * product keeps one voice for chrome and a second, more human one for claims.
 */
export const instrumentSerif = localFont({
  src: [
    { path: "./fonts/InstrumentSerif-Regular.woff2", weight: "400", style: "normal" },
    { path: "./fonts/InstrumentSerif-Italic.woff2", weight: "400", style: "italic" },
  ],
  variable: "--font-instrument",
  display: "swap",
  // Landing-only weight: preloading it everywhere would cost chat routes ~44 KB.
  preload: false,
  fallback: ["Iowan Old Style", "Georgia", "Times New Roman", "serif"],
  adjustFontFallback: "Times New Roman",
});

export const jetbrainsMono = localFont({
  src: "./fonts/JetBrainsMono-Variable.woff2",
  variable: "--font-jetbrains",
  weight: "100 800",
  display: "swap",
  // Mono is only used for small labels/code — don't compete with the hero font.
  preload: false,
  fallback: ["ui-monospace", "SFMono-Regular", "Menlo", "Consolas", "monospace"],
});

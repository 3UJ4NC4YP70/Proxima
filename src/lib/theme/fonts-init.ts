/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * The pre-paint half of the font voice picker. Kept in its own file (and
 * imported only by the root layout, a server component) so the script string
 * never rides along in a client bundle — client code imports ./fonts for the
 * choices and the hook instead.
 */
import { FONT_CHOICES, FONT_STORAGE_KEY } from "./fonts";

const OVERRIDES: Record<string, string> = {};
for (const choice of FONT_CHOICES) {
  if (choice.stack) OVERRIDES[choice.id] = choice.stack;
}

/**
 * Runs before paint (see layout.tsx) so a stored choice never flashes the
 * default font first. Inline style beats every stylesheet, including the
 * per-theme `--font-body` rules.
 */
export const fontInitScript = `(function(){try{var id=localStorage.getItem(${JSON.stringify(FONT_STORAGE_KEY)});var s=${JSON.stringify(OVERRIDES)}[id];if(!s)return;var d=document.documentElement;d.style.setProperty("--font-voice",s);d.style.setProperty("--font-sans",s)}catch(e){}})();`;

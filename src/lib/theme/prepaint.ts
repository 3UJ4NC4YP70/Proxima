/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * Server-only pre-paint theme assets (inline <style> + tiny <head> script).
 * Keeping this separate from src/lib/theme.ts means importing the server-only
 * pre-paint assets never pulls the theme store, custom-theme editor, or color
 * utilities into a client bundle.
 */
import {
  BUILT_IN_THEME_SCENES,
  DEFAULT_THEME_FOR_MODE,
  THEME_PALETTES,
  THEME_TOKEN_VARS,
  } from "./catalog";
import {
  BUILT_IN_THEME_MODES,
  THEME_STYLE_ID,
  themeStyleSheet,
} from "./palettes";
import {
  CUSTOM_THEMES_STORAGE_KEY,
  DEFAULT_THEME,
  PALETTE_STORAGE_KEY,
  THEME_STORAGE_KEY,
  THEME_COLORS,
} from "./storage";

/** Status-bar colours for the original themes (used before any theme is applied). */
export { THEME_COLORS, THEME_STYLE_ID, themeStyleSheet };

/** id → twin id, so the tiny script can swap Midnight ⇄ Ocean without app code. */
const TWINS: Record<string, string> = Object.fromEntries(
  THEME_PALETTES.filter((theme) => theme.twin).map((theme) => [theme.id, theme.twin!]),
);

/**
 * Runs in <head> BEFORE the page paints. It adds class "js" (lets CSS hide
 * scroll-reveal content only when JavaScript works), then applies the saved
 * mode + palette, so there is no flash of the wrong colours.
 *
 * Keep it small and dependency-free: it ships inside every page.
 */
export const themeInitScript = `(function(){var d=document.documentElement;d.classList.add("js");try{
var m=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});
if(m!=="dark"&&m!=="light"&&m!=="system")m=${JSON.stringify(DEFAULT_THEME)};
var dark=m==="dark"||(m==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);
var mode=dark?"dark":"light";
var modes=${JSON.stringify(BUILT_IN_THEME_MODES)},scenes=${JSON.stringify(BUILT_IN_THEME_SCENES)},twins=${JSON.stringify(TWINS)},
defaults=${JSON.stringify(DEFAULT_THEME_FOR_MODE)},vars=${JSON.stringify(THEME_TOKEN_VARS)};
var pid=localStorage.getItem(${JSON.stringify(PALETTE_STORAGE_KEY)})||"",custom=[];
try{custom=JSON.parse(localStorage.getItem(${JSON.stringify(CUSTOM_THEMES_STORAGE_KEY)})||"[]")||[]}catch(e){custom=[]}
function find(id){if(!id)return null;for(var i=0;i<custom.length;i++){var c=custom[i];if(c&&c.id===id&&(c.mode==="dark"||c.mode==="light")&&c.tokens)return c}
if(modes[id])return{id:id,mode:modes[id]};return null}
var t=find(pid);
if(!t||t.mode!==mode){var twin=t&&twinCheck(t);t=twin&&twin.mode===mode?twin:{id:defaults[mode],mode:mode}}
function twinCheck(x){return twins[x.id]?find(twins[x.id]):null}
d.classList.toggle("dark",mode==="dark");d.style.colorScheme=mode;d.setAttribute("data-theme",t.id);
if(scenes[t.id])d.setAttribute("data-scene",scenes[t.id]);else d.removeAttribute("data-scene");
for(var k in vars)d.style.removeProperty(vars[k]);
var color=null;
if(t.tokens&&t.mode===mode){for(var k2 in vars){var v=t.tokens[k2];if(typeof v==="string")d.style.setProperty(vars[k2],v)}color=typeof t.tokens.bg==="string"?t.tokens.bg:null}
if(!color){var s=getComputedStyle(d).getPropertyValue("--bg");color=s&&s.trim()?s.trim():(mode==="dark"?"#0b0d12":"#f8fafc")}
var meta=document.querySelector('meta[name="theme-color"]');if(meta)meta.setAttribute("content",color);
}catch(e){document.documentElement.classList.add("dark")}})();`;

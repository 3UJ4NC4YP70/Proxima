#!/usr/bin/env node
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * PROXIMA branded build banner + status dashboard.
 * Prints a colorful, decorative status board so build logs feel like a real
 * product boot sequence (and carry the creator credit the owner asked for).
 *
 * Used by: npm run vercel-build / npm run build / npm run dev (via package.json).
 * Safe to run anywhere (no secrets printed, exits 0).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

const colorEnabled = process.env.NO_COLOR ? false : true;
const on = (code) => (colorEnabled ? `\x1b[${code}m` : "");
const off = () => (colorEnabled ? "\x1b[0m" : "");
const c = {
  reset: off(),
  bold: on("1"),
  dim: on("2"),
  red: on("31"),
  green: on("32"),
  yellow: on("33"),
  blue: on("34"),
  magenta: on("35"),
  cyan: on("36"),
  white: on("37"),
  gray: on("90"),
  brightCyan: on("96"),
  brightMagenta: on("95"),
  brightGreen: on("92"),
  brightYellow: on("93"),
  brightBlue: on("94"),
  bgMagenta: on("45"),
};

const W = 68;
const line = (s = "") => console.log(s);
const pad = (s, n) => s + " ".repeat(Math.max(0, n - s.length));
const stripAnsi = (s) => s.replace(/\x1b\[[0-9;]*m/g, "");
const center = (s) => {
  const visible = stripAnsi(s).length;
  const left = Math.max(0, Math.floor((W - 2 - visible) / 2));
  const right = Math.max(0, W - 2 - visible - left);
  return `${c.cyan}║${c.reset}${" ".repeat(left)}${s}${" ".repeat(right)}${c.cyan}║${c.reset}`;
};
const row = (s) => {
  const visible = stripAnsi(s).length;
  const right = Math.max(0, W - 2 - visible);
  return `${c.cyan}║${c.reset} ${s}${" ".repeat(Math.max(0, right - 1))}${c.cyan}║${c.reset}`;
};

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(path.join(root, file), "utf8"));
  } catch {
    return null;
  }
}

const pkg = readJson("package.json") || {};
const cfg = readJson("config.json") || {};
const appName = cfg?.app?.name || "PROXIMA";
const version = cfg?.app?.version || pkg.version || "0.0.0";
const tagline = cfg?.app?.tagline || "Premium Core AI";
const creator = cfg?.identity?.developers?.lead || "Sujan Shrestha";

const env = process.env;
const vercelEnv = env.VERCEL_ENV || (env.VERCEL ? "vercel" : "local");
const node = process.version;

const checks = [
  {
    label: "Config",
    ok: Boolean(cfg && cfg.app && cfg.identity),
    detail: cfg?.app?.name ? `${cfg.app.name} config loaded` : "config.json missing",
  },
  {
    label: "Identity",
    ok: Boolean(cfg?.identity?.name),
    detail: cfg?.identity?.name ? `${cfg.identity.name} persona ready` : "identity not set",
  },
  {
    label: "AI Engine",
    ok: Boolean(cfg?.ai?.defaultProvider),
    detail: cfg?.ai?.defaultProvider
      ? `provider: ${cfg.ai.defaultProvider} · mode: ${cfg.ai.defaultMode || "thinking"}`
      : "AI provider not configured",
  },
  {
    label: "Database",
    ok: Boolean(env.DATABASE_URL && env.DIRECT_URL),
    warn: Boolean(env.DATABASE_URL && !env.DIRECT_URL),
    detail: env.DATABASE_URL && env.DIRECT_URL
      ? "DATABASE_URL + DIRECT_URL detected"
      : env.DATABASE_URL
        ? "DATABASE_URL set (DIRECT_URL missing)"
        : "no database env (preview/local may skip)",
  },
  {
    label: "Auth",
    ok: Boolean(env.AUTH_SECRET),
    detail: env.AUTH_SECRET ? "AUTH_SECRET detected" : "AUTH_SECRET not set",
  },
  {
    label: "Theme System",
    ok: true,
    detail: "themes + glass UI ready",
  },
  {
    label: "Sandbox",
    ok: cfg?.features?.sandboxEnabled !== false,
    detail: cfg?.features?.sandboxEnabled !== false ? "sandbox enabled" : "sandbox disabled",
  },
];

const top = `${c.cyan}╔${"═".repeat(W - 2)}╗${c.reset}`;
const mid = `${c.cyan}╠${"═".repeat(W - 2)}╣${c.reset}`;
const bot = `${c.cyan}╚${"═".repeat(W - 2)}╝${c.reset}`;

line();
line(top);
line(center(`${c.bold}${c.brightMagenta}██████╗ ██████╗  ██████╗ ██╗  ██╗██╗███╗   ███╗ █████╗ ${c.reset}`));
line(center(`${c.bold}${c.brightMagenta}██╔══██╗██╔══██╗██╔═══██╗╚██╗██╔╝██║████╗ ████║██╔══██╗${c.reset}`));
line(center(`${c.bold}${c.brightMagenta}██████╔╝██████╔╝██║   ██║ ╚███╔╝ ██║██╔████╔██║███████║${c.reset}`));
line(center(`${c.bold}${c.brightMagenta}██╔═══╝ ██╔══██╗██║   ██║ ██╔██╗ ██║██║╚██╔╝██║██╔══██║${c.reset}`));
line(center(`${c.bold}${c.brightMagenta}██║     ██║  ██║╚██████╔╝██╔╝ ██╗██║██║ ╚═╝ ██║██║  ██║${c.reset}`));
line(center(`${c.bold}${c.brightMagenta}╚═╝     ╚═╝  ╚═╝ ╚═════╝ ╚═╝  ╚═╝╚═╝╚═╝     ╚═╝╚═╝  ╚═╝${c.reset}`));
line(center(`${c.dim}${c.white}${tagline}${c.reset}`));
line(mid);
line(row(`${c.bold}${c.brightCyan}${appName}${c.reset}  ${c.dim}v${version}${c.reset}  ${c.gray}·${c.reset}  ${c.white}Node ${node}${c.reset}  ${c.gray}·${c.reset}  ${c.white}${vercelEnv}${c.reset}`));
line(row(`${c.gray}Created & Approved by${c.reset} ${c.bold}${c.brightGreen}${creator}${c.reset}`));
line(mid);
line(row(`${c.bold}${c.white}SYSTEM STATUS DASHBOARD${c.reset}`));
line(row(`${c.gray}${"─".repeat(W - 4)}${c.reset}`));

for (const item of checks) {
  const state = item.ok ? "loaded" : item.warn ? "warn" : item.error ? "error" : "pending";
  const icon =
    state === "loaded"
      ? `${c.brightGreen}✔ LOADED ${c.reset}`
      : state === "warn"
        ? `${c.brightYellow}⚠ WARNING${c.reset}`
        : state === "error"
          ? `${c.red}✖ ERROR  ${c.reset}`
          : `${c.brightYellow}◌ LOADING${c.reset}`;
  const dot =
    state === "loaded"
      ? `${c.brightGreen}●${c.reset}`
      : state === "warn"
        ? `${c.brightYellow}●${c.reset}`
        : state === "error"
          ? `${c.red}●${c.reset}`
          : `${c.brightYellow}●${c.reset}`;
  const label = `${c.bold}${c.white}${pad(item.label, 14)}${c.reset}`;
  const detail = `${c.gray}${item.detail}${c.reset}`;
  line(row(`${dot} ${label} ${icon}  ${detail}`));
}

line(row(`${c.gray}${"─".repeat(W - 4)}${c.reset}`));
const loaded = checks.filter((x) => x.ok).length;
const total = checks.length;
const errors = checks.filter((x) => x.error).length;
const warnings = checks.filter((x) => x.warn && !x.ok).length;
const pending = checks.filter((x) => !x.ok && !x.warn && !x.error).length;
line(row(`${c.bold}${c.white}Summary:${c.reset} ${c.brightGreen}${loaded} loaded${c.reset}  ${c.gray}·${c.reset}  ${c.brightYellow}${pending} loading${c.reset}  ${c.gray}·${c.reset}  ${warnings ? `${c.brightYellow}${warnings} warning${c.reset}` : `${c.brightGreen}0 warnings${c.reset}`}  ${c.gray}·${c.reset}  ${errors ? `${c.red}${errors} error${c.reset}` : `${c.brightGreen}0 errors${c.reset}`}  ${c.gray}(${total} checks)${c.reset}`));
line(row(`${c.gray}Build target:${c.reset} ${c.white}${env.npm_lifecycle_event || "run"}${c.reset}  ${c.gray}·${c.reset}  ${c.gray}${new Date().toISOString()}${c.reset}`));
line(mid);
line(center(`${c.dim}${c.brightMagenta}✦  PROXIMA — built with care by ${creator}  ✦${c.reset}`));
line(bot);
line();

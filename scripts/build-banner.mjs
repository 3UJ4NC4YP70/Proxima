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
const rgb = (r, g, b) => (colorEnabled ? `\x1b[38;2;${r};${g};${b}m` : "");
const bgRgb = (r, g, b) => (colorEnabled ? `\x1b[48;2;${r};${g};${b}m` : "");

const c = {
  reset: off(),
  bold: on("1"),
  dim: on("2"),
  italic: on("3"),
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
  brightWhite: on("97"),
};

const W = 74;
const line = (s = "") => console.log(s);
const stripAnsi = (s) => s.replace(/\x1b\[[0-9;]*m/g, "");
const padEnd = (s, n) => s + " ".repeat(Math.max(0, n - s.length));
const padStart = (s, n) => " ".repeat(Math.max(0, n - s.length)) + s;
const clamp = (s, n) => {
  const raw = stripAnsi(s);
  if (raw.length <= n) return s;
  let visible = 0;
  let i = 0;
  let out = "";
  let inAnsi = false;
  const limit = Math.max(0, n - 1);
  while (i < s.length && visible < limit) {
    const ch = s[i];
    if (ch === "\x1b") {
      inAnsi = true;
      out += ch;
      i++;
      continue;
    }
    if (inAnsi) {
      out += ch;
      if (/[A-Za-z]/.test(ch)) inAnsi = false;
      i++;
      continue;
    }
    out += ch;
    visible++;
    i++;
  }
  while (i < s.length && s[i] === "\x1b") {
    let j = i;
    while (j < s.length && !/[A-Za-z]/.test(s[j])) j++;
    if (j < s.length) j++;
    out += s.slice(i, j);
    i = j;
  }
  return out + "…" + c.reset;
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
const appName = String(cfg?.app?.name || "PROXIMA");
const shortName = String(cfg?.app?.shortName || appName);
const version = String(cfg?.app?.version || pkg.version || "0.0.0");
const tagline = String(cfg?.app?.tagline || "Premium Core AI");
const creator = String(cfg?.identity?.developers?.lead || "Sujan Shrestha");
const logoUrl = String(cfg?.app?.logoUrl || "").trim();
const configLogo = Array.isArray(cfg?.app?.logo)
  ? cfg.app.logo.map((l) => String(l))
  : typeof cfg?.app?.logo === "string" && cfg.app.logo.trim()
    ? String(cfg.app.logo).split(/\r?\n/)
    : null;
const DEFAULT_LOGO = [
  "██████╗ ██████╗  ██████╗ ██╗  ██╗██╗███╗   ███╗ █████╗ ",
  "██╔══██╗██╔══██╗██╔═══██╗╚██╗██╔╝██║████╗ ████║██╔══██╗",
  "██████╔╝██████╔╝██║   ██║ ╚███╔╝ ██║██╔████╔██║███████║",
  "██╔═══╝ ██╔══██╗██║   ██║ ██╔██╗ ██║██║╚██╔╝██║██╔══██║",
  "██║     ██║  ██║╚██████╔╝██╔╝ ██╗██║██║ ╚═╝ ██║██║  ██║",
  "╚═╝     ╚═╝  ╚═╝ ╚═════╝ ╚═╝  ╚═╝╚═╝╚═╝     ╚═╝╚═╝  ╚═╝",
];
const logoLines = configLogo && configLogo.length > 0 ? configLogo : DEFAULT_LOGO;

const env = process.env;
const vercelEnv = env.VERCEL_ENV || (env.VERCEL ? "vercel" : "local");
const node = process.version;
const now = new Date().toISOString().replace("T", " ").replace(/\.\d+Z$/, " UTC");
const gitSha = (env.VERCEL_GIT_COMMIT_SHA || env.GITHUB_SHA || "").slice(0, 7);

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
      ? `${cfg.ai.defaultProvider} · ${cfg.ai.defaultMode || "thinking"}`
      : "AI provider not configured",
  },
  {
    label: "Logo",
    ok: true,
    detail: configLogo ? "custom (config.json)" : "default PROXIMA logo",
  },
  {
    label: "Database",
    ok: Boolean(env.DATABASE_URL && env.DIRECT_URL),
    warn: Boolean(env.DATABASE_URL && !env.DIRECT_URL),
    detail:
      env.DATABASE_URL && env.DIRECT_URL
        ? "DATABASE_URL + DIRECT_URL detected"
        : env.DATABASE_URL
          ? "DATABASE_URL set (DIRECT_URL missing)"
          : "no database env (preview/local may skip)",
  },
  {
    label: "Auth",
    ok: Boolean(env.AUTH_SECRET),
    detail: env.AUTH_SECRET ? "AUTH_SECRET detected" : "AUTH_SECRET missing",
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

// Futuristic palette
const P = {
  frame: rgb(90, 210, 255),
  frame2: rgb(160, 120, 255),
  glow: rgb(120, 255, 214),
  accent: rgb(255, 110, 199),
  text: rgb(234, 244, 255),
  dim: rgb(140, 160, 185),
  ok: rgb(102, 255, 178),
  warn: rgb(255, 210, 102),
  err: rgb(255, 110, 140),
  blue: rgb(120, 190, 255),
  violet: rgb(186, 140, 255),
  cyan: rgb(120, 245, 255),
};

const glyph = {
  tl: "╭",
  tr: "╮",
  bl: "╰",
  br: "╯",
  h: "─",
  v: "│",
  lt: "├",
  rt: "┤",
};

const frameLine = (left, fill, right, color = P.frame) =>
  `${color}${left}${fill.repeat(W - 2)}${right}${c.reset}`;

const inner = (content, color = P.frame) => {
  const safe = clamp(content, W - 4);
  const visible = stripAnsi(safe).length;
  const rightPad = Math.max(0, W - 4 - visible);
  return `${color}${glyph.v}${c.reset} ${safe}${" ".repeat(rightPad)} ${color}${glyph.v}${c.reset}`;
};

const center = (content, color = P.frame) => {
  const safe = clamp(content, W - 4);
  const visible = stripAnsi(safe).length;
  const left = Math.max(0, Math.floor((W - 4 - visible) / 2));
  const right = Math.max(0, W - 4 - visible - left);
  return `${color}${glyph.v}${c.reset} ${" ".repeat(left)}${safe}${" ".repeat(right)} ${color}${glyph.v}${c.reset}`;
};

const section = (title) => {
  const label = ` ${title} `;
  const leftLen = 4;
  const rightLen = Math.max(0, W - 2 - leftLen - label.length);
  return `${P.frame}${glyph.lt}${glyph.h.repeat(leftLen)}${c.reset}${c.bold}${P.violet}${label}${c.reset}${P.frame}${glyph.h.repeat(rightLen)}${glyph.rt}${c.reset}`;
};

const bar = (ok, warn) => {
  const total = 12;
  const fillCount = ok ? 12 : warn ? 8 : 4;
  const fillChar = "▰";
  const emptyChar = "▱";
  const fill = (ok ? P.ok : warn ? P.warn : P.err) + fillChar.repeat(fillCount) + c.reset;
  const empty = P.dim + emptyChar.repeat(total - fillCount) + c.reset;
  return fill + empty;
};

const badge = (state) => {
  if (state === "loaded") return `${bgRgb(20, 70, 55)}${P.ok}${c.bold} LOADED ${c.reset}`;
  if (state === "warn") return `${bgRgb(70, 55, 15)}${P.warn}${c.bold}  WARN  ${c.reset}`;
  if (state === "error") return `${bgRgb(70, 20, 35)}${P.err}${c.bold} ERROR  ${c.reset}`;
  return `${bgRgb(35, 40, 70)}${P.blue}${c.bold}LOADING ${c.reset}`;
};

const dot = (state) => {
  if (state === "loaded") return `${P.ok}◆${c.reset}`;
  if (state === "warn") return `${P.warn}◆${c.reset}`;
  if (state === "error") return `${P.err}◆${c.reset}`;
  return `${P.blue}◇${c.reset}`;
};

const gradientText = (text) => {
  const colors = [
    [120, 245, 255],
    [140, 210, 255],
    [170, 170, 255],
    [210, 140, 255],
    [255, 120, 220],
  ];
  let out = "";
  const chars = [...text];
  chars.forEach((ch, i) => {
    const t = chars.length <= 1 ? 0 : i / (chars.length - 1);
    const idx = t * (colors.length - 1);
    const lo = Math.floor(idx);
    const hi = Math.min(colors.length - 1, lo + 1);
    const f = idx - lo;
    const [r1, g1, b1] = colors[lo];
    const [r2, g2, b2] = colors[hi];
    const r = Math.round(r1 + (r2 - r1) * f);
    const g = Math.round(g1 + (g2 - g1) * f);
    const b = Math.round(b1 + (b2 - b1) * f);
    out += `${rgb(r, g, b)}${ch}`;
  });
  return out + c.reset;
};

const scan = `${P.dim}${"· ".repeat(Math.floor((W - 4) / 2))}${c.reset}`;

line();
line(frameLine(glyph.tl, glyph.h, glyph.tr, P.frame));
line(center(`${P.dim}◢${c.reset} ${P.cyan}${c.bold}P R O X I M A   C O R E${c.reset} ${P.dim}◣${c.reset}  ${P.dim}SYSTEM BOOT INTERFACE${c.reset}`));
line(frameLine(glyph.lt, glyph.h, glyph.rt, P.frame));
for (const l of logoLines) line(center(gradientText(l)));
line(center(`${P.dim}${c.italic}${tagline}${c.reset}`));
line(center(scan));
line(inner(
  `${P.glow}⬡${c.reset} ${c.bold}${P.text}${appName}${c.reset} ${P.dim}v${version}${c.reset}  ${P.dim}•${c.reset}  ${P.blue}Node ${node}${c.reset}  ${P.dim}•${c.reset}  ${P.violet}${vercelEnv}${c.reset}${gitSha ? `  ${P.dim}•${c.reset}  ${P.dim}${gitSha}${c.reset}` : ""}`
));
line(inner(`${P.glow}⬡${c.reset} ${P.dim}Created & Approved by${c.reset} ${c.bold}${P.ok}${creator}${c.reset}  ${P.dim}•${c.reset}  ${P.dim}${now}${c.reset}`));
line(section("MODULE STATUS MATRIX"));

for (const item of checks) {
  const state = item.ok ? "loaded" : item.warn ? "warn" : "loading";
  const name = `${c.bold}${P.text}${padEnd(item.label, 12)}${c.reset}`;
  const status = badge(state);
  const meter = bar(item.ok, Boolean(item.warn));
  const detail = `${P.dim}${clamp(item.detail, 24)}${c.reset}`;
  line(inner(`${dot(state)} ${name} ${status} ${meter} ${detail}`));
}

const loaded = checks.filter((x) => x.ok).length;
const total = checks.length;
const errors = checks.filter((x) => x.error).length;
const warnings = checks.filter((x) => x.warn && !x.ok).length;
const loading = checks.filter((x) => !x.ok && !x.warn && !x.error).length;
const health = Math.round((loaded / total) * 100);

line(section("BOOT SUMMARY"));
line(inner(
  `${P.dim}HEALTH${c.reset} ${c.bold}${health >= 85 ? P.ok : health >= 60 ? P.warn : P.err}${health}%${c.reset} ${P.dim}│${c.reset} ${P.ok}✔ ${loaded} ok${c.reset} ${P.dim}│${c.reset} ${P.blue}◌ ${loading} load${c.reset} ${P.dim}│${c.reset} ${warnings ? `${P.warn}⚠ ${warnings} warn${c.reset}` : `${P.ok}⚠ 0 warn${c.reset}`} ${P.dim}│${c.reset} ${errors ? `${P.err}✖ ${errors} err${c.reset}` : `${P.ok}✖ 0 err${c.reset}`}`
));
line(inner(`${P.dim}TARGET${c.reset} ${P.text}${env.npm_lifecycle_event || "run"}${c.reset}  ${P.dim}│${c.reset}  ${P.dim}BRAND${c.reset} ${P.text}${shortName}${c.reset}  ${P.dim}│${c.reset}  ${P.dim}MODE${c.reset} ${P.text}${cfg?.ai?.defaultMode || "thinking"}${c.reset}`));
line(frameLine(glyph.lt, glyph.h, glyph.rt, P.frame));
line(center(`${P.accent}✦${c.reset} ${c.bold}${gradientText(`PROXIMA // CREATED & APPROVED BY ${creator.toUpperCase()}`)}${c.reset} ${P.accent}✦${c.reset}`));
line(frameLine(glyph.bl, glyph.h, glyph.br, P.frame));
line();

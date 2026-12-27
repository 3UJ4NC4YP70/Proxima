/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import type { NextConfig } from "next";

/**
 * PROXIMA — Next.js configuration
 *
 * Plain-words summary:
 *  - Adds security headers to every response (see `securityHeaders` below).
 *  - Lets you open the dev server from your phone on the same Wi-Fi.
 *  - Keeps icon imports small (only the icons you use are bundled).
 */

const isDev = process.env.NODE_ENV !== "production";
// Vercel sets VERCEL=1 automatically. Used to enable HTTPS-only rules there.
const isVercel = process.env.VERCEL === "1";
// Set ALLOW_FRAMING=true only if you need to embed the site in an iframe
// (for example a preview tool). Production default: framing is blocked.
const allowFraming = isDev || process.env.ALLOW_FRAMING === "true";

/**
 * Content-Security-Policy: tells the browser which sources are allowed.
 * We don't use per-request nonces, so pages can stay static (= fast).
 * 'unsafe-inline' for scripts is needed for Next's inline bootstrap + our
 * tiny theme script. XSS is prevented at the source: we never inject
 * untrusted HTML (React escapes text; markdown is sanitized).
 */
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  // Google profile pictures and Puter's temporary provider-hosted results are
  // images, not scripts. Puter can use different CDNs for those results.
  "img-src 'self' blob: data: https://lh3.googleusercontent.com https:",
  "font-src 'self'",
  // Server AI providers stay server-side. Puter.js is the explicit browser
  // exception; keep its API/auth origins narrow instead of allowing every
  // cross-origin connection from the app.
  `connect-src 'self' https://api.puter.com https://puter.com https://*.puter.com https://*.puter.site${isDev ? " ws: wss:" : ""}`,
  "media-src 'self' blob:",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  // Google sign-in redirects the login form to accounts.google.com.
  "form-action 'self' https://accounts.google.com",
  allowFraming ? "" : "frame-ancestors 'none'",
  isVercel ? "upgrade-insecure-requests" : "",
]
  .filter(Boolean)
  .join("; ");

const sandboxCsp = [
  "default-src 'self' https: data: blob:",
  "script-src 'self' 'unsafe-inline' 'unsafe-eval' https: blob:",
  "style-src 'self' 'unsafe-inline' https:",
  "img-src 'self' blob: data: https:",
  "font-src 'self' data: https:",
  "connect-src 'self' https: wss: ws:",
  "media-src 'self' blob: data: https:",
  "worker-src 'self' blob:",
  "frame-src 'self' blob: data:",
  "object-src 'none'",
  "base-uri 'self'",
  allowFraming ? "" : "frame-ancestors 'none'",
  isVercel ? "upgrade-insecure-requests" : "",
]
  .filter(Boolean)
  .join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Microphone is allowed for our own pages only (voice input).
  {
    key: "Permissions-Policy",
    value: "camera=(), geolocation=(), microphone=(self), payment=(), usb=()",
  },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin-allow-popups" },
  ...(allowFraming ? [] : [{ key: "X-Frame-Options", value: "DENY" }]),
  ...(isVercel
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=63072000; includeSubDomains; preload",
        },
      ]
    : []),
];

// Hostnames allowed to open the *dev* server (phone on home Wi-Fi, tunnels).
// Add more with ALLOWED_DEV_ORIGINS="my-laptop.local,*.ngrok-free.app"
const extraDevOrigins = (process.env.ALLOWED_DEV_ORIGINS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Keep Node-specific transports out of the server bundle so their socket,
  // TLS, and DNS internals resolve the runtime versions at execution time.
  // Note: @vercel/sandbox must stay bundled (do NOT externalize it). It is an
  // ESM package whose CJS dependency @vercel/drives require()s the ESM-only
  // @workflow/serde — when externalized, that require() throws ERR_REQUIRE_ESM
  // inside the serverless runtime ("Failed to load external module
  // @vercel/sandbox-…"). Bundled, Turbopack resolves the interop at build time.
  serverExternalPackages: ["msedge-tts", "undici", "sharp"],
  allowedDevOrigins: ["192.168.*.*", "10.*.*.*", "172.*.*.*", ...extraDevOrigins],
  images: {
    formats: ["image/avif", "image/webp"],
    remotePatterns: [{ protocol: "https", hostname: "lh3.googleusercontent.com" }],
  },
  experimental: {
    // Tree-shake big icon/animation packages so only used parts ship.
    optimizePackageImports: ["@phosphor-icons/react"],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      { source: "/(.*)", headers: securityHeaders },
      {
        // `/sandbox` hosts the strictly sandboxed live preview `<iframe srcDoc>`
        // (without `allow-same-origin`). Relax CSP on `/sandbox` only so generated
        // websites can load CDN libraries (Three.js, Tailwind, Chart.js, React,
        // Google Fonts, public images/APIs) inside the isolated preview.
        source: "/sandbox",
        headers: [{ key: "Content-Security-Policy", value: sandboxCsp }],
      },
      {
        // Static theme videos, posters, and meme stickers cache locally so
        // looping and switching themes never stalls on repeat downloads.
        source: "/media/:path*",
        headers: [
          { key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" },
        ],
      },
      {
        // The service worker must never be cached, so phones always get the latest one.
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
        ],
      },
    ];
  },
};

export default nextConfig;

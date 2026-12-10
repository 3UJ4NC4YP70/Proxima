#!/usr/bin/env node
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * Setup doctor:   npm run env:check
 *
 * Checks your .env.local step by step and tells you exactly what to fix:
 *   1. Are all the required values there and in the right format?
 *   2. Can we reach your Neon database?
 *   3. Have the database tables been created (migrations)?
 *   4. Is the AI engine configured? (Phase 3)
 */
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
config({ quiet: true });

const ok = (msg) => console.log(`  \x1b[32m✓\x1b[0m ${msg}`);
const bad = (msg, fix) => {
  console.log(`  \x1b[31m✗\x1b[0m ${msg}`);
  if (fix) console.log(`      → ${fix}`);
  failures++;
};
const info = (msg) => console.log(`  \x1b[90m•\x1b[0m ${msg}`);
let failures = 0;

const env = process.env;
const pg = /^postgres(ql)?:\/\//;
const isLocal = (url) => {
  try {
    return ["localhost", "127.0.0.1", "[::1]", "host.docker.internal"].includes(new URL(url).hostname);
  } catch {
    return false;
  }
};
const localDb = env.DATABASE_URL ? isLocal(env.DATABASE_URL) : false;

console.log("\nPROXIMA setup check\n");
console.log("1) Settings in .env.local");

if (!env.DATABASE_URL)
  bad("DATABASE_URL is missing", "Neon → Connect → pooling ON → copy (docs/ACCOUNTS.md section A, step 5)");
else if (!pg.test(env.DATABASE_URL)) bad("DATABASE_URL should start with postgresql://");
else if (localDb) ok("DATABASE_URL (local Postgres on this computer)");
else if (!env.DATABASE_URL.includes("-pooler"))
  bad(
    "DATABASE_URL should be the POOLED string (contains -pooler)",
    "In Neon's Connect popup turn Connection pooling ON",
  );
else ok("DATABASE_URL (pooled)");

if (!env.DIRECT_URL)
  bad("DIRECT_URL is missing", "Neon → Connect → pooling OFF → copy (docs/ACCOUNTS.md section A, step 6)");
else if (!pg.test(env.DIRECT_URL)) bad("DIRECT_URL should start with postgresql://");
else if (localDb) ok("DIRECT_URL (local Postgres)");
else if (env.DIRECT_URL.includes("-pooler"))
  bad("DIRECT_URL must NOT contain -pooler", "In Neon's Connect popup turn Connection pooling OFF");
else ok("DIRECT_URL (direct)");

if (!env.AUTH_SECRET)
  bad("AUTH_SECRET is missing", "Run the generator command in docs/ACCOUNTS.md (Auth secret)");
else if (env.AUTH_SECRET.length < 32) bad("AUTH_SECRET is too short (needs 32+ characters)");
else ok("AUTH_SECRET");

if (!env.AUTH_GOOGLE_ID) bad("AUTH_GOOGLE_ID is missing", "Google Cloud → Clients → Proxima Web → Client ID");
else if (!env.AUTH_GOOGLE_ID.endsWith(".apps.googleusercontent.com"))
  bad("AUTH_GOOGLE_ID should end with .apps.googleusercontent.com");
else ok("AUTH_GOOGLE_ID");

if (!env.AUTH_GOOGLE_SECRET)
  bad("AUTH_GOOGLE_SECRET is missing", "Google Cloud → Clients → Proxima Web → Client secret");
else ok("AUTH_GOOGLE_SECRET");

if (env.SETUP_CHECK_TOKEN) {
  if (env.SETUP_CHECK_TOKEN.length < 32)
    bad("SETUP_CHECK_TOKEN is too short (needs 32+ characters)", "Generate a new random token");
  else ok("SETUP_CHECK_TOKEN (setup-doctor recovery access)");
} else {
  info("Setup doctor: signed-in users only; set SETUP_CHECK_TOKEN for recovery when login is broken");
}

if (env.AUTH_RESEND_KEY && env.AUTH_EMAIL_FROM) ok("Email login: ON (Resend configured)");
else info("Email login: off (optional — add AUTH_RESEND_KEY + AUTH_EMAIL_FROM later)");

console.log("\n2) Database connection");
if (env.DATABASE_URL && pg.test(env.DATABASE_URL)) {
  try {
    let query;
    let close = async () => {};
    if (localDb) {
      const { default: pgLib } = await import("pg");
      const client = new pgLib.Client({ connectionString: env.DATABASE_URL });
      await client.connect();
      query = async (text) => (await client.query(text)).rows;
      close = () => client.end();
    } else {
      const { neon } = await import("@neondatabase/serverless");
      const sql = neon(env.DATABASE_URL);
      query = (text) => sql.query(text);
    }
    const started = Date.now();
    await query("select 1");
    ok(`Connected to ${localDb ? "local Postgres" : "Neon"} (${Date.now() - started} ms)`);

    console.log("\n3) Database tables");
    const [row] = await query(
      `select to_regclass('public."User"') as users, to_regclass('public."Conversation"') as convos`,
    );
    await close();
    if (row.users && row.convos) ok("Tables exist (migrations applied)");
    else bad("Tables not found", "Run:  npm run db:deploy");
  } catch (error) {
    bad(
      `Could not connect: ${error.message}`,
      "Re-copy DATABASE_URL from Neon; check your internet connection",
    );
  }
} else {
  info("Skipped (fix DATABASE_URL first)");
}

console.log("\n4) AI engine");
const rawProvider = (env.AI_PROVIDER || "").trim();
const provider = rawProvider.toLowerCase() || "nvidia";
if (provider === "mock") {
  info("AI_PROVIDER=mock — using the fake offline AI (fine for development)");
} else if (provider === "render" || provider === "sujan-core") {
  bad(
    `AI_PROVIDER "${rawProvider}" was removed (Render/Sujan-Core is no longer used)`,
    'Use "nvidia" (default) or "mock". Set NVIDIA_API_KEY for real replies.',
  );
} else if (provider !== "nvidia") {
  bad(
    `AI_PROVIDER "${rawProvider}" is unknown`,
    'Use "nvidia" (default) or "mock", or leave it empty',
  );
} else {
  const key = (env.NVIDIA_API_KEY || "").trim();
  if (!key) {
    bad(
      "NVIDIA_API_KEY is missing",
      "Get a key from https://build.nvidia.com and set NVIDIA_API_KEY in .env.local (or Vercel env vars)",
    );
  } else {
    const baseURL = (env.NVIDIA_BASE_URL || "https://integrate.api.nvidia.com/v1").trim().replace(/\/+$/, "");
    info(`Checking NVIDIA API at ${baseURL} ...`);
    try {
      const started = Date.now();
      const res = await fetch(`${baseURL}/models`, {
        method: "GET",
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(20_000),
      });
      if (res.ok) {
        ok(`NVIDIA API key accepted (${Date.now() - started} ms)`);
      } else if (res.status === 401 || res.status === 403) {
        bad(`NVIDIA API key was rejected (HTTP ${res.status})`, "Check NVIDIA_API_KEY (copy it again from build.nvidia.com)");
      } else {
        bad(`NVIDIA API responded with HTTP ${res.status}`, "Check NVIDIA_API_KEY / NVIDIA_BASE_URL and try again");
      }
    } catch (error) {
      bad(
        `NVIDIA API not reachable: ${error.name === "TimeoutError" ? "timed out" : error.message}`,
        "Check your internet connection and NVIDIA_BASE_URL, or set AI_PROVIDER=mock to develop offline",
      );
    }
  }
}

console.log("");
if (failures) {
  console.log(`\x1b[31m${failures} problem(s) found.\x1b[0m Fix them in .env.local, then run this again.\n`);
  process.exit(1);
}
console.log("\x1b[32mAll good! Run `npm run dev` and open http://localhost:3000/login\x1b[0m\n");

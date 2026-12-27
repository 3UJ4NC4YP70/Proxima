/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { z } from "zod";

/**
 * Server environment variables, checked with zod.
 * If something is missing you get ONE clear message listing what to fix,
 * instead of a confusing crash later. See docs/ACCOUNTS.md for how to get each value.
 */
const postgresUrl = z
  .string()
  .regex(/^postgres(ql)?:\/\//, "must start with postgresql:// (copy it from Neon → Connect)");

const serverSchema = z.object({
  DATABASE_URL: postgresUrl,
  DIRECT_URL: postgresUrl.optional(),
  AUTH_SECRET: z.string().min(32, "must be at least 32 characters (generate one, see docs/ACCOUNTS.md)"),
  AUTH_GOOGLE_ID: z
    .string()
    .endsWith(".apps.googleusercontent.com", "should end with .apps.googleusercontent.com"),
  AUTH_GOOGLE_SECRET: z.string().min(10, "copy the Client secret from Google Cloud → Clients"),
  // Optional recovery token for /api/status?setup=1 when login is misconfigured.
  SETUP_CHECK_TOKEN: z
    .string()
    .min(32, "must be at least 32 characters (generate one, see docs/ACCOUNTS.md)")
    .optional(),
  // Optional owner key for the /admin/adminkey dashboard. Length is enforced
  // where it is read (src/lib/admin/key.ts) so a short value simply leaves
  // that dashboard in its setup state instead of failing app startup.
  ADMIN_KEY: z.string().optional(),
  // Optional GitHub repository connector. Dedicated values can override the
  // GitHub login OAuth app; the callback URL must be registered with GitHub.
  GITHUB_CONNECTOR_CLIENT_ID: z.string().optional(),
  GITHUB_CONNECTOR_CLIENT_SECRET: z.string().optional(),
  GITHUB_CONNECTOR_REDIRECT_URI: z.string().url().optional(),
  GITHUB_CONNECTOR_SCOPE: z.string().max(200).optional(),
  // Phase 3: AI engine (all optional — sensible defaults).
  // Any value is accepted: mistakes are handled (with a tip) in src/lib/ai/settings.ts.
  AI_PROVIDER: z.string().optional(),
  CLOUDFLARE_ACCOUNT_ID: z.string().optional(),
  CLOUDFLARE_API_TOKEN: z.string().optional(),
  AI_TIMEOUT_MS: z.coerce.number().int().min(5_000).max(300_000).optional(),
  // Phase 6: NVIDIA NIM. Optional here so setup/diagnostics can report clearly.
  NVIDIA_API_KEY: z.string().min(10, "copy the API key from build.nvidia.com").optional(),
  NVIDIA_MODEL: z.string().optional(),
  NVIDIA_FAST_MODEL: z.string().optional(),
  NVIDIA_VISION_MODEL: z.string().optional(),
  NVIDIA_MAX_TOKENS: z.coerce.number().int().min(256).max(65_536).optional(),
  NVIDIA_ENABLE_THINKING: z.enum(["true", "false"]).optional(),
  NVIDIA_REASONING_BUDGET: z.coerce.number().int().min(128).max(131_072).optional(),
  NVIDIA_TIMEOUT_MS: z.coerce.number().int().min(5_000).max(300_000).optional(),
  // Optional Gemini vision reader; the main AI provider remains unchanged.
  GEMINI_API_KEY: z.string().optional(),
  GOOGLE_API_KEY: z.string().optional(),
  GEMINI_VISION_MODEL: z.string().optional(),
  ALLOWED_ORIGINS: z.string().optional(),
});

export type ServerEnv = z.infer<typeof serverSchema>;

export type EnvCheck = { ok: true; env: ServerEnv } | { ok: false; problems: string[] };

export function checkEnv(source: Record<string, string | undefined> = process.env): EnvCheck {
  // Treat empty strings as "not set".
  const cleaned = Object.fromEntries(Object.entries(source).filter(([, v]) => v !== undefined && v !== ""));
  const result = serverSchema.safeParse(cleaned);
  if (result.success) return { ok: true, env: result.data };
  const problems = result.error.issues.map((issue) => {
    const key = issue.path.join(".");
    return issue.code === "invalid_type" ? `${key} is missing` : `${key} ${issue.message}`;
  });
  return { ok: false, problems };
}

/** Prints a friendly report at server start (called from src/instrumentation.ts). */
export function reportEnv(): boolean {
  const result = checkEnv();
  if (result.ok) return true;
  const line = "─".repeat(64);
  console.error(
    [
      "",
      line,
      " PROXIMA: some settings in .env.local are missing or wrong:",
      ...result.problems.map((p) => `   • ${p}`),
      "",
      " Fix: follow docs/ACCOUNTS.md, then restart `npm run dev`.",
      " (Pages that don't need login still work; login/chat won't.)",
      line,
      "",
    ].join("\n"),
  );
  return false;
}

const OAUTH_CREDENTIALS = {
  google: ["AUTH_GOOGLE_ID", "AUTH_GOOGLE_SECRET"],
  github: ["AUTH_GITHUB_ID", "AUTH_GITHUB_SECRET"],
} as const;

export type OAuthProvider = keyof typeof OAUTH_CREDENTIALS;

/** True when an OAuth provider has both its Client ID and Client Secret set. */
export function isOAuthConfigured(provider: OAuthProvider): boolean {
  const [idKey, secretKey] = OAUTH_CREDENTIALS[provider];
  return Boolean(process.env[idKey] && process.env[secretKey]);
}

/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { z } from "zod";
import { ApiError } from "@/lib/api/http";

/**
 * Vercel Sandbox authentication is resolved server-side.
 *
 * - On Vercel and in local development after `vercel env pull`, the SDK uses
 *   VERCEL_OIDC_TOKEN automatically.
 * - Outside Vercel, supply the complete VERCEL_TOKEN + VERCEL_TEAM_ID (or
 *   VERCEL_ORG_ID) + VERCEL_PROJECT_ID set.
 *
 * We deliberately reject partial access-token configuration instead of letting
 * the SDK fall back to an interactive login or an unintended default project.
 */
export type VercelSandboxCredentials =
  { mode: "oidc" } | { mode: "token"; token: string; teamId: string; projectId: string };

export type RemoteSandboxConfig = { url: string; secret: string };
export type SandboxApiConfig = { key: string };

export class SandboxConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "SandboxConfigurationError";
  }
}

export class SandboxNotConfiguredError extends Error {
  constructor() {
    super(
      "Cloud workspaces are not configured. Set PROXIMA_LOCAL_SHELL=true for /Shell/ProximaLinuxRealShell, set SANDBOX_API_URL and SANDBOX_API_SECRET for the separate sandbox API, set SANDBOXAPI_KEY for SandboxAPI, or run `vercel link` and `vercel env pull` (or set VERCEL_TOKEN, VERCEL_TEAM_ID, and VERCEL_PROJECT_ID) for Vercel Sandbox.",
    );
    this.name = "SandboxNotConfiguredError";
  }
}

function clean(value: string | undefined): string {
  return value?.trim().replace(/^['"]|['"]$/g, "") ?? "";
}

/** Explicit opt-in for Proxima's in-process real Linux shell (`/Shell/ProximaLinuxRealShell`). */
export function isLocalRealShellEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  const flag = clean(env.PROXIMA_LOCAL_SHELL).toLowerCase();
  if (["1", "true", "yes", "on"].includes(flag)) return true;
  const provider = clean(env.PROXIMA_REAL_SHELL_PROVIDER).toLowerCase();
  return provider === "local" || provider === "proxima-linux-real-shell";
}

/** Direct SandboxAPI key documented at https://sandboxapi.dev/docs/. */
export function getSandboxApiConfig(
  env: Record<string, string | undefined> = process.env,
): SandboxApiConfig | null {
  const key = clean(env.SANDBOXAPI_KEY);
  return key ? { key } : null;
}

export function resolveVercelSandboxCredentials(
  env: Record<string, string | undefined> = process.env,
): VercelSandboxCredentials {
  if (clean(env.VERCEL_OIDC_TOKEN)) return { mode: "oidc" };

  const token = clean(env.VERCEL_TOKEN);
  const teamId = clean(env.VERCEL_TEAM_ID) || clean(env.VERCEL_ORG_ID);
  const projectId = clean(env.VERCEL_PROJECT_ID);
  const supplied = [token, teamId, projectId].filter(Boolean).length;

  // Vercel's function runtime can resolve OIDC from its own context even when
  // the token is not copied into process.env. Never fall back to a login prompt.
  if (supplied === 0 && ["1", "true"].includes(clean(env.VERCEL).toLowerCase())) {
    return { mode: "oidc" };
  }
  if (supplied === 0) throw new SandboxNotConfiguredError();
  if (supplied !== 3) {
    throw new SandboxConfigurationError(
      "Vercel Sandbox access-token setup is incomplete. Set VERCEL_TOKEN, VERCEL_TEAM_ID (or VERCEL_ORG_ID), and VERCEL_PROJECT_ID together.",
    );
  }

  return { mode: "token", token, teamId, projectId };
}

export function getRemoteSandboxConfig(
  env: Record<string, string | undefined> = process.env,
): RemoteSandboxConfig | null {
  const url = clean(env.SANDBOX_API_URL).replace(/\/+$/, "");
  const secret = clean(env.SANDBOX_API_SECRET);
  if (!url && !secret) return null;
  if (!url || !secret) {
    throw new SandboxConfigurationError(
      "Set SANDBOX_API_URL and SANDBOX_API_SECRET together to use the separate sandbox API.",
    );
  }

  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    throw new SandboxConfigurationError("SANDBOX_API_URL must be a valid URL.");
  }
  const local = ["localhost", "127.0.0.1"].includes(parsed.hostname);
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && local)) {
    throw new SandboxConfigurationError("SANDBOX_API_URL must use HTTPS outside local development.");
  }

  return { url, secret };
}

export function isCloudSandboxConfigured(env: Record<string, string | undefined> = process.env): boolean {
  try {
    // Mirror provider selection: explicit local shell / SandboxAPI win when
    // configured, and a partial remote configuration is an error rather than a
    // silent fallback.
    if (isLocalRealShellEnabled(env)) return true;
    if (getSandboxApiConfig(env)) return true;
    if (getRemoteSandboxConfig(env)) return true;
    resolveVercelSandboxCredentials(env);
    return true;
  } catch {
    return false;
  }
}

/**
 * Whether a durable Linux workspace is available. SandboxAPI one-shot mode is
 * intentionally excluded: it can execute bash, but cannot preserve files.
 */
export function isPersistentCloudSandboxConfigured(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (isLocalRealShellEnabled(env)) return true;
  try {
    resolveVercelSandboxCredentials(env);
    return true;
  } catch (error) {
    if (!(error instanceof SandboxNotConfiguredError)) return false;
    try {
      return Boolean(getRemoteSandboxConfig(env));
    } catch {
      return false;
    }
  }
}

export function sandboxConfigurationResponse(error: unknown): ApiError {
  if (error instanceof SandboxNotConfiguredError) {
    return new ApiError(503, "sandbox_not_configured", error.message, { "Retry-After": "60" });
  }
  if (error instanceof SandboxConfigurationError) {
    return new ApiError(503, "sandbox_misconfigured", error.message);
  }
  throw error;
}

export const cloudSandboxNameSchema = z
  .string()
  .min(4)
  .max(48)
  .regex(/^[a-z][a-z0-9-]*$/, "Use a lowercase letter first, then letters, numbers, or hyphens.");

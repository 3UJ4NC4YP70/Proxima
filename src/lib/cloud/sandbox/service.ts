/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { createHash } from "node:crypto";
import {
  getRemoteSandboxConfig,
  getSandboxApiConfig,
  resolveVercelSandboxCredentials,
  SandboxConfigurationError,
  SandboxNotConfiguredError,
} from "./config";
import { RemoteSandboxProvider } from "./remote";
import { SandboxApiClient, SandboxApiProvider } from "./sandboxapi";
import { VercelSandboxProvider } from "./vercel";
import type {
  CloudSandboxHandle,
  CloudSandboxProvider,
  SandboxCommandInput,
  SandboxCommandResult,
} from "./types";

let provider: CloudSandboxProvider | undefined;

export function getCloudSandboxProvider(): CloudSandboxProvider {
  if (provider) return provider;
  const sandboxApi = getSandboxApiConfig();
  if (sandboxApi) {
    provider = new SandboxApiProvider(new SandboxApiClient(sandboxApi));
    return provider;
  }
  const remote = getRemoteSandboxConfig();
  provider = remote ? new RemoteSandboxProvider(remote) : new VercelSandboxProvider();
  return provider;
}

/**
 * Repository tools require durable file I/O. Prefer Vercel (including its
 * runtime OIDC context) over the ephemeral SandboxAPI one-shot provider.
 */
export function getPersistentCloudSandboxProvider(
  env: Record<string, string | undefined> = process.env,
): CloudSandboxProvider {
  try {
    resolveVercelSandboxCredentials(env);
    return new VercelSandboxProvider();
  } catch (error) {
    if (error instanceof SandboxNotConfiguredError) {
      const remote = getRemoteSandboxConfig(env);
      if (remote) return new RemoteSandboxProvider(remote);
      throw new SandboxConfigurationError(
        "Persistent repository workspaces require Vercel Sandbox with OIDC or a complete Vercel access-token configuration. SandboxAPI one-shot workspaces cannot preserve files.",
      );
    }
    throw error;
  }
}

/**
 * Sandbox names are unique per Vercel project. Derive an opaque, stable name
 * from the authenticated owner and deployment environment; never accept a
 * client-supplied sandbox name.
 */
export function workspaceNameForUser(
  userId: string,
  env = process.env.VERCEL_ENV ?? "development",
  scope = "",
): string {
  if (!userId) throw new Error("A user id is required to derive a workspace name.");
  const digest = createHash("sha256")
    .update(scope ? `proxima:${env}:${userId}:${scope}` : `proxima:${env}:${userId}`)
    .digest("hex");
  return `proxima-${digest.slice(0, 24)}`;
}

export async function getUserWorkspace(
  userId: string,
  signal?: AbortSignal,
  scope = "",
): Promise<CloudSandboxHandle> {
  return getCloudSandboxProvider().getOrCreate({
    name: workspaceNameForUser(userId, process.env.VERCEL_ENV ?? "development", scope),
    persistent: true,
    signal,
  });
}

export async function getPersistentUserWorkspace(
  userId: string,
  signal?: AbortSignal,
  scope = "",
): Promise<CloudSandboxHandle> {
  return getPersistentCloudSandboxProvider().getOrCreate({
    name: workspaceNameForUser(userId, process.env.VERCEL_ENV ?? "development", scope),
    persistent: true,
    signal,
  });
}

export async function executeUserCommand(
  userId: string,
  input: SandboxCommandInput,
  signal?: AbortSignal,
): Promise<SandboxCommandResult> {
  const workspace = await getUserWorkspace(userId, signal);
  return workspace.runCommand({ ...input, signal: input.signal ?? signal });
}

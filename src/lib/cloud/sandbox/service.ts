/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { createHash } from "node:crypto";
import { getRemoteSandboxConfig, getSandboxApiConfig } from "./config";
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
 * Sandbox names are unique per Vercel project. Derive an opaque, stable name
 * from the authenticated owner and deployment environment; never accept a
 * client-supplied sandbox name.
 */
export function workspaceNameForUser(userId: string, env = process.env.VERCEL_ENV ?? "development"): string {
  if (!userId) throw new Error("A user id is required to derive a workspace name.");
  const digest = createHash("sha256").update(`proxima:${env}:${userId}`).digest("hex");
  return `proxima-${digest.slice(0, 24)}`;
}

export async function getUserWorkspace(userId: string, signal?: AbortSignal): Promise<CloudSandboxHandle> {
  return getCloudSandboxProvider().getOrCreate({
    name: workspaceNameForUser(userId),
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

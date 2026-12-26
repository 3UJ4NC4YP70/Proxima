/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { createHash, randomUUID } from "node:crypto";
import {
  getLocalRealShellConfig,
  ProximaLinuxRealShellProvider,
} from "../../../../Shell/ProximaLinuxRealShell";
import {
  getRemoteSandboxConfig,
  getSandboxApiConfig,
  resolveVercelSandboxCredentials,
  SandboxConfigurationError,
  SandboxNotConfiguredError,
} from "./config";
import { resolveWorkspacePath, WorkspacePathError } from "./path";
import { SandboxOperationError } from "./errors";
import { RemoteSandboxProvider } from "./remote";
import { SandboxApiClient, SandboxApiProvider } from "./sandboxapi";
import { VercelSandboxProvider } from "./vercel";
import { WORKSPACE_ROOT } from "./types";
import type {
  CloudSandboxHandle,
  CloudSandboxProvider,
  SandboxCommandInput,
  SandboxCommandResult,
} from "./types";

let provider: CloudSandboxProvider | undefined;

export function getCloudSandboxProvider(): CloudSandboxProvider {
  if (provider) return provider;
  const localShell = getLocalRealShellConfig();
  if (localShell) {
    provider = new ProximaLinuxRealShellProvider(localShell);
    return provider;
  }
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
 * Repository tools require durable file I/O. Prefer explicit local real shell
 * (`/Shell/ProximaLinuxRealShell`) or Vercel (including its runtime OIDC
 * context) over the ephemeral SandboxAPI one-shot provider.
 */
export function getPersistentCloudSandboxProvider(
  env: Record<string, string | undefined> = process.env,
): CloudSandboxProvider {
  const localShell = getLocalRealShellConfig(env);
  if (localShell) return new ProximaLinuxRealShellProvider(localShell);
  try {
    resolveVercelSandboxCredentials(env);
    return new VercelSandboxProvider();
  } catch (error) {
    if (error instanceof SandboxNotConfiguredError) {
      const remote = getRemoteSandboxConfig(env);
      if (remote) return new RemoteSandboxProvider(remote);
      throw new SandboxConfigurationError(
        "Persistent repository workspaces are not configured. Set PROXIMA_LOCAL_SHELL=true for /Shell/ProximaLinuxRealShell, set SANDBOX_API_URL and SANDBOX_API_SECRET for a remote shell server, or configure Vercel Sandbox with OIDC or access tokens.",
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

type WorkspaceFile = { path: string; content: string };

/** Validate the complete sync before changing the remote filesystem. */
function resolveWorkspaceSync(
  files: readonly WorkspaceFile[],
  removeFiles: readonly string[],
): { files: (WorkspaceFile & { resolvedPath: string })[]; removeFiles: string[] } {
  const resolvedFiles = files.map((file) => {
    const resolvedPath = resolveWorkspacePath(file.path);
    if (resolvedPath === WORKSPACE_ROOT) {
      throw new WorkspacePathError("A workspace file path cannot be /workspace itself.");
    }
    return { ...file, resolvedPath };
  });
  const resolvedRemovals = removeFiles.map((path) => {
    const resolvedPath = resolveWorkspacePath(path);
    if (resolvedPath === WORKSPACE_ROOT) {
      throw new WorkspacePathError("The workspace root cannot be removed.");
    }
    return resolvedPath;
  });
  const written = new Set(resolvedFiles.map((file) => file.resolvedPath));
  if (resolvedRemovals.some((path) => written.has(path))) {
    throw new WorkspacePathError("A file cannot be both written and removed in one sync.");
  }
  return { files: resolvedFiles, removeFiles: resolvedRemovals };
}

async function syncWorkspaceFiles(
  workspace: CloudSandboxHandle,
  files: readonly WorkspaceFile[],
  removeFiles: readonly string[],
  signal?: AbortSignal,
): Promise<void> {
  const sync = resolveWorkspaceSync(files, removeFiles);
  for (const file of sync.files) {
    await workspace.writeFile(file.resolvedPath, file.content, signal);
  }
  for (const path of sync.removeFiles) {
    const removed = await workspace.runCommand({
      cmd: "rm",
      args: ["-rf", "--", path],
      cwd: WORKSPACE_ROOT,
      timeoutMs: 10_000,
      signal,
    });
    if (removed.timedOut || removed.exitCode !== 0) {
      throw new SandboxOperationError(`Could not remove workspace path ${path}.`);
    }
  }
}

/**
 * Execute in a durable workspace. Chat commands must use this path: SandboxAPI
 * one-shot executions can run bash, but cannot preserve files between turns.
 */
export async function executePersistentUserCommand(
  userId: string,
  input: SandboxCommandInput,
  signal?: AbortSignal,
  scope = "",
  files: readonly WorkspaceFile[] = [],
): Promise<SandboxCommandResult> {
  // Reject malformed sync paths before creating or opening a remote workspace.
  resolveWorkspaceSync(files, []);
  const workspace = await getPersistentUserWorkspace(userId, signal, scope);
  await syncWorkspaceFiles(workspace, files, [], signal);
  return workspace.runCommand({ ...input, signal: input.signal ?? signal });
}

/**
 * Run one bash command in a durable workspace and retain its resulting cwd.
 * The command and cwd are passed as arguments, never interpolated into shell
 * source. An EXIT trap records cwd even when the command exits nonzero.
 */
export async function executePersistentShellCommand(
  userId: string,
  input: { command: string; cwd?: string; timeoutMs?: number },
  signal?: AbortSignal,
  files: readonly WorkspaceFile[] = [],
  removeFiles: readonly string[] = [],
): Promise<{ result: SandboxCommandResult; cwd: string }> {
  const cwd = resolveWorkspacePath(input.cwd || WORKSPACE_ROOT);
  // Validate every path before provider I/O; no partial sync on a bad path.
  resolveWorkspaceSync(files, removeFiles);
  const workspace = await getPersistentUserWorkspace(userId, signal);
  await syncWorkspaceFiles(workspace, files, removeFiles, signal);
  const cwdFile = resolveWorkspacePath(`.proxima-shell-${randomUUID()}.cwd`);
  const script = [
    'cd -- "$2" || exit $?',
    'readonly __proxima_cwd_file="$3"',
    `trap '__proxima_status=$?; __proxima_out="$PWD"; if [ "\${PROXIMA_WORKSPACE:-}" = "/workspace" ]; then __proxima_home="\${HOME%/}"; case "$__proxima_out" in "$__proxima_home") __proxima_out="/workspace" ;; "$__proxima_home"/*) __proxima_out="/workspace\${__proxima_out#"$__proxima_home"}" ;; esac; fi; printf "%s" "$__proxima_out" > "$__proxima_cwd_file"; trap - EXIT; exit "$__proxima_status"' EXIT`,
    'eval "$1"',
  ].join("\n");

  try {
    const result = await workspace.runCommand({
      cmd: "bash",
      args: ["-lc", script, "proxima-shell", input.command, cwd, cwdFile],
      cwd,
      timeoutMs: input.timeoutMs ?? 90_000,
      signal,
    });
    let actualCwd = cwd;
    try {
      const content = await workspace.readFile(cwdFile, signal);
      const value = content?.toString("utf8").trim();
      if (value && value.length <= 512 && !/[\0\r\n]/.test(value)) {
        try {
          actualCwd = resolveWorkspacePath(value);
        } catch {
          actualCwd = cwd;
        }
      }
    } catch {
      // A command can remove its own cwd marker. The requested cwd is a safe
      // fallback; the command's real output and status are still preserved.
    }
    return { result: { ...result, cwd: actualCwd }, cwd: actualCwd };
  } finally {
    await workspace
      .runCommand({ cmd: "rm", args: ["-rf", "--", cwdFile], cwd: WORKSPACE_ROOT, timeoutMs: 10_000 })
      .catch(() => undefined);
  }
}

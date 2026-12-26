/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { createHash, randomUUID } from "node:crypto";
import { workspaceNameForUser } from "./names";
export { workspaceNameForUser } from "./names";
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
import { SandboxOperationError, WorkspaceWriteConflictError } from "./errors";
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

  // SandboxAPI's default execution mode is one-shot and ephemeral. It must not
  // win over a durable provider merely because a legacy key is present: doing
  // so loses files between commands and makes persistent workspaces appear
  // broken. Prefer the same durable providers used by repository tools.
  const remote = getRemoteSandboxConfig();
  if (remote) {
    provider = new RemoteSandboxProvider(remote);
    return provider;
  }
  try {
    resolveVercelSandboxCredentials();
    provider = new VercelSandboxProvider();
    return provider;
  } catch (error) {
    if (!(error instanceof SandboxNotConfiguredError)) throw error;
  }

  const sandboxApi = getSandboxApiConfig();
  if (sandboxApi) {
    // Keep the legacy one-shot adapter available only when no durable provider
    // is configured. Callers requiring persistence still reject this provider.
    provider = new SandboxApiProvider(new SandboxApiClient(sandboxApi));
    return provider;
  }

  // Preserve the existing explicit configuration error at execution time.
  provider = new VercelSandboxProvider();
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

export type WorkspaceFile = {
  path: string;
  content: string;
  language?: string;
  expectedSha256?: string | null;
  expectedExists?: boolean;
};

export type WorkspaceRemovalVersion = {
  path: string;
  expectedSha256?: string | null;
  expectedExists?: boolean;
};

/** Validate the complete sync before changing the remote filesystem. */
function resolveWorkspaceSync(
  files: readonly WorkspaceFile[],
  removeFiles: readonly string[],
  removeFileVersions: readonly WorkspaceRemovalVersion[] = [],
): {
  files: (WorkspaceFile & { resolvedPath: string })[];
  removeFiles: string[];
  removeFileVersions: (WorkspaceRemovalVersion & { resolvedPath: string })[];
} {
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
  const resolvedVersions = removeFileVersions.map((version) => {
    const resolvedPath = resolveWorkspacePath(version.path);
    if (resolvedPath === WORKSPACE_ROOT || !resolvedRemovals.includes(resolvedPath)) {
      throw new WorkspacePathError("A removal version must name an approved workspace file.");
    }
    return { ...version, resolvedPath };
  });
  if (new Set(resolvedVersions.map((version) => version.resolvedPath)).size !== resolvedVersions.length) {
    throw new WorkspacePathError("A file cannot have multiple removal versions in one sync.");
  }
  const written = new Set(resolvedFiles.map((file) => file.resolvedPath));
  if (resolvedRemovals.some((path) => written.has(path))) {
    throw new WorkspacePathError("A file cannot be both written and removed in one sync.");
  }
  return { files: resolvedFiles, removeFiles: resolvedRemovals, removeFileVersions: resolvedVersions };
}

function hashBytes(bytes: Buffer): string {
  return createHash("sha256").update(bytes).digest("hex");
}

async function readForSync(workspace: CloudSandboxHandle, path: string, signal?: AbortSignal): Promise<Buffer | null> {
  try {
    return await workspace.readFile(path, signal);
  } catch (error) {
    throw new SandboxOperationError(`Could not inspect ${path} before synchronization.`, { cause: error });
  }
}

async function syncWorkspaceFiles(
  workspace: CloudSandboxHandle,
  files: readonly WorkspaceFile[],
  removeFiles: readonly string[],
  signal?: AbortSignal,
  allowApprovedRemovals = false,
  removeFileVersions: readonly WorkspaceRemovalVersion[] = [],
): Promise<void> {
  const sync = resolveWorkspaceSync(files, removeFiles, removeFileVersions);
  if (sync.removeFiles.length > 0 && !allowApprovedRemovals) {
    throw new SandboxOperationError(
      "Destructive file synchronization requires explicit approval. Use the approved delete_file operation instead.",
    );
  }

  // Read and validate the complete batch first. A stale file late in the batch
  // must not leave earlier files already overwritten.
  const pendingWrites: { file: (typeof sync.files)[number]; existing: Buffer | null; skip: boolean }[] = [];
  for (const file of sync.files) {
    const next = Buffer.from(file.content, "utf8");
    const existing = await readForSync(workspace, file.resolvedPath, signal);
    let skip = false;
    if (existing) {
      if (file.expectedExists === false) throw new WorkspaceWriteConflictError(file.path);
      const actualHash = hashBytes(existing);
      const hasExpectedHash = typeof file.expectedSha256 === "string";
      if (file.expectedExists === true || hasExpectedHash) {
        if (
          file.expectedExists !== true ||
          !hasExpectedHash ||
          actualHash !== file.expectedSha256!.toLowerCase()
        ) {
          throw new WorkspaceWriteConflictError(file.path);
        }
      } else if (existing.equals(next)) {
        // Idempotent retries of an unchanged legacy sync are safe.
        skip = true;
      } else {
        throw new WorkspaceWriteConflictError(file.path);
      }
    } else if (file.expectedExists === true || typeof file.expectedSha256 === "string") {
      throw new WorkspaceWriteConflictError(file.path);
    }
    pendingWrites.push({ file, existing, skip });
  }

  const pendingRemovals: { path: string; version?: (typeof sync.removeFileVersions)[number]; existing: Buffer | null }[] = [];
  for (const path of sync.removeFiles) {
    const version = sync.removeFileVersions.find((candidate) => candidate.resolvedPath === path);
    const existing = await readForSync(workspace, path, signal);
    if (version && existing) {
      if (version.expectedExists === false) throw new WorkspaceWriteConflictError(version.path);
      const hasExpectedHash = typeof version.expectedSha256 === "string";
      if (
        version.expectedExists === true ||
        hasExpectedHash ||
        version.expectedExists === false
      ) {
        if (
          version.expectedExists !== true ||
          !hasExpectedHash ||
          hashBytes(existing) !== version.expectedSha256!.toLowerCase()
        ) {
          throw new WorkspaceWriteConflictError(version.path);
        }
      }
    } else if (version && (version.expectedExists === true || typeof version.expectedSha256 === "string")) {
      throw new WorkspaceWriteConflictError(version.path);
    }
    pendingRemovals.push({ path, version, existing });
  }

  for (const { file, skip } of pendingWrites) {
    if (!skip) await workspace.writeFile(file.resolvedPath, file.content, signal);
  }
  for (const { path, version, existing } of pendingRemovals) {
    if (version?.expectedExists === false && !existing) continue;
    const removed = await workspace.runCommand({
      cmd: "rm",
      args: ["-f", "--", path],
      cwd: WORKSPACE_ROOT,
      timeoutMs: 10_000,
      signal,
    });
    if (removed.timedOut || removed.exitCode !== 0) {
      throw new SandboxOperationError(`Could not remove approved workspace file ${path}.`);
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
  input: { command: string; cwd?: string; timeoutMs?: number; env?: Record<string, string> },
  signal?: AbortSignal,
  files: readonly WorkspaceFile[] = [],
  removeFiles: readonly string[] = [],
  workspaceOverride?: CloudSandboxHandle,
  allowApprovedRemovals = false,
  removeFileVersions: readonly WorkspaceRemovalVersion[] = [],
): Promise<{ result: SandboxCommandResult; cwd: string }> {
  const cwd = resolveWorkspacePath(input.cwd || WORKSPACE_ROOT);
  // Validate every path before provider I/O; no partial sync on a bad path.
  resolveWorkspaceSync(files, removeFiles, removeFileVersions);
  const workspace = workspaceOverride ?? (await getPersistentUserWorkspace(userId, signal));
  await syncWorkspaceFiles(workspace, files, removeFiles, signal, allowApprovedRemovals, removeFileVersions);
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
      env: input.env,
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

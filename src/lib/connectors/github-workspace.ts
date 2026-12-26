import "server-only";

import { ApiError } from "@/lib/api/http";
import { getPersistentUserWorkspace } from "@/lib/cloud/sandbox/service";
import { resolveWorkspacePath } from "@/lib/cloud/sandbox/path";
import { WORKSPACE_ROOT, type CloudSandboxHandle, type SandboxCommandResult } from "@/lib/cloud/sandbox/types";
import { withGithubAccessToken } from "./github";
import type { GithubRepositoryReference } from "./types";
import { repositoryWorkspaceScope } from "@/lib/ai/agent/github-repository-contract";

const GIT_TIMEOUT_MS = 120_000;
const PATH_TIMEOUT_MS = 10_000;

function repositoryScope(repository: GithubRepositoryReference): string {
  try {
    return repositoryWorkspaceScope(repository);
  } catch {
    throw new ApiError(400, "github_repository_invalid", "The selected GitHub repository is invalid.");
  }
}

/**
 * Git credentials are supplied as per-command environment config, not in the
 * clone URL or a credential file. Consequently `git remote -v`, tool arguments,
 * chat history, and browser responses do not contain an access token.
 */
export function githubGitEnvironment(accessToken: string): Record<string, string> {
  const basic = Buffer.from(`x-access-token:${accessToken}`, "utf8").toString("base64");
  return {
    GIT_TERMINAL_PROMPT: "0",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
    GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${basic}`,
  };
}

/** Redact both the token and its basic-auth representation from provider output. */
export function redactGithubSecrets(text: string, accessToken: string): string {
  const basic = Buffer.from(`x-access-token:${accessToken}`, "utf8").toString("base64");
  return text
    .split(accessToken)
    .join("[redacted]")
    .split(basic)
    .join("[redacted]")
    .split(encodeURIComponent(accessToken))
    .join("[redacted]");
}

function safeResult(result: SandboxCommandResult, accessToken?: string): SandboxCommandResult {
  if (!accessToken) return result;
  return {
    ...result,
    stdout: redactGithubSecrets(result.stdout, accessToken),
    stderr: redactGithubSecrets(result.stderr, accessToken),
  };
}

/** Default commit identity so agent-approved `git commit` never fails with Author identity unknown. */
export const DEFAULT_GITHUB_COMMIT_ENV: Readonly<Record<string, string>> = Object.freeze({
  GIT_TERMINAL_PROMPT: "0",
  GIT_AUTHOR_NAME: "Proxima Agent",
  GIT_AUTHOR_EMAIL: "agent@proxima.local",
  GIT_COMMITTER_NAME: "Proxima Agent",
  GIT_COMMITTER_EMAIL: "agent@proxima.local",
});

export async function runGithubGitCommand(
  workspace: CloudSandboxHandle,
  accessToken: string | undefined,
  args: readonly string[],
  signal?: AbortSignal,
  cwd: string = WORKSPACE_ROOT,
): Promise<SandboxCommandResult> {
  const subcommand = args[0] === "--no-pager" ? args[1] : args[0];
  const needsCommitIdentity = ["commit", "merge", "revert", "cherry-pick", "rebase"].includes(subcommand ?? "");
  const env = accessToken
    ? {
        ...(needsCommitIdentity ? DEFAULT_GITHUB_COMMIT_ENV : {}),
        ...githubGitEnvironment(accessToken),
      }
    : needsCommitIdentity
      ? { ...DEFAULT_GITHUB_COMMIT_ENV }
      : undefined;
  try {
    const result = await workspace.runCommand({
      cmd: "git",
      args: [...args],
      cwd,
      timeoutMs: GIT_TIMEOUT_MS,
      trustedEnv: env,
      signal,
    });
    return safeResult(result, accessToken);
  } catch (error) {
    if (error instanceof Error && accessToken) {
      const message = redactGithubSecrets(error.message, accessToken);
      if (message !== error.message) throw new Error(message);
    }
    throw error;
  }
}

/** Open the persistent, repository-specific workspace or clone it once. */
export async function ensureGithubRepositoryWorkspace(
  userId: string,
  repository: GithubRepositoryReference,
  signal?: AbortSignal,
): Promise<CloudSandboxHandle> {
  const workspace = await getPersistentUserWorkspace(userId, signal, repositoryScope(repository));
  const gitDirectory = await workspace.runCommand({
    cmd: "test",
    args: ["-d", `${WORKSPACE_ROOT}/.git`],
    cwd: WORKSPACE_ROOT,
    timeoutMs: PATH_TIMEOUT_MS,
    signal,
  });
  if (gitDirectory.exitCode === 0) return workspace;
  if (gitDirectory.exitCode !== 1) {
    throw new Error(gitDirectory.stderr.trim() || "Could not inspect the repository workspace.");
  }

  // Never recursively delete a nonempty workspace while repairing a clone.
  // A previous interrupted clone must be resolved explicitly by the owner;
  // silently removing existing files would bypass the approval boundary.
  const entries = await workspace.runCommand({
    cmd: "ls",
    args: ["-A", WORKSPACE_ROOT],
    cwd: WORKSPACE_ROOT,
    timeoutMs: PATH_TIMEOUT_MS,
    signal,
  });
  if (entries.exitCode !== 0) {
    throw new Error(entries.stderr.trim() || "Could not inspect the repository workspace.");
  }
  if (entries.stdout.trim().length > 0) {
    throw new Error(
      "The repository workspace is not empty and has no Git metadata. Refusing to remove existing files; inspect or delete the workspace explicitly.",
    );
  }

  const cloneUrl = `https://github.com/${repository.fullName}.git`;
  // Let Git choose the remote's default branch; never turn branch metadata into
  // command options. The clone URL is fixed to github.com and a validated owner/name.
  const args = ["clone", "--depth", "1", cloneUrl, "."];
  await withGithubAccessToken(userId, async (accessToken) => {
    const result = await runGithubGitCommand(workspace, accessToken, args, signal);
    if (result.exitCode !== 0) {
      const detail = result.stderr.trim() || result.stdout.trim() || `exit code ${result.exitCode}`;
      throw new Error(`Could not clone ${repository.fullName}: ${detail}`);
    }
  });
  return workspace;
}

function assertInsideRepository(path: string, allowRoot = false): void {
  if (path !== WORKSPACE_ROOT && !path.startsWith(`${WORKSPACE_ROOT}/`)) {
    throw new Error("Repository paths must stay inside the selected repository workspace.");
  }
  if (!allowRoot && path === WORKSPACE_ROOT) {
    throw new Error("Choose a file or directory inside the repository.");
  }
  if (path.split("/").includes(".git")) {
    throw new Error("Git internals cannot be read or changed through repository tools.");
  }
}

/** Validate lexical paths and resolve symlinks before any file operation. */
export async function assertGithubRepositoryPath(
  workspace: CloudSandboxHandle,
  input: string,
  options: { write?: boolean; allowRoot?: boolean } = {},
  signal?: AbortSignal,
): Promise<string> {
  const resolved = resolveWorkspacePath(input);
  assertInsideRepository(resolved, options.allowRoot ?? false);
  const target = resolved;
  const parent = options.write
    ? target.split("/").slice(0, -1).join("/") || WORKSPACE_ROOT
    : target;
  const canonical = await workspace.runCommand({
    cmd: "realpath",
    args: [options.write ? "-m" : "-e", "--", options.write ? parent : target],
    cwd: WORKSPACE_ROOT,
    timeoutMs: PATH_TIMEOUT_MS,
    signal,
  });
  if (canonical.exitCode !== 0) {
    throw new Error(options.write ? "Could not resolve the destination directory." : "File not found in the repository.");
  }
  const realPath = canonical.stdout.trim();
  assertInsideRepository(realPath, options.write ? true : (options.allowRoot ?? false));
  return realPath;
}

export function formatGithubCommandResult(result: SandboxCommandResult): string {
  return JSON.stringify({
    exitCode: result.exitCode,
    cwd: result.cwd,
    stdout: result.stdout,
    stderr: result.stderr,
    timedOut: result.timedOut,
    truncated: result.truncated,
  });
}

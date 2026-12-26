import "server-only";

import {
  assertGithubRepositoryPath,
  ensureGithubRepositoryWorkspace,
  formatGithubCommandResult,
  redactGithubSecrets,
  runGithubGitCommand,
} from "@/lib/connectors/github-workspace";
import { withGithubAccessToken } from "@/lib/connectors/github";
import type { GithubRepositoryReference } from "@/lib/connectors/types";
import { ApiError } from "@/lib/api/http";
import { argvCommandApprovalKey, verifyCommandApproval, verifyDeleteApproval } from "@/lib/cloud/sandbox/approval";
import { workspaceNameForUser } from "@/lib/cloud/sandbox/names";
import { resolveWorkspacePath } from "@/lib/cloud/sandbox/path";
import { WORKSPACE_ROOT, type CloudSandboxHandle, type SandboxCommandResult } from "@/lib/cloud/sandbox/types";
import {
  assertCommandAllowed,
  commandNeedsApproval,
  registerGithubRepositoryTools,
  repositoryWorkspaceScope,
  type RepositoryCommand,
  type RepositoryToolName,
} from "./github-repository-contract";
import type { AgentToolContext, AgentToolExecution } from "./types";
import { createDefaultToolRegistry, type AgentToolRegistry } from "./tools";
import { unregisterDevelopmentTools } from "./development-tools";

async function commandWorkspace(
  ctx: AgentToolContext,
  repository: GithubRepositoryReference,
): Promise<CloudSandboxHandle> {
  if (!ctx.userId || ctx.userId === "guest") throw new Error("Sign in to use a GitHub repository workspace.");
  return ensureGithubRepositoryWorkspace(ctx.userId, repository, ctx.signal);
}

export function toRepositoryCommandExecution(result: SandboxCommandResult): AgentToolExecution {
  const output = formatGithubCommandResult(result);
  if (result.exitCode === 0 && !result.timedOut) return { output, ok: true };
  const detail = (result.stderr.trim() || result.stdout.trim() || "no output").slice(0, 1_000);
  return {
    output,
    ok: false,
    error: result.timedOut
      ? `Command timed out: ${detail}`
      : `Command failed with exit code ${result.exitCode}: ${detail}`,
    code: result.timedOut ? "command_timeout" : "command_failed",
    // Let the planner re-read the failure and choose a corrected action.
    retryable: true,
  };
}

function approvalRequired(): AgentToolExecution {
  return {
    output: "",
    ok: false,
    error: "Explicit approval is required for this repository operation.",
    code: "approval_required",
    retryable: false,
  };
}

function repositoryApprovalScope(ctx: AgentToolContext, repository: GithubRepositoryReference): string {
  return workspaceNameForUser(
    ctx.userId,
    process.env.VERCEL_ENV ?? "development",
    repositoryWorkspaceScope(repository),
  );
}

async function runRepositoryCommand(
  input: RepositoryCommand,
  ctx: AgentToolContext,
  repository: GithubRepositoryReference,
): Promise<AgentToolExecution> {
  assertCommandAllowed(input, repository);
  if (commandNeedsApproval(input)) {
    try {
      verifyCommandApproval(
        ctx.userId,
        repositoryApprovalScope(ctx, repository),
        argvCommandApprovalKey(input.command, input.args),
        resolveWorkspacePath(input.cwd ?? WORKSPACE_ROOT),
        ctx.commandApproval,
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) return approvalRequired();
      throw error;
    }
  }
  const workspace = await commandWorkspace(ctx, repository);
  const cwd = await assertGithubRepositoryPath(workspace, input.cwd ?? ".", { allowRoot: true }, ctx.signal);
  let result: SandboxCommandResult;
  if (input.command === "git") {
    const subcommand = input.args[0] === "--no-pager" ? input.args[1] : input.args[0];
    const needsGithubTransport = ["fetch", "push", "pull", "ls-remote"].includes(subcommand ?? "");
    result = needsGithubTransport
      ? await withGithubAccessToken(ctx.userId, (accessToken) =>
          runGithubGitCommand(workspace, accessToken, input.args, ctx.signal, cwd),
        )
      : await runGithubGitCommand(workspace, undefined, input.args, ctx.signal, cwd);
  } else {
    result = await workspace.runCommand({
      cmd: input.command,
      args: input.args,
      cwd,
      timeoutMs: 120_000,
      signal: ctx.signal,
    });
  }
  return toRepositoryCommandExecution(result);
}

/** Execute one already-validated tool inside the SDK-backed repository module. */
async function executeLocalRepositoryTool(
  repository: GithubRepositoryReference,
  toolName: RepositoryToolName,
  args: unknown,
  ctx: AgentToolContext,
): Promise<string | AgentToolExecution> {
  switch (toolName) {
    case "repository_status": {
      const workspace = await commandWorkspace(ctx, repository);
      const [statusResult, logResult, filesResult] = await Promise.all([
        runGithubGitCommand(workspace, undefined, ["status", "--short", "--branch"], ctx.signal),
        runGithubGitCommand(workspace, undefined, ["log", "-n", "5", "--oneline"], ctx.signal).catch(
          () => null,
        ),
        runGithubGitCommand(workspace, undefined, ["ls-files"], ctx.signal).catch(() => null),
      ]);
      const files =
        filesResult && filesResult.exitCode === 0
          ? filesResult.stdout
              .split(/\r?\n/)
              .map((line) => line.trim())
              .filter(Boolean)
              .slice(0, 120)
          : [];
      const recentCommits =
        logResult && logResult.exitCode === 0
          ? logResult.stdout
              .split(/\r?\n/)
              .map((line) => line.trim())
              .filter(Boolean)
          : [];
      return JSON.stringify({
        repository: repository.fullName,
        exitCode: statusResult.exitCode,
        cwd: statusResult.cwd,
        stdout: statusResult.stdout,
        stderr: statusResult.stderr,
        timedOut: statusResult.timedOut,
        truncated: statusResult.truncated,
        recentCommits,
        files,
      });
    }
    case "repository_read": {
      const { path } = args as { path: string };
      const workspace = await commandWorkspace(ctx, repository);
      const realPath = await assertGithubRepositoryPath(workspace, path, {}, ctx.signal);
      const content = await workspace.readFile(realPath, ctx.signal);
      if (content === null) throw new Error("File not found in the repository.");
      return content.toString("utf8");
    }
    case "repository_write": {
      const { path, content } = args as { path: string; content: string };
      const workspace = await commandWorkspace(ctx, repository);
      await assertGithubRepositoryPath(workspace, path, { write: true }, ctx.signal);
      const resolved = resolveWorkspacePath(path);
      await workspace.writeFile(resolved, content, ctx.signal);
      return JSON.stringify({
        path: resolved.slice(WORKSPACE_ROOT.length + 1),
        bytes: Buffer.byteLength(content),
        committed: false,
        pushed: false,
      });
    }
    case "repository_delete": {
      const { path } = args as { path: string };
      const resolved = resolveWorkspacePath(path);
      try {
        verifyDeleteApproval(
          ctx.userId,
          [resolved],
          ctx.deleteApproval,
          repositoryApprovalScope(ctx, repository),
        );
      } catch (error) {
        if (error instanceof ApiError && error.status === 403) return approvalRequired();
        throw error;
      }
      const workspace = await commandWorkspace(ctx, repository);
      await assertGithubRepositoryPath(workspace, path, { write: true }, ctx.signal);
      const result = await workspace.runCommand({
        cmd: "rm",
        args: ["-f", "--", resolved],
        cwd: WORKSPACE_ROOT,
        timeoutMs: 10_000,
        signal: ctx.signal,
      });
      if (result.exitCode !== 0) throw new Error(result.stderr.trim() || "Could not delete the repository file.");
      return JSON.stringify({ path: resolved.slice(WORKSPACE_ROOT.length + 1), deleted: true });
    }
    case "repository_command":
      return runRepositoryCommand(args as RepositoryCommand, ctx, repository);
  }
}

/**
 * Adds real repository tools to the agent registry. The default virtual
 * run_command is removed so the model cannot confuse a simulated filesystem
 * with the selected repository. This module is only loaded by the isolated
 * repository execution route, never by the main chat route.
 */
export function createGithubRepositoryToolRegistry(
  repository: GithubRepositoryReference,
): AgentToolRegistry {
  const registry = createDefaultToolRegistry();
  registry.unregister("run_command");
  unregisterDevelopmentTools(registry);
  return registerGithubRepositoryTools(registry, repository, (toolName, args, ctx) =>
    executeLocalRepositoryTool(repository, toolName, args, ctx),
  );
}

/** Exported for focused policy tests without opening a sandbox. */
export const githubRepositoryCommandPolicy = {
  needsApproval: commandNeedsApproval,
  assertAllowed: assertCommandAllowed,
  redact: redactGithubSecrets,
};

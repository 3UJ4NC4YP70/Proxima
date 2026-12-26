import "server-only";

import { z } from "zod";
import {
  assertGithubRepositoryPath,
  ensureGithubRepositoryWorkspace,
  formatGithubCommandResult,
  redactGithubSecrets,
  runGithubGitCommand,
} from "@/lib/connectors/github-workspace";
import { withGithubAccessToken } from "@/lib/connectors/github";
import type { GithubRepository } from "@/lib/connectors/types";
import { resolveWorkspacePath } from "@/lib/cloud/sandbox/path";
import { WORKSPACE_ROOT, type CloudSandboxHandle, type SandboxCommandResult } from "@/lib/cloud/sandbox/types";
import type { AgentToolContext } from "./types";
import { createDefaultToolRegistry, type AgentToolRegistry } from "./tools";

const repositoryPathSchema = z
  .string()
  .trim()
  .min(1)
  .max(512)
  .refine((value) => !value.includes("\0") && !value.includes("\\") && !/[\r\n]/.test(value), {
    message: "Use a plain repository-relative path.",
  });

const repositoryCommandSchema = z
  .object({
    command: z
      .string()
      .min(1)
      .max(128)
      .regex(/^[A-Za-z0-9_./+-]+$/, "Use an executable name without shell metacharacters."),
    args: z.array(z.string().max(8_000)).max(64).default([]),
    cwd: repositoryPathSchema.optional(),
  })
  .strict()
  .refine(
    (value) => value.args.every((arg) => !arg.includes("\0") && !/[\r\n]/.test(arg)),
    "Command arguments cannot contain control characters.",
  );

type RepositoryCommand = z.infer<typeof repositoryCommandSchema>;

const READ_COMMANDS = new Set(["pwd", "ls", "tree", "find", "cat", "head", "tail", "grep", "rg", "wc", "file", "stat"]);
const BUILD_COMMANDS = new Set([
  "npm",
  "npx",
  "node",
  "python",
  "python3",
  "pytest",
  "make",
  "cargo",
  "go",
  "yarn",
  "pnpm",
  "bun",
  "mvn",
  "gradle",
  "javac",
  "java",
  "tsc",
  "vite",
]);
const GIT_READ_COMMANDS = new Set(["status", "diff", "log", "show", "ls-files", "rev-parse", "ls-remote"]);
const GIT_WRITE_COMMANDS = new Set([
  "add",
  "commit",
  "push",
  "merge",
  "pull",
  "fetch",
  "checkout",
  "switch",
  "restore",
  "reset",
  "clean",
  "rebase",
  "cherry-pick",
  "revert",
  "rm",
  "mv",
  "stash",
  "submodule",
  "update-index",
  "branch",
  "remote",
  "tag",
]);

function gitParts(args: readonly string[]): { subcommand: string; rest: readonly string[] } | null {
  let index = 0;
  if (args[index] === "--no-pager") index += 1;
  const subcommand = args[index];
  if (!subcommand || subcommand.startsWith("-")) return null;
  // Global options such as -c can change Git behavior or inject configuration.
  if (args.slice(0, index).some((arg) => arg !== "--no-pager")) return null;
  return { subcommand, rest: args.slice(index + 1) };
}

function gitNeedsApproval(args: readonly string[]): boolean {
  const parts = gitParts(args);
  if (!parts || (!GIT_READ_COMMANDS.has(parts.subcommand) && !GIT_WRITE_COMMANDS.has(parts.subcommand))) {
    return false;
  }
  const { subcommand, rest } = parts;
  if (GIT_READ_COMMANDS.has(subcommand)) {
    // Output-writing forms are rejected by assertCommandAllowed, not approved.
    return false;
  }
  if (!GIT_WRITE_COMMANDS.has(subcommand)) return true;
  if (subcommand === "fetch") {
    return rest.some((arg) => ["--prune", "--force", "-f", "--update-head-ok"].includes(arg) || arg.startsWith("--force="));
  }
  if (subcommand === "add") return false;
  if (subcommand === "branch" || subcommand === "remote" || subcommand === "tag" || subcommand === "stash") {
    // Listing forms are read-only; every mutation needs an explicit approval.
    const listing = rest.every(
      (arg) =>
        arg === "--list" ||
        arg === "-l" ||
        arg === "-v" ||
        arg === "--verbose" ||
        arg === "-a" ||
        arg === "--all" ||
        arg === "-r" ||
        arg === "--remotes" ||
        arg === "show" ||
        arg === "list",
    );
    return !listing && rest.length > 0;
  }
  return true;
}

function commandNeedsApproval(input: RepositoryCommand): boolean {
  if (input.command === "git") return gitNeedsApproval(input.args);
  if (input.command === "find") {
    return input.args.some((arg) => ["-delete", "-fprintf", "-fprint", "-fprint0"].includes(arg));
  }
  // Preprocessor execution is rejected by assertCommandAllowed, not approved.
  if (input.command === "rg") return false;
  if (input.command === "node" || input.command === "python" || input.command === "python3") {
    return input.args.some((arg) => ["-e", "--eval", "-p", "--print", "-c", "--command"].includes(arg));
  }
  if (input.command === "cargo") return input.args[0] === "clean" || input.args[0] === "uninstall";
  if (input.command === "go") return input.args[0] === "clean";
  return false;
}

function assertGithubTransport(args: readonly string[], repository?: GithubRepository): void {
  if (!repository) return;
  const expectedPath = `/${repository.fullName}`;
  for (const arg of args) {
    if (!arg.includes("://") && !arg.startsWith("git@") && !arg.startsWith("ext::") && !arg.startsWith("file:")) {
      continue;
    }
    try {
      if (arg.startsWith("git@") || arg.startsWith("ext::") || arg.startsWith("file:")) {
        throw new Error("unsupported transport");
      }
      const url = new URL(arg);
      const path = url.pathname.replace(/\/+$/, "").replace(/\.git$/, "");
      if (
        url.protocol !== "https:" ||
        url.hostname !== "github.com" ||
        url.username ||
        url.password ||
        path !== expectedPath
      ) {
        throw new Error("unsupported repository");
      }
    } catch {
      throw new Error("Git network operations must use the selected GitHub repository.");
    }
  }
}

function assertCommandAllowed(input: RepositoryCommand, repository?: GithubRepository): void {
  if (input.command === "git") {
    const parts = gitParts(input.args);
    if (!parts || (!GIT_READ_COMMANDS.has(parts.subcommand) && !GIT_WRITE_COMMANDS.has(parts.subcommand))) {
      throw new Error("That Git operation is not available. Use the listed repository Git commands.");
    }
    if (parts.subcommand === "clone") throw new Error("Clone is managed by Proxima; select the repository instead.");
    if (
      GIT_READ_COMMANDS.has(parts.subcommand) &&
      parts.rest.some((arg) => arg === "--output" || arg.startsWith("--output="))
    ) {
      throw new Error("Git read commands cannot write output files.");
    }
    if (["fetch", "push", "pull", "ls-remote", "remote", "submodule"].includes(parts.subcommand)) {
      assertGithubTransport(parts.rest, repository);
    }
    if (parts.subcommand === "remote" && parts.rest.length > 0) {
      const listing = parts.rest.every((arg) =>
        ["--list", "-l", "-v", "--verbose", "-a", "--all", "-r", "--remotes"].includes(arg),
      );
      if (!listing) throw new Error("Changing Git remotes is not allowed in repository mode.");
    }
    return;
  }
  if (READ_COMMANDS.has(input.command)) {
    if (input.command === "find" && input.args.some((arg) => arg.startsWith("-exec") || arg.startsWith("-ok"))) {
      throw new Error("Find cannot execute commands. Use direct read or build commands instead.");
    }
    if (input.command === "rg" && input.args.some((arg) => arg === "--pre" || arg.startsWith("--pre="))) {
      throw new Error("Ripgrep preprocessor execution is not allowed.");
    }
    return;
  }
  if (BUILD_COMMANDS.has(input.command)) return;
  throw new Error(`Command "${input.command}" is not allowed. Use a read, test, or build command.`);
}

async function commandWorkspace(ctx: AgentToolContext, repository: GithubRepository): Promise<CloudSandboxHandle> {
  if (!ctx.userId || ctx.userId === "guest") throw new Error("Sign in to use a GitHub repository workspace.");
  return ensureGithubRepositoryWorkspace(ctx.userId, repository, ctx.signal);
}

async function runRepositoryCommand(
  input: RepositoryCommand,
  ctx: AgentToolContext,
  repository: GithubRepository,
): Promise<string> {
  assertCommandAllowed(input, repository);
  const workspace = await commandWorkspace(ctx, repository);
  const cwd = await assertGithubRepositoryPath(workspace, input.cwd ?? ".", { allowRoot: true }, ctx.signal);
  let result: SandboxCommandResult;
  if (input.command === "git") {
    result = await withGithubAccessToken(ctx.userId, (accessToken) =>
      runGithubGitCommand(workspace, accessToken, input.args, ctx.signal, cwd),
    );
  } else {
    result = await workspace.runCommand({
      cmd: input.command,
      args: input.args,
      cwd,
      timeoutMs: 120_000,
      signal: ctx.signal,
    });
  }
  return formatGithubCommandResult(result);
}

/**
 * Adds real repository tools to the agent registry. The default virtual
 * run_command is removed so the model cannot confuse a simulated filesystem
 * with the selected repository.
 */
export function createGithubRepositoryToolRegistry(repository: GithubRepository): AgentToolRegistry {
  const registry = createDefaultToolRegistry();
  registry.unregister("run_command");

  registry
    .register({
      name: "repository_status",
      description: `Show the working-tree status for ${repository.fullName} in its isolated persistent workspace.`,
      permission: "read-only",
      requiresApproval: false,
      schema: z.object({}).strict(),
      execute: async (_args, ctx) => {
        const workspace = await commandWorkspace(ctx, repository);
        const result = await withGithubAccessToken(ctx.userId, (accessToken) =>
          runGithubGitCommand(workspace, accessToken, ["status", "--short", "--branch"], ctx.signal),
        );
        return formatGithubCommandResult(result);
      },
    })
    .register({
      name: "repository_read",
      description: "Read a UTF-8 text file from the selected repository. Git internals and symlink escapes are blocked.",
      permission: "read-only",
      requiresApproval: false,
      schema: z.object({ path: repositoryPathSchema }).strict(),
      execute: async ({ path }, ctx) => {
        const workspace = await commandWorkspace(ctx, repository);
        const realPath = await assertGithubRepositoryPath(workspace, path, {}, ctx.signal);
        const content = await workspace.readFile(realPath, ctx.signal);
        if (content === null) throw new Error("File not found in the repository.");
        return content.toString("utf8");
      },
    })
    .register({
      name: "repository_write",
      description: "Create or edit a UTF-8 text file in the selected repository. This does not commit or push.",
      permission: "workspace-write",
      requiresApproval: false,
      schema: z.object({ path: repositoryPathSchema, content: z.string().max(1024 * 1024) }).strict(),
      execute: async ({ path, content }, ctx) => {
        const workspace = await commandWorkspace(ctx, repository);
        await assertGithubRepositoryPath(workspace, path, { write: true }, ctx.signal);
        const resolved = resolveWorkspacePath(path);
        await workspace.writeFile(resolved, content, ctx.signal);
        return JSON.stringify({ path: resolved.slice(WORKSPACE_ROOT.length + 1), bytes: Buffer.byteLength(content), committed: false, pushed: false });
      },
    })
    .register({
      name: "repository_delete",
      description: "Delete one repository file. Requires explicit user approval; Git internals are blocked.",
      permission: "destructive",
      requiresApproval: true,
      schema: z.object({ path: repositoryPathSchema }).strict(),
      execute: async ({ path }, ctx) => {
        const workspace = await commandWorkspace(ctx, repository);
        await assertGithubRepositoryPath(workspace, path, { write: true }, ctx.signal);
        const resolved = resolveWorkspacePath(path);
        const result = await workspace.runCommand({
          cmd: "rm",
          args: ["-f", "--", resolved],
          cwd: WORKSPACE_ROOT,
          timeoutMs: 10_000,
          signal: ctx.signal,
        });
        if (result.exitCode !== 0) throw new Error(result.stderr.trim() || "Could not delete the repository file.");
        return JSON.stringify({ path: resolved.slice(WORKSPACE_ROOT.length + 1), deleted: true });
      },
    })
    .register({
      name: "repository_command",
      description:
        "Run a direct read, test, build, or allowlisted Git command in the selected repository. No shell strings or pipes. Commits, pushes, merges, resets, deletes, and other mutating Git operations require explicit approval.",
      permission: "workspace-write",
      requiresApproval: false,
      requiresApprovalFor: commandNeedsApproval,
      schema: repositoryCommandSchema,
      execute: (args, ctx) => runRepositoryCommand(args, ctx, repository),
    });
  return registry;
}

/** Exported for focused policy tests without opening a sandbox. */
export const githubRepositoryCommandPolicy = {
  needsApproval: commandNeedsApproval,
  assertAllowed: assertCommandAllowed,
  redact: redactGithubSecrets,
};

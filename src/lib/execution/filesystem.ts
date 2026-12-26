/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";

import { posix } from "node:path";
import { z } from "zod";
import { ApiError } from "@/lib/api/http";
import { verifyDeleteApproval } from "@/lib/cloud/sandbox/approval";
import { workspaceNameForUser } from "@/lib/cloud/sandbox/names";
import { getPersistentUserWorkspace } from "@/lib/cloud/sandbox/service";
import { resolveWorkspacePath, WorkspacePathError } from "@/lib/cloud/sandbox/path";
import {
  WORKSPACE_ROOT,
  type CloudSandboxHandle,
  type SandboxCommandResult,
} from "@/lib/cloud/sandbox/types";
import type { AgentToolContext, AgentToolExecution } from "@/lib/ai/agent/types";
import type { AgentToolRegistry } from "@/lib/ai/agent/tools";

const MAX_FILE_BYTES = 1024 * 1024;
const MAX_READ_LINES = 2_000;
const MAX_DIRECTORY_ENTRIES = 500;
const MAX_SEARCH_MATCHES = 200;
const PATH_TIMEOUT_MS = 10_000;

export class WorkspaceFileError extends Error {
  constructor(
    message: string,
    public readonly code = "workspace_file_failed",
    public readonly retryable = false,
  ) {
    super(message);
    this.name = "WorkspaceFileError";
  }
}

const workspacePathSchema = z
  .string()
  .trim()
  .min(1)
  .max(512)
  .refine((value) => !value.includes("\0") && !value.includes("\\") && !/[\r\n]/.test(value), {
    message: "Use a plain workspace-relative path.",
  });

const expectedHashSchema = z
  .string()
  .regex(/^[a-f0-9]{64}$/i, "Expected SHA-256 must be 64 hexadecimal characters.")
  .nullable()
  .optional();

function relativePath(input: string, allowRoot = false): string {
  const resolved = resolveWorkspacePath(input);
  if (!allowRoot && resolved === WORKSPACE_ROOT) {
    throw new WorkspaceFileError("Choose a path inside /workspace.", "invalid_workspace_path");
  }
  if (resolved.split("/").includes(".git")) {
    throw new WorkspaceFileError("Git internals cannot be accessed through filesystem tools.", "git_internal_path");
  }
  return resolved;
}

function insideWorkspace(realPath: string): boolean {
  return realPath === WORKSPACE_ROOT || realPath.startsWith(`${WORKSPACE_ROOT}/`);
}

function displayPath(resolved: string): string {
  return resolved === WORKSPACE_ROOT ? "." : resolved.slice(WORKSPACE_ROOT.length + 1);
}

function commandError(result: SandboxCommandResult, fallback: string): WorkspaceFileError {
  const detail = result.stderr.trim() || result.stdout.trim();
  return new WorkspaceFileError(detail ? `${fallback}: ${detail.slice(0, 500)}` : fallback, "workspace_command_failed", true);
}

async function run(
  workspace: CloudSandboxHandle,
  cmd: string,
  args: readonly string[],
  signal?: AbortSignal,
): Promise<SandboxCommandResult> {
  try {
    return await workspace.runCommand({ cmd, args: [...args], cwd: WORKSPACE_ROOT, timeoutMs: PATH_TIMEOUT_MS, signal });
  } catch (error) {
    if (error instanceof WorkspaceFileError) throw error;
    throw new WorkspaceFileError("The Linux workspace could not complete the file operation.", "workspace_unavailable", true);
  }
}

async function checked(
  workspace: CloudSandboxHandle,
  cmd: string,
  args: readonly string[],
  fallback: string,
  signal?: AbortSignal,
): Promise<SandboxCommandResult> {
  const result = await run(workspace, cmd, args, signal);
  if (result.exitCode !== 0 || result.timedOut) throw commandError(result, fallback);
  return result;
}

function outputPath(result: SandboxCommandResult): string {
  const value = result.stdout.trim().split(/\r?\n/).at(-1) ?? "";
  if (!value || !insideWorkspace(value)) {
    throw new WorkspaceFileError("The resolved path leaves /workspace.", "symlink_escape");
  }
  return value;
}

async function canonicalReadPath(
  workspace: CloudSandboxHandle,
  input: string,
  allowRoot = false,
  signal?: AbortSignal,
): Promise<{ resolved: string; real: string }> {
  const resolved = relativePath(input, allowRoot);
  const result = await run(workspace, "realpath", ["-e", "--", resolved], signal);
  if (result.exitCode !== 0) {
    throw new WorkspaceFileError("File or directory not found in the workspace.", "not_found");
  }
  const real = outputPath(result);
  if (!insideWorkspace(real)) throw new WorkspaceFileError("The resolved path leaves /workspace.", "symlink_escape");
  return { resolved, real };
}

async function canonicalWritePath(
  workspace: CloudSandboxHandle,
  input: string,
  signal?: AbortSignal,
): Promise<{ resolved: string; parent: string; target: string }> {
  const resolved = relativePath(input);
  const parentInput = posix.dirname(resolved);
  const parentResult = await run(workspace, "realpath", ["-m", "--", parentInput], signal);
  if (parentResult.exitCode !== 0) {
    throw new WorkspaceFileError("Could not resolve the destination directory.", "invalid_workspace_path");
  }
  const canonicalParent = outputPath(parentResult);
  await checked(workspace, "mkdir", ["-p", "--", canonicalParent], "Could not create the destination directory.", signal);
  const verified = await run(workspace, "realpath", ["-e", "--", canonicalParent], signal);
  if (verified.exitCode !== 0) throw new WorkspaceFileError("Could not verify the destination directory.", "workspace_unavailable", true);
  const parent = outputPath(verified);
  return { resolved, parent, target: posix.join(parent, posix.basename(resolved)) };
}

async function pathKind(workspace: CloudSandboxHandle, target: string, signal?: AbortSignal): Promise<"missing" | "symlink" | "file" | "directory" | "other"> {
  const link = await run(workspace, "test", ["-L", target], signal);
  if (link.exitCode === 0) return "symlink";
  if (link.exitCode !== 1) throw new WorkspaceFileError("Could not inspect the destination.", "workspace_unavailable", true);
  const exists = await run(workspace, "test", ["-e", target], signal);
  if (exists.exitCode === 1) return "missing";
  if (exists.exitCode !== 0) throw new WorkspaceFileError("Could not inspect the destination.", "workspace_unavailable", true);
  const directory = await run(workspace, "test", ["-d", target], signal);
  if (directory.exitCode === 0) return "directory";
  const file = await run(workspace, "test", ["-f", target], signal);
  if (file.exitCode === 0) return "file";
  return "other";
}

async function hashFile(workspace: CloudSandboxHandle, target: string, signal?: AbortSignal): Promise<string> {
  const result = await checked(workspace, "sha256sum", ["--", target], "Could not hash the workspace file.", signal);
  const hash = result.stdout.trim().split(/\s+/, 1)[0];
  if (!hash || !/^[a-f0-9]{64}$/i.test(hash)) throw new WorkspaceFileError("Could not hash the workspace file.", "workspace_unavailable", true);
  return hash.toLowerCase();
}

async function readText(workspace: CloudSandboxHandle, target: string, signal?: AbortSignal): Promise<string> {
  let bytes: Buffer | null;
  try {
    bytes = await workspace.readFile(target, signal);
  } catch {
    throw new WorkspaceFileError("The workspace file could not be read.", "workspace_unavailable", true);
  }
  if (!bytes) throw new WorkspaceFileError("File not found in the workspace.", "not_found");
  if (bytes.length > MAX_FILE_BYTES) throw new WorkspaceFileError("Workspace files must be 1 MiB or smaller.", "file_too_large");
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new WorkspaceFileError("The file is not valid UTF-8 text.", "invalid_encoding");
  }
}

async function assertWriteConflict(
  workspace: CloudSandboxHandle,
  target: string,
  expected: string | null | undefined,
  signal?: AbortSignal,
): Promise<void> {
  const kind = await pathKind(workspace, target, signal);
  if (kind === "symlink") throw new WorkspaceFileError("Symbolic-link destinations are not allowed for safe writes.", "symlink_escape");
  if (kind === "directory") throw new WorkspaceFileError("The destination is a directory.", "not_a_file");
  if (kind === "other") throw new WorkspaceFileError("The destination is not a regular file.", "not_a_file");
  if (kind === "missing") {
    if (typeof expected === "string") {
      throw new WorkspaceFileError("The file no longer exists; refresh it before writing.", "write_conflict");
    }
    return;
  }
  // An existing file must be read/hashed first. This prevents a stale editor or
  // agent from silently replacing another writer's changes.
  if (typeof expected !== "string") {
    throw new WorkspaceFileError("Provide the current expectedSha256 before overwriting an existing file.", "write_conflict");
  }
  const actual = await hashFile(workspace, target, signal);
  if (actual !== expected.toLowerCase()) {
    throw new WorkspaceFileError("The file changed since it was read. Refresh and try again.", "write_conflict");
  }
}

async function writeAtomic(
  workspace: CloudSandboxHandle,
  target: string,
  content: string,
  signal?: AbortSignal,
): Promise<void> {
  if (Buffer.byteLength(content, "utf8") > MAX_FILE_BYTES) {
    throw new WorkspaceFileError("Workspace files must be 1 MiB or smaller.", "file_too_large");
  }
  try {
    await workspace.writeFile(target, content, signal);
  } catch (error) {
    if (error instanceof WorkspacePathError) throw new WorkspaceFileError(error.message, "invalid_workspace_path");
    throw new WorkspaceFileError("The workspace file could not be written atomically.", "workspace_unavailable", true);
  }
}

async function workspaceFor(ctx: AgentToolContext): Promise<CloudSandboxHandle> {
  if (!ctx.userId || ctx.userId === "guest") {
    throw new WorkspaceFileError("Sign in to use a development workspace.", "authentication_required");
  }
  try {
    return await getPersistentUserWorkspace(ctx.userId, ctx.signal);
  } catch {
    throw new WorkspaceFileError("No persistent Linux workspace is configured.", "sandbox_not_configured");
  }
}

function assertPathApproval(ctx: AgentToolContext, paths: readonly string[]): void {
  verifyDeleteApproval(
    ctx.userId,
    paths,
    ctx.deleteApproval,
    workspaceNameForUser(ctx.userId, process.env.VERCEL_ENV ?? "development"),
  );
}

function safeFailure(error: unknown): AgentToolExecution {
  if (error instanceof ApiError && error.status === 403) {
    return {
      output: "",
      ok: false,
      error: "Explicit approval is required for this file operation.",
      code: "approval_required",
      retryable: false,
    };
  }
  if (error instanceof WorkspaceFileError) {
    return { output: "", ok: false, error: error.message, code: error.code, retryable: error.retryable };
  }
  if (error instanceof WorkspacePathError) {
    return { output: "", ok: false, error: error.message, code: "invalid_workspace_path", retryable: false };
  }
  return {
    output: "",
    ok: false,
    error: "The filesystem operation could not be completed.",
    code: "workspace_file_failed",
    retryable: true,
  };
}

async function safely<T>(operation: () => Promise<T>): Promise<T | AgentToolExecution> {
  try {
    return await operation();
  } catch (error) {
    return safeFailure(error);
  }
}

function json(value: unknown): string {
  return JSON.stringify(value);
}

async function listDirectory(args: { path: string }, ctx: AgentToolContext): Promise<string | AgentToolExecution> {
  return safely(async () => {
    const workspace = await workspaceFor(ctx);
    const { resolved, real } = await canonicalReadPath(workspace, args.path, true, ctx.signal);
    const result = await checked(
      workspace,
      "find",
      [real, "-mindepth", "1", "-maxdepth", "1", "-printf", "%f\\t%y\\n"],
      "Could not list the workspace directory.",
      ctx.signal,
    );
    const entries = result.stdout
      .split(/\r?\n/)
      .filter(Boolean)
      .slice(0, MAX_DIRECTORY_ENTRIES)
      .map((line) => {
        const [name, type] = line.split("\t");
        return { name, type: type === "d" ? "directory" : type === "l" ? "symlink" : "file" };
      });
    return json({ path: displayPath(resolved), entries, truncated: result.stdout.split(/\r?\n/).filter(Boolean).length > MAX_DIRECTORY_ENTRIES });
  });
}

async function readFileTool(
  args: { path: string; offset?: number; limit?: number },
  ctx: AgentToolContext,
): Promise<string | AgentToolExecution> {
  return safely(async () => {
    const workspace = await workspaceFor(ctx);
    const { resolved, real } = await canonicalReadPath(workspace, args.path, false, ctx.signal);
    const text = await readText(workspace, real, ctx.signal);
    const lines = text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
    const offset = args.offset ?? 0;
    const limit = args.limit ?? MAX_READ_LINES;
    const selected = lines.slice(offset, offset + limit).join("");
    const hash = await hashFile(workspace, real, ctx.signal);
    return json({
      path: displayPath(resolved),
      content: selected,
      offset,
      limit,
      totalLines: lines.length,
      returnedLines: Math.max(0, Math.min(lines.length, offset + limit) - offset),
      truncated: offset > 0 || offset + limit < lines.length,
      sha256: hash,
      bytes: Buffer.byteLength(text, "utf8"),
    });
  });
}

async function writeFileTool(
  args: { path: string; content: string; expectedSha256?: string | null },
  ctx: AgentToolContext,
): Promise<string | AgentToolExecution> {
  return safely(async () => {
    const workspace = await workspaceFor(ctx);
    const { resolved, target } = await canonicalWritePath(workspace, args.path, ctx.signal);
    await assertWriteConflict(workspace, target, args.expectedSha256, ctx.signal);
    await writeAtomic(workspace, target, args.content, ctx.signal);
    const hash = await hashFile(workspace, target, ctx.signal);
    return json({ path: displayPath(resolved), bytes: Buffer.byteLength(args.content, "utf8"), sha256: hash, written: true });
  });
}

async function createDirectoryTool(args: { path: string }, ctx: AgentToolContext): Promise<string | AgentToolExecution> {
  return safely(async () => {
    const workspace = await workspaceFor(ctx);
    const resolved = relativePath(args.path);
    const result = await run(workspace, "realpath", ["-m", "--", resolved], ctx.signal);
    if (result.exitCode !== 0) throw new WorkspaceFileError("Could not resolve the directory.", "invalid_workspace_path");
    const real = outputPath(result);
    await checked(workspace, "mkdir", ["-p", "--", real], "Could not create the directory.", ctx.signal);
    return json({ path: displayPath(resolved), created: true });
  });
}

async function applyPatchTool(
  args: { path: string; oldText: string; newText: string; expectedSha256?: string | null },
  ctx: AgentToolContext,
): Promise<string | AgentToolExecution> {
  return safely(async () => {
    const workspace = await workspaceFor(ctx);
    const { resolved, real } = await canonicalReadPath(workspace, args.path, false, ctx.signal);
    const current = await readText(workspace, real, ctx.signal);
    const currentHash = await hashFile(workspace, real, ctx.signal);
    if (typeof args.expectedSha256 !== "string" || currentHash !== args.expectedSha256.toLowerCase()) {
      throw new WorkspaceFileError("The file changed since it was read. Refresh and try again.", "write_conflict");
    }
    const occurrences = current.split(args.oldText).length - 1;
    if (occurrences !== 1) {
      throw new WorkspaceFileError(`Patch target must occur exactly once; found ${occurrences}.`, "patch_conflict");
    }
    const next = current.replace(args.oldText, args.newText);
    const { target } = await canonicalWritePath(workspace, args.path, ctx.signal);
    await assertWriteConflict(workspace, target, currentHash, ctx.signal);
    await writeAtomic(workspace, target, next, ctx.signal);
    return json({ path: displayPath(resolved), patched: true, bytes: Buffer.byteLength(next, "utf8"), sha256: await hashFile(workspace, target, ctx.signal) });
  });
}

async function searchFilesTool(
  args: { path: string; query: string },
  ctx: AgentToolContext,
): Promise<string | AgentToolExecution> {
  return safely(async () => {
    const workspace = await workspaceFor(ctx);
    const { resolved, real } = await canonicalReadPath(workspace, args.path, true, ctx.signal);
    const result = await run(
      workspace,
      "grep",
      [
        "-r",
        "-n",
        "-I",
        "-E",
        "--exclude-dir=.git",
        "--exclude-dir=node_modules",
        "--exclude-dir=dist",
        "--exclude-dir=build",
        "--exclude-dir=.next",
        "-e",
        args.query,
        "--",
        real,
      ],
      ctx.signal,
    );
    if (result.exitCode !== 0 && result.exitCode !== 1) throw commandError(result, "Could not search the workspace.");
    const matches = result.stdout
      .split(/\r?\n/)
      .filter(Boolean)
      .slice(0, MAX_SEARCH_MATCHES);
    return json({ path: displayPath(resolved), query: args.query, matches, count: matches.length, truncated: matches.length >= MAX_SEARCH_MATCHES });
  });
}

async function moveFileTool(args: { source: string; destination: string }, ctx: AgentToolContext): Promise<string | AgentToolExecution> {
  return safely(async () => {
    const workspace = await workspaceFor(ctx);
    assertPathApproval(ctx, [relativePath(args.source), relativePath(args.destination)]);
    const source = await canonicalReadPath(workspace, args.source, false, ctx.signal);
    const destination = await canonicalWritePath(workspace, args.destination, ctx.signal);
    const kind = await pathKind(workspace, destination.target, ctx.signal);
    if (kind !== "missing") throw new WorkspaceFileError("The destination already exists; refusing to overwrite it.", "write_conflict");
    await checked(workspace, "mv", ["--", source.real, destination.target], "Could not move the workspace file.", ctx.signal);
    return json({ source: displayPath(source.resolved), destination: displayPath(destination.resolved), moved: true });
  });
}

async function deleteFileTool(args: { path: string }, ctx: AgentToolContext): Promise<string | AgentToolExecution> {
  return safely(async () => {
    const workspace = await workspaceFor(ctx);
    assertPathApproval(ctx, [relativePath(args.path)]);
    const { resolved, real } = await canonicalReadPath(workspace, args.path, false, ctx.signal);
    const kind = await pathKind(workspace, real, ctx.signal);
    if (kind !== "file") throw new WorkspaceFileError("Only a single regular file can be deleted through this tool.", "not_a_file");
    await checked(workspace, "rm", ["-f", "--", real], "Could not delete the workspace file.", ctx.signal);
    return json({ path: displayPath(resolved), deleted: true });
  });
}

async function fileInfoTool(args: { path: string }, ctx: AgentToolContext): Promise<string | AgentToolExecution> {
  return safely(async () => {
    const workspace = await workspaceFor(ctx);
    const { resolved, real } = await canonicalReadPath(workspace, args.path, false, ctx.signal);
    const result = await checked(workspace, "stat", ["-c", "%s|%Y|%F", "--", real], "Could not inspect the file.", ctx.signal);
    const [size, modified, type] = result.stdout.trim().split("|");
    const kind = await pathKind(workspace, real, ctx.signal);
    return json({
      path: displayPath(resolved),
      size: Number(size),
      modifiedAt: modified ? new Date(Number(modified) * 1000).toISOString() : null,
      type: type ?? kind,
      sha256: kind === "file" ? await hashFile(workspace, real, ctx.signal) : null,
    });
  });
}

/** Register real filesystem tools against the same durable provider as Bash. */
export function registerFilesystemTools(registry: AgentToolRegistry): AgentToolRegistry {
  registry
    .register({
      name: "list_directory",
      description: "List actual files and directories in the persistent Linux workspace.",
      permission: "read-only",
      requiresApproval: false,
      schema: z.object({ path: workspacePathSchema }).strict(),
      execute: (args, ctx) => listDirectory(args, ctx),
    })
    .register({
      name: "read_file",
      description: "Read a bounded UTF-8 file range and its current SHA-256 from the real workspace.",
      permission: "read-only",
      requiresApproval: false,
      schema: z
        .object({ path: workspacePathSchema, offset: z.number().int().nonnegative().max(1_000_000).optional(), limit: z.number().int().min(1).max(MAX_READ_LINES).optional() })
        .strict(),
      execute: (args, ctx) => readFileTool(args, ctx),
    })
    .register({
      name: "write_file",
      description: "Atomically create or edit a real workspace file. Existing files require their current expectedSha256 to prevent stale overwrites.",
      permission: "workspace-write",
      requiresApproval: false,
      schema: z.object({ path: workspacePathSchema, content: z.string().max(MAX_FILE_BYTES), expectedSha256: expectedHashSchema }).strict(),
      execute: (args, ctx) => writeFileTool(args, ctx),
    })
    .register({
      name: "create_directory",
      description: "Create a real directory inside the persistent workspace.",
      permission: "workspace-write",
      requiresApproval: false,
      schema: z.object({ path: workspacePathSchema }).strict(),
      execute: (args, ctx) => createDirectoryTool(args, ctx),
    })
    .register({
      name: "apply_patch",
      description: "Apply one exact, unique source replacement atomically after verifying the current file hash.",
      permission: "workspace-write",
      requiresApproval: false,
      schema: z
        .object({ path: workspacePathSchema, oldText: z.string().min(1).max(MAX_FILE_BYTES), newText: z.string().max(MAX_FILE_BYTES), expectedSha256: expectedHashSchema })
        .strict(),
      execute: (args, ctx) => applyPatchTool(args, ctx),
    })
    .register({
      name: "search_files",
      description: "Search real workspace source files with bounded output, ignoring Git internals and dependency/build directories.",
      permission: "read-only",
      requiresApproval: false,
      schema: z.object({ path: workspacePathSchema, query: z.string().min(1).max(200) }).strict(),
      execute: (args, ctx) => searchFilesTool(args, ctx),
    })
    .register({
      name: "move_file",
      description: "Move one workspace file without overwriting an existing destination. Requires approval.",
      permission: "destructive",
      requiresApproval: true,
      schema: z.object({ source: workspacePathSchema, destination: workspacePathSchema }).strict(),
      execute: (args, ctx) => moveFileTool(args, ctx),
    })
    .register({
      name: "delete_file",
      description: "Delete one regular workspace file. Requires explicit approval; directories and Git internals are blocked.",
      permission: "destructive",
      requiresApproval: true,
      schema: z.object({ path: workspacePathSchema }).strict(),
      execute: (args, ctx) => deleteFileTool(args, ctx),
    })
    .register({
      name: "get_file_info",
      description: "Inspect real file size, modification time, type, and SHA-256.",
      permission: "read-only",
      requiresApproval: false,
      schema: z.object({ path: workspacePathSchema }).strict(),
      execute: (args, ctx) => fileInfoTool(args, ctx),
    });
  return registry;
}

export const filesystemToolSchemas = {
  path: workspacePathSchema,
  expectedHash: expectedHashSchema,
} as const;

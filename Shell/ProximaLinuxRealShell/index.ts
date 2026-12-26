/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { constants as fsConstants } from "node:fs";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createBoundedOutput } from "../../src/lib/cloud/sandbox/output";
import { SandboxOperationError } from "../../src/lib/cloud/sandbox/errors";
import { resolveWorkspacePath, WorkspacePathError } from "../../src/lib/cloud/sandbox/path";
import { assertSafeCommandEnvironment, assertTrustedCommandEnvironment } from "../../src/lib/execution/permission";
import { buildNamespaceArgs } from "./namespace.mjs";
import {
  DEFAULT_COMMAND_TIMEOUT_MS,
  MAX_COMMAND_TIMEOUT_MS,
  MAX_SANDBOX_FILE_BYTES,
  WORKSPACE_ROOT,
  type CloudSandboxHandle,
  type CloudSandboxProvider,
  type SandboxCommandInput,
  type SandboxCommandResult,
  type SandboxCreateInput,
  type SandboxStopResult,
} from "../../src/lib/cloud/sandbox/types";

export const LOCAL_REAL_SHELL_PROVIDER_ID = "proxima-linux-real-shell" as const;
export const DEFAULT_REAL_SHELL_ROOT = path.join(os.tmpdir(), "proxima-linux-real-shell");

const SANDBOX_NAME_PATTERN = /^[a-z][a-z0-9-]{3,47}$/;
const ENV_KEY_PATTERN = /^[A-Za-z_][A-Za-z0-9_]*$/;
const SAFE_HOST_ENV_KEYS = ["PATH", "LANG", "LC_ALL", "LC_CTYPE", "TERM", "USER", "LOGNAME", "TZ"];
const KILL_GRACE_MS = 1_500;

export type LocalRealShellConfig = {
  rootDir: string;
};

function cleanEnv(value: string | undefined): string {
  return value?.trim().replace(/^['"]|['"]$/g, "") ?? "";
}

function isTruthy(value: string | undefined): boolean {
  return ["1", "true", "yes", "on"].includes(cleanEnv(value).toLowerCase());
}

/**
 * Returns true when the server explicitly opts into Proxima's in-process
 * real Linux shell (`Shell/ProximaLinuxRealShell`).
 */
export function isLocalRealShellEnabled(
  env: Record<string, string | undefined> = process.env,
): boolean {
  if (isTruthy(env.PROXIMA_LOCAL_SHELL)) {
    // A serverless production deployment must never fall back to running
    // commands in its own host process. The explicit local provider is for a
    // dedicated Linux host/container or local development.
    return !["1", "true"].includes(cleanEnv(env.VERCEL).toLowerCase());
  }
  const provider = cleanEnv(env.PROXIMA_REAL_SHELL_PROVIDER).toLowerCase();
  if (provider === "local" || provider === LOCAL_REAL_SHELL_PROVIDER_ID) {
    return !["1", "true"].includes(cleanEnv(env.VERCEL).toLowerCase());
  }

  // `next dev` and the local proof command should work without a provider
  // configuration file. Do not implicitly enable this in tests or production;
  // those environments must choose an isolated worker or Vercel Sandbox.
  if (env === process.env) {
    const nodeEnv = cleanEnv(env.NODE_ENV).toLowerCase();
    const vercel = ["1", "true"].includes(cleanEnv(env.VERCEL).toLowerCase());
    if (!vercel && nodeEnv !== "production" && nodeEnv !== "test") return true;
  }
  return false;
}

export function getLocalRealShellConfig(
  env: Record<string, string | undefined> = process.env,
): LocalRealShellConfig | null {
  if (!isLocalRealShellEnabled(env)) return null;
  const configuredRoot = cleanEnv(env.PROXIMA_LOCAL_SHELL_ROOT);
  // Runtime-configured root — opt out of Turbopack's whole-project tracing.
  const rootDir = path.resolve(/*turbopackIgnore: true*/ configuredRoot || DEFAULT_REAL_SHELL_ROOT);
  return { rootDir };
}

function assertValidSandboxName(name: string): string {
  if (!SANDBOX_NAME_PATTERN.test(name)) {
    throw new SandboxOperationError("Invalid real shell workspace name.");
  }
  return name;
}

/** Maps a virtual `/workspace/...` path onto the isolated host workspace directory. */
export function resolveShellHostPath(workspaceHostRoot: string, input: string): string {
  const virtualPath = resolveWorkspacePath(input);
  const relative = virtualPath === WORKSPACE_ROOT ? "" : virtualPath.slice(WORKSPACE_ROOT.length + 1);
  const resolvedRoot = path.resolve(workspaceHostRoot);
  const candidate = relative ? path.resolve(resolvedRoot, relative) : resolvedRoot;
  if (candidate !== resolvedRoot && !candidate.startsWith(`${resolvedRoot}${path.sep}`)) {
    throw new WorkspacePathError("Paths must stay inside /workspace.");
  }
  return candidate;
}

function replaceAllHostPaths(text: string, hostRoot: string): string {
  if (!text || !hostRoot) return text;
  const escaped = hostRoot.replace(/\/+$/, "");
  return text.split(escaped).join(WORKSPACE_ROOT);
}

function buildSanitizedEnv(
  virtualCwd: string,
  extraEnv?: Record<string, string>,
  trustedEnv?: Record<string, string>,
): NodeJS.ProcessEnv {
  // Never pass host secrets (AUTH_SECRET, DATABASE_URL, AI keys, OAuth secrets)
  // into user- or agent-executed shell commands. Runtime-controlled variables
  // cannot be overridden by a tool call. GitHub credentials use a separate,
  // narrowly validated server-only channel.
  assertSafeCommandEnvironment(extraEnv);
  assertTrustedCommandEnvironment(trustedEnv);
  const env: Record<string, string> = {
    PATH: "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin",
    HOME: WORKSPACE_ROOT,
    PWD: virtualCwd,
    SHELL: "/bin/bash",
    TERM: "xterm-256color",
    LANG: process.env.LANG || "C.UTF-8",
    PROXIMA_SHELL: "ProximaLinuxRealShell",
    PROXIMA_WORKSPACE: WORKSPACE_ROOT,
  };
  for (const key of SAFE_HOST_ENV_KEYS) {
    if (["USER", "LOGNAME"].includes(key)) continue;
    const value = process.env[key];
    if (typeof value === "string" && value.length > 0) env[key] = value;
  }
  env.USER = "root";
  env.LOGNAME = "root";
  if (extraEnv) {
    for (const [key, value] of Object.entries(extraEnv)) {
      if (!ENV_KEY_PATTERN.test(key) || typeof value !== "string" || value.includes("\0")) {
        throw new SandboxOperationError("Invalid command environment variable.");
      }
      env[key] = value;
    }
  }
  if (trustedEnv) {
    for (const [key, value] of Object.entries(trustedEnv)) env[key] = value;
  }
  return env as NodeJS.ProcessEnv;
}

async function realpathClosestExisting(targetPath: string): Promise<string> {
  let current = path.resolve(targetPath);
  const missingSegments: string[] = [];
  for (;;) {
    try {
      const existing = await fs.realpath(current);
      return missingSegments.length > 0
        ? path.resolve(existing, ...missingSegments.reverse())
        : existing;
    } catch (error) {
      const code = (error as NodeJS.ErrnoException).code;
      if (code !== "ENOENT") throw error;
      const parent = path.dirname(current);
      if (parent === current) throw error;
      missingSegments.push(path.basename(current));
      current = parent;
    }
  }
}

function assertRealPathInside(realRoot: string, realTarget: string): void {
  if (realTarget !== realRoot && !realTarget.startsWith(`${realRoot}${path.sep}`)) {
    throw new SandboxOperationError("The resolved path leaves /workspace.");
  }
}

function killProcessTree(child: ReturnType<typeof spawn>, signal: NodeJS.Signals): void {
  if (typeof child.pid !== "number") return;
  try {
    if (process.platform !== "win32") {
      process.kill(-child.pid, signal);
    } else {
      child.kill(signal);
    }
  } catch {
    try {
      child.kill(signal);
    } catch {
      // Process already exited.
    }
  }
}

export class ProximaLinuxRealShellHandle implements CloudSandboxHandle {
  readonly provider = LOCAL_REAL_SHELL_PROVIDER_ID;
  readonly status = "running";

  constructor(
    readonly name: string,
    private readonly rootDir: string,
    private readonly sandboxDir: string,
    private readonly workspaceHostRoot: string,
  ) {}

  private async ensureWorkspaceDir(): Promise<string> {
    await fs.mkdir(this.rootDir, { recursive: true, mode: 0o700 });
    await fs.mkdir(this.sandboxDir, { recursive: true, mode: 0o700 });
    await fs.mkdir(this.workspaceHostRoot, { recursive: true, mode: 0o700 });
    await fs.mkdir(path.join(this.sandboxDir, "runtime-root"), { recursive: true, mode: 0o700 });
    const [realBase, realWorkspace] = await Promise.all([
      fs.realpath(this.rootDir),
      fs.realpath(this.workspaceHostRoot),
    ]);
    assertRealPathInside(realBase, realWorkspace);
    return realWorkspace;
  }

  async runCommand(input: SandboxCommandInput): Promise<SandboxCommandResult> {
    if (!input.cmd || !/^[A-Za-z0-9_./+-]+$/.test(input.cmd)) {
      throw new SandboxOperationError("Use an executable name or path without shell metacharacters.");
    }
    const realWorkspace = await this.ensureWorkspaceDir();
    const virtualCwd = resolveWorkspacePath(input.cwd ?? WORKSPACE_ROOT);
    const hostCwd = resolveShellHostPath(realWorkspace, virtualCwd);
    const realCwd = await realpathClosestExisting(hostCwd);
    assertRealPathInside(realWorkspace, realCwd);
    await fs.mkdir(realCwd, { recursive: true, mode: 0o700 });

    const timeoutMs = Math.max(
      1_000,
      Math.min(input.timeoutMs ?? DEFAULT_COMMAND_TIMEOUT_MS, MAX_COMMAND_TIMEOUT_MS),
    );
    const rawArgs = input.args ?? [];
    const env = buildSanitizedEnv(virtualCwd, input.env, input.trustedEnv);
    // The command and its arguments remain virtual /workspace paths. The
    // namespace script binds that virtual root to this per-user host directory.
    const namespaceArgs = buildNamespaceArgs({
      root: path.join(this.sandboxDir, "runtime-root"),
      workspace: realWorkspace,
      cwd: virtualCwd,
      cmd: input.cmd,
      args: rawArgs,
      // Shared networking is an explicit operator choice, never a command-
      // supplied setting. The default is a fresh isolated network namespace.
      allowNetwork: isTruthy(process.env.PROXIMA_LOCAL_SHELL_NETWORK),
    });

    const stdout = createBoundedOutput();
    const stderr = createBoundedOutput();
    const started = Date.now();
    let timedOut = false;
    let settled = false;
    let nullHandle: fs.FileHandle;
    try {
      // Keep a real read/write null descriptor in fd 0. The namespace exposes
      // it as /dev/null through procfs, avoiding mknod/device-cgroup restrictions.
      nullHandle = await fs.open("/dev/null", fsConstants.O_RDWR);
    } catch (error) {
      throw new SandboxOperationError("Could not initialize the Linux null device.", { cause: error });
    }

    return new Promise<SandboxCommandResult>((resolve, reject) => {
      if (input.signal?.aborted) {
        void nullHandle.close();
        reject(input.signal.reason ?? new Error("Command aborted."));
        return;
      }

      const child = (() => {
        try {
          return spawn("unshare", namespaceArgs, {
            cwd: realCwd,
            env,
            stdio: [nullHandle.fd, "pipe", "pipe"],
            detached: process.platform !== "win32",
          });
        } finally {
          // spawn duplicates the descriptor into the child; the parent can close
          // its copy immediately while the namespace inherits fd 0.
          void nullHandle.close();
        }
      })();

      let forceKillTimer: ReturnType<typeof setTimeout> | undefined;
      const stopTimers = () => {
        clearTimeout(timeoutTimer);
        if (forceKillTimer) clearTimeout(forceKillTimer);
      };

      const terminate = (isTimeout: boolean) => {
        if (settled) return;
        if (isTimeout) timedOut = true;
        killProcessTree(child, "SIGTERM");
        forceKillTimer = setTimeout(() => {
          if (!settled) killProcessTree(child, "SIGKILL");
        }, KILL_GRACE_MS);
      };

      const onAbort = () => terminate(false);
      input.signal?.addEventListener("abort", onAbort, { once: true });

      const timeoutTimer = setTimeout(() => terminate(true), timeoutMs);

      child.stdout?.on("data", (chunk: Buffer) => stdout.append(chunk));
      child.stderr?.on("data", (chunk: Buffer) => stderr.append(chunk));

      child.on("error", (error) => {
        if (settled) return;
        settled = true;
        stopTimers();
        input.signal?.removeEventListener("abort", onAbort);
        const code = (error as NodeJS.ErrnoException).code;
        if (code === "ENOENT") {
          resolve({
            cmd: input.cmd,
            args: rawArgs,
            cwd: virtualCwd,
            exitCode: 127,
            stdout: "",
            stderr: `${input.cmd}: command not found\n`,
            durationMs: Math.max(1, Date.now() - started),
            timedOut: false,
            truncated: false,
          });
          return;
        }
        reject(new SandboxOperationError(`Real Linux shell failed to execute "${input.cmd}".`, { cause: error }));
      });

      child.on("close", (code, signal) => {
        if (settled) return;
        settled = true;
        stopTimers();
        input.signal?.removeEventListener("abort", onAbort);

        if (input.signal?.aborted && !timedOut) {
          reject(input.signal.reason ?? new Error("Command aborted."));
          return;
        }

        const exitCode =
          typeof code === "number" ? code : signal === "SIGKILL" ? 137 : signal === "SIGTERM" ? 143 : 1;
        resolve({
          cmd: input.cmd,
          args: rawArgs,
          cwd: virtualCwd,
          exitCode,
          stdout: replaceAllHostPaths(stdout.text(), realWorkspace),
          stderr: replaceAllHostPaths(stderr.text(), realWorkspace),
          durationMs: Math.max(1, Date.now() - started),
          timedOut,
          truncated: stdout.truncated() || stderr.truncated(),
        });
      });
    });
  }

  async writeFile(filePath: string, content: string, signal?: AbortSignal): Promise<void> {
    if (signal?.aborted) throw signal.reason ?? new Error("Write aborted.");
    const realWorkspace = await this.ensureWorkspaceDir();
    const resolved = resolveWorkspacePath(filePath);
    if (resolved === WORKSPACE_ROOT) {
      throw new SandboxOperationError("A file path cannot be /workspace itself.");
    }
    const bytes = Buffer.from(content, "utf8");
    if (bytes.length > MAX_SANDBOX_FILE_BYTES) {
      throw new SandboxOperationError("Workspace files must be 1 MiB or smaller.");
    }

    const hostTarget = resolveShellHostPath(realWorkspace, resolved);
    const hostParent = path.dirname(hostTarget);
    const canonicalParent = await realpathClosestExisting(hostParent);
    assertRealPathInside(realWorkspace, canonicalParent);
    await fs.mkdir(canonicalParent, { recursive: true, mode: 0o700 });
    // Runtime-resolved parent — opt out of Turbopack's whole-project tracing.
    const verifiedParent = await fs.realpath(/*turbopackIgnore: true*/ canonicalParent);
    assertRealPathInside(realWorkspace, verifiedParent);

    const target = path.join(verifiedParent, path.basename(hostTarget));
    try {
      const existingStat = await fs.lstat(target);
      if (existingStat.isSymbolicLink()) {
        const realExisting = await fs.realpath(target);
        assertRealPathInside(realWorkspace, realExisting);
      }
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }

    const temp = path.join(verifiedParent, `.proxima-${randomUUID()}.tmp`);
    try {
      await fs.writeFile(temp, bytes, { mode: 0o600, signal });
      await fs.rename(temp, target);
    } catch (error) {
      await fs.rm(temp, { force: true }).catch(() => undefined);
      if (error instanceof SandboxOperationError || error instanceof WorkspacePathError) throw error;
      throw new SandboxOperationError("Could not write the workspace file.", { cause: error });
    }
  }

  async readFile(filePath: string, signal?: AbortSignal): Promise<Buffer | null> {
    if (signal?.aborted) throw signal.reason ?? new Error("Read aborted.");
    const realWorkspace = await this.ensureWorkspaceDir();
    const resolved = resolveWorkspacePath(filePath);
    const hostTarget = resolveShellHostPath(realWorkspace, resolved);

    let realTarget: string;
    try {
      realTarget = await fs.realpath(hostTarget);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw new SandboxOperationError("Could not inspect the workspace file.", { cause: error });
    }
    assertRealPathInside(realWorkspace, realTarget);

    let handle: fs.FileHandle | undefined;
    try {
      handle = await fs.open(realTarget, fsConstants.O_RDONLY | (fsConstants.O_NOFOLLOW ?? 0));
      const stat = await handle.stat();
      if (!stat.isFile()) {
        throw new SandboxOperationError("The workspace path is not a regular file.");
      }
      if (stat.size > MAX_SANDBOX_FILE_BYTES) {
        throw new SandboxOperationError("Workspace files must be 1 MiB or smaller.");
      }
      const data = await handle.readFile({ signal });
      if (data.length > MAX_SANDBOX_FILE_BYTES) {
        throw new SandboxOperationError("Workspace files must be 1 MiB or smaller.");
      }
      return data;
    } catch (error) {
      if (error instanceof SandboxOperationError) throw error;
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw new SandboxOperationError("Could not read the workspace file.", { cause: error });
    } finally {
      await handle?.close().catch(() => undefined);
    }
  }

  async stop(): Promise<SandboxStopResult> {
    return {};
  }

  async delete(): Promise<void> {
    try {
      const realBase = await fs.realpath(this.rootDir).catch(() => null);
      const realSandbox = await fs.realpath(this.sandboxDir).catch(() => null);
      if (realBase && realSandbox) {
        assertRealPathInside(realBase, realSandbox);
      }
      await fs.rm(this.sandboxDir, { recursive: true, force: true });
    } catch (error) {
      if (error instanceof SandboxOperationError) throw error;
      throw new SandboxOperationError("Could not delete the real Linux workspace.", { cause: error });
    }
  }
}

/**
 * Provider adapter for `/Shell/ProximaLinuxRealShell`.
 * Implements Proxima's `CloudSandboxProvider` interface directly using a real
 * isolated Linux filesystem and `bash` child processes.
 */
export class ProximaLinuxRealShellProvider implements CloudSandboxProvider {
  readonly id = LOCAL_REAL_SHELL_PROVIDER_ID;
  readonly rootDir: string;

  constructor(config: Partial<LocalRealShellConfig> = {}) {
    // Runtime-configured root — opt out of Turbopack's whole-project tracing.
    this.rootDir = path.resolve(/*turbopackIgnore: true*/ config.rootDir || DEFAULT_REAL_SHELL_ROOT);
  }

  private buildHandle(name: string): ProximaLinuxRealShellHandle {
    const validName = assertValidSandboxName(name);
    const sandboxDir = path.resolve(this.rootDir, validName);
    if (!sandboxDir.startsWith(`${this.rootDir}${path.sep}`)) {
      throw new SandboxOperationError("Invalid workspace directory.");
    }
    const workspaceHostRoot = path.join(sandboxDir, "workspace");
    return new ProximaLinuxRealShellHandle(validName, this.rootDir, sandboxDir, workspaceHostRoot);
  }

  async create(input: SandboxCreateInput): Promise<CloudSandboxHandle> {
    if (input.signal?.aborted) throw input.signal.reason ?? new Error("Workspace creation aborted.");
    const handle = this.buildHandle(input.name);
    const workspacePath = path.join(this.rootDir, handle.name, "workspace");
    const existing = await fs.stat(workspacePath).catch(() => null);
    if (existing) throw new SandboxOperationError(`Real Linux workspace "${handle.name}" already exists.`);
    await fs.mkdir(this.rootDir, { recursive: true, mode: 0o700 });
    await fs.mkdir(workspacePath, { recursive: true, mode: 0o700 });
    await fs.mkdir(path.join(this.rootDir, handle.name, "runtime-root"), { recursive: true, mode: 0o700 });
    return handle;
  }

  async getOrCreate(input: SandboxCreateInput): Promise<CloudSandboxHandle> {
    const handle = this.buildHandle(input.name);
    const workspacePath = path.join(this.rootDir, handle.name, "workspace");
    const stat = await fs.stat(workspacePath).catch(() => null);
    if (stat?.isDirectory()) return handle;
    return this.create(input);
  }

  async open(name: string, signal?: AbortSignal): Promise<CloudSandboxHandle> {
    if (signal?.aborted) throw signal.reason ?? new Error("Open aborted.");
    const handle = this.buildHandle(name);
    const stat = await fs.stat(path.join(this.rootDir, handle.name, "workspace")).catch(() => null);
    if (!stat?.isDirectory()) {
      throw new SandboxOperationError(`Real Linux workspace "${handle.name}" does not exist.`);
    }
    return handle;
  }
}

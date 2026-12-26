/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { randomUUID } from "node:crypto";
import { posix } from "node:path";
import { Sandbox } from "@vercel/sandbox";
import {
  cloudSandboxNameSchema,
  resolveVercelSandboxCredentials,
  type VercelSandboxCredentials,
} from "./config";
import { SandboxOperationError } from "./errors";
import { createBoundedOutput } from "./output";
import { resolveWorkspacePath, WorkspacePathError } from "./path";
import { assertSafeCommandEnvironment, assertTrustedCommandEnvironment } from "@/lib/execution/permission";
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
} from "./types";
import { workspaceCommandSchema } from "./validation";

const REGION = "sin1";
const SESSION_TIMEOUT_MS = 30 * 60_000;
const SNAPSHOT_EXPIRATION_MS = 7 * 24 * 60 * 60_000;

function credentialParams(credentials: VercelSandboxCredentials) {
  return credentials.mode === "token"
    ? { token: credentials.token, teamId: credentials.teamId, projectId: credentials.projectId }
    : {};
}

type ResolvedCommand = Required<Omit<SandboxCommandInput, "signal" | "env" | "trustedEnv">> & {
  env?: Record<string, string>;
};

function assertCommand(input: SandboxCommandInput): ResolvedCommand {
  assertSafeCommandEnvironment(input.env);
  assertTrustedCommandEnvironment(input.trustedEnv);
  const parsed = workspaceCommandSchema.parse({
    cmd: input.cmd,
    args: input.args ?? [],
    cwd: input.cwd ?? WORKSPACE_ROOT,
    timeoutMs: input.timeoutMs ?? DEFAULT_COMMAND_TIMEOUT_MS,
  });
  const env =
    input.env || input.trustedEnv
      ? {
          ...(input.env ?? {}),
          ...(input.trustedEnv ?? {}),
        }
      : undefined;
  return {
    cmd: parsed.cmd,
    args: parsed.args,
    cwd: resolveWorkspacePath(parsed.cwd),
    timeoutMs: Math.min(parsed.timeoutMs, MAX_COMMAND_TIMEOUT_MS),
    env,
  };
}

function providerError(error: unknown): SandboxOperationError {
  if (error instanceof SandboxOperationError) return error;
  if (error instanceof WorkspacePathError) return new SandboxOperationError(error.message);
  const detail = error instanceof Error ? error.message : "Unknown provider error";
  return new SandboxOperationError(`Vercel Sandbox operation failed: ${detail}`, { cause: error });
}

function assertInsideWorkspace(realPath: string): void {
  if (realPath !== WORKSPACE_ROOT && !realPath.startsWith(`${WORKSPACE_ROOT}/`)) {
    throw new SandboxOperationError("The resolved path leaves /workspace.");
  }
}

function commandFailure(result: SandboxCommandResult, message: string): SandboxOperationError {
  const detail = result.stderr.trim() || `exit code ${result.exitCode}`;
  return new SandboxOperationError(`${message} ${detail}`);
}

class VercelSandboxHandle implements CloudSandboxHandle {
  constructor(
    private readonly sandbox: Sandbox,
    readonly provider: "vercel",
  ) {}

  get name(): string {
    return this.sandbox.name;
  }

  get status(): string {
    return this.sandbox.status;
  }

  async ensureWorkspace(signal?: AbortSignal): Promise<void> {
    await this.sandbox.fs.mkdir(WORKSPACE_ROOT, { recursive: true, signal });
    const resolved = await this.sandbox.runCommand({
      cmd: "realpath",
      args: ["-e", "--", WORKSPACE_ROOT],
      timeoutMs: 10_000,
      signal,
    });
    const stdout = await resolved.stdout();
    if (resolved.exitCode !== 0 || stdout.trim() !== WORKSPACE_ROOT) {
      throw new SandboxOperationError("The sandbox could not provide a real /workspace directory.");
    }
  }

  async runCommand(input: SandboxCommandInput): Promise<SandboxCommandResult> {
    const command = assertCommand(input);
    const stdout = createBoundedOutput();
    const stderr = createBoundedOutput();
    const started = Date.now();
    let timedOut = false;
    let finished = false;
    const timer = setTimeout(() => {
      if (!finished) timedOut = true;
    }, command.timeoutMs);

    try {
      // Detached mode lets us drain logs through bounded collectors. The
      // SDK's non-detached path retains complete output in memory internally.
      const running = await this.sandbox.runCommand({
        cmd: command.cmd,
        args: command.args,
        cwd: command.cwd,
        timeoutMs: command.timeoutMs,
        env: command.env,
        signal: input.signal,
        detached: true,
      });
      const collectLogs = async () => {
        for await (const log of running.logs({ signal: input.signal })) {
          if (log.stream === "stdout") stdout.append(log.data);
          else stderr.append(log.data);
        }
      };
      const waitForExit = running.wait({ signal: input.signal }).then((result) => {
        finished = true;
        return result;
      });
      const [result] = await Promise.all([waitForExit, collectLogs()]);
      const durationMs = result.durationMs ?? Date.now() - started;
      return {
        cmd: command.cmd,
        args: command.args,
        cwd: command.cwd,
        exitCode: result.exitCode,
        stdout: stdout.text(),
        stderr: stderr.text(),
        durationMs,
        timedOut: timedOut || (result.exitCode === 137 && durationMs >= command.timeoutMs - 1_000),
        truncated: stdout.truncated() || stderr.truncated(),
      };
    } catch (error) {
      if (input.signal?.aborted) throw input.signal.reason ?? error;
      throw providerError(error);
    } finally {
      clearTimeout(timer);
    }
  }

  async writeFile(path: string, content: string, signal?: AbortSignal): Promise<void> {
    const resolved = resolveWorkspacePath(path);
    if (resolved === WORKSPACE_ROOT) {
      throw new SandboxOperationError("A file path cannot be /workspace itself.");
    }
    const bytes = Buffer.from(content, "utf8");
    if (bytes.length > MAX_SANDBOX_FILE_BYTES) {
      throw new SandboxOperationError("Workspace files must be 1 MiB or smaller.");
    }

    const parent = posix.dirname(resolved);
    const canonicalParent = await this.runCommand({
      cmd: "realpath",
      args: ["-m", "--", parent],
      timeoutMs: 10_000,
      signal,
    });
    if (canonicalParent.exitCode !== 0) {
      throw commandFailure(canonicalParent, "Could not resolve the workspace directory.");
    }
    assertInsideWorkspace(canonicalParent.stdout.trim());

    const mkdir = await this.runCommand({
      cmd: "mkdir",
      args: ["-p", "--", canonicalParent.stdout.trim()],
      timeoutMs: 10_000,
      signal,
    });
    if (mkdir.exitCode !== 0) throw commandFailure(mkdir, "Could not create the workspace directory.");

    const realParent = await this.runCommand({
      cmd: "realpath",
      args: ["-e", "--", canonicalParent.stdout.trim()],
      timeoutMs: 10_000,
      signal,
    });
    if (realParent.exitCode !== 0)
      throw commandFailure(realParent, "Could not resolve the workspace directory.");
    assertInsideWorkspace(realParent.stdout.trim());

    const target = posix.join(realParent.stdout.trim(), posix.basename(resolved));
    const temp = posix.join(realParent.stdout.trim(), `.proxima-${randomUUID()}.tmp`);
    try {
      await this.sandbox.writeFiles([{ path: temp, content: bytes }], { signal });
      const move = await this.runCommand({
        cmd: "mv",
        args: ["-fT", "--", temp, target],
        timeoutMs: 10_000,
        signal,
      });
      if (move.exitCode !== 0) throw commandFailure(move, "Could not save the workspace file.");
    } catch (error) {
      await this.runCommand({
        cmd: "rm",
        args: ["-f", "--", temp],
        timeoutMs: 10_000,
      }).catch(() => undefined);
      throw providerError(error);
    }
  }

  async readFile(path: string, signal?: AbortSignal): Promise<Buffer | null> {
    const resolved = resolveWorkspacePath(path);
    const exists = await this.runCommand({
      cmd: "test",
      args: ["-e", resolved],
      timeoutMs: 10_000,
      signal,
    });
    if (exists.exitCode === 1) return null;
    if (exists.exitCode !== 0) throw commandFailure(exists, "Could not inspect the workspace file.");

    const regular = await this.runCommand({
      cmd: "test",
      args: ["-f", resolved],
      timeoutMs: 10_000,
      signal,
    });
    if (regular.exitCode !== 0) throw new SandboxOperationError("The workspace path is not a regular file.");

    const real = await this.runCommand({
      cmd: "realpath",
      args: ["-e", "--", resolved],
      timeoutMs: 10_000,
      signal,
    });
    if (real.exitCode !== 0) throw commandFailure(real, "Could not resolve the workspace file.");
    assertInsideWorkspace(real.stdout.trim());

    const size = await this.runCommand({
      cmd: "stat",
      args: ["-c", "%s", "--", real.stdout.trim()],
      timeoutMs: 10_000,
      signal,
    });
    if (size.exitCode !== 0) throw commandFailure(size, "Could not inspect the workspace file size.");
    if (Number(size.stdout.trim()) > MAX_SANDBOX_FILE_BYTES) {
      throw new SandboxOperationError("Workspace files must be 1 MiB or smaller.");
    }

    const content = await this.sandbox.readFileToBuffer({ path: real.stdout.trim() }, { signal });
    if (content === null) return null;
    if (content.length > MAX_SANDBOX_FILE_BYTES) {
      throw new SandboxOperationError("Workspace files must be 1 MiB or smaller.");
    }
    return content;
  }

  async stop(signal?: AbortSignal): Promise<SandboxStopResult> {
    try {
      const result = await this.sandbox.stop({ signal });
      return { snapshotId: result.snapshot?.id };
    } catch (error) {
      throw providerError(error);
    }
  }

  async delete(signal?: AbortSignal): Promise<void> {
    try {
      await this.sandbox.delete({ deleteOrphanSnapshots: true, signal });
    } catch (error) {
      throw providerError(error);
    }
  }
}

export class VercelSandboxProvider implements CloudSandboxProvider {
  readonly id = "vercel" as const;

  async create(input: SandboxCreateInput): Promise<CloudSandboxHandle> {
    const credentials = resolveVercelSandboxCredentials();
    const name = cloudSandboxNameSchema.parse(input.name);
    let sandbox: Sandbox | undefined;
    try {
      sandbox = await Sandbox.create({
        ...credentialParams(credentials),
        name,
        region: REGION,
        timeout: input.timeoutMs ?? SESSION_TIMEOUT_MS,
        persistent: input.persistent ?? true,
        ports: [3000],
        snapshotExpiration: SNAPSHOT_EXPIRATION_MS,
        keepLastSnapshots: { count: 1, deleteEvicted: true },
        signal: input.signal,
      });
      const handle = new VercelSandboxHandle(sandbox, this.id);
      await handle.ensureWorkspace(input.signal);
      return handle;
    } catch (error) {
      if (sandbox) {
        await sandbox.delete({ deleteOrphanSnapshots: true }).catch(() => undefined);
      }
      throw providerError(error);
    }
  }

  async getOrCreate(input: SandboxCreateInput): Promise<CloudSandboxHandle> {
    const credentials = resolveVercelSandboxCredentials();
    const name = cloudSandboxNameSchema.parse(input.name);
    let createdSandbox: Sandbox | undefined;
    try {
      const sandbox = await Sandbox.getOrCreate({
        ...credentialParams(credentials),
        name,
        region: REGION,
        timeout: input.timeoutMs ?? SESSION_TIMEOUT_MS,
        persistent: input.persistent ?? true,
        ports: [3000],
        snapshotExpiration: SNAPSHOT_EXPIRATION_MS,
        keepLastSnapshots: { count: 1, deleteEvicted: true },
        signal: input.signal,
        onCreate: async (created) => {
          createdSandbox = created;
          await new VercelSandboxHandle(created, this.id).ensureWorkspace(input.signal);
        },
      });
      const handle = new VercelSandboxHandle(sandbox, this.id);
      await handle.ensureWorkspace(input.signal);
      return handle;
    } catch (error) {
      if (createdSandbox) {
        await createdSandbox.delete({ deleteOrphanSnapshots: true }).catch(() => undefined);
      }
      throw providerError(error);
    }
  }

  async open(name: string, signal?: AbortSignal): Promise<CloudSandboxHandle> {
    const credentials = resolveVercelSandboxCredentials();
    const validName = cloudSandboxNameSchema.parse(name);
    try {
      const sandbox = await Sandbox.get({
        ...credentialParams(credentials),
        name: validName,
        resume: false,
        signal,
      });
      const handle = new VercelSandboxHandle(sandbox, this.id);
      await handle.ensureWorkspace(signal);
      return handle;
    } catch (error) {
      throw providerError(error);
    }
  }
}

/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/** Provider-neutral cloud sandbox contracts. No SDK imports or secrets. */

export const CLOUD_SANDBOX_PROVIDER = "proxima-linux-real-shell" as const;
export type CloudSandboxProviderId = "vercel" | "proxima-linux-real-shell";

export const WORKSPACE_ROOT = "/workspace" as const;
export const MAX_COMMAND_OUTPUT_BYTES = 64 * 1024;
export const MAX_SANDBOX_FILE_BYTES = 1024 * 1024;
export const DEFAULT_COMMAND_TIMEOUT_MS = 30_000;
export const MAX_COMMAND_TIMEOUT_MS = 300_000;

export type SandboxCommandInput = {
  cmd: string;
  args?: string[];
  cwd?: string;
  timeoutMs?: number;
  /** Server-injected environment for one command. Never serialize this to clients. */
  env?: Record<string, string>;
  /** Narrow server-only Git credentials; never accepted from browser schemas. */
  trustedEnv?: Record<string, string>;
  signal?: AbortSignal;
};

export type SandboxCommandResult = {
  cmd: string;
  args: string[];
  cwd: string;
  exitCode: number;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
  truncated: boolean;
};

export type SandboxCreateInput = {
  name: string;
  persistent?: boolean;
  timeoutMs?: number;
  signal?: AbortSignal;
};

export type SandboxStopResult = {
  snapshotId?: string;
};

/** A live provider handle. It must never be serialized to a browser. */
export interface CloudSandboxHandle {
  readonly provider: CloudSandboxProviderId;
  readonly name: string;
  readonly status: string;
  runCommand(input: SandboxCommandInput): Promise<SandboxCommandResult>;
  writeFile(path: string, content: string, signal?: AbortSignal): Promise<void>;
  readFile(path: string, signal?: AbortSignal): Promise<Buffer | null>;
  stop(signal?: AbortSignal): Promise<SandboxStopResult>;
  delete(signal?: AbortSignal): Promise<void>;
}

export interface CloudSandboxProvider {
  readonly id: CloudSandboxProviderId;
  create(input: SandboxCreateInput): Promise<CloudSandboxHandle>;
  getOrCreate(input: SandboxCreateInput): Promise<CloudSandboxHandle>;
  open(name: string, signal?: AbortSignal): Promise<CloudSandboxHandle>;
}

export type SandboxProofFile = {
  path: string;
  bytes: number;
  sha256: string;
  readBackMatches: boolean;
  createdBy: "command" | "adapter";
};

export type SandboxProof = {
  provider: CloudSandboxProviderId;
  sandboxName: string;
  linux: string;
  bashVersion: string;
  nodeVersion: string;
  npmVersion: string;
  pythonVersion: string;
  files: SandboxProofFile[];
  commands: SandboxCommandResult[];
  verifiedAt: string;
};

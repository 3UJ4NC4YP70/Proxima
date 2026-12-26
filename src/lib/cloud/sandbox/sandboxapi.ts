/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";

import { z } from "zod";

import type { SandboxApiConfig } from "./config";
import { SandboxOperationError } from "./errors";
import { resolveWorkspacePath } from "./path";
import {
  DEFAULT_COMMAND_TIMEOUT_MS,
  MAX_COMMAND_OUTPUT_BYTES,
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

const BASE_URL = "https://api.sandboxapi.dev";
const EPHEMERAL_ROOT = "/tmp/proxima-workspace";
const MAX_SANDBOXAPI_TIMEOUT_SECONDS = 150;

const executionSchema = z.object({
  status: z.string(),
  stdout: z.string().default(""),
  stderr: z.string().default(""),
  exit_code: z.number().int().default(0),
  execution_time_ms: z.number().int().nonnegative().optional(),
  timeout: z.number().int().nonnegative().optional(),
  truncated: z.boolean().optional(),
});

const sessionSchema = z.object({ id: z.string().min(1) });

type SandboxApiExecution = z.infer<typeof executionSchema>;
type RequestOptions = {
  method?: "GET" | "POST" | "PUT" | "DELETE";
  body?: unknown;
  bytes?: Uint8Array;
  contentType?: string;
  signal?: AbortSignal;
  response?: "json" | "bytes" | "empty";
};

type SandboxApiError = { error?: { code?: string; message?: string } };

function boundedText(value: string): string {
  return Buffer.from(value, "utf8").subarray(0, MAX_COMMAND_OUTPUT_BYTES).toString("utf8");
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

function mapWorkspacePath(value: string): string {
  if (value === WORKSPACE_ROOT) return EPHEMERAL_ROOT;
  if (value.startsWith(`${WORKSPACE_ROOT}/`)) return `${EPHEMERAL_ROOT}${value.slice(WORKSPACE_ROOT.length)}`;
  return value;
}

function commandCode(input: Required<Omit<SandboxCommandInput, "signal" | "env" | "trustedEnv">>): string {
  const cwd = mapWorkspacePath(input.cwd);
  const cmd = mapWorkspacePath(input.cmd);
  const args = input.args.map(mapWorkspacePath);
  return `mkdir -p -- ${shellQuote(cwd)} && cd -- ${shellQuote(cwd)} && ${[
    shellQuote(cmd),
    ...args.map(shellQuote),
  ].join(" ")}`;
}

function assertCommand(input: SandboxCommandInput): Required<Omit<SandboxCommandInput, "signal" | "env" | "trustedEnv">> {
  if (input.trustedEnv && Object.keys(input.trustedEnv).length > 0) {
    throw new SandboxOperationError("SandboxAPI does not support trusted Git credentials.");
  }
  if (input.env && Object.keys(input.env).length > 0) {
    throw new SandboxOperationError("SandboxAPI does not support per-command environment variables.");
  }
  const parsed = workspaceCommandSchema.parse({
    cmd: input.cmd,
    args: input.args ?? [],
    cwd: input.cwd ?? WORKSPACE_ROOT,
    timeoutMs: input.timeoutMs ?? DEFAULT_COMMAND_TIMEOUT_MS,
  });
  return {
    cmd: parsed.cmd,
    args: parsed.args,
    cwd: resolveWorkspacePath(parsed.cwd),
    timeoutMs: parsed.timeoutMs,
  };
}

export class SandboxApiClient {
  constructor(private readonly config: SandboxApiConfig) {}

  async request<T>(path: string, options: RequestOptions = {}): Promise<T> {
    const response = options.response ?? "json";
    const headers: Record<string, string> = { Authorization: `Bearer ${this.config.key}` };
    if (options.body !== undefined) headers["Content-Type"] = options.contentType ?? "application/json";
    if (options.bytes !== undefined)
      headers["Content-Type"] = options.contentType ?? "application/octet-stream";

    const bytes = options.bytes;
    const body = bytes
      ? (bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer)
      : options.body === undefined
        ? undefined
        : JSON.stringify(options.body);

    let result: Response;
    try {
      result = await fetch(`${BASE_URL}${path}`, {
        method: options.method ?? "GET",
        headers,
        body,
        cache: "no-store",
        signal: options.signal,
      });
    } catch (error) {
      if (options.signal?.aborted) throw options.signal.reason ?? error;
      throw new SandboxOperationError("Could not reach SandboxAPI.", { cause: error });
    }

    if (!result.ok) {
      const detail = (await result.json().catch(() => ({}))) as SandboxApiError;
      throw new SandboxOperationError(
        `SandboxAPI request failed (${result.status})${detail.error?.code ? ` [${detail.error.code}]` : ""}.`,
      );
    }

    if (response === "empty") return undefined as T;
    if (response === "bytes") {
      const bytes = Buffer.from(await result.arrayBuffer());
      if (bytes.length > MAX_SANDBOX_FILE_BYTES) {
        throw new SandboxOperationError("SandboxAPI files must be 1 MiB or smaller.");
      }
      return bytes as T;
    }
    return (await result.json()) as T;
  }

  execute(input: { language: string; code: string; timeout?: number; stdin?: string }, signal?: AbortSignal) {
    return this.request<SandboxApiExecution>("/v1/execute", {
      method: "POST",
      body: {
        language: input.language,
        code: input.code,
        timeout: input.timeout,
        stdin: input.stdin,
      },
      signal,
    }).then((result) => executionSchema.parse(result));
  }

  createSession(language: string, signal?: AbortSignal) {
    return this.request<{ id: string }>("/v1/sessions", {
      method: "POST",
      body: { language, idle_ttl: 300 },
      signal,
    }).then((result) => sessionSchema.parse(result));
  }

  deleteSession(id: string, signal?: AbortSignal) {
    return this.request<void>(`/v1/sessions/${encodeURIComponent(id)}`, {
      method: "DELETE",
      response: "empty",
      signal,
    });
  }

  executeInSession(id: string, code: string, timeout: number, signal?: AbortSignal) {
    return this.request<SandboxApiExecution>(`/v1/sessions/${encodeURIComponent(id)}/execute`, {
      method: "POST",
      body: { code, timeout },
      signal,
    }).then((result) => executionSchema.parse(result));
  }

  uploadSessionFile(id: string, path: string, content: string, signal?: AbortSignal) {
    const bytes = Buffer.from(content, "utf8");
    if (bytes.length > MAX_SANDBOX_FILE_BYTES) {
      throw new SandboxOperationError("Workspace files must be 1 MiB or smaller.");
    }
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    return this.request<unknown>(`/v1/sessions/${encodeURIComponent(id)}/files/${encodedPath}`, {
      method: "PUT",
      bytes: new Uint8Array(bytes),
      contentType: "text/plain; charset=utf-8",
      signal,
    });
  }

  downloadSessionFile(id: string, path: string, signal?: AbortSignal) {
    const encodedPath = path.split("/").map(encodeURIComponent).join("/");
    return this.request<Buffer>(`/v1/sessions/${encodeURIComponent(id)}/files/${encodedPath}`, {
      response: "bytes",
      signal,
    });
  }
}

export class SandboxApiProvider implements CloudSandboxProvider {
  readonly id = "sandboxapi" as const;

  constructor(readonly client: SandboxApiClient) {}

  async create(input: SandboxCreateInput): Promise<CloudSandboxHandle> {
    return new SandboxApiHandle(this.client, input.name);
  }

  async getOrCreate(input: SandboxCreateInput): Promise<CloudSandboxHandle> {
    return new SandboxApiHandle(this.client, input.name);
  }

  async open(name: string): Promise<CloudSandboxHandle> {
    return new SandboxApiHandle(this.client, name);
  }
}

class SandboxApiHandle implements CloudSandboxHandle {
  readonly provider = "sandboxapi" as const;
  readonly status = "ephemeral";

  constructor(
    private readonly client: SandboxApiClient,
    readonly name: string,
  ) {}

  async runCommand(input: SandboxCommandInput): Promise<SandboxCommandResult> {
    const command = assertCommand(input);
    const started = Date.now();
    const result = await this.client.execute(
      {
        language: "bash",
        code: commandCode(command),
        timeout: Math.min(MAX_SANDBOXAPI_TIMEOUT_SECONDS, Math.max(1, Math.ceil(command.timeoutMs / 1_000))),
      },
      input.signal,
    );
    return {
      cmd: command.cmd,
      args: command.args,
      cwd: command.cwd,
      exitCode: result.exit_code,
      stdout: boundedText(result.stdout),
      stderr: boundedText(result.stderr),
      durationMs: result.execution_time_ms ?? Date.now() - started,
      timedOut: result.status === "timeout",
      truncated:
        (result.truncated ?? Buffer.byteLength(result.stdout) > MAX_COMMAND_OUTPUT_BYTES) ||
        Buffer.byteLength(result.stderr) > MAX_COMMAND_OUTPUT_BYTES,
    };
  }

  async writeFile(): Promise<void> {
    throw new SandboxOperationError(
      "SandboxAPI one-shot executions do not preserve workspace files. Include file operations in the submitted code.",
    );
  }

  async readFile(): Promise<Buffer | null> {
    throw new SandboxOperationError(
      "SandboxAPI one-shot executions do not preserve workspace files. Include file operations in the submitted code.",
    );
  }

  async stop(): Promise<SandboxStopResult> {
    return {};
  }

  async delete(): Promise<void> {
    // One-shot executions are destroyed by SandboxAPI when they finish.
  }
}

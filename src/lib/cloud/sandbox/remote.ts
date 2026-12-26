/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";

import type { RemoteSandboxConfig } from "./config";
import { SandboxOperationError } from "./errors";
import type {
  CloudSandboxHandle,
  CloudSandboxProvider,
  SandboxCommandInput,
  SandboxCommandResult,
  SandboxCreateInput,
  SandboxStopResult,
} from "./types";

type RemoteError = { error?: { message?: string } };

export class RemoteSandboxProvider implements CloudSandboxProvider {
  readonly id = "proxima-linux-real-shell" as const;

  constructor(private readonly config: RemoteSandboxConfig) {}

  async request<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${this.config.url}${path}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${this.config.secret}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        cache: "no-store",
        signal,
      });
    } catch (error) {
      if (signal?.aborted) throw signal.reason ?? error;
      throw new SandboxOperationError("Could not reach the sandbox API.", { cause: error });
    }

    if (!response.ok) {
      const detail = (await response.json().catch(() => ({}))) as RemoteError;
      throw new SandboxOperationError(
        `Sandbox API request failed (${response.status})${detail.error?.message ? `: ${detail.error.message}` : "."}`,
      );
    }
    return (await response.json()) as T;
  }

  async create(input: SandboxCreateInput): Promise<CloudSandboxHandle> {
    await this.request(
      "/api/sandboxes/create",
      {
        workspace: input.name,
        persistent: input.persistent,
        timeoutMs: input.timeoutMs,
      },
      input.signal,
    );
    return new RemoteSandboxHandle(this, input.name);
  }

  async getOrCreate(input: SandboxCreateInput): Promise<CloudSandboxHandle> {
    // The execute/file endpoints call getOrCreate in the same request, avoiding
    // an extra network round trip for the common command path.
    return new RemoteSandboxHandle(this, input.name);
  }

  async open(name: string): Promise<CloudSandboxHandle> {
    return new RemoteSandboxHandle(this, name);
  }
}

class RemoteSandboxHandle implements CloudSandboxHandle {
  readonly provider = "proxima-linux-real-shell" as const;
  readonly status = "remote";

  constructor(
    private readonly api: RemoteSandboxProvider,
    readonly name: string,
  ) {}

  async runCommand(input: SandboxCommandInput): Promise<SandboxCommandResult> {
    const data = await this.api.request<{ result: SandboxCommandResult }>(
      "/api/execute",
      {
        workspace: this.name,
        cmd: input.cmd,
        args: input.args,
        cwd: input.cwd,
        timeoutMs: input.timeoutMs,
        env: input.env,
        trustedEnv: input.trustedEnv,
      },
      input.signal,
    );
    return data.result;
  }

  async writeFile(path: string, content: string, signal?: AbortSignal): Promise<void> {
    await this.api.request("/api/files/write", { workspace: this.name, path, content }, signal);
  }

  async readFile(path: string, signal?: AbortSignal): Promise<Buffer | null> {
    const data = await this.api.request<{ content: string | null }>(
      "/api/files/read",
      { workspace: this.name, path },
      signal,
    );
    return data.content === null ? null : Buffer.from(data.content, "base64");
  }

  async stop(signal?: AbortSignal): Promise<SandboxStopResult> {
    const data = await this.api.request<{ result?: SandboxStopResult }>(
      "/api/sandboxes/stop",
      { workspace: this.name },
      signal,
    );
    return data.result ?? {};
  }

  async delete(signal?: AbortSignal): Promise<void> {
    await this.api.request("/api/sandboxes/delete", { workspace: this.name }, signal);
  }
}

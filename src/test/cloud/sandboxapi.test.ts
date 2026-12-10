/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { SandboxOperationError } from "@/lib/cloud/sandbox/errors";
import { SandboxApiClient, SandboxApiProvider } from "@/lib/cloud/sandbox/sandboxapi";

const config = { key: "sbx_test_secret" };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("SandboxAPI provider", () => {
  it("translates a validated command into one authenticated Bash execution", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          status: "completed",
          stdout: "hello\n",
          stderr: "",
          exit_code: 0,
          execution_time_ms: 12,
          truncated: false,
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const provider = new SandboxApiProvider(new SandboxApiClient(config));
    const handle = await provider.getOrCreate({ name: "proxima-user", persistent: true });
    expect(fetchMock).not.toHaveBeenCalled();

    const result = await handle.runCommand({
      cmd: "bash",
      args: ["-c", 'printf "%s" "$1"', "proxima", "/workspace/a b.txt"],
      cwd: "/workspace/src",
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "https://api.sandboxapi.dev/v1/execute",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ Authorization: `Bearer ${config.key}` }),
      }),
    );
    const body = JSON.parse(fetchMock.mock.calls[0]![1].body as string);
    expect(body).toMatchObject({ language: "bash", timeout: 30 });
    expect(body.code).toContain("mkdir -p -- '/tmp/proxima-workspace/src'");
    expect(body.code).toContain("'/tmp/proxima-workspace/a b.txt'");
    expect(result).toMatchObject({
      cmd: "bash",
      cwd: "/workspace/src",
      exitCode: 0,
      stdout: "hello\n",
      stderr: "",
      durationMs: 12,
      timedOut: false,
      truncated: false,
    });
  });

  it("does not pretend one-shot executions have persistent files", async () => {
    const handle = await new SandboxApiProvider(new SandboxApiClient(config)).open("proxima-user");
    await expect(handle.writeFile("/workspace/a.txt", "hello")).rejects.toBeInstanceOf(SandboxOperationError);
    await expect(handle.readFile("/workspace/a.txt")).rejects.toBeInstanceOf(SandboxOperationError);
    await expect(handle.stop()).resolves.toEqual({});
    await expect(handle.delete()).resolves.toBeUndefined();
  });

  it("surfaces SandboxAPI error codes without exposing the key", async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "UNAUTHORIZED", message: "bad key" } }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const client = new SandboxApiClient(config);
    await expect(client.execute({ language: "bash", code: "true" })).rejects.toThrow(
      "SandboxAPI request failed (401) [UNAUTHORIZED].",
    );
  });
});

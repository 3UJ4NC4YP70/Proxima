/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

import { SandboxOperationError } from "@/lib/cloud/sandbox/errors";
import { RemoteSandboxProvider } from "@/lib/cloud/sandbox/remote";

const config = { url: "https://sandbox.example.com", secret: "s".repeat(32) };

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("separate sandbox API provider", () => {
  it("combines workspace lookup and execution in one authenticated request", async () => {
    const result = {
      cmd: "node",
      args: ["--version"],
      cwd: "/workspace",
      exitCode: 0,
      stdout: "v22.19.0\n",
      stderr: "",
      durationMs: 12,
      timedOut: false,
      truncated: false,
    };
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ provider: "proxima-linux-real-shell", result }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );
    vi.stubGlobal("fetch", fetchMock);

    const provider = new RemoteSandboxProvider(config);
    const handle = await provider.getOrCreate({ name: "proxima-user", persistent: true });
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(handle.runCommand({ cmd: "node", args: ["--version"] })).resolves.toEqual(result);
    expect(fetchMock).toHaveBeenCalledWith(
      "https://sandbox.example.com/api/execute",
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({ Authorization: `Bearer ${config.secret}` }),
        body: JSON.stringify({
          workspace: "proxima-user",
          cmd: "node",
          args: ["--version"],
          cwd: undefined,
          timeoutMs: undefined,
        }),
      }),
    );
  });

  it("uses the documented create, file-write, and stop routes", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ name: "proxima-user", status: "running" }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ result: {} }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const provider = new RemoteSandboxProvider(config);
    const handle = await provider.create({
      name: "proxima-user",
      persistent: false,
      timeoutMs: 600_000,
    });
    await handle.writeFile("/workspace/a.txt", "hello");
    await expect(handle.stop()).resolves.toEqual({});

    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual([
      "https://sandbox.example.com/api/sandboxes/create",
      "https://sandbox.example.com/api/files/write",
      "https://sandbox.example.com/api/sandboxes/stop",
    ]);
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body as string)).toEqual({
      workspace: "proxima-user",
      persistent: false,
      timeoutMs: 600_000,
    });
    expect(JSON.parse(fetchMock.mock.calls[1]![1].body as string)).toEqual({
      workspace: "proxima-user",
      path: "/workspace/a.txt",
      content: "hello",
    });
  });

  it("decodes file reads and hides upstream response details", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ content: Buffer.from("hello").toString("base64") }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { message: "provider secret detail" } }), {
          status: 502,
          headers: { "Content-Type": "application/json" },
        }),
      );
    vi.stubGlobal("fetch", fetchMock);

    const handle = await new RemoteSandboxProvider(config).open("proxima-user");
    expect((await handle.readFile("/workspace/a.txt"))?.toString()).toBe("hello");
    await expect(handle.delete()).rejects.toBeInstanceOf(SandboxOperationError);
  });
});

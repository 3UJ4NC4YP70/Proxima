/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { createHmac } from "node:crypto";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "@/test/test-db";
import { req } from "./helpers";

const state = vi.hoisted(() => ({
  db: undefined as unknown,
  userId: null as string | null,
  getOrCreate: vi.fn(),
  runCommand: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: new Proxy({}, { get: (_target, property) => Reflect.get(state.db as object, property) }),
}));
vi.mock("@/auth", () => ({
  auth: vi.fn(async () => (state.userId ? { user: { id: state.userId } } : null)),
}));
vi.mock("@/lib/cloud/sandbox/vercel", () => ({
  VercelSandboxProvider: class {
    id = "vercel" as const;
    getOrCreate = state.getOrCreate;
  },
}));

import { POST as postCommand } from "@/app/api/cloud-sandbox/command/route";
import { workspaceNameForUser } from "@/lib/cloud/sandbox/service";
import { SandboxNotConfiguredError } from "@/lib/cloud/sandbox/config";
import { SandboxOperationError } from "@/lib/cloud/sandbox/errors";

let tdb: TestDb;

const call = (body: Record<string, unknown>, headers?: Record<string, string>) =>
  postCommand(req("/api/cloud-sandbox/command", { method: "POST", body, headers }), {
    params: Promise.resolve({}),
  });

beforeAll(async () => {
  tdb = await createTestDb();
  state.db = tdb.prisma;
});

beforeEach(async () => {
  state.userId = "user_alpha";
  state.getOrCreate.mockReset().mockResolvedValue({ runCommand: state.runCommand });
  state.runCommand.mockReset().mockResolvedValue({
    cmd: "printf",
    args: ["hello"],
    cwd: "/workspace",
    exitCode: 0,
    stdout: "hello",
    stderr: "",
    durationMs: 4,
    timedOut: false,
    truncated: false,
  });
  await tdb.prisma.rateLimit.deleteMany();
});

afterAll(async () => {
  await tdb.close();
});

describe("POST /api/cloud-sandbox/command", () => {
  it("requires authentication before touching a provider", async () => {
    state.userId = null;
    const response = await call({ cmd: "printf", args: ["hello"] });
    expect(response.status).toBe(401);
    expect(state.getOrCreate).not.toHaveBeenCalled();
  });

  it("rejects cross-site requests", async () => {
    const response = await call({ cmd: "printf", args: ["hello"] }, { origin: "https://evil.example" });
    expect(response.status).toBe(403);
    expect(state.getOrCreate).not.toHaveBeenCalled();
  });

  it("rejects invalid commands and client-supplied workspace names", async () => {
    expect((await call({ cmd: "node; rm -rf /" })).status).toBe(400);
    expect((await call({ cmd: "node", name: "someone-else" })).status).toBe(400);
    expect((await call({ cmd: "node", cwd: "/etc" })).status).toBe(400);
    expect(state.getOrCreate).not.toHaveBeenCalled();
  });

  it("executes in a workspace derived from the authenticated owner", async () => {
    const response = await call({ cmd: "printf", args: ["hello"] });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      provider: "vercel",
      result: { exitCode: 0, stdout: "hello", stderr: "" },
    });
    expect(state.getOrCreate).toHaveBeenCalledWith({
      name: workspaceNameForUser("user_alpha", process.env.VERCEL_ENV ?? "development"),
      persistent: true,
      signal: expect.any(AbortSignal),
    });
    expect(state.runCommand).toHaveBeenCalledWith(
      expect.objectContaining({ cmd: "printf", args: ["hello"], cwd: "/workspace" }),
    );
  });

  it("derives different opaque workspace names for different owners", async () => {
    expect((await call({ cmd: "printf", args: ["a"] })).status).toBe(200);
    state.userId = "user_beta";
    expect((await call({ cmd: "printf", args: ["b"] })).status).toBe(200);

    const names = state.getOrCreate.mock.calls.map(([input]) => input.name as string);
    expect(names[0]).not.toBe(names[1]);
    expect(names[0]).toMatch(/^proxima-[a-f0-9]{24}$/);
    expect(names[0]).not.toContain("user_alpha");
  });

  it("returns a clear 503 when credentials are missing", async () => {
    state.getOrCreate.mockRejectedValue(new SandboxNotConfiguredError());
    const response = await call({ cmd: "printf", args: ["hello"] });
    expect(response.status).toBe(503);
    expect(await response.json()).toMatchObject({ error: { code: "sandbox_not_configured" } });
  });

  it("does not leak provider details when execution fails", async () => {
    state.runCommand.mockRejectedValue(new SandboxOperationError("provider secret detail"));
    const response = await call({ cmd: "printf", args: ["hello"] });
    expect(response.status).toBe(502);
    const text = await response.text();
    expect(text).toContain("sandbox_execution_failed");
    expect(text).not.toContain("provider secret detail");
  });

  it("rate limits real cloud commands per user", async () => {
    for (let i = 0; i < 20; i += 1) {
      expect((await call({ cmd: "printf", args: [String(i)] })).status).toBe(200);
    }
    const limited = await call({ cmd: "printf", args: ["too many"] });
    expect(limited.status).toBe(429);
    expect(limited.headers.get("retry-after")).toBeTruthy();
  });
});

describe("internal chat-command bridge", () => {
  const token = (userId: string) =>
    createHmac("sha256", process.env.AUTH_SECRET ?? "proxima")
      .update(`proxima:chat-command:${userId}`)
      .digest("hex");

  beforeEach(async () => {
    await tdb.prisma.rateLimit.deleteMany();
  });

  it("rejects a bad internal token without touching the sandbox", async () => {
    const response = await call(
      { command: "pwd", userId: "user_alpha" },
      { "x-proxima-chat-command": "wrong" },
    );
    expect(response.status).toBe(403);
    expect(state.getOrCreate).not.toHaveBeenCalled();
  });

  it("rejects a token issued for a different user", async () => {
    const response = await call(
      { command: "pwd", userId: "user_beta" },
      { "x-proxima-chat-command": token("user_alpha") },
    );
    expect(response.status).toBe(403);
    expect(state.getOrCreate).not.toHaveBeenCalled();
  });

  it("runs a real bash command in /workspace with bounded output", async () => {
    state.runCommand.mockResolvedValue({
      cmd: "bash",
      args: ["-lc", "pwd"],
      cwd: "/workspace",
      exitCode: 0,
      stdout: "x".repeat(13_000),
      stderr: "",
      durationMs: 7,
      timedOut: false,
      truncated: false,
    });
    const response = await call(
      { command: "pwd", userId: "user_alpha" },
      { "x-proxima-chat-command": token("user_alpha") },
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.result).toMatchObject({ command: "pwd", cwd: "/workspace", exitCode: 0, durationMs: 7 });
    expect(body.result.stdout.length).toBeLessThan(13_000);
    expect(state.runCommand).toHaveBeenCalledWith(
      expect.objectContaining({ cmd: "bash", args: ["-lc", "pwd"], cwd: "/workspace" }),
    );
  });
});

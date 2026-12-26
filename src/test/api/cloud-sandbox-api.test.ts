/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestDb, type TestDb } from "@/test/test-db";
import { req } from "./helpers";

const state = vi.hoisted(() => ({
  db: undefined as unknown,
  userId: null as string | null,
  getOrCreate: vi.fn(),
  runCommand: vi.fn(),
  writeFile: vi.fn(),
  readFile: vi.fn(),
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
import { POST as postArgvApproval } from "@/app/api/cloud-sandbox/command/approve/route";
import { POST as postShell } from "@/app/api/cloud-sandbox/shell/route";
import { workspaceNameForUser } from "@/lib/cloud/sandbox/service";
import { SandboxNotConfiguredError } from "@/lib/cloud/sandbox/config";
import { SandboxOperationError } from "@/lib/cloud/sandbox/errors";
import { issueCommandApproval, issueDeleteApproval } from "@/lib/cloud/sandbox/approval";
import { chatCommandToken } from "@/lib/sandbox/chat-command-auth";

let tdb: TestDb;

const call = (body: Record<string, unknown>, headers?: Record<string, string>) =>
  postCommand(req("/api/cloud-sandbox/command", { method: "POST", body, headers }), {
    params: Promise.resolve({}),
  });

const callShell = (body: Record<string, unknown>, headers?: Record<string, string>) =>
  postShell(req("/api/cloud-sandbox/shell", { method: "POST", body, headers }), {
    params: Promise.resolve({}),
  });

const callArgvApproval = (body: Record<string, unknown>) =>
  postArgvApproval(req("/api/cloud-sandbox/command/approve", { method: "POST", body }), {
    params: Promise.resolve({}),
  });

beforeAll(async () => {
  tdb = await createTestDb();
  state.db = tdb.prisma;
});

beforeEach(async () => {
  vi.stubEnv("VERCEL", "1");
  vi.stubEnv("AUTH_SECRET", "test-approval-secret");
  state.userId = "user_alpha";
  state.getOrCreate.mockReset().mockResolvedValue({
    runCommand: state.runCommand,
    writeFile: state.writeFile,
    readFile: state.readFile,
  });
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
  state.writeFile.mockReset().mockResolvedValue(undefined);
  state.readFile.mockReset().mockResolvedValue(null);
  await tdb.prisma.rateLimit.deleteMany();
});

afterEach(() => {
  vi.unstubAllEnvs();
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

  it("requires an exact signed capability for destructive argv commands", async () => {
    const denied = await call({ cmd: "rm", args: ["old.txt"] });
    expect(denied.status).toBe(403);
    expect(await denied.json()).toMatchObject({ error: { code: "command_approval_required" } });
    expect(state.getOrCreate).not.toHaveBeenCalled();

    const issued = await callArgvApproval({ cmd: "rm", args: ["old.txt"], cwd: "/workspace" });
    expect(issued.status).toBe(200);
    const { approvalToken } = (await issued.json()) as { approvalToken: string };
    const approved = await call({ cmd: "rm", args: ["old.txt"], commandApproval: approvalToken });
    expect(approved.status).toBe(200);
    expect(state.runCommand).toHaveBeenCalledWith(expect.objectContaining({ cmd: "rm", args: ["old.txt"] }));

    const wrongArgs = await call({ cmd: "rm", args: ["other.txt"], commandApproval: approvalToken });
    expect(wrongArgs.status).toBe(403);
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

describe("POST /api/cloud-sandbox/shell", () => {
  beforeEach(() => {
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("AUTH_SECRET", "test-approval-secret");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("requires a signed-in user and same-origin request", async () => {
    state.userId = null;
    expect((await callShell({ command: "pwd" })).status).toBe(401);
    state.userId = "user_alpha";
    expect((await callShell({ command: "pwd" }, { origin: "https://evil.example" })).status).toBe(403);
    expect(state.getOrCreate).not.toHaveBeenCalled();
  });

  it("requires explicit approval for destructive shell commands", async () => {
    const response = await callShell({ command: "rm old.txt" });
    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ error: { code: "command_approval_required" } });
    expect(state.getOrCreate).not.toHaveBeenCalled();
  });

  it("executes an approved destructive command with its exact capability", async () => {
    const scope = workspaceNameForUser("user_alpha", process.env.VERCEL_ENV ?? "development");
    const approval = issueCommandApproval("user_alpha", scope, "rm old.txt", "/workspace");
    const response = await callShell({ command: "rm old.txt", commandApproval: approval.token });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ result: { command: "rm old.txt", exitCode: 0 } });
  });

  it("runs a real bash command with synced files and preserves its exit status", async () => {
    state.runCommand.mockResolvedValue({
      cmd: "bash",
      args: ["-lc", "cat aayusha.js"],
      cwd: "/workspace",
      exitCode: 1,
      stdout: "partial",
      stderr: "missing file",
      durationMs: 9,
      timedOut: false,
      truncated: false,
    });
    const response = await callShell({
      command: "cat aayusha.js",
      files: [{ path: "aayusha.js", content: "export const name = 'Aayusha';" }],
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      provider: "vercel",
      result: {
        command: "cat aayusha.js",
        cwd: "/workspace",
        exitCode: 1,
        stdout: "partial",
        stderr: "missing file",
        source: "real-linux",
      },
    });
    expect(state.writeFile).toHaveBeenCalledWith(
      "/workspace/aayusha.js",
      "export const name = 'Aayusha';",
      expect.any(AbortSignal),
    );
    expect(state.runCommand).toHaveBeenCalledWith(
      expect.objectContaining({
        cmd: "bash",
        args: expect.arrayContaining(["cat aayusha.js"]),
        cwd: "/workspace",
      }),
    );
    expect(state.writeFile.mock.invocationCallOrder[0]).toBeLessThan(
      state.runCommand.mock.invocationCallOrder[0]!,
    );
  });

  it("returns the post-command cwd and applies approved deletion syncs", async () => {
    state.readFile.mockResolvedValue(Buffer.from("/workspace/src"));
    const approval = issueDeleteApproval("user_alpha", ["old.js"]);
    const response = await callShell({
      command: "cd src",
      cwd: "/workspace",
      removeFiles: ["old.js"],
      deleteApproval: approval.token,
    });
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ result: { cwd: "/workspace/src", exitCode: 0 } });
    expect(state.runCommand).toHaveBeenCalledWith(
      expect.objectContaining({ cmd: "rm", args: ["-f", "--", "/workspace/old.js"] }),
    );
    const bashCall = state.runCommand.mock.calls.find(([input]) => input.cmd === "bash");
    expect(bashCall?.[0].args).toContain("cd src");
    expect(bashCall?.[0].args[1]).toContain("trap");
    expect(state.readFile).toHaveBeenCalledWith(expect.stringMatching(/\.proxima-shell-.*\.cwd$/), expect.any(AbortSignal));
  });

  it("rejects workspace path escapes without executing the shell", async () => {
    const response = await callShell({
      command: "cat aayusha.js",
      files: [{ path: "../outside.js", content: "secret" }],
    });
    expect(response.status).toBe(400);
    expect(state.writeFile).not.toHaveBeenCalled();
    expect(state.runCommand).not.toHaveBeenCalled();
    expect(state.getOrCreate).not.toHaveBeenCalled();
  });
});

describe("internal chat-command bridge", () => {
  const token = (userId: string) => chatCommandToken(userId);

  beforeEach(async () => {
    // The chat bridge requires durable workspaces, not SandboxAPI one-shot mode.
    vi.stubEnv("VERCEL", "1");
    await tdb.prisma.rateLimit.deleteMany();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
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
    expect(body.result).toMatchObject({
      command: "pwd",
      cwd: "/workspace",
      exitCode: 0,
      durationMs: 7,
      source: "real-linux",
    });
    expect(body.result.stdout.length).toBeLessThan(13_000);
    expect(state.runCommand).toHaveBeenCalledWith(
      expect.objectContaining({ cmd: "bash", args: ["-lc", "pwd"], cwd: "/workspace" }),
    );
  });

  it("requires a signed capability for model-generated destructive chat commands", async () => {
    const denied = await call(
      { command: "rm old.txt", userId: "user_alpha" },
      { "x-proxima-chat-command": token("user_alpha") },
    );
    expect(denied.status).toBe(403);
    expect(state.getOrCreate).not.toHaveBeenCalled();

    const approval = issueCommandApproval(
      "user_alpha",
      workspaceNameForUser("user_alpha", process.env.VERCEL_ENV ?? "development"),
      "rm old.txt",
      "/workspace",
    );
    const approved = await call(
      { command: "rm old.txt", userId: "user_alpha", commandApproval: approval.token },
      { "x-proxima-chat-command": token("user_alpha") },
    );
    expect(approved.status).toBe(200);
    expect(state.runCommand).toHaveBeenCalledWith(expect.objectContaining({ cmd: "bash" }));
  });

  it("syncs conversation files into the real workspace before executing cat", async () => {
    const response = await call(
      {
        command: "cat aayusha.js",
        userId: "user_alpha",
        files: [{ path: "aayusha.js", content: "export const name = 'Aayusha';" }],
      },
      { "x-proxima-chat-command": token("user_alpha") },
    );
    expect(response.status).toBe(200);
    expect(state.writeFile).toHaveBeenCalledWith(
      "/workspace/aayusha.js",
      "export const name = 'Aayusha';",
      expect.any(AbortSignal),
    );
    expect(state.runCommand).toHaveBeenCalledWith(
      expect.objectContaining({ cmd: "bash", args: ["-lc", "cat aayusha.js"] }),
    );
    expect(state.writeFile.mock.invocationCallOrder[0]).toBeLessThan(
      state.runCommand.mock.invocationCallOrder[0]!,
    );
  });

  it("rejects file-sync path escapes without running a command", async () => {
    const response = await call(
      {
        command: "cat aayusha.js",
        userId: "user_alpha",
        files: [{ path: "../outside.js", content: "secret" }],
      },
      { "x-proxima-chat-command": token("user_alpha") },
    );
    expect(response.status).toBe(400);
    expect(state.writeFile).not.toHaveBeenCalled();
    expect(state.runCommand).not.toHaveBeenCalled();
  });
});

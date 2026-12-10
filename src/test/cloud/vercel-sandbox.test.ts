/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sdk = vi.hoisted(() => ({
  create: vi.fn(),
  getOrCreate: vi.fn(),
  get: vi.fn(),
}));

vi.mock("@vercel/sandbox", () => ({
  Sandbox: sdk,
}));

import { VercelSandboxProvider } from "@/lib/cloud/sandbox/vercel";
import { WorkspacePathError } from "@/lib/cloud/sandbox/path";

type FakeCommand = {
  exitCode: number;
  durationMs?: number;
  stdout: () => Promise<string>;
  stderr: () => Promise<string>;
};

function fakeSandbox() {
  const runCommand = vi.fn(async (params: Record<string, unknown>) => {
    const cmd = String(params.cmd);
    const args = (params.args as string[] | undefined) ?? [];
    const realpathOutput = args.includes("/workspace/src")
      ? "/workspace/src\n"
      : args.includes("-m")
        ? "/workspace/src"
        : "/workspace\n";
    const outputs: Record<string, { exitCode: number; stdout: string; stderr?: string }> = {
      realpath: { exitCode: 0, stdout: realpathOutput },
      mkdir: { exitCode: 0, stdout: "" },
      mv: { exitCode: 0, stdout: "" },
      rm: { exitCode: 0, stdout: "" },
      test: { exitCode: 0, stdout: "" },
      stat: { exitCode: 0, stdout: "5\n" },
      bash: { exitCode: 7, stdout: "real stdout\n", stderr: "real stderr\n" },
    };
    const output = outputs[cmd] ?? { exitCode: 1, stdout: "", stderr: "unexpected command" };
    if (params.detached) {
      return {
        logs: async function* () {
          if (output.stdout) yield { stream: "stdout", data: output.stdout };
          if (output.stderr) yield { stream: "stderr", data: output.stderr };
        },
        wait: async () => ({ exitCode: output.exitCode, durationMs: 12 }) as FakeCommand,
      };
    }
    return {
      exitCode: output.exitCode,
      stdout: async () => output.stdout,
      stderr: async () => output.stderr ?? "",
    } satisfies FakeCommand;
  });

  return {
    name: "proxima-test",
    status: "running",
    fs: { mkdir: vi.fn(async () => undefined) },
    runCommand,
    writeFiles: vi.fn(async () => undefined),
    readFileToBuffer: vi.fn(async () => Buffer.from("hello")),
    stop: vi.fn(async () => ({ snapshot: { id: "snap_123" } })),
    delete: vi.fn(async () => undefined),
  };
}

beforeEach(() => {
  vi.unstubAllEnvs();
  vi.stubEnv("VERCEL_OIDC_TOKEN", "oidc-test");
  sdk.create.mockReset();
  sdk.getOrCreate.mockReset();
  sdk.get.mockReset();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("Vercel Sandbox adapter", () => {
  it("creates a persistent named Linux workspace with OIDC", async () => {
    const sandbox = fakeSandbox();
    sdk.create.mockResolvedValue(sandbox);

    const handle = await new VercelSandboxProvider().create({ name: "proxima-test" });

    expect(handle.name).toBe("proxima-test");
    expect(sdk.create).toHaveBeenCalledWith(
      expect.objectContaining({
        name: "proxima-test",
        region: "sin1",
        persistent: true,
        ports: [3000],
        timeout: 30 * 60_000,
      }),
    );
    expect(sdk.create.mock.calls[0][0]).not.toHaveProperty("token");
    expect(sandbox.fs.mkdir).toHaveBeenCalledWith("/workspace", expect.objectContaining({ recursive: true }));
  });

  it("passes explicit token credentials when OIDC is absent", async () => {
    vi.stubEnv("VERCEL_OIDC_TOKEN", "");
    vi.stubEnv("VERCEL_TOKEN", "access-token");
    vi.stubEnv("VERCEL_TEAM_ID", "team_123");
    vi.stubEnv("VERCEL_PROJECT_ID", "prj_123");
    sdk.getOrCreate.mockResolvedValue(fakeSandbox());

    await new VercelSandboxProvider().getOrCreate({ name: "proxima-test" });

    expect(sdk.getOrCreate).toHaveBeenCalledWith(
      expect.objectContaining({ token: "access-token", teamId: "team_123", projectId: "prj_123" }),
    );
  });

  it("returns actual stdout, stderr, and exit code from a detached command", async () => {
    sdk.create.mockResolvedValue(fakeSandbox());
    const handle = await new VercelSandboxProvider().create({ name: "proxima-test" });

    const result = await handle.runCommand({ cmd: "bash", args: ["-c", "exit 7"] });

    expect(result).toMatchObject({
      cmd: "bash",
      args: ["-c", "exit 7"],
      cwd: "/workspace",
      exitCode: 7,
      stdout: "real stdout\n",
      stderr: "real stderr\n",
      durationMs: 12,
      truncated: false,
    });
  });

  it("writes atomically inside /workspace and reads the file back", async () => {
    const sandbox = fakeSandbox();
    sdk.create.mockResolvedValue(sandbox);
    const handle = await new VercelSandboxProvider().create({ name: "proxima-test" });

    await handle.writeFile("src/a.txt", "hello");
    expect(sandbox.writeFiles).toHaveBeenCalledWith(
      [expect.objectContaining({ path: expect.stringMatching(/^\/workspace\/src\/\.proxima-.*\.tmp$/) })],
      expect.any(Object),
    );
    expect(sandbox.runCommand).toHaveBeenCalledWith(
      expect.objectContaining({ cmd: "mv", args: expect.arrayContaining(["-fT"]) }),
    );
    await expect(handle.readFile("src/a.txt")).resolves.toEqual(Buffer.from("hello"));
  });

  it("rejects traversal before calling the provider", async () => {
    sdk.create.mockResolvedValue(fakeSandbox());
    const handle = await new VercelSandboxProvider().create({ name: "proxima-test" });
    const callsBefore = sdk.create.mock.calls.length;

    await expect(handle.writeFile("../escape.txt", "no")).rejects.toBeInstanceOf(WorkspacePathError);
    await expect(handle.readFile("/etc/passwd")).rejects.toBeInstanceOf(WorkspacePathError);
    expect(sdk.create.mock.calls.length).toBe(callsBefore);
  });

  it("stops with a snapshot and deletes orphan snapshots", async () => {
    const sandbox = fakeSandbox();
    sdk.create.mockResolvedValue(sandbox);
    const handle = await new VercelSandboxProvider().create({ name: "proxima-test" });

    await expect(handle.stop()).resolves.toEqual({ snapshotId: "snap_123" });
    await handle.delete();
    expect(sandbox.delete).toHaveBeenCalledWith({ deleteOrphanSnapshots: true, signal: undefined });
  });
});

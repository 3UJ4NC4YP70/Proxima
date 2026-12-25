import { beforeEach, describe, expect, it, vi } from "vitest";

const executeUserCommand = vi.fn();

vi.mock("@/lib/cloud/sandbox/service", () => ({
  executeUserCommand: (...args: unknown[]) => executeUserCommand(...args),
}));

import { executeCloudChatCommands } from "@/lib/sandbox/cloud-command-bridge";

beforeEach(() => {
  executeUserCommand.mockReset();
});

describe("executeCloudChatCommands", () => {
  it("runs commands through bash -lc in the user's persistent /workspace", async () => {
    executeUserCommand.mockResolvedValueOnce({
      stdout: "main\n",
      stderr: "",
      exitCode: 0,
      durationMs: 42,
    });
    const started: string[] = [];
    const finished: number[] = [];

    const { runs } = await executeCloudChatCommands(["git status --short"], "user-1", {
      onCommandStart: (cmd) => started.push(cmd),
      onCommandFinish: (run) => finished.push(run.exitCode),
    });

    expect(executeUserCommand).toHaveBeenCalledTimes(1);
    expect(executeUserCommand).toHaveBeenCalledWith(
      "user-1",
      expect.objectContaining({
        cmd: "bash",
        args: ["-lc", "git status --short"],
        cwd: "/workspace",
      }),
      undefined,
    );
    expect(started).toEqual(["git status --short"]);
    expect(finished).toEqual([0]);
    expect(runs).toEqual([
      expect.objectContaining({
        command: "git status --short",
        cwd: "/workspace",
        stdout: "main\n",
        exitCode: 0,
        durationMs: 42,
      }),
    ]);
  });

  it("bounds output and forwards exit codes and stderr", async () => {
    executeUserCommand.mockResolvedValueOnce({
      stdout: "x".repeat(20_000),
      stderr: "boom\n".repeat(5_000),
      exitCode: 2,
      durationMs: 10,
    });
    const { runs } = await executeCloudChatCommands(["npm test"], "user-2");
    expect(runs[0]?.exitCode).toBe(2);
    expect(runs[0]?.stdout.length).toBeLessThan(13_000);
    expect(runs[0]?.stderr.length).toBeLessThan(13_000);
    expect(runs[0]?.stderr).toContain("more characters truncated");
  });

  it("requires a signed-in user", async () => {
    await expect(executeCloudChatCommands(["pwd"], "")).rejects.toThrow(/signed-in user/);
    expect(executeUserCommand).not.toHaveBeenCalled();
  });
});

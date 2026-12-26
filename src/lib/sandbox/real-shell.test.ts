/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { describe, expect, it, vi } from "vitest";
import {
  executeRealShellCommand,
  getRealShellChanges,
  RealShellError,
  type RealShellResult,
} from "./real-shell";

const result = (overrides: Partial<RealShellResult> = {}): RealShellResult => ({
  command: "cat aayusha.js",
  cwd: "/workspace",
  stdout: "export const name = 'Aayusha';",
  stderr: "",
  exitCode: 0,
  durationMs: 4,
  timedOut: false,
  truncated: false,
  source: "real-linux",
  ...overrides,
});

const response = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });

describe("real Linux shell browser bridge", () => {
  it("syncs changed editor files and commits them only after a real result", async () => {
    const fetcher = vi.fn().mockResolvedValue(response({ result: result() }));
    const files = [{ path: "aayusha.js", content: "export const name = 'Aayusha';" }];
    const executed = await executeRealShellCommand({
      command: "cat aayusha.js",
      cwd: "/workspace",
      files,
      syncedFiles: new Map(),
      fetcher,
    });

    expect(fetcher).toHaveBeenCalledWith(
      "/api/cloud-sandbox/shell",
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({
          command: "cat aayusha.js",
          cwd: "/workspace",
          files: [{ ...files[0], expectedExists: false, expectedSha256: null }],
        }),
      }),
    );
    expect(executed.result.source).toBe("real-linux");
    expect(executed.syncedFiles.get("aayusha.js")).toBe(files[0]!.content);
  });

  it("sends changed files with version hashes and requests signed deletion approval", async () => {
    const previous = new Map([
      ["aayusha.js", "old"],
      ["removed.js", "remove me"],
      ["same.js", "same"],
    ]);
    const files = [
      { path: "aayusha.js", content: "new" },
      { path: "same.js", content: "same" },
    ];
    expect(getRealShellChanges(files, previous)).toEqual({
      files: [{ path: "aayusha.js", content: "new" }],
      removeFiles: ["removed.js"],
    });

    const fetcher = vi.fn().mockImplementation((url: string) =>
      Promise.resolve(
        url === "/api/cloud-sandbox/shell/approve"
          ? response({ approvalToken: "signed-approval" })
          : response({ result: result({ command: "pwd" }) }),
      ),
    );
    const approveDelete = vi.fn().mockResolvedValue(true);
    await executeRealShellCommand({
      command: "pwd",
      cwd: "/workspace",
      files,
      syncedFiles: previous,
      fetcher,
      approveDelete,
    });
    expect(approveDelete).toHaveBeenCalledWith(["removed.js"]);
    expect(fetcher.mock.calls[0]![0]).toBe("/api/cloud-sandbox/shell/approve");
    expect(JSON.parse(fetcher.mock.calls[1]![1].body)).toMatchObject({
      files: [
        {
          path: "aayusha.js",
          content: "new",
          expectedExists: true,
          expectedSha256: expect.stringMatching(/^[a-f0-9]{64}$/),
        },
      ],
      removeFiles: ["removed.js"],
      deleteApproval: "signed-approval",
    });
  });

  it("does not delete files when the user denies approval", async () => {
    const fetcher = vi.fn();
    await expect(
      executeRealShellCommand({
        command: "pwd",
        cwd: "/workspace",
        files: [],
        syncedFiles: new Map([["removed.js", "remove me"]]),
        fetcher,
        approveDelete: () => false,
      }),
    ).rejects.toMatchObject({ code: "approval_required" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("requests command approval and retries once with the signed capability", async () => {
    const fetcher = vi.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url === "/api/cloud-sandbox/shell/approve") {
        return Promise.resolve(response({ approvalToken: "command-approval" }));
      }
      const body = JSON.parse(String(init?.body)) as { commandApproval?: string };
      if (!body.commandApproval) {
        return Promise.resolve(response({ error: { code: "command_approval_required", message: "Approve first." } }, 403));
      }
      return Promise.resolve(response({ result: result({ command: "rm old.txt" }) }));
    });
    const approveCommand = vi.fn().mockResolvedValue(true);
    const executed = await executeRealShellCommand({
      command: "rm old.txt",
      cwd: "/workspace",
      files: [],
      syncedFiles: new Map(),
      fetcher,
      approveCommand,
    });
    expect(approveCommand).toHaveBeenCalledWith("rm old.txt");
    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(JSON.parse(fetcher.mock.calls[2]![1].body)).toMatchObject({ commandApproval: "command-approval" });
    expect(executed.result.source).toBe("real-linux");
  });

  it("does not execute a command when approval is denied", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      response({ error: { code: "command_approval_required", message: "Approve first." } }, 403),
    );
    await expect(
      executeRealShellCommand({
        command: "rm old.txt",
        cwd: "/workspace",
        files: [],
        syncedFiles: new Map(),
        fetcher,
        approveCommand: () => false,
      }),
    ).rejects.toMatchObject({ code: "command_approval_required" });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("preserves nonzero exits and never treats them as transport failures", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      response({ result: result({ exitCode: 1, stderr: "missing file", stdout: "" }) }),
    );
    const executed = await executeRealShellCommand({
      command: "cat missing.js",
      cwd: "/workspace",
      files: [],
      syncedFiles: new Map(),
      fetcher,
    });
    expect(executed.result).toMatchObject({ exitCode: 1, stderr: "missing file" });
  });

  it("rejects simulated or malformed responses instead of displaying them as real", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      response({ result: { ...result(), source: "virtual" } }),
    );
    await expect(
      executeRealShellCommand({
        command: "pwd",
        cwd: "/workspace",
        files: [],
        syncedFiles: new Map(),
        fetcher,
      }),
    ).rejects.toBeInstanceOf(RealShellError);
  });

  it("does not send path escapes or oversized syncs", async () => {
    const fetcher = vi.fn();
    await expect(
      executeRealShellCommand({
        command: "cat ../outside.js",
        cwd: "/workspace",
        files: [{ path: "../outside.js", content: "secret" }],
        syncedFiles: new Map(),
        fetcher,
      }),
    ).rejects.toMatchObject({ code: "invalid_workspace_path" });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("surfaces API errors without inventing command output", async () => {
    const fetcher = vi.fn().mockResolvedValue(
      response({ error: { code: "sandbox_not_configured", message: "Linux shell is not configured." } }, 503),
    );
    await expect(
      executeRealShellCommand({
        command: "pwd",
        cwd: "/workspace",
        files: [],
        syncedFiles: new Map(),
        fetcher,
      }),
    ).rejects.toMatchObject({ code: "sandbox_not_configured", status: 503 });
  });
});

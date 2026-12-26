/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDefaultToolRegistry } from "@/lib/ai/agent/tools";
import { issueCommandApproval } from "@/lib/cloud/sandbox/approval";
import { workspaceNameForUser } from "@/lib/cloud/sandbox/names";

let rootDir: string;
let userId: string;

beforeEach(async () => {
  rootDir = await fs.mkdtemp(path.join(os.tmpdir(), "proxima-development-tools-"));
  userId = `development-user-${Date.now()}-${Math.random()}`;
  vi.stubEnv("PROXIMA_LOCAL_SHELL", "true");
  vi.stubEnv("PROXIMA_LOCAL_SHELL_ROOT", rootDir);
  vi.stubEnv("AUTH_SECRET", "development-tools-test-secret");
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await fs.rm(rootDir, { recursive: true, force: true }).catch(() => undefined);
});

async function invoke(
  toolName: string,
  args: Record<string, unknown>,
  approved = false,
  capabilities: { commandApproval?: string; deleteApproval?: string } = {},
) {
  return createDefaultToolRegistry().invoke({
    callId: crypto.randomUUID(),
    toolName,
    args,
    ctx: { userId, ...capabilities },
    approved,
  });
}

describe("real development tools", () => {
  it("executes shell_exec with genuine output and preserves nonzero exits", async () => {
    const success = await invoke("shell_exec", { command: "printf 'real-output' && pwd" });
    expect(success.ok).toBe(true);
    const successResult = JSON.parse(success.output);
    expect(successResult).toMatchObject({ source: "real-linux", exitCode: 0, cwd: "/workspace" });
    expect(successResult.stdout).toContain("real-output");
    expect(successResult.stdout).toContain("/workspace");

    const failure = await invoke("shell_exec", { command: "printf 'real-error' >&2; exit 42" });
    expect(failure.ok).toBe(false);
    expect(failure.code).toBe("command_failed");
    expect(JSON.parse(failure.output)).toMatchObject({ exitCode: 42, stderr: "real-error" });
  });

  it("creates, reads, patches, and verifies real workspace files", async () => {
    const written = await invoke("write_file", { path: "src/example.txt", content: "before\n" });
    expect(written.ok).toBe(true);
    const created = JSON.parse(written.output);
    expect(created).toMatchObject({ path: "src/example.txt", written: true });

    const read = await invoke("read_file", { path: "src/example.txt" });
    expect(read.ok).toBe(true);
    const readResult = JSON.parse(read.output);
    expect(readResult.content).toBe("before\n");
    expect(readResult.sha256).toMatch(/^[a-f0-9]{64}$/);

    const stale = await invoke("write_file", { path: "src/example.txt", content: "stale\n" });
    expect(stale.ok).toBe(false);
    expect(stale.code).toBe("write_conflict");

    const patched = await invoke("apply_patch", {
      path: "src/example.txt",
      oldText: "before",
      newText: "after",
      expectedSha256: readResult.sha256,
    });
    expect(patched.ok).toBe(true);
    const after = await invoke("read_file", { path: "src/example.txt" });
    expect(JSON.parse(after.output).content).toBe("after\n");
  });

  it("requires approval for destructive commands and rejects path escapes", async () => {
    await invoke("shell_exec", { command: "printf data > remove-me.txt" });
    const denied = await invoke("shell_exec", { command: "rm remove-me.txt" });
    expect(denied.ok).toBe(false);
    expect(denied.code).toBe("approval_required");

    const command = "rm remove-me.txt";
    const approval = issueCommandApproval(
      userId,
      workspaceNameForUser(userId, process.env.VERCEL_ENV ?? "development"),
      command,
      "/workspace",
    );
    const approved = await invoke("shell_exec", { command }, true, { commandApproval: approval.token });
    expect(approved.ok).toBe(true);

    const escape = await invoke("read_file", { path: "../outside.txt" });
    expect(escape.ok).toBe(false);
    expect(escape.code).toBe("invalid_workspace_path");
  });

  it("lists real directories and searches real source files", async () => {
    await invoke("write_file", { path: "src/search-me.ts", content: "export const needle = true;\n" });
    const list = await invoke("list_directory", { path: "src" });
    expect(list.ok).toBe(true);
    expect(JSON.parse(list.output).entries).toEqual([{ name: "search-me.ts", type: "file" }]);

    const search = await invoke("search_files", { path: ".", query: "needle" });
    expect(search.ok).toBe(true);
    expect(JSON.parse(search.output).matches.join("\n")).toContain("needle");
  });
});

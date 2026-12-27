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
import {
  isLocalRealShellEnabled,
  LOCAL_REAL_SHELL_PROVIDER_ID,
  ProximaLinuxRealShellProvider,
  resolveShellHostPath,
} from "../../../Shell/ProximaLinuxRealShell";
import {
  isCloudSandboxConfigured,
  isPersistentCloudSandboxConfigured,
  SandboxConfigurationError,
} from "@/lib/cloud/sandbox/config";
import {
  executePersistentShellCommand,
  getPersistentCloudSandboxProvider,
} from "@/lib/cloud/sandbox/service";
import { isSameOrigin } from "@/lib/api/security";
import { AgentToolRegistry, createDefaultToolRegistry } from "@/lib/ai/agent/tools";
import { z } from "zod";

let rootDir: string;

beforeEach(async () => {
  rootDir = await fs.mkdtemp(path.join(os.tmpdir(), "proxima-shell-test-"));
});

afterEach(async () => {
  vi.unstubAllEnvs();
  await fs.rm(rootDir, { recursive: true, force: true }).catch(() => undefined);
});

describe("ProximaLinuxRealShell", () => {
  it("requires an explicit local opt-in instead of substituting the host in CI", () => {
    vi.stubEnv("PROXIMA_LOCAL_SHELL", "");
    vi.stubEnv("PROXIMA_REAL_SHELL_PROVIDER", "");
    vi.stubEnv("NODE_ENV", "");
    vi.stubEnv("VERCEL", "");
    vi.stubEnv("SANDBOX_API_URL", "https://sandbox.example.com");
    vi.stubEnv("SANDBOX_API_SECRET", "secret");

    expect(isLocalRealShellEnabled()).toBe(false);
    expect(isCloudSandboxConfigured()).toBe(true);
  });

  it("executes real Linux commands and preserves stdout, stderr, and exit codes", async () => {
    const provider = new ProximaLinuxRealShellProvider({ rootDir });
    const handle = await provider.getOrCreate({ name: "proxima-test-alpha" });

    const ok = await handle.runCommand({
      cmd: "bash",
      args: ["-lc", "printf 'hello-real-linux'; echo 'warn-line' >&2"],
    });
    expect(ok.exitCode).toBe(0);
    expect(ok.stdout).toBe("hello-real-linux");
    expect(ok.stderr.trim()).toBe("warn-line");
    expect(ok.cwd).toBe("/workspace");
    expect(ok.timedOut).toBe(false);

    const fail = await handle.runCommand({
      cmd: "bash",
      args: ["-lc", "echo 'boom' >&2; exit 42"],
    });
    expect(fail.exitCode).toBe(42);
    expect(fail.stderr.trim()).toBe("boom");
  });

  it("writes, reads, and persists files across commands inside /workspace", async () => {
    const provider = new ProximaLinuxRealShellProvider({ rootDir });
    const handle = await provider.getOrCreate({ name: "proxima-test-files" });

    await handle.writeFile("src/hello.txt", "Hello from real shell!\n");
    const readBack = await handle.readFile("/workspace/src/hello.txt");
    expect(readBack?.toString("utf8")).toBe("Hello from real shell!\n");

    const cat = await handle.runCommand({ cmd: "cat", args: ["src/hello.txt"] });
    expect(cat.exitCode).toBe(0);
    expect(cat.stdout).toBe("Hello from real shell!\n");

    // Reopening returns the same persistent files.
    const reopened = await provider.open("proxima-test-files");
    const again = await reopened.readFile("src/hello.txt");
    expect(again?.toString("utf8")).toBe("Hello from real shell!\n");
  });

  it("isolates workspaces between different owners and does not leak host secrets", async () => {
    vi.stubEnv("AUTH_SECRET", "super-secret-host-value-should-never-leak");
    const provider = new ProximaLinuxRealShellProvider({ rootDir });
    const alpha = await provider.getOrCreate({ name: "proxima-owner-alpha" });
    const beta = await provider.getOrCreate({ name: "proxima-owner-beta" });

    await alpha.writeFile("secret.txt", "alpha-only");
    expect(await beta.readFile("secret.txt")).toBeNull();

    const envCheck = await alpha.runCommand({
      cmd: "bash",
      args: ["-lc", "printf '%s|%s' \"$AUTH_SECRET\" \"$EXTRA_KEY\""],
      env: { EXTRA_KEY: "visible-override" },
    });
    expect(envCheck.stdout).toBe("|visible-override");
  });

  it("blocks path traversal and symlink escapes outside /workspace", async () => {
    const provider = new ProximaLinuxRealShellProvider({ rootDir });
    const handle = await provider.getOrCreate({ name: "proxima-test-guard" });
    const outsideFile = path.join(rootDir, "host-secret.txt");
    await fs.writeFile(outsideFile, "do-not-read");

    expect(() => resolveShellHostPath(path.join(rootDir, "proxima-test-guard", "workspace"), "../host-secret.txt")).toThrow();
    await expect(handle.writeFile("../escape.txt", "nope")).rejects.toThrow();
    await expect(handle.readFile("/etc/passwd")).rejects.toThrow();

    const linkPath = path.join(rootDir, "proxima-test-guard", "workspace", "escape-link");
    await fs.symlink(outsideFile, linkPath);
    await expect(handle.readFile("escape-link")).rejects.toThrow(/leaves \/workspace/);
  });

  it("enforces command timeouts and terminates hung processes", async () => {
    const provider = new ProximaLinuxRealShellProvider({ rootDir });
    const handle = await provider.getOrCreate({ name: "proxima-test-timeout" });

    const result = await handle.runCommand({
      cmd: "bash",
      args: ["-lc", "sleep 10"],
      timeoutMs: 1_000,
    });
    expect(result.timedOut).toBe(true);
    expect(result.exitCode).not.toBe(0);
  });

  it("wires into cloud sandbox config and executePersistentShellCommand with sticky cwd", async () => {
    expect(isLocalRealShellEnabled({ PROXIMA_LOCAL_SHELL: "true" })).toBe(true);
    expect(isCloudSandboxConfigured({ PROXIMA_LOCAL_SHELL: "true" })).toBe(true);
    expect(isPersistentCloudSandboxConfigured({ PROXIMA_LOCAL_SHELL: "true" })).toBe(true);
    expect(getPersistentCloudSandboxProvider({ PROXIMA_LOCAL_SHELL: "true" }).id).toBe(
      LOCAL_REAL_SHELL_PROVIDER_ID,
    );

    vi.stubEnv("PROXIMA_LOCAL_SHELL", "true");
    vi.stubEnv("PROXIMA_LOCAL_SHELL_ROOT", rootDir);

    const first = await executePersistentShellCommand(
      "user_shell_test",
      { command: "mkdir -p nested && cd nested && printf 'hi' > note.txt" },
      undefined,
    );
    expect(first.result.exitCode).toBe(0);
    expect(first.cwd).toBe("/workspace/nested");

    const second = await executePersistentShellCommand(
      "user_shell_test",
      { command: "cat note.txt", cwd: first.cwd },
      undefined,
    );
    expect(second.result.exitCode).toBe(0);
    expect(second.result.stdout).toBe("hi");
  });

  it("agent run_command executes in the real shell when one is configured instead of the virtual prompt", async () => {
    vi.stubEnv("PROXIMA_LOCAL_SHELL", "true");
    vi.stubEnv("PROXIMA_LOCAL_SHELL_ROOT", rootDir);

    const registry = createDefaultToolRegistry();
    const invocation = await registry.invoke({
      callId: "cmd-real-1",
      toolName: "run_command",
      args: { command: "printf 'real-shell-proof' && pwd" },
      ctx: { userId: "agent_real_user" },
    });

    expect(invocation.ok).toBe(true);
    const parsed = JSON.parse(invocation.output) as {
      source: string;
      provider: string;
      stdout: string;
      cwd: string;
      exitCode: number;
    };
    expect(parsed.source).toBe("real-linux");
    expect(parsed.provider).toBe(LOCAL_REAL_SHELL_PROVIDER_ID);
    expect(parsed.stdout).toContain("real-shell-proof");
    expect(parsed.cwd).toBe("/workspace");
    expect(parsed.exitCode).toBe(0);
  });

  it("agent run_command never fakes output when a configured real shell fails", async () => {
    // A plain file as the shell root makes workspace creation fail (ENOTDIR).
    const blocker = path.join(rootDir, "not-a-directory");
    await fs.writeFile(blocker, "blocked");
    vi.stubEnv("PROXIMA_LOCAL_SHELL", "true");
    vi.stubEnv("PROXIMA_LOCAL_SHELL_ROOT", blocker);

    const registry = createDefaultToolRegistry();
    const invocation = await registry.invoke({
      callId: "cmd-real-fail-1",
      toolName: "run_command",
      args: { command: "echo should-never-run" },
      ctx: { userId: "agent_real_fail_user" },
    });

    expect(invocation.ok).toBe(false);
    expect(invocation.code).toBe("sandbox_failed");
    expect(invocation.output).not.toContain("should-never-run");
    expect(invocation.output).not.toContain('"virtual"');
    expect(invocation.error ?? "").toMatch(/real Linux shell/i);
  });

  it("normalizes /workspace in command results and never leaks host paths", async () => {
    const provider = new ProximaLinuxRealShellProvider({ rootDir });
    const handle = await provider.getOrCreate({ name: "proxima-test-paths" });
    const res = await handle.runCommand({ cmd: "pwd" });
    expect(res.exitCode).toBe(0);
    expect(res.stdout.trim()).toBe("/workspace");
    expect(res.stdout).not.toContain(rootDir);
  });

  it("uses a namespace boundary instead of executing on the host", async () => {
    const provider = new ProximaLinuxRealShellProvider({ rootDir });
    const handle = await provider.getOrCreate({ name: "proxima-test-isolation" });
    const tmpName = `proxima-ns-${Date.now()}-${Math.random().toString(16).slice(2)}.tmp`;
    const hostTmpFile = path.join(os.tmpdir(), tmpName);
    const hostFile = path.join(process.cwd(), `.${tmpName}`);

    const result = await handle.runCommand({
      cmd: "bash",
      args: [
        "-lc",
        `printf 'workspace='; echo persisted > /workspace/proof.txt; cat /workspace/proof.txt; printf '\\nroot='; if echo bad > /proxima-root-write 2>/dev/null; then printf writable; exit 1; else printf read-only; fi; printf '\\ntmp='; echo private > /tmp/${tmpName}; cat /tmp/${tmpName}; printf '\\nhost='; if echo bad > /home/user/Proxima/${tmpName} 2>/dev/null; then printf writable; exit 1; else printf blocked; fi`,
      ],
    });

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("workspace=persisted");
    expect(result.stdout).toContain("root=read-only");
    expect(result.stdout).toContain("tmp=private");
    expect(result.stdout).toContain("host=blocked");
    await expect(fs.stat(hostFile)).rejects.toMatchObject({ code: "ENOENT" });
    await expect(fs.stat(hostTmpFile)).rejects.toMatchObject({ code: "ENOENT" });
    expect((await handle.readFile("proof.txt"))?.toString("utf8")).toBe("persisted\n");
    await Promise.all([
      fs.rm(hostTmpFile, { force: true }).catch(() => undefined),
      fs.rm(hostFile, { force: true }).catch(() => undefined),
    ]);
  });

  it("deletes a workspace cleanly", async () => {
    const provider = new ProximaLinuxRealShellProvider({ rootDir });
    const handle = await provider.getOrCreate({ name: "proxima-test-delete" });
    await handle.writeFile("tmp.txt", "bye");
    await handle.delete();
    await expect(provider.open("proxima-test-delete")).rejects.toThrow();
  });
});

describe("Agent mode & repository connection hardening", () => {
  it("fails fast without retrying on SandboxConfigurationError", async () => {
    const registry = new AgentToolRegistry().register({
      name: "repository_status",
      description: "status",
      permission: "read-only",
      requiresApproval: false,
      schema: z.object({}).strict(),
      execute: () => {
        throw new SandboxConfigurationError(
          "Persistent repository workspaces require Vercel Sandbox with OIDC.",
        );
      },
    });
    const res = await registry.invoke({
      callId: "c1",
      toolName: "repository_status",
      args: {},
      ctx: { userId: "u1" },
    });
    expect(res.ok).toBe(false);
    expect(res.retryable).toBe(false);
  });

  it("handles comma-separated x-forwarded-host in same-origin checks", () => {
    const req = new Request("https://internal.local/api/repository-agent", {
      method: "POST",
      headers: {
        origin: "https://app.example.com",
        "x-forwarded-host": "app.example.com, proxy.internal",
      },
    });
    expect(isSameOrigin(req)).toBe(true);
  });
});

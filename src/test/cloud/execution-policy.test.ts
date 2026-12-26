/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  assertSafeCommandEnvironment,
  assertTrustedCommandEnvironment,
  classifyArgvCommand,
  classifyShellCommand,
  redactSensitiveText,
  shellRequiresApproval,
} from "@/lib/execution/permission";
import { cancelExecutionSession, startExecutionSession } from "@/lib/execution/sessions";
import {
  argvCommandApprovalKey,
  issueCommandApproval,
  issueDeleteApproval,
  issueWorkspaceApproval,
  verifyCommandApproval,
  verifyDeleteApproval,
  verifyWorkspaceApproval,
} from "@/lib/cloud/sandbox/approval";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.useRealTimers();
});

describe("execution permission policy", () => {
  it("allows inspection and ordinary development without hiding destructive operations", () => {
    expect(classifyShellCommand("printf ok && pwd")).toBe("read-only");
    expect(classifyShellCommand("git status --short")).toBe("read-only");
    expect(classifyShellCommand("npm test")).toBe("destructive");
    expect(shellRequiresApproval("npm test")).toBe(true);
    expect(classifyShellCommand("rm old.txt")).toBe("destructive");
    expect(shellRequiresApproval("rm old.txt")).toBe(true);
    expect(classifyShellCommand("echo $(rm old.txt)")).toBe("destructive");
    expect(classifyShellCommand("node -e 'process.exit(1)'")).toBe("destructive");
    expect(classifyShellCommand("npm install")).toBe("external-write");
    expect(classifyShellCommand("curl https://example.com")).toBe("external-write");
    expect(classifyShellCommand("git commit -m change")).toBe("destructive");
    expect(classifyShellCommand("rg --pre 'rm -rf /' file")).toBe("destructive");
    expect(classifyShellCommand("node script.js")).toBe("destructive");
    expect(classifyShellCommand("echo bad > /tmp/escape")).toBe("destructive");
    expect(classifyShellCommand("cd /tmp && echo bad > escape")).toBe("destructive");
    expect(classifyShellCommand("mkdir /tmp/escape")).toBe("destructive");
    expect(classifyShellCommand("tsc --noEmit")).toBe("workspace-write");
  });

  it("does not hide destructive argv flags behind argument quoting", () => {
    expect(classifyArgvCommand("find", ["/workspace", "-exec", "rm", "-rf", "/", "+"])).toBe("destructive");
    expect(classifyArgvCommand("rg", ["--pre", "rm", "file"])).toBe("destructive");
    expect(classifyArgvCommand("printf", ["literal; text"])).toBe("destructive");
    expect(classifyArgvCommand("printf", ["hello"])).toBe("read-only");
  });

  it("rejects credential and shell-injection environment variables", () => {
    expect(() => assertSafeCommandEnvironment({ SAFE_VALUE: "ok" })).not.toThrow();
    const invalidEnvironments: Record<string, string>[] = [
      { GITHUB_TOKEN: "secret" },
      { BASH_ENV: "/tmp/startup" },
      { NODE_OPTIONS: "--require /tmp/hook" },
      { GIT_CONFIG_COUNT: "1" },
      { PATH: "/tmp/bin" },
    ];
    for (const env of invalidEnvironments) {
      expect(() => assertSafeCommandEnvironment(env)).toThrow();
    }
  });

  it("allows only the fixed server-side GitHub credential channel", () => {
    expect(() => assertTrustedCommandEnvironment({
      GIT_TERMINAL_PROMPT: "0",
      GIT_CONFIG_NOSYSTEM: "1",
      GIT_CONFIG_GLOBAL: "/dev/null",
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
      GIT_CONFIG_VALUE_0: "AUTHORIZATION: basic eC1hY2Nlc3MtdG9rZW46c2VjcmV0",
      GIT_AUTHOR_NAME: "Proxima Agent",
    })).not.toThrow();
    const invalidEnvironments: Record<string, string>[] = [
      { GIT_CONFIG_KEY_0: "core.fsmonitor", GIT_CONFIG_VALUE_0: "true" },
      { GIT_CONFIG_VALUE_0: "AUTHORIZATION: bearer secret" },
      { GIT_CONFIG_COUNT: "1", GIT_CONFIG_KEY_1: "http.https://github.com/.extraheader" },
      { GIT_CONFIG_GLOBAL: "/tmp/host-config" },
      { GIT_CONFIG_VALUE_0: "AUTHORIZATION: basic abc\r\nInjected: yes" },
      { PATH: "/tmp/bin" },
    ];
    for (const env of invalidEnvironments) {
      expect(() => assertTrustedCommandEnvironment(env)).toThrow();
    }
  });

  it("redacts credentials before output reaches a model or terminal", () => {
    const redacted = redactSensitiveText("GITHUB_TOKEN=secret Bearer abc.def DATABASE_URL=postgres://secret");
    expect(redacted).not.toContain("secret");
    expect(redacted).not.toContain("abc.def");
    expect(redacted).toContain("[redacted]");
  });
});

describe("execution sessions and delete capabilities", () => {
  it("cancels only the matching owner/workspace session", () => {
    const key = `policy-${crypto.randomUUID()}`;
    const session = startExecutionSession(key);
    expect(() => startExecutionSession(key)).toThrow(/already running/);
    expect(cancelExecutionSession(key, "not-the-session")).toBe(false);
    expect(cancelExecutionSession(key, session.id)).toBe(true);
    expect(session.signal.aborted).toBe(true);
    session.done();
  });

  it("binds delete approval to the user and exact normalized paths", () => {
    vi.stubEnv("AUTH_SECRET", "policy-test-secret");
    const approval = issueDeleteApproval("owner-a", ["src/a.txt"]);
    expect(() => verifyDeleteApproval("owner-a", ["/workspace/src/a.txt"], approval.token)).not.toThrow();
    expect(() => verifyDeleteApproval("owner-b", ["src/a.txt"], approval.token)).toThrow();
    expect(() => verifyDeleteApproval("owner-a", ["src/b.txt"], approval.token)).toThrow();
    expect(() => verifyDeleteApproval("owner-a", ["src/a.txt"], `${approval.token}tampered`)).toThrow();
  });

  it("binds deletion capabilities to the workspace scope", () => {
    vi.stubEnv("AUTH_SECRET", "policy-test-secret");
    const approval = issueDeleteApproval("owner-a", ["src/a.txt"], "workspace-a");
    expect(() => verifyDeleteApproval("owner-a", ["src/a.txt"], approval.token, "workspace-a")).not.toThrow();
    expect(() => verifyDeleteApproval("owner-a", ["src/a.txt"], approval.token, "workspace-b")).toThrow();
  });

  it("rejects forged, expired, wrong-user, wrong-scope, and wrong-command capabilities", () => {
    vi.stubEnv("AUTH_SECRET", "policy-test-secret");
    const approval = issueCommandApproval("owner-a", "workspace-a", "git push origin main", "/workspace/src");
    const verify = (userId = "owner-a", scope = "workspace-a", command = "git push origin main", cwd = "/workspace/src", token = approval.token) =>
      verifyCommandApproval(userId, scope, command, cwd, token);
    expect(() => verify()).not.toThrow();
    expect(() => verify("owner-b")).toThrow();
    expect(() => verify("owner-a", "workspace-b")).toThrow();
    expect(() => verify("owner-a", "workspace-a", "git push origin other")).toThrow();
    expect(() => verify("owner-a", "workspace-a", "git push origin main", "/workspace/other")).toThrow();
    expect(() => verify("owner-a", "workspace-a", "git push origin main", "/workspace/src", `${approval.token}tampered`)).toThrow();
    expect(() => verifyCommandApproval("owner-a", "workspace-a", "git push origin main", "/workspace/src", undefined)).toThrow();

    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-26T00:00:00.000Z"));
    const expiring = issueCommandApproval("owner-a", "workspace-a", "rm old.txt", "/workspace");
    vi.advanceTimersByTime(5 * 60_000 + 1);
    expect(() => verifyCommandApproval("owner-a", "workspace-a", "rm old.txt", "/workspace", expiring.token)).toThrow(/invalid or expired/);
  });

  it("binds workspace deletion to the exact owner and workspace", () => {
    vi.stubEnv("AUTH_SECRET", "policy-test-secret");
    const approval = issueWorkspaceApproval("owner-a", "workspace-a");
    expect(() => verifyWorkspaceApproval("owner-a", "workspace-a", approval.token)).not.toThrow();
    expect(() => verifyWorkspaceApproval("owner-b", "workspace-a", approval.token)).toThrow();
    expect(() => verifyWorkspaceApproval("owner-a", "workspace-b", approval.token)).toThrow();
    expect(() => verifyWorkspaceApproval("owner-a", "workspace-a", `${approval.token}tampered`)).toThrow();
    expect(() => verifyWorkspaceApproval("owner-a", "workspace-a", undefined)).toThrow();
  });

  it("binds argv approval to every argument without shell interpolation", () => {
    const key = argvCommandApprovalKey("git", ["push", "origin", "main"]);
    expect(key).toBe(argvCommandApprovalKey("git", ["push", "origin", "main"]));
    expect(key).not.toBe(argvCommandApprovalKey("git", ["push", "origin", "other"]));
    expect(key).not.toBe(argvCommandApprovalKey("git", ["push", "origin", "main; rm -rf /"]));
  });
});

// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/db", () => ({ db: {} }));

import type { CloudSandboxHandle, SandboxCommandInput } from "@/lib/cloud/sandbox/types";
import { githubGitEnvironment, redactGithubSecrets, runGithubGitCommand } from "./github-workspace";

describe("GitHub workspace credential handling", () => {
  it("uses Git config environment instead of putting the token in a URL", () => {
    const env = githubGitEnvironment("secret-token");
    expect(env.GIT_CONFIG_KEY_0).toBe("http.https://github.com/.extraheader");
    expect(env.GIT_CONFIG_VALUE_0).not.toContain("secret-token");
    expect(env.GIT_TERMINAL_PROMPT).toBe("0");
  });

  it("only attaches GitHub credentials when a caller supplies them", async () => {
    const runCommand = vi.fn(async (input: SandboxCommandInput) => ({
      cmd: input.cmd,
      args: input.args ?? [],
      cwd: input.cwd ?? "/workspace",
      exitCode: 0,
      stdout: "",
      stderr: "",
      durationMs: 1,
      timedOut: false,
      truncated: false,
    }));
    const workspace = { runCommand } as unknown as CloudSandboxHandle;

    await runGithubGitCommand(workspace, undefined, ["status"]);
    expect(runCommand.mock.calls[0]?.[0].trustedEnv).toBeUndefined();

    await runGithubGitCommand(workspace, "secret-token", ["fetch"]);
    expect(runCommand.mock.calls[1]?.[0].trustedEnv?.GIT_CONFIG_VALUE_0).toBeDefined();
  });

  it("attaches default commit identity for git commit without leaking secrets", async () => {
    const runCommand = vi.fn(async (input: SandboxCommandInput) => ({
      cmd: input.cmd,
      args: input.args ?? [],
      cwd: input.cwd ?? "/workspace",
      exitCode: 0,
      stdout: "",
      stderr: "",
      durationMs: 1,
      timedOut: false,
      truncated: false,
    }));
    const workspace = { runCommand } as unknown as CloudSandboxHandle;

    await runGithubGitCommand(workspace, undefined, ["commit", "-m", "Update file"]);
    expect(runCommand.mock.calls[0]?.[0].trustedEnv).toMatchObject({
      GIT_AUTHOR_NAME: "Proxima Agent",
      GIT_AUTHOR_EMAIL: "agent@proxima.local",
      GIT_COMMITTER_NAME: "Proxima Agent",
      GIT_COMMITTER_EMAIL: "agent@proxima.local",
      GIT_TERMINAL_PROMPT: "0",
    });
  });

  it("redacts raw and basic-auth credential forms from output and errors", () => {
    const token = "secret-token";
    const basic = Buffer.from(`x-access-token:${token}`).toString("base64");
    const output = `token=${token} auth=${basic} encoded=${encodeURIComponent(token)}`;
    const redacted = redactGithubSecrets(output, token);
    expect(redacted).not.toContain(token);
    expect(redacted).not.toContain(basic);
    expect(redacted).not.toContain(encodeURIComponent(token));
    expect(redacted).toContain("[redacted]");
  });
});

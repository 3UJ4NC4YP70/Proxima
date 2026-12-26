// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("@/lib/db", () => ({ db: {} }));
import { createAgentCheckpoint, executeNextAgentStep, readAgentCheckpoint } from "./index";
import { AgentToolRegistry } from "./tools";
import {
  createGithubRepositoryToolRegistry,
  githubRepositoryCommandPolicy,
  toRepositoryCommandExecution,
} from "./github-repository";
import type { GithubRepositoryReference } from "@/lib/connectors/types";

const repository: GithubRepositoryReference = { fullName: "octocat/proxima" };

function command(command: string, args: string[] = []) {
  return { command, args };
}

describe("GitHub repository agent policy", () => {
  it("requires approval for commits, pushes, merges, and destructive Git operations", () => {
    for (const args of [["commit", "-m", "change"], ["push", "origin", "main"], ["merge", "feature"]]) {
      expect(githubRepositoryCommandPolicy.needsApproval(command("git", args))).toBe(true);
    }
    expect(githubRepositoryCommandPolicy.needsApproval(command("git", ["reset", "--hard"]))).toBe(true);
    expect(githubRepositoryCommandPolicy.needsApproval(command("git", ["clean", "-fd"]))).toBe(true);
    expect(githubRepositoryCommandPolicy.needsApproval(command("git", ["stash"]))).toBe(true);
    expect(githubRepositoryCommandPolicy.needsApproval(command("git", ["stash", "list"]))).toBe(false);
    expect(githubRepositoryCommandPolicy.needsApproval(command("git", ["stash", "show", "-p"]))).toBe(false);
  });

  it("preserves real command output while marking nonzero exits and timeouts as failures", () => {
    const base = {
      cmd: "cat",
      args: ["missing.js"],
      cwd: "/workspace",
      stdout: "",
      stderr: "missing file",
      durationMs: 5,
      timedOut: false,
      truncated: false,
    };
    expect(toRepositoryCommandExecution({ ...base, exitCode: 0 })).toMatchObject({ ok: true });
    const failed = toRepositoryCommandExecution({ ...base, exitCode: 1 });
    expect(failed).toMatchObject({ ok: false, code: "command_failed", retryable: true });
    expect(JSON.parse(failed.output ?? "{}")).toMatchObject({ exitCode: 1, stderr: "missing file" });
    expect(toRepositoryCommandExecution({ ...base, exitCode: 137, timedOut: true })).toMatchObject({
      ok: false,
      code: "command_timeout",
      retryable: true,
    });
  });

  it("allows read-only inspection and ordinary staging without approval", () => {
    expect(githubRepositoryCommandPolicy.needsApproval(command("git", ["status", "--short"]))).toBe(false);
    expect(githubRepositoryCommandPolicy.needsApproval(command("git", ["diff", "--", "src"]))).toBe(false);
    expect(githubRepositoryCommandPolicy.needsApproval(command("git", ["add", "src/app.ts"]))).toBe(false);
    expect(githubRepositoryCommandPolicy.needsApproval(command("npm", ["test"]))).toBe(false);
  });

  it("does not allow shell interpreters or hidden command execution", () => {
    expect(() => githubRepositoryCommandPolicy.assertAllowed(command("bash", ["-lc", "rm -rf /"]))).toThrow();
    expect(() => githubRepositoryCommandPolicy.assertAllowed(command("git", ["clone", "https://example.com"]))).toThrow();
    expect(() => githubRepositoryCommandPolicy.assertAllowed(command("find", [".", "-exec", "rm", "{}", ";"]))).toThrow();
    expect(() => githubRepositoryCommandPolicy.assertAllowed(command("git", ["diff", "--ext-diff"]))).toThrow();
    expect(() => githubRepositoryCommandPolicy.assertAllowed(command("git", ["fetch", "--upload-pack=helper"]))).toThrow();
    expect(() => githubRepositoryCommandPolicy.assertAllowed(command("git", ["rebase", "--exec", "rm -rf /"]))).toThrow();
    expect(() => githubRepositoryCommandPolicy.assertAllowed(command("git", ["submodule", "foreach", "rm -rf /"]))).toThrow();
    expect(() => githubRepositoryCommandPolicy.assertAllowed(command("rg", ["--hostname-bin", "helper"]))).toThrow();
    expect(githubRepositoryCommandPolicy.needsApproval(command("node", ["-e", "process.exit(1)"]))).toBe(true);
  });

  it("binds repository tools to the selected repository and removes virtual shell execution", () => {
    const registry = createGithubRepositoryToolRegistry(repository);
    expect(registry.get("run_command")).toBeUndefined();
    expect(registry.get("repository_read")).toBeDefined();
    expect(registry.get("repository_write")).toBeDefined();
    expect(registry.requiresApprovalFor({ toolName: "repository_command", args: command("git", ["push"]) })).toBe(true);
    expect(registry.requiresApprovalFor({ toolName: "repository_command", args: command("git", ["status"]) })).toBe(false);
    expect(registry.requiresApprovalFor({ toolName: "repository_delete", args: { path: "old.txt" } })).toBe(true);
  });

  it("keeps explicit Git network URLs on the selected repository", () => {
    expect(() =>
      githubRepositoryCommandPolicy.assertAllowed(
        command("git", ["push", "https://github.com/octocat/proxima.git", "main"]),
        repository,
      ),
    ).not.toThrow();
    expect(() =>
      githubRepositoryCommandPolicy.assertAllowed(
        command("git", ["push", "https://github.com/someone-else/repo.git", "main"]),
        repository,
      ),
    ).toThrow();
    expect(() =>
      githubRepositoryCommandPolicy.assertAllowed(
        command("git", ["remote", "add", "origin", "https://github.com/octocat/proxima.git"]),
        repository,
      ),
    ).toThrow();
  });

  it("round-trips repository-bound checkpoints without persisting repository metadata", () => {
    const checkpoint = createAgentCheckpoint("Analyze", ["Read files"], {}, repository);
    expect(readAgentCheckpoint(JSON.parse(JSON.stringify(checkpoint)))?.repository).toEqual(repository);
    expect(
      readAgentCheckpoint({
        ...checkpoint,
        repository: {
          ...repository,
          id: 1,
          name: "proxima",
          private: true,
          url: "https://github.com/octocat/proxima",
        },
      })?.repository,
    ).toEqual(repository);
    expect(
      readAgentCheckpoint({
        ...checkpoint,
        repository: { ...repository, fullName: "not-a-repository" },
      }),
    ).toBeNull();
  });

  it("fails deterministic workspace errors without retrying", async () => {
    const registry = new AgentToolRegistry().register({
      name: "repository_status",
      description: "test status",
      permission: "read-only",
      requiresApproval: false,
      schema: z.object({}).strict(),
      execute: () => {
        throw Object.assign(new Error("Persistent workspace is not configured."), { retryable: false });
      },
    });
    const checkpoint = createAgentCheckpoint("Inspect", ["Inspect repository"]);

    const result = await executeNextAgentStep({
      checkpoint,
      registry,
      ctx: { userId: "user-1" },
      resolveAction: () => ({ id: "call-1", toolName: "repository_status", args: {} }),
    });
    expect(result.phase).toBe("failed");
    expect(result.steps[0]?.attempts).toBe(1);
    expect(result.steps[0]?.observation).toMatchObject({ ok: false, retryable: false });
  });

  it("pauses an argument-dependent approval before invoking the tool", async () => {
    let executed = false;
    const registry = new AgentToolRegistry().register({
      name: "repository_command",
      description: "test command",
      permission: "workspace-write",
      requiresApproval: false,
      requiresApprovalFor: (args) => args.operation === "push",
      schema: z.object({ operation: z.string() }).strict(),
      execute: () => {
        executed = true;
        return "done";
      },
    });
    let checkpoint = createAgentCheckpoint("push", ["Push changes"]);
    checkpoint = await executeNextAgentStep({
      checkpoint,
      registry,
      ctx: { userId: "user-1" },
      resolveAction: () => ({ id: "call-1", toolName: "repository_command", args: { operation: "push" } }),
    });
    expect(checkpoint.phase).toBe("paused");
    expect(executed).toBe(false);

    checkpoint = await executeNextAgentStep({
      checkpoint,
      registry,
      ctx: { userId: "user-1" },
      resolveAction: () => null,
      approvedStepId: "step-1",
    });
    expect(checkpoint.steps[0].status).toBe("completed");
    expect(executed).toBe(true);
  });
});

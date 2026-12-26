// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

vi.mock("@/lib/db", () => ({ db: {} }));
import { createAgentCheckpoint, executeNextAgentStep, readAgentCheckpoint } from "./index";
import { AgentToolRegistry } from "./tools";
import { createGithubRepositoryToolRegistry, githubRepositoryCommandPolicy } from "./github-repository";
import type { GithubRepository } from "@/lib/connectors/types";

const repository: GithubRepository = {
  id: 1,
  name: "proxima",
  fullName: "octocat/proxima",
  private: true,
  url: "https://github.com/octocat/proxima",
  description: null,
  defaultBranch: "main",
  updatedAt: null,
};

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

  it("round-trips repository-bound checkpoints and rejects malformed scope metadata", () => {
    const checkpoint = createAgentCheckpoint("Analyze", ["Read files"], {}, repository);
    expect(readAgentCheckpoint(JSON.parse(JSON.stringify(checkpoint)))?.repository).toEqual(repository);
    expect(
      readAgentCheckpoint({
        ...checkpoint,
        repository: { ...repository, fullName: "not-a-repository" },
      }),
    ).toBeNull();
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

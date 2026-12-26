// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  argvCommandApprovalKey,
  verifyCommandApproval,
  verifyDeleteApproval,
} from "@/lib/cloud/sandbox/approval";
import { workspaceNameForUser } from "@/lib/cloud/sandbox/names";
import { createAgentCheckpoint } from "./planner";
import { issueAgentApprovalCapabilities } from "./approval";
import { repositoryWorkspaceScope } from "./github-repository-contract";

afterEach(() => vi.unstubAllEnvs());

function pausedCheckpoint(toolName: string, args: Record<string, unknown>) {
  const checkpoint = createAgentCheckpoint("Approved operation", ["Perform operation"]);
  checkpoint.phase = "paused";
  checkpoint.pendingApprovalStepId = "step-1";
  checkpoint.steps[0]!.toolCall = { id: "call-1", toolName, args };
  return checkpoint;
}

describe("agent approval capabilities", () => {
  it("binds an approved repository argv command to its exact repository and arguments", () => {
    vi.stubEnv("AUTH_SECRET", "agent-approval-secret");
    const userId = "owner-a";
    const repository = { fullName: "Octocat/Proxima" };
    const checkpoint = pausedCheckpoint("repository_command", {
      command: "git",
      args: ["push", "origin", "main"],
      cwd: "src",
    });
    const capabilities = issueAgentApprovalCapabilities({
      userId,
      checkpoint,
      approvedStepId: "step-1",
      repository,
    });
    const scope = workspaceNameForUser(
      userId,
      process.env.VERCEL_ENV ?? "development",
      repositoryWorkspaceScope(repository),
    );
    expect(() =>
      verifyCommandApproval(
        userId,
        scope,
        argvCommandApprovalKey("git", ["push", "origin", "main"]),
        "/workspace/src",
        capabilities.commandApproval,
      ),
    ).not.toThrow();
    expect(() =>
      verifyCommandApproval(
        userId,
        workspaceNameForUser(userId, process.env.VERCEL_ENV ?? "development", "github:other/repository"),
        argvCommandApprovalKey("git", ["push", "origin", "main"]),
        "/workspace/src",
        capabilities.commandApproval,
      ),
    ).toThrow();
    expect(() =>
      verifyCommandApproval(
        userId,
        scope,
        argvCommandApprovalKey("git", ["push", "origin", "other"]),
        "/workspace/src",
        capabilities.commandApproval,
      ),
    ).toThrow();
  });

  it("binds approved file deletion to the exact owner workspace and path", () => {
    vi.stubEnv("AUTH_SECRET", "agent-approval-secret");
    const userId = "owner-a";
    const checkpoint = pausedCheckpoint("delete_file", { path: "old.txt" });
    const capabilities = issueAgentApprovalCapabilities({
      userId,
      checkpoint,
      approvedStepId: "step-1",
    });
    const scope = workspaceNameForUser(userId, process.env.VERCEL_ENV ?? "development");
    expect(() => verifyDeleteApproval(userId, ["old.txt"], capabilities.deleteApproval, scope)).not.toThrow();
    expect(() => verifyDeleteApproval(userId, ["other.txt"], capabilities.deleteApproval, scope)).toThrow();
    expect(() => verifyDeleteApproval(userId, ["old.txt"], capabilities.deleteApproval, "other-workspace")).toThrow();
  });

  it("does not issue a capability for a different paused step or an unapproved call", () => {
    vi.stubEnv("AUTH_SECRET", "agent-approval-secret");
    const checkpoint = pausedCheckpoint("shell_exec", { command: "rm old.txt" });
    expect(issueAgentApprovalCapabilities({ userId: "owner-a", checkpoint }).commandApproval).toBeUndefined();
    expect(
      issueAgentApprovalCapabilities({ userId: "owner-a", checkpoint, approvedStepId: "step-2" }).commandApproval,
    ).toBeUndefined();
  });
});

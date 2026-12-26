import "server-only";

import { issueCommandApproval, issueDeleteApproval, argvCommandApprovalKey } from "@/lib/cloud/sandbox/approval";
import { resolveWorkspacePath } from "@/lib/cloud/sandbox/path";
import { workspaceNameForUser } from "@/lib/cloud/sandbox/names";
import { WORKSPACE_ROOT } from "@/lib/cloud/sandbox/types";
import type { GithubRepositoryReference } from "@/lib/connectors/types";
import {
  repositoryCommandSchema,
  repositoryPathSchema,
  repositoryWorkspaceScope,
} from "./github-repository-contract";
import type { AgentCheckpoint, AgentToolContext } from "./types";

export type AgentApprovalCapabilities = Pick<AgentToolContext, "commandApproval" | "deleteApproval">;

/**
 * Mint capabilities only for the exact paused tool call that the authenticated
 * chat route has just approved. No browser-supplied command is trusted here.
 */
export function issueAgentApprovalCapabilities({
  userId,
  checkpoint,
  approvedStepId,
  repository,
}: {
  userId: string;
  checkpoint: AgentCheckpoint;
  approvedStepId?: string;
  repository?: GithubRepositoryReference;
}): AgentApprovalCapabilities {
  if (!approvedStepId || checkpoint.pendingApprovalStepId !== approvedStepId) return {};
  const step = checkpoint.steps[checkpoint.currentStepIndex];
  if (!step || step.id !== approvedStepId || !step.toolCall) return {};

  try {
    const scope = repository
      ? workspaceNameForUser(userId, process.env.VERCEL_ENV ?? "development", repositoryWorkspaceScope(repository))
      : workspaceNameForUser(userId, process.env.VERCEL_ENV ?? "development");
    const call = step.toolCall;

    if (call.toolName === "repository_command") {
      const parsed = repositoryCommandSchema.safeParse(call.args);
      if (!parsed.success) return {};
      const cwd = resolveWorkspacePath(parsed.data.cwd ?? WORKSPACE_ROOT);
      const approval = issueCommandApproval(
        userId,
        scope,
        argvCommandApprovalKey(parsed.data.command, parsed.data.args),
        cwd,
      );
      return { commandApproval: approval.token };
    }

    if (call.toolName === "repository_delete") {
      const parsed = repositoryPathSchema.safeParse(call.args.path);
      if (!parsed.success) return {};
      const approval = issueDeleteApproval(userId, [resolveWorkspacePath(parsed.data)], scope);
      return { deleteApproval: approval.token };
    }

    if (call.toolName === "delete_file") {
      if (typeof call.args.path !== "string") return {};
      const approval = issueDeleteApproval(userId, [resolveWorkspacePath(call.args.path)], scope);
      return { deleteApproval: approval.token };
    }

    if (call.toolName === "move_file") {
      if (typeof call.args.source !== "string" || typeof call.args.destination !== "string") return {};
      const approval = issueDeleteApproval(
        userId,
        [resolveWorkspacePath(call.args.source), resolveWorkspacePath(call.args.destination)],
        scope,
      );
      return { deleteApproval: approval.token };
    }

    if (call.toolName === "shell_exec" || call.toolName === "run_command") {
      if (typeof call.args.command !== "string") return {};
      const cwd = typeof call.args.cwd === "string" ? call.args.cwd : WORKSPACE_ROOT;
      const approval = issueCommandApproval(userId, scope, call.args.command, cwd);
      return { commandApproval: approval.token };
    }
  } catch {
    // A malformed or out-of-scope paused call must never execute without a
    // valid capability. The concrete tool will return approval_required.
    return {};
  }
  return {};
}

/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { z } from "zod";
import { ApiError, apiErrors, json, readJson, withApi } from "@/lib/api/http";
import { assertSameOrigin } from "@/lib/api/security";
import { requireApiUserId } from "@/lib/auth/api";
import { argvCommandApprovalKey, verifyCommandApproval } from "@/lib/cloud/sandbox/approval";
import { sandboxConfigurationResponse } from "@/lib/cloud/sandbox/config";
import { SandboxOperationError, WorkspaceWriteConflictError } from "@/lib/cloud/sandbox/errors";
import { WorkspacePathError } from "@/lib/cloud/sandbox/path";
import {
  executePersistentUserCommand,
  getPersistentCloudSandboxProvider,
  workspaceNameForUser,
} from "@/lib/cloud/sandbox/service";
import { WORKSPACE_ROOT } from "@/lib/cloud/sandbox/types";
import { workspaceCommandSchema } from "@/lib/cloud/sandbox/validation";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { classifyArgvCommand, redactSensitiveText, shellRequiresApproval } from "@/lib/execution/permission";
import { hasValidChatCommandToken } from "@/lib/sandbox/chat-command-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MAX_CHAT_COMMAND_CHARS = 2_000;
const MAX_CHAT_OUTPUT_CHARS = 12_000;
const CHAT_COMMAND_TIMEOUT_MS = 90_000;

const internalChatFileSchema = z
  .object({
    path: z.string().min(1).max(512),
    content: z.string().max(1024 * 1024),
    expectedSha256: z.string().regex(/^[a-f0-9]{64}$/i).nullable().optional(),
    expectedExists: z.boolean().optional(),
  })
  .strict();

const argvCommandRequestSchema = workspaceCommandSchema.extend({
  commandApproval: z.string().max(4_096).optional(),
});

const internalChatCommandSchema = z
  .object({
    command: z.string().min(1).max(MAX_CHAT_COMMAND_CHARS),
    userId: z.string().min(1),
    files: z.array(internalChatFileSchema).max(40).optional(),
    commandApproval: z.string().max(4_096).optional(),
  })
  .strict();

function clip(text: string): string {
  if (text.length <= MAX_CHAT_OUTPUT_CHARS) return text;
  const omitted = text.length - MAX_CHAT_OUTPUT_CHARS;
  return `${text.slice(0, MAX_CHAT_OUTPUT_CHARS)}\n… (${omitted} more characters truncated)`;
}

/** Authenticated, owner-isolated command execution in a real Linux sandbox. */
export const POST = withApi(async (request: Request) => {
  assertSameOrigin(request);
  const userId = await requireApiUserId();
  await enforceRateLimit(`sandbox:user:${userId}`, RATE_LIMITS.sandbox);
  const body = await readJson(request, 8 * 1024 * 1024);

  // Internal bridge used by /api/chat for PROXIMA's real-shell coding agent.
  // Requires both the caller's signed-in session and an HMAC over that user id,
  // while external callers remain restricted to the strict workspaceCommandSchema.
  if (request.headers.has("x-proxima-chat-command")) {
    if (!hasValidChatCommandToken(userId, request.headers.get("x-proxima-chat-command"))) {
      throw apiErrors.forbidden("Cross-site requests are not allowed.");
    }
    const { command, userId: expectedUserId, files = [], commandApproval } = internalChatCommandSchema.parse(body);
    if (userId !== expectedUserId) throw apiErrors.forbidden("Cross-site requests are not allowed.");
    if (shellRequiresApproval(command)) {
      try {
        verifyCommandApproval(
          userId,
          workspaceNameForUser(userId, process.env.VERCEL_ENV ?? "development"),
          command,
          WORKSPACE_ROOT,
          commandApproval,
        );
      } catch (error) {
        if (error instanceof ApiError && error.status === 403) {
          throw new ApiError(403, "command_approval_required", "Explicit approval is required for this chat command.");
        }
        throw error;
      }
    }
    const started = Date.now();
    try {
      const result = await executePersistentUserCommand(
        userId,
        {
          cmd: "bash",
          args: ["-lc", command],
          cwd: WORKSPACE_ROOT,
          timeoutMs: CHAT_COMMAND_TIMEOUT_MS,
          signal: request.signal,
        },
        request.signal,
        "",
        files,
      );
      return json({
        provider: getPersistentCloudSandboxProvider().id,
        result: {
          command,
          cwd: WORKSPACE_ROOT,
          stdout: clip(redactSensitiveText(result.stdout)),
          stderr: clip(redactSensitiveText(result.stderr)),
          exitCode: result.exitCode,
          durationMs: Math.max(1, result.durationMs || Date.now() - started),
          timedOut: result.timedOut,
          truncated: result.truncated || result.stdout.length > MAX_CHAT_OUTPUT_CHARS || result.stderr.length > MAX_CHAT_OUTPUT_CHARS,
          source: "real-linux",
        },
      });
    } catch (error) {
      if (error instanceof WorkspacePathError) throw apiErrors.badRequest(error.message);
      if (error instanceof WorkspaceWriteConflictError) {
        throw new ApiError(409, "write_conflict", error.message);
      }
      if (error instanceof SandboxOperationError) {
        console.error("[cloud-sandbox] chat command failed:", error);
        throw new ApiError(
          502,
          "sandbox_execution_failed",
          "The cloud workspace could not complete that command. Please try again.",
        );
      }
      throw sandboxConfigurationResponse(error);
    }
  }

  const input = argvCommandRequestSchema.parse(body);
  const permission = classifyArgvCommand(input.cmd, input.args);
  if (permission === "external-write" || permission === "destructive") {
    try {
      verifyCommandApproval(
        userId,
        workspaceNameForUser(userId, process.env.VERCEL_ENV ?? "development"),
        argvCommandApprovalKey(input.cmd, input.args),
        input.cwd,
        input.commandApproval,
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) {
        throw new ApiError(403, "command_approval_required", "Explicit approval is required for this argv command.");
      }
      throw error;
    }
  }

  try {
    const result = await executePersistentUserCommand(userId, input, request.signal);
    return json({
      provider: getPersistentCloudSandboxProvider().id,
      result: { ...result, stdout: redactSensitiveText(result.stdout), stderr: redactSensitiveText(result.stderr) },
    });
  } catch (error) {
    if (error instanceof WorkspacePathError) throw apiErrors.badRequest(error.message);
    if (error instanceof WorkspaceWriteConflictError) {
      throw new ApiError(409, "write_conflict", error.message);
    }
    if (error instanceof SandboxOperationError) {
      console.error("[cloud-sandbox] command failed:", error);
      throw new ApiError(
        502,
        "sandbox_execution_failed",
        "The cloud workspace could not complete that command. Please try again.",
      );
    }
    throw sandboxConfigurationResponse(error);
  }
});

import "server-only";
import { z } from "zod";
import { ApiError, apiErrors, json, readJson, withApi } from "@/lib/api/http";
import { assertSameOrigin } from "@/lib/api/security";
import { requireApiUserId } from "@/lib/auth/api";
import { verifyCommandApproval, verifyDeleteApproval } from "@/lib/cloud/sandbox/approval";
import { sandboxConfigurationResponse } from "@/lib/cloud/sandbox/config";
import { SandboxOperationError, WorkspaceWriteConflictError } from "@/lib/cloud/sandbox/errors";
import { WorkspacePathError } from "@/lib/cloud/sandbox/path";
import {
  executePersistentShellCommand,
  getPersistentCloudSandboxProvider,
  workspaceNameForUser,
} from "@/lib/cloud/sandbox/service";
import { WORKSPACE_ROOT } from "@/lib/cloud/sandbox/types";
import { workspaceCwdSchema, workspaceFileSchema } from "@/lib/cloud/sandbox/validation";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { redactSensitiveText, shellRequiresApproval } from "@/lib/execution/permission";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

const MAX_SHELL_COMMAND_CHARS = 4_000;
const MAX_SHELL_OUTPUT_CHARS = 12_000;
const SHELL_COMMAND_TIMEOUT_MS = 90_000;
const MAX_SHELL_BODY_BYTES = 8 * 1024 * 1024;

const removalVersionSchema = workspaceFileSchema.pick({
  path: true,
  expectedSha256: true,
  expectedExists: true,
});

const shellRequestSchema = z
  .object({
    command: z.string().trim().min(1).max(MAX_SHELL_COMMAND_CHARS),
    cwd: workspaceCwdSchema.default(WORKSPACE_ROOT),
    files: z.array(workspaceFileSchema).max(40).optional(),
    removeFiles: z.array(z.string().min(1).max(512)).max(40).optional(),
    removeFileVersions: z.array(removalVersionSchema).max(40).optional(),
    deleteApproval: z.string().max(4_096).optional(),
    commandApproval: z.string().max(4_096).optional(),
  })
  .strict();

function clip(text: string): string {
  if (text.length <= MAX_SHELL_OUTPUT_CHARS) return text;
  const omitted = text.length - MAX_SHELL_OUTPUT_CHARS;
  return `${text.slice(0, MAX_SHELL_OUTPUT_CHARS)}\n… (${omitted} more characters truncated)`;
}

/**
 * User-initiated real bash execution in the authenticated user's durable Linux
 * workspace. This endpoint is intentionally separate from the strict argv API:
 * the browser is explicitly asking for a shell, while AI chat retains its HMAC
 * bridge and repository approval boundaries.
 */
export const POST = withApi(async (request: Request) => {
  assertSameOrigin(request);
  const userId = await requireApiUserId();
  await enforceRateLimit(`sandbox-shell:user:${userId}`, RATE_LIMITS.sandbox);
  const input = shellRequestSchema.parse(await readJson(request, MAX_SHELL_BODY_BYTES));
  if (input.removeFiles?.length) {
    verifyDeleteApproval(userId, input.removeFiles, input.deleteApproval);
  }
  if (shellRequiresApproval(input.command)) {
    try {
      verifyCommandApproval(
        userId,
        workspaceNameForUser(userId, process.env.VERCEL_ENV ?? "development"),
        input.command,
        input.cwd,
        input.commandApproval,
      );
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) {
        throw new ApiError(403, "command_approval_required", "Explicit approval is required for this command.");
      }
      throw error;
    }
  }
  const started = Date.now();

  try {
    const { result, cwd } = await executePersistentShellCommand(
      userId,
      {
        command: input.command,
        cwd: input.cwd,
        timeoutMs: SHELL_COMMAND_TIMEOUT_MS,
      },
      request.signal,
      input.files ?? [],
      input.removeFiles ?? [],
      undefined,
      Boolean(input.removeFiles?.length),
      input.removeFileVersions ?? [],
    );
    return json({
      provider: getPersistentCloudSandboxProvider().id,
      result: {
        command: input.command,
        cwd,
        stdout: clip(redactSensitiveText(result.stdout)),
        stderr: clip(redactSensitiveText(result.stderr)),
        exitCode: result.exitCode,
        durationMs: Math.max(1, result.durationMs || Date.now() - started),
        timedOut: result.timedOut,
        truncated:
          result.truncated ||
          result.stdout.length > MAX_SHELL_OUTPUT_CHARS ||
          result.stderr.length > MAX_SHELL_OUTPUT_CHARS,
        source: "real-linux",
      },
    });
  } catch (error) {
    if (error instanceof WorkspacePathError) throw apiErrors.badRequest(error.message);
    if (error instanceof WorkspaceWriteConflictError) {
      throw new ApiError(409, "write_conflict", error.message);
    }
    if (error instanceof SandboxOperationError) {
      console.error("[cloud-sandbox] user shell failed:", error);
      throw new ApiError(
        502,
        "sandbox_execution_failed",
        "The real Linux workspace could not complete that command. Please try again.",
      );
    }
    throw sandboxConfigurationResponse(error);
  }
});

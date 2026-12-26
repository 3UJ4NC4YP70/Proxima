import "server-only";
import { z } from "zod";
import { ApiError, apiErrors, json, readJson, withApi } from "@/lib/api/http";
import { assertSameOrigin } from "@/lib/api/security";
import { requireApiUserId } from "@/lib/auth/api";
import { verifyCommandApproval } from "@/lib/cloud/sandbox/approval";
import { sandboxConfigurationResponse } from "@/lib/cloud/sandbox/config";
import { SandboxOperationError } from "@/lib/cloud/sandbox/errors";
import { WorkspacePathError } from "@/lib/cloud/sandbox/path";
import { cancelExecutionSession, startExecutionSession } from "@/lib/execution/sessions";
import { assertSafeCommandEnvironment, redactSensitiveText, shellRequiresApproval } from "@/lib/execution/permission";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { executeDevWorkspaceCommand, workspaceCommandSchema } from "@/lib/workspaces/manager";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

type Context = { params: Promise<{ id: string }> };
const workspaceCommandRequestSchema = workspaceCommandSchema.extend({
  commandApproval: z.string().max(4_096).optional(),
});
const MAX_OUTPUT_CHARS = 12_000;

function clip(text: string): string {
  if (text.length <= MAX_OUTPUT_CHARS) return text;
  return `${text.slice(0, MAX_OUTPUT_CHARS)}\n… (${text.length - MAX_OUTPUT_CHARS} more characters truncated)`;
}

export const POST = withApi(async (request: Request, context: Context) => {
  assertSameOrigin(request);
  const userId = await requireApiUserId();
  await enforceRateLimit(`workspace-command:user:${userId}`, RATE_LIMITS.sandbox);
  const { id } = await context.params;
  const input = workspaceCommandRequestSchema.parse(await readJson(request, 16 * 1024));
  if (shellRequiresApproval(input.command)) {
    if (input.env && Object.keys(input.env).length > 0) {
      throw apiErrors.badRequest("Approval-gated commands cannot include environment overrides.");
    }
    try {
      verifyCommandApproval(userId, id, input.command, input.cwd ?? "/workspace", input.commandApproval);
    } catch (error) {
      if (error instanceof ApiError && error.status === 403) {
        throw new ApiError(403, "command_approval_required", "Explicit approval is required for this command.");
      }
      throw error;
    }
  }
  try {
    assertSafeCommandEnvironment(input.env);
  } catch (error) {
    throw apiErrors.badRequest(error instanceof Error ? error.message : "Invalid environment.");
  }

  let session: ReturnType<typeof startExecutionSession> | undefined;
  try {
    session = startExecutionSession(`${userId}:${id}`, request.signal);
    const started = Date.now();
    const executed = await executeDevWorkspaceCommand(userId, id, input, session.signal);
    return json({
      executionId: session.id,
      workspace: executed.workspace,
      result: {
        command: input.command,
        cwd: executed.cwd,
        stdout: clip(redactSensitiveText(executed.result.stdout)),
        stderr: clip(redactSensitiveText(executed.result.stderr)),
        exitCode: executed.result.exitCode,
        durationMs: Math.max(1, executed.result.durationMs || Date.now() - started),
        timedOut: executed.result.timedOut,
        truncated: executed.result.truncated || executed.result.stdout.length > MAX_OUTPUT_CHARS || executed.result.stderr.length > MAX_OUTPUT_CHARS,
        source: "real-linux",
      },
    });
  } catch (error) {
    if (error instanceof WorkspacePathError) throw apiErrors.badRequest(error.message);
    if (error instanceof SandboxOperationError) {
      throw new ApiError(502, "sandbox_execution_failed", "The Linux workspace could not complete that command.");
    }
    throw sandboxConfigurationResponse(error);
  } finally {
    session?.done();
  }
});

export const DELETE = withApi(async (request: Request, context: Context) => {
  assertSameOrigin(request);
  const userId = await requireApiUserId();
  const { id } = await context.params;
  const body = z.object({ executionId: z.string().uuid().optional() }).strict().parse(await readJson(request, 1024));
  if (!cancelExecutionSession(`${userId}:${id}`, body.executionId)) {
    throw apiErrors.notFound("Active command");
  }
  return json({ cancelled: true });
});

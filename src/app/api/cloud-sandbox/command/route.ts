/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { ApiError, apiErrors, json, readJson, withApi } from "@/lib/api/http";
import { assertSameOrigin } from "@/lib/api/security";
import { requireApiUserId } from "@/lib/auth/api";
import { sandboxConfigurationResponse } from "@/lib/cloud/sandbox/config";
import { SandboxOperationError } from "@/lib/cloud/sandbox/errors";
import { WorkspacePathError } from "@/lib/cloud/sandbox/path";
import { executeUserCommand, getCloudSandboxProvider } from "@/lib/cloud/sandbox/service";
import { workspaceCommandSchema } from "@/lib/cloud/sandbox/validation";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/** Authenticated, owner-isolated command execution in a real Linux sandbox. */
export const POST = withApi(async (request: Request) => {
  assertSameOrigin(request);
  const userId = await requireApiUserId();
  await enforceRateLimit(`sandbox:user:${userId}`, RATE_LIMITS.sandbox);
  const input = workspaceCommandSchema.parse(await readJson(request));

  try {
    const result = await executeUserCommand(userId, input, request.signal);
    return json({ provider: getCloudSandboxProvider().id, result });
  } catch (error) {
    if (error instanceof WorkspacePathError) throw apiErrors.badRequest(error.message);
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

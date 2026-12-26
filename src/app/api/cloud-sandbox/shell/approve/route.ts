import "server-only";
import { z } from "zod";
import { json, readJson, withApi } from "@/lib/api/http";
import { assertSameOrigin } from "@/lib/api/security";
import { requireApiUserId } from "@/lib/auth/api";
import { issueCommandApproval, issueDeleteApproval } from "@/lib/cloud/sandbox/approval";
import { workspaceNameForUser } from "@/lib/cloud/sandbox/names";
import { workspaceCwdSchema } from "@/lib/cloud/sandbox/validation";
import { WORKSPACE_ROOT } from "@/lib/cloud/sandbox/types";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const approvalSchema = z.union([
  z.object({ paths: z.array(z.string().min(1).max(512)).min(1).max(40) }).strict(),
  z.object({ command: z.string().min(1).max(4_000), cwd: workspaceCwdSchema.optional() }).strict(),
]);

/** Explicit user confirmation; this endpoint never executes or deletes anything. */
export const POST = withApi(async (request: Request) => {
  assertSameOrigin(request);
  const userId = await requireApiUserId();
  await enforceRateLimit(`sandbox-approval:user:${userId}`, RATE_LIMITS.api);
  const input = approvalSchema.parse(await readJson(request, 16 * 1024));
  if ("paths" in input) {
    const approval = issueDeleteApproval(userId, input.paths);
    return json({ approvalToken: approval.token, expiresAt: approval.expiresAt });
  }
  const approval = issueCommandApproval(
    userId,
    workspaceNameForUser(userId, process.env.VERCEL_ENV ?? "development"),
    input.command,
    input.cwd ?? WORKSPACE_ROOT,
  );
  return json({ approvalToken: approval.token, expiresAt: approval.expiresAt });
});

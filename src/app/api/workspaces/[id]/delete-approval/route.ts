import "server-only";
import { json, withApi } from "@/lib/api/http";
import { assertSameOrigin } from "@/lib/api/security";
import { requireApiUserId } from "@/lib/auth/api";
import { issueWorkspaceApproval } from "@/lib/cloud/sandbox/approval";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { getDevWorkspace } from "@/lib/workspaces/manager";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

/** Issue a short-lived capability; this endpoint never deletes anything. */
export const POST = withApi(async (request: Request, context: Context) => {
  assertSameOrigin(request);
  const userId = await requireApiUserId();
  await enforceRateLimit(`workspace-delete-approval:user:${userId}`, RATE_LIMITS.api);
  const { id } = await context.params;
  await getDevWorkspace(userId, id);
  const approval = issueWorkspaceApproval(userId, id);
  return json({ approvalToken: approval.token, expiresAt: approval.expiresAt });
});

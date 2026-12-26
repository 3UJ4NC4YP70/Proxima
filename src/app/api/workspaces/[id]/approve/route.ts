import "server-only";
import { z } from "zod";
import { json, readJson, withApi } from "@/lib/api/http";
import { assertSameOrigin } from "@/lib/api/security";
import { requireApiUserId } from "@/lib/auth/api";
import { issueCommandApproval } from "@/lib/cloud/sandbox/approval";
import { workspaceCwdSchema } from "@/lib/cloud/sandbox/validation";
import { WORKSPACE_ROOT } from "@/lib/cloud/sandbox/types";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { getDevWorkspace } from "@/lib/workspaces/manager";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };
const approvalSchema = z
  .object({ command: z.string().min(1).max(4_000), cwd: workspaceCwdSchema.optional() })
  .strict();

export const POST = withApi(async (request: Request, context: Context) => {
  assertSameOrigin(request);
  const userId = await requireApiUserId();
  await enforceRateLimit(`workspace-approval:user:${userId}`, RATE_LIMITS.api);
  const { id } = await context.params;
  await getDevWorkspace(userId, id);
  const input = approvalSchema.parse(await readJson(request, 16 * 1024));
  const approval = issueCommandApproval(userId, id, input.command, input.cwd ?? WORKSPACE_ROOT);
  return json({ approvalToken: approval.token, expiresAt: approval.expiresAt });
});

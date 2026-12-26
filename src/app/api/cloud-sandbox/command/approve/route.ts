import "server-only";

import { json, readJson, withApi } from "@/lib/api/http";
import { assertSameOrigin } from "@/lib/api/security";
import { requireApiUserId } from "@/lib/auth/api";
import { argvCommandApprovalKey, issueCommandApproval } from "@/lib/cloud/sandbox/approval";
import { workspaceNameForUser } from "@/lib/cloud/sandbox/names";
import { workspaceCommandSchema } from "@/lib/cloud/sandbox/validation";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const approvalSchema = workspaceCommandSchema.pick({ cmd: true, args: true, cwd: true });

/** Issue a signed capability for one exact strict-argv invocation. */
export const POST = withApi(async (request: Request) => {
  assertSameOrigin(request);
  const userId = await requireApiUserId();
  await enforceRateLimit(`sandbox-argv-approval:user:${userId}`, RATE_LIMITS.api);
  const input = approvalSchema.parse(await readJson(request, 16 * 1024));
  const approval = issueCommandApproval(
    userId,
    workspaceNameForUser(userId, process.env.VERCEL_ENV ?? "development"),
    argvCommandApprovalKey(input.cmd, input.args),
    input.cwd,
  );
  return json({ approvalToken: approval.token, expiresAt: approval.expiresAt });
});

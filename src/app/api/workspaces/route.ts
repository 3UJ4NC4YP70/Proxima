import "server-only";
import { json, readJson, withApi } from "@/lib/api/http";
import { assertSameOrigin } from "@/lib/api/security";
import { requireApiUserId } from "@/lib/auth/api";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import { createDevWorkspace, createWorkspaceSchema, listDevWorkspaces } from "@/lib/workspaces/manager";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export const GET = withApi(async () => {
  const userId = await requireApiUserId();
  return json({ workspaces: await listDevWorkspaces(userId) });
});

export const POST = withApi(async (request: Request) => {
  assertSameOrigin(request);
  const userId = await requireApiUserId();
  await enforceRateLimit(`workspaces:user:${userId}`, RATE_LIMITS.api);
  const input = createWorkspaceSchema.parse(await readJson(request, 16 * 1024));
  const workspace = await createDevWorkspace(userId, input);
  return json({ workspace }, { status: 201 });
});

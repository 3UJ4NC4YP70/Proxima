import "server-only";
import { z } from "zod";
import { json, readJson, withApi } from "@/lib/api/http";
import { assertSameOrigin } from "@/lib/api/security";
import { requireApiUserId } from "@/lib/auth/api";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/rate-limit";
import {
  deleteDevWorkspace,
  getDevWorkspace,
  listWorkspaceAudit,
  updateDevWorkspace,
  updateWorkspaceSchema,
} from "@/lib/workspaces/manager";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Context = { params: Promise<{ id: string }> };

export const GET = withApi(async (_request: Request, context: Context) => {
  const userId = await requireApiUserId();
  const { id } = await context.params;
  const [workspace, audit] = await Promise.all([
    getDevWorkspace(userId, id),
    listWorkspaceAudit(userId, id, 100),
  ]);
  return json({ workspace, audit });
});

export const PATCH = withApi(async (request: Request, context: Context) => {
  assertSameOrigin(request);
  const userId = await requireApiUserId();
  await enforceRateLimit(`workspaces:user:${userId}`, RATE_LIMITS.api);
  const { id } = await context.params;
  const input = updateWorkspaceSchema.parse(await readJson(request, 16 * 1024));
  return json({ workspace: await updateDevWorkspace(userId, id, input) });
});

export const DELETE = withApi(async (request: Request, context: Context) => {
  assertSameOrigin(request);
  const userId = await requireApiUserId();
  await enforceRateLimit(`workspaces:user:${userId}`, RATE_LIMITS.api);
  const { id } = await context.params;
  const input = z.object({ workspaceApproval: z.string().max(4_096) }).strict().parse(await readJson(request, 4_096));
  await deleteDevWorkspace(userId, id, input.workspaceApproval);
  return json({ deleted: true });
});

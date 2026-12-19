/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { NextResponse } from "next/server";
import { z } from "zod";
import { requireApiAdmin } from "@/lib/admin/guard";
import { withApi, apiErrors } from "@/lib/api/http";
import { assertSameOrigin } from "@/lib/api/security";
import { enforceRateLimit } from "@/lib/rate-limit";
import { db } from "@/lib/db";

type Ctx = { params: Promise<{ id: string }> };

const idSchema = z.string().cuid();
const roleSchema = z.object({ role: z.enum(["USER", "ADMIN"]) });

/**
 * Count admins in the database — the safety rail that stops an operator
 * from demoting or deleting the last administrator (including themselves).
 */
async function countAdmins(excludeId?: string): Promise<number> {
  return db.user.count({ where: { role: "ADMIN", ...(excludeId ? { id: { not: excludeId } } : {}) } });
}

/**
 * PATCH /api/admin/users/[id] — promote to ADMIN or demote to USER.
 * Cannot change your own role, and cannot remove the last admin.
 */
export const PATCH = withApi(async (request: Request, ctx: Ctx) => {
  const adminId = await requireApiAdmin();
  await enforceRateLimit(`admin-user-patch:${adminId}`, { limit: 30, windowMs: 60_000 });
  assertSameOrigin(request);

  const { id } = await ctx.params;
  const targetId = idSchema.parse(id);
  if (targetId === adminId) throw apiErrors.badRequest("You cannot change your own role.");

  const parsed = roleSchema.safeParse(await request.json());
  if (!parsed.success) throw apiErrors.badRequest("Role must be USER or ADMIN.");
  const { role } = parsed.data;

  const target = await db.user.findUnique({ where: { id: targetId }, select: { id: true, role: true } });
  if (!target) throw apiErrors.notFound("Account not found.");

  // Demoting the second-to-last admin would strand the platform with none.
  if (target.role === "ADMIN" && role === "USER" && (await countAdmins(targetId)) === 0) {
    throw apiErrors.badRequest("At least one administrator must remain.");
  }

  await db.user.update({ where: { id: targetId }, data: { role } });
  return NextResponse.json({ ok: true, role });
});

/**
 * DELETE /api/admin/users/[id] — remove an account and everything it owns
 * (chats/skills/messages cascade via the schema). Cannot delete yourself
 * or the last administrator.
 */
export const DELETE = withApi(async (request: Request, ctx: Ctx) => {
  const adminId = await requireApiAdmin();
  await enforceRateLimit(`admin-user-delete:${adminId}`, { limit: 10, windowMs: 60_000 });
  assertSameOrigin(request);

  const { id } = await ctx.params;
  const targetId = idSchema.parse(id);
  if (targetId === adminId) throw apiErrors.badRequest("You cannot delete your own account.");

  const target = await db.user.findUnique({ where: { id: targetId }, select: { id: true, role: true } });
  if (!target) throw apiErrors.notFound("Account not found.");

  if (target.role === "ADMIN" && (await countAdmins(targetId)) === 0) {
    throw apiErrors.badRequest("At least one administrator must remain.");
  }

  await db.user.delete({ where: { id: targetId } });
  return NextResponse.json({ ok: true });
});

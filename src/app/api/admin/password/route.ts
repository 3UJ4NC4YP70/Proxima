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
import { hashPassword, validateAdminPassword } from "@/lib/admin/password";
import { db } from "@/lib/db";

const changePasswordSchema = z.object({
  current: z.string().min(1, "Enter your current password.").max(200),
  next: z.string().max(200),
});

/**
 * POST /api/admin/password — change the signed-in administrator's own
 * password. Requires the current password (re-authentication), never
 * accepts a new role or email, and re-hashes with scrypt.
 */
export const POST = withApi(async (request: Request) => {
  const adminId = await requireApiAdmin();
  await enforceRateLimit(`admin-password:${adminId}`, { limit: 5, windowMs: 300_000 });
  assertSameOrigin(request);

  const parsed = changePasswordSchema.safeParse(await request.json());
  if (!parsed.success) throw apiErrors.badRequest("Check the password fields.");
  const { current, next } = parsed.data;

  const weakReason = validateAdminPassword(next);
  if (weakReason) throw apiErrors.badRequest(weakReason);

  const user = await db.user.findUnique({
    where: { id: adminId },
    select: { id: true, passwordHash: true },
  });
  if (!user) throw apiErrors.unauthorized();

  const { verifyPassword } = await import("@/lib/admin/password");
  const currentOk = user.passwordHash
    ? await verifyPassword(current, user.passwordHash)
    : false;
  if (!currentOk) throw apiErrors.badRequest("Current password is incorrect.");

  const passwordHash = await hashPassword(next);
  await db.user.update({ where: { id: user.id }, data: { passwordHash } });
  return NextResponse.json({ ok: true });
});

/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { NextResponse } from "next/server";
import { requireApiAdmin } from "@/lib/admin/guard";
import { withApi } from "@/lib/api/http";
import { enforceRateLimit } from "@/lib/rate-limit";
import { db } from "@/lib/db";

/**
 * GET /api/admin/stats — dashboard counters (users, conversations, messages).
 * Administrator-only.
 */
export const GET = withApi(async () => {
  const adminId = await requireApiAdmin();
  await enforceRateLimit(`admin-stats:${adminId}`, { limit: 60, windowMs: 60_000 });

  const [users, admins, conversations, messages] = await Promise.all([
    db.user.count(),
    db.user.count({ where: { role: "ADMIN" } }),
    db.conversation.count(),
    db.message.count(),
  ]);

  return NextResponse.json({ users, admins, conversations, messages });
});

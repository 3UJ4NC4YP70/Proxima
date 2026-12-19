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
 * GET /api/admin/users — every account with its role and activity counts.
 * Administrator-only (role read from the database, not the session cookie).
 */
export const GET = withApi(async () => {
  const adminId = await requireApiAdmin();
  await enforceRateLimit(`admin-users:${adminId}`, { limit: 60, windowMs: 60_000 });

  const users = await db.user.findMany({
    select: {
      id: true,
      email: true,
      name: true,
      image: true,
      role: true,
      createdAt: true,
      _count: { select: { conversations: true } },
    },
    orderBy: { createdAt: "asc" },
    take: 500,
  });

  return NextResponse.json({
    users: users.map((user) => ({
      id: user.id,
      email: user.email,
      name: user.name,
      image: user.image,
      role: user.role,
      createdAt: user.createdAt.toISOString(),
      conversationCount: user._count.conversations,
    })),
  });
});

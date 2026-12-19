/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import type { Metadata } from "next";
import { requireAdmin } from "@/lib/admin/guard";
import { db } from "@/lib/db";
import { site } from "@/lib/site";
import { AdminDashboard } from "@/components/admin/admin-dashboard";

export const metadata: Metadata = {
  title: "Administration",
  description: `Administrator dashboard for ${site.name}.`,
  robots: { index: false, follow: false },
};

/** Administrator-only dashboard: accounts, roles, platform stats. */
export default async function AdminPage() {
  await requireAdmin("/admin");

  const [stats, users] = await Promise.all([
    (async () => {
      const [userCount, adminCount, conversationCount, messageCount] = await Promise.all([
        db.user.count(),
        db.user.count({ where: { role: "ADMIN" } }),
        db.conversation.count(),
        db.message.count(),
      ]);
      return { users: userCount, admins: adminCount, conversations: conversationCount, messages: messageCount };
    })(),
    db.user.findMany({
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
    }),
  ]);

  return (
    <AdminDashboard
      stats={stats}
      users={users.map((user) => ({
        id: user.id,
        email: user.email,
        name: user.name,
        image: user.image,
        role: user.role,
        createdAt: user.createdAt.toISOString(),
        conversationCount: user._count.conversations,
      }))}
    />
  );
}

/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { redirect } from "next/navigation";
import { cache } from "react";
import { auth } from "@/auth";
import { apiErrors } from "@/lib/api/http";
import { db } from "@/lib/db";

/**
 * Admin authorization — server-side only, checked on EVERY protected page and
 * API route. The role comes from the database (assigned by provisioning or an
 * existing admin), never from anything the client sends.
 */

export type AdminIdentity = {
  id: string;
  email: string | null;
  role: "USER" | "ADMIN";
};

/** The signed-in user's identity + role, or null. One DB hit per request. */
export const getAdminIdentity = cache(async (): Promise<AdminIdentity | null> => {
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return null;

  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, role: true },
  });
  if (!user || user.role !== "ADMIN") return null;
  return user;
});

/**
 * For admin PAGES: the admin identity, or a redirect —
 * guests go to the admin login, non-admins to the app (no information leak).
 */
export async function requireAdmin(returnTo: string): Promise<AdminIdentity> {
  const session = await auth();
  if (!session?.user?.id) {
    redirect(`/admin/login?callbackUrl=${encodeURIComponent(returnTo)}`);
  }
  const admin = await getAdminIdentity();
  if (!admin) redirect("/app");
  return admin;
}

/**
 * For admin API ROUTES: the admin id, or a thrown ApiError —
 * 401 for guests, 403 for signed-in non-admins.
 */
export async function requireApiAdmin(): Promise<string> {
  const session = await auth();
  if (!session?.user?.id) throw apiErrors.unauthorized();
  const admin = await getAdminIdentity();
  if (!admin) throw apiErrors.forbidden();
  return admin.id;
}

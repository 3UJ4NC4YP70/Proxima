/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { ADMIN_EMAIL, isAdminEmail } from "@/lib/admin/config";
import { verifyPassword } from "@/lib/admin/password";
import { db } from "@/lib/db";

export type AdminAuthResult = { id: string; email: string | null; name: string | null } | null;

/**
 * Verify admin credentials — used by the Credentials provider (and unit tests).
 *
 * All three checks are required, all server-side:
 *   1. the email is the designated administrator address,
 *   2. the database row carries role=ADMIN (assigned at provisioning),
 *   3. the password matches the stored scrypt hash.
 * Returns null (generic failure) for every rejection — callers must not
 * reveal which check failed.
 */
export async function authenticateAdmin(
  email: string | null | undefined,
  password: string | null | undefined,
): Promise<AdminAuthResult> {
  if (!isAdminEmail(email)) return null;
  if (!password) return null;

  // Provisioning stores the address lowercase; normalise the input to match.
  const normalised = ADMIN_EMAIL;
  const user = await db.user.findUnique({
    where: { email: normalised },
    select: { id: true, email: true, name: true, role: true, passwordHash: true },
  });
  if (!user || user.role !== "ADMIN") return null;

  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) return null;

  return { id: user.id, email: user.email, name: user.name };
}

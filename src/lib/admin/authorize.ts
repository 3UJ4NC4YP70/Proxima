/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { ADMIN_EMAIL, isAdminEmail } from "@/lib/admin/config";
import { adminKeyMatches } from "@/lib/admin/key";
import { ADMIN_PASSWORD_MIN_LENGTH, hashPassword, verifyPassword } from "@/lib/admin/password";
import { db } from "@/lib/db";
import { cleanEnvValue } from "@/lib/env-clean";

export type AdminAuthResult = { id: string; email: string | null; name: string | null } | null;

/**
 * The ADMIN_PASSWORD managed in the host environment settings, cleaned
 * like every other pasted secret, or null when unset/too short to be a
 * password at all.
 */
function configuredEnvPassword(): string | null {
  const raw = cleanEnvValue(process.env.ADMIN_PASSWORD, "ADMIN_PASSWORD") ?? "";
  return raw.length >= ADMIN_PASSWORD_MIN_LENGTH ? raw : null;
}

/**
 * Verify admin credentials — used by the Credentials provider (and unit tests).
 *
 * All checks are server-side, and every rejection returns the same null:
 *   1. the email is the designated administrator address,
 *   2. the password matches the ADMIN_PASSWORD from the host environment
 *      settings (constant-time compare) OR the provisioned scrypt hash
 *      on the database row (role=ADMIN). The environment password is how
 *      the secret is actually managed day to day, so it must sign in even
 *      before any local provisioning run; a successful env sign-in also
 *      re-syncs the stored hash to it, converging both instead of leaving
 *      a stale provisioned password that contradicts the settings,
 *   3. the returned identity always comes from a real ADMIN database row.
 */
export async function authenticateAdmin(
  email: string | null | undefined,
  password: string | null | undefined,
): Promise<AdminAuthResult> {
  if (!isAdminEmail(email)) return null;
  if (!password) return null;

  // Provisioning stores the address lowercase; normalise the input to match.
  const user = await db.user.findUnique({
    where: { email: ADMIN_EMAIL },
    select: { id: true, email: true, name: true, role: true, passwordHash: true },
  });

  const envPassword = configuredEnvPassword();
  if (envPassword && adminKeyMatches(password, envPassword)) {
    if (user?.role === "ADMIN" && (await verifyPassword(envPassword, user.passwordHash))) {
      return { id: user.id, email: user.email, name: user.name };
    }
    const passwordHash = await hashPassword(envPassword);
    const synced = await db.user.upsert({
      where: { email: ADMIN_EMAIL },
      create: { email: ADMIN_EMAIL, name: "Administrator", role: "ADMIN", passwordHash },
      update: { role: "ADMIN", passwordHash },
      select: { id: true, email: true, name: true },
    });
    return { id: synced.id, email: synced.email, name: synced.name };
  }

  if (!user || user.role !== "ADMIN") return null;
  const ok = await verifyPassword(password, user.passwordHash);
  if (!ok) return null;

  return { id: user.id, email: user.email, name: user.name };
}

/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";
import { cookies } from "next/headers";
import {
  ADMIN_KEY_COOKIE,
  ADMIN_KEY_SESSION_SECONDS,
  createAdminKeyToken,
  getConfiguredAdminKey,
  verifyAdminKeyToken,
} from "./key";

/**
 * Cookie handling for the /admin/adminkey dashboard session. The cookie is
 * httpOnly, scoped to the adminkey path, and holds only the signed expiry
 * token from key.ts — never the admin key itself.
 */

export async function hasAdminKeySession(): Promise<boolean> {
  const configured = getConfiguredAdminKey();
  if (!configured) return false;
  const store = await cookies();
  return verifyAdminKeyToken(store.get(ADMIN_KEY_COOKIE)?.value, configured);
}

export async function startAdminKeySession(): Promise<boolean> {
  const configured = getConfiguredAdminKey();
  if (!configured) return false;
  const store = await cookies();
  store.set(ADMIN_KEY_COOKIE, createAdminKeyToken(configured), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/admin/adminkey",
    maxAge: ADMIN_KEY_SESSION_SECONDS,
  });
  return true;
}

export async function endAdminKeySession(): Promise<void> {
  const store = await cookies();
  store.delete({ name: ADMIN_KEY_COOKIE, path: "/admin/adminkey" });
}

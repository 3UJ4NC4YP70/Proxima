/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import "server-only";

/**
 * Server-only admin configuration.
 *
 * The designated administrator email lives here (never in client code, never in
 * a component, never in an API response). Identifying the account is only step
 * one: sign-in still requires the password provisioned by
 * `npm run admin:provision`, verified with scrypt against the database row.
 */
export const ADMIN_EMAIL = "sujanlabsproximallm@admin.login";

/** Case-insensitive check used ONLY on the server (auth authorize + guards). */
export function isAdminEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return email.trim().toLowerCase() === ADMIN_EMAIL;
}

import "server-only";

import { createHash } from "node:crypto";

/**
 * Sandbox names are unique per Vercel project. Derive an opaque, stable name
 * from the authenticated owner and deployment environment; never accept a
 * client-supplied sandbox name.
 */
export function workspaceNameForUser(
  userId: string,
  env = process.env.VERCEL_ENV ?? "development",
  scope = "",
): string {
  if (!userId) throw new Error("A user id is required to derive a workspace name.");
  const digest = createHash("sha256")
    .update(scope ? `proxima:${env}:${userId}:${scope}` : `proxima:${env}:${userId}`)
    .digest("hex");
  return `proxima-${digest.slice(0, 24)}`;
}

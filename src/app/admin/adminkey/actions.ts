"use server";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { ApiError } from "@/lib/api/http";
import { enforceRateLimit } from "@/lib/rate-limit";
import { adminKeyMatches, getConfiguredAdminKey } from "@/lib/admin/key";
import { endAdminKeySession, startAdminKeySession } from "@/lib/admin/key-session";

export type AdminKeyState = { status: "idle" | "error"; message?: string };

const keySchema = z.object({
  // Trimmed like the configured side: pasted candidates often carry a
  // trailing space/newline that must not fail an otherwise exact key.
  key: z.string().trim().min(1, "Enter the admin key.").max(512),
});

/**
 * Unlock the /admin/adminkey dashboard with the server ADMIN_KEY.
 * Constant-time comparison, rate-limited per IP (same pattern as the
 * administrator sign-in), and a generic error message — the response never
 * reveals whether a key is configured correctly, only that it did not match.
 */
export async function unlockWithAdminKey(
  _prev: AdminKeyState,
  formData: FormData,
): Promise<AdminKeyState> {
  const parsed = keySchema.safeParse({ key: String(formData.get("key") ?? "") });
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message ?? "Check the form." };
  }

  const configured = getConfiguredAdminKey();
  if (!configured) {
    return {
      status: "error",
      message:
        "The admin key is not set on the server yet. Add ADMIN_KEY (at least 16 characters) in the host environment settings, then redeploy.",
    };
  }

  const requestHeaders = await headers();
  const ip =
    requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    requestHeaders.get("x-real-ip") ||
    "unknown";

  try {
    await enforceRateLimit(`admin-key:${ip}`, { limit: 5, windowMs: 300_000 });
  } catch (error) {
    // 429 → rate limited; 503 → backend unreachable. Anything else is a bug.
    if (error instanceof ApiError && error.status === 429) {
      return {
        status: "error",
        message: "Too many attempts. Please wait a few minutes and try again.",
      };
    }
    if (error instanceof ApiError && error.status === 503) {
      return { status: "error", message: error.message };
    }
    throw error;
  }

  if (!adminKeyMatches(parsed.data.key, configured)) {
    return { status: "error", message: "Invalid admin key." };
  }

  await startAdminKeySession();
  redirect("/admin/adminkey");
}

/** Lock the key dashboard again (clears the session cookie). */
export async function lockAdminKey(): Promise<void> {
  await endAdminKeySession();
  redirect("/admin/adminkey");
}

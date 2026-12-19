"use server";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { AuthError } from "next-auth";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { signIn } from "@/auth";
import { ApiError } from "@/lib/api/http";
import { safeCallbackUrl } from "@/lib/auth/redirect";
import { enforceRateLimit } from "@/lib/rate-limit";

export type AdminLoginState = { status: "idle" | "error"; message?: string };

const credentialsSchema = z.object({
  email: z.string().trim().min(1, "Enter the administrator email.").max(254),
  password: z.string().min(1, "Enter the password.").max(200),
});

/**
 * Administrator sign-in. The email is checked server-side against the
 * designated address AND the password against the stored scrypt hash
 * (see src/lib/admin/authorize.ts) — nothing here trusts the browser.
 * Rate-limited per IP to slow credential stuffing.
 */
export async function adminSignIn(
  _prev: AdminLoginState,
  formData: FormData,
): Promise<AdminLoginState> {
  const parsed = credentialsSchema.safeParse({
    email: String(formData.get("email") ?? ""),
    password: String(formData.get("password") ?? ""),
  });
  if (!parsed.success) {
    return { status: "error", message: parsed.error.issues[0]?.message ?? "Check the form." };
  }

  const requestHeaders = await headers();
  const ip =
    requestHeaders.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    requestHeaders.get("x-real-ip") ||
    "unknown";

  try {
    await enforceRateLimit(`admin-login:${ip}`, { limit: 5, windowMs: 300_000 });
  } catch (error) {
    // 429 → rate limited; 503 → backend unreachable. Anything else is a bug.
    if (error instanceof ApiError && error.status === 429) {
      return {
        status: "error",
        message: "Too many sign-in attempts. Please wait a few minutes and try again.",
      };
    }
    if (error instanceof ApiError && error.status === 503) {
      return { status: "error", message: error.message };
    }
    throw error;
  }

  // Never bounce back to the sign-in form itself (redirect loop).
  const requested = formData.get("callbackUrl");
  const requestedPath = typeof requested === "string" ? requested : null;
  const callbackUrl =
    requestedPath === "/admin/login" || requestedPath?.startsWith("/admin/login?")
      ? "/admin"
      : safeCallbackUrl(requested, "/admin");

  try {
    // redirect:false → returns the target URL on success and throws
    // CredentialsSignin (an AuthError) on failure, instead of bouncing
    // through the generic /login error page.
    await signIn("admin", {
      email: parsed.data.email,
      password: parsed.data.password,
      redirect: false,
      redirectTo: callbackUrl,
    });
  } catch (error) {
    if (error instanceof AuthError) {
      // Same generic message for every failure mode — never reveal whether
      // the email, the role, or the password was wrong.
      return { status: "error", message: "Invalid administrator credentials." };
    }
    throw error;
  }

  redirect(callbackUrl);
}

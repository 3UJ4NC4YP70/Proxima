"use server";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { z } from "zod";
import { signIn } from "@/auth";
import { safeCallbackUrl } from "@/lib/auth/redirect";
import { isEmailLoginEnabled, isOAuthConfigured, type OAuthProvider } from "@/lib/env";

function loginErrorUrl(code: string, callbackUrl: string): string {
  const url = new URL("/login", "http://localhost");
  url.searchParams.set("error", code);
  url.searchParams.set("callbackUrl", callbackUrl);
  return `${url.pathname}${url.search}`;
}

/** Shared OAuth action for Google, Facebook and GitHub. */
async function oauthSignIn(provider: OAuthProvider, formData: FormData) {
  const redirectTo = safeCallbackUrl(formData.get("callbackUrl"));
  if (!isOAuthConfigured(provider)) {
    redirect(loginErrorUrl("Configuration", redirectTo));
  }
  try {
    // Throws a redirect to the provider — that's normal, Next.js handles it.
    await signIn(provider, { redirectTo });
  } catch (error) {
    if (error instanceof AuthError) {
      redirect(loginErrorUrl("OAuthSignin", redirectTo));
    }
    throw error;
  }
}

/** "Continue with Google" button. */
export async function signInWithGoogle(formData: FormData) {
  await oauthSignIn("google", formData);
}

/** "Continue with Facebook" button. */
export async function signInWithFacebook(formData: FormData) {
  await oauthSignIn("facebook", formData);
}

/** "Continue with GitHub" button. */
export async function signInWithGithub(formData: FormData) {
  await oauthSignIn("github", formData);
}

export type EmailFormState = { status: "idle" | "error"; message?: string };

const emailSchema = z.email("Please enter a valid email address.").max(254);

/** Email magic-link form (only shown when Resend is configured). */
export async function signInWithEmail(_prev: EmailFormState, formData: FormData): Promise<EmailFormState> {
  if (!isEmailLoginEnabled()) {
    return { status: "error", message: "Email sign-in is not enabled yet. Please use an OAuth option." };
  }
  const parsed = emailSchema.safeParse(String(formData.get("email") ?? "").trim());
  if (!parsed.success) return { status: "error", message: parsed.error.issues[0]?.message };

  try {
    await signIn("resend", { email: parsed.data, redirectTo: safeCallbackUrl(formData.get("callbackUrl")) });
    return { status: "idle" };
  } catch (error) {
    // AuthError = a real problem. Anything else is Next's redirect → rethrow it.
    if (error instanceof AuthError) {
      return { status: "error", message: "We couldn't send the email. Please try again in a minute." };
    }
    throw error;
  }
}

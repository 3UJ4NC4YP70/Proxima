"use server";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { signIn } from "@/auth";
import { safeCallbackUrl } from "@/lib/auth/redirect";
import { isOAuthConfigured, type OAuthProvider } from "@/lib/env";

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

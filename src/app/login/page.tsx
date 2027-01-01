/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { WarningCircle } from "@phosphor-icons/react/ssr";
import type { Metadata } from "next";
import Link from "next/link";
import { ApertureMark } from "@/components/brand/aperture-mark";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { safeCallbackUrl } from "@/lib/auth/redirect";
import { site } from "@/lib/site";
import { GithubSignIn, GoogleSignIn } from "./login-buttons";

export const metadata: Metadata = {
  title: "Sign in",
  description: `Sign in to ${site.name}.`,
  robots: { index: false },
};

/** Friendly text for Auth.js error codes (they arrive as ?error=Code). */
const ERROR_MESSAGES: Record<string, string> = {
  AccessDenied:
    "Access was denied. If the provider's OAuth app is in Testing mode, only added test users can sign in.",
  OAuthAccountNotLinked:
    "This email is already connected to a different sign-in method. Use that one instead.",
  Configuration:
    "That sign-in method isn't set up yet. Add its OAuth Client ID and Secret in Vercel, then redeploy — or use another method below.",
  OAuthSignin: "Couldn't start sign-in with that provider. Please try again or choose another method.",
  OAuthCallbackError: "Sign-in was cancelled or failed. Please try again.",
};
const DEFAULT_ERROR = "Something went wrong while signing in. Please try again.";

/**
 * Sign in.
 *
 * Two panels, not one centred card: the left states what the product is (with
 * the aperture mark and three honest facts), the right is the only interactive
 * surface. On a phone the statement collapses to a header line so the buttons
 * stay above the fold.
 */
export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const params = await searchParams;
  const callbackUrl = safeCallbackUrl(params.callbackUrl);
  const errorCode = typeof params.error === "string" ? params.error : undefined;
  const errorMessage = errorCode ? (ERROR_MESSAGES[errorCode] ?? DEFAULT_ERROR) : undefined;

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden pt-safe pr-safe pb-safe pl-safe">
      <header className="relative z-10 flex items-center justify-between px-5 py-4 sm:px-8">
        <Logo />
        <ThemeToggle />
      </header>

      <main id="main" className="relative z-10 flex flex-1 items-center px-5 pb-14 sm:px-8">
        <div className="mx-auto grid w-full max-w-6xl grid-cols-12 items-center gap-x-10 gap-y-10">
          {/* Statement */}
          <div className="col-span-12 animate-fade-up lg:col-span-6">
            <div className="hidden lg:block">
              <ApertureMark size={72} className="text-fg" />
              <p className="measure mt-7 text-subtle">
                α centauri <span aria-hidden className="px-1.5 text-line-strong">/</span> {site.version}
              </p>
              <h1 className="display mt-4 max-w-[18ch] text-[clamp(2.4rem,4.4vw,3.6rem)] leading-[1.02] text-balance">
                One quiet place for the hard questions.
              </h1>
              <ul className="mt-8 max-w-[38ch] space-y-2.5 border-t border-line pt-6">
                {[
                  "Replies that stream as they are written",
                  "Your files, read in full and never stored",
                  "Chats saved to your account, on every device",
                ].map((fact) => (
                  <li key={fact} className="flex items-baseline gap-3 text-[13.5px] text-muted">
                    <span aria-hidden className="h-px w-4 shrink-0 translate-y-[-3px] bg-line-strong" />
                    {fact}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* The one interactive surface on this page. */}
          <div className="col-span-12 lg:col-span-6 lg:justify-self-end">
            <section
              aria-labelledby="login-title"
              className="w-full animate-scale-in raised rounded-xl p-6 sm:p-9 lg:max-w-md"
            >
              <p className="measure text-subtle">sign in</p>
              <h2
                id="login-title"
                className="mt-3 text-[clamp(1.35rem,4.6vw,1.75rem)] leading-tight font-semibold tracking-tight"
              >
                Welcome to <span className="uppercase tracking-[0.14em]">{site.name}</span>
              </h2>
              <p className="mt-2.5 text-[13.5px] leading-relaxed text-pretty text-muted">
                Sign in to save your chats and pick up where you left off on any device.
              </p>

              {errorMessage && (
                <div
                  role="alert"
                  className="mt-6 flex gap-3 rounded-lg border border-red-500/25 bg-red-500/10 p-3.5 text-[13px] font-medium text-red-700 dark:text-red-300"
                >
                  <WarningCircle weight="fill" className="mt-0.5 size-4 shrink-0" aria-hidden />
                  <span>{errorMessage}</span>
                </div>
              )}

              <div className="mt-7 flex flex-col gap-2.5">
                <GoogleSignIn callbackUrl={callbackUrl} />
                <GithubSignIn callbackUrl={callbackUrl} />
              </div>

              <p className="mt-7 text-[11.5px] leading-relaxed text-subtle">
                By continuing you agree to our{" "}
                <Link
                  href="/terms"
                  className="font-medium text-muted underline decoration-line-strong underline-offset-2 hover:text-fg"
                >
                  Terms
                </Link>{" "}
                and{" "}
                <Link
                  href="/privacy"
                  className="font-medium text-muted underline decoration-line-strong underline-offset-2 hover:text-fg"
                >
                  Privacy Policy
                </Link>
                .
              </p>
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}

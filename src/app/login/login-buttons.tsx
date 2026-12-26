"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { EnvelopeSimple } from "@phosphor-icons/react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { buttonClasses } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  signInWithEmail,
  signInWithFacebook,
  signInWithGithub,
  signInWithGoogle,
  type EmailFormState,
} from "./actions";

/** Official multi-colour Google "G" (required by Google's branding rules). */
function GoogleIcon() {
  return (
    <svg viewBox="0 0 48 48" className="size-5 shrink-0" aria-hidden>
      <path
        fill="#FFC107"
        d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z"
      />
      <path
        fill="#FF3D00"
        d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"
      />
      <path
        fill="#4CAF50"
        d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"
      />
      <path
        fill="#1976D2"
        d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z"
      />
    </svg>
  );
}

/** Official Facebook "f" in Facebook blue. */
function FacebookIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5 shrink-0" aria-hidden>
      <path
        fill="#1877F2"
        d="M24 12.07C24 5.41 18.63 0 12 0S0 5.41 0 12.07C0 18.1 4.39 23.1 10.13 24v-8.44H7.08v-3.49h3.05V9.41c0-3.02 1.79-4.69 4.53-4.69 1.31 0 2.68.24 2.68.24v2.97h-1.51c-1.49 0-1.96.93-1.96 1.89v2.25h3.33l-.53 3.49h-2.8V24C19.61 23.1 24 18.1 24 12.07z"
      />
    </svg>
  );
}

/** Official GitHub mark on GitHub's own dark surface. */
function GithubIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5 shrink-0" aria-hidden>
      <path
        fill="currentColor"
        d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.04-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.69 1.25 3.35.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.18-3.08-.12-.29-.51-1.46.11-3.04 0 0 .96-.31 3.15 1.18a10.9 10.9 0 0 1 5.74 0c2.19-1.49 3.15-1.18 3.15-1.18.62 1.58.23 2.75.11 3.04.74.8 1.18 1.83 1.18 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14 0 1.55-.01 2.79-.01 3.17 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z"
      />
    </svg>
  );
}

/** Shared OAuth button — keeps pending feedback and sizing identical. */
function OAuthSubmit({
  icon,
  label,
  pendingLabel,
  className,
}: {
  icon: React.ReactNode;
  label: string;
  pendingLabel: string;
  className: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className={buttonClasses({ size: "lg" }, `w-full ${className}`)}
    >
      {pending ? <Spinner label={pendingLabel} /> : icon}
      {pending ? pendingLabel : label}
    </button>
  );
}

export function GoogleSignIn({ callbackUrl }: { callbackUrl: string }) {
  return (
    <form action={signInWithGoogle}>
      <input type="hidden" name="callbackUrl" value={callbackUrl} />
      <OAuthSubmit
        icon={<GoogleIcon />}
        label="Continue with Google"
        pendingLabel="Opening Google…"
        className="bg-white text-slate-900 shadow-glow dark:bg-white"
      />
    </form>
  );
}

export function FacebookSignIn({ callbackUrl }: { callbackUrl: string }) {
  return (
    <form action={signInWithFacebook}>
      <input type="hidden" name="callbackUrl" value={callbackUrl} />
      <OAuthSubmit
        icon={<FacebookIcon />}
        label="Continue with Facebook"
        pendingLabel="Opening Facebook…"
        className="bg-[#1877F2] text-white shadow-glow"
      />
    </form>
  );
}

export function GithubSignIn({ callbackUrl }: { callbackUrl: string }) {
  return (
    <form action={signInWithGithub}>
      <input type="hidden" name="callbackUrl" value={callbackUrl} />
      <OAuthSubmit
        icon={<GithubIcon />}
        label="Continue with GitHub"
        pendingLabel="Opening GitHub…"
        className="bg-[#24292f] text-white shadow-glow"
      />
    </form>
  );
}

function EmailSubmit() {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      disabled={pending}
      aria-busy={pending}
      className={buttonClasses({ variant: "secondary", size: "lg" }, "w-full")}
    >
      {pending ? (
        <Spinner label="Sending link" />
      ) : (
        <EnvelopeSimple weight="bold" className="size-5" aria-hidden />
      )}
      {pending ? "Sending…" : "Email me a sign-in link"}
    </button>
  );
}

const initialEmailState: EmailFormState = { status: "idle" };

/** Shown only when AUTH_RESEND_KEY + AUTH_EMAIL_FROM are set. */
export function EmailSignIn({ callbackUrl }: { callbackUrl: string }) {
  const [state, action] = useActionState(signInWithEmail, initialEmailState);
  return (
    <form action={action} className="flex flex-col gap-3" noValidate>
      <input type="hidden" name="callbackUrl" value={callbackUrl} />
      <label htmlFor="email" className="sr-only">
        Email address
      </label>
      <input
        id="email"
        name="email"
        type="email"
        inputMode="email"
        autoComplete="email"
        required
        placeholder="you@example.com"
        aria-invalid={state.status === "error"}
        aria-describedby={state.status === "error" ? "email-error" : undefined}
        className="tap w-full rounded-2xl border border-line bg-surface-hover px-4 py-3.5 text-base font-semibold transition-[border-color,background-color] duration-300 ease-premium placeholder:text-subtle focus:border-line-strong focus:outline-none"
      />
      {state.status === "error" && (
        <p id="email-error" role="alert" className="text-sm font-semibold text-red-600 dark:text-red-400">
          {state.message}
        </p>
      )}
      <EmailSubmit />
    </form>
  );
}

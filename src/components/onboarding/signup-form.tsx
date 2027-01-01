"use client";
/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/

import { ArrowLeft, Check, CaretRight, PencilSimple } from "@phosphor-icons/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { api } from "@/lib/chat/client/api";
import type { Profile } from "@/lib/chat/types";
import { formatLegalDate } from "@/lib/legal";
import {
  ONBOARDING,
  TERMS_VERSION,
  validateOnboarding,
  type OnboardingErrors,
} from "@/lib/onboarding";

type Step = "details" | "confirm";

function splitName(full: string | null): { first: string; last: string } {
  const parts = (full ?? "").trim().split(/\s+/);
  return { first: parts[0] ?? "", last: parts.slice(1).join(" ") };
}

/**
 * New-user sign-up, styled like a social sign-in form: first name, last name,
 * age and required Terms acceptance, then a confirmation step before saving
 * the profile to the account. Both steps live on /welcome so it works cleanly
 * on small phones (no cramped modal).
 */
export function SignupForm({ profile }: { profile: Profile }) {
  const router = useRouter();
  const initial = splitName(profile.displayName ?? profile.name);
  const [step, setStep] = useState<Step>("details");
  const [firstName, setFirstName] = useState(initial.first);
  const [lastName, setLastName] = useState(initial.last);
  const [age, setAge] = useState(profile.age ? String(profile.age) : "");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [errors, setErrors] = useState<OnboardingErrors>({});
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submitDetails = (event: React.FormEvent) => {
    event.preventDefault();
    const nextErrors = validateOnboarding({ firstName, lastName, age, termsAccepted });
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length === 0) setStep("confirm");
  };

  const finish = async () => {
    setSaving(true);
    setSubmitError(null);
    try {
      await api.updateProfile({
        firstName: firstName.trim(),
        lastName: lastName.trim(),
        age: Number(age),
        termsAccepted: true,
        termsVersion: TERMS_VERSION,
        completeOnboarding: true,
      });
      router.replace("/app");
      router.refresh();
    } catch (error) {
      setSubmitError((error as Error).message || "Couldn't save your profile. Please try again.");
      setSaving(false);
    }
  };

  if (step === "confirm") {
    return (
      <div className="flex flex-col gap-6">
        <div>
          <p className="font-mono text-[11px] font-bold tracking-[0.25em] text-subtle uppercase">
            Step 2 of 2
          </p>
          <h2 id="welcome-title" className="mt-2 text-2xl font-black tracking-tight">
            Confirm your details
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            This is how {profile.name ? "your account" : "PROXIMA"} will know you. You can change it
            later in Settings.
          </p>
        </div>

        {submitError && (
          <p role="alert" className="rounded-2xl border border-red-500/20 bg-red-500/10 p-3 text-sm font-semibold text-red-600 dark:text-red-300">
            {submitError}
          </p>
        )}

        <dl className="flex flex-col divide-y divide-line rounded-2xl border border-line bg-surface-hover/60">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div>
              <dt className="text-[11px] font-extrabold tracking-[0.2em] text-subtle uppercase">Name</dt>
              <dd className="mt-0.5 text-sm font-bold">
                {[firstName.trim(), lastName.trim()].filter(Boolean).join(" ")}
              </dd>
            </div>
            <Button variant="ghost" size="icon" onClick={() => setStep("details")} aria-label="Edit name and age">
              <PencilSimple weight="bold" className="size-4" aria-hidden />
            </Button>
          </div>
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <div>
              <dt className="text-[11px] font-extrabold tracking-[0.2em] text-subtle uppercase">Age</dt>
              <dd className="mt-0.5 text-sm font-bold">{age}</dd>
            </div>
          </div>
          <div className="px-4 py-3">
            <dt className="text-[11px] font-extrabold tracking-[0.2em] text-subtle uppercase">
              Terms &amp; Privacy
            </dt>
            <dd className="mt-1 flex items-center gap-2 text-sm font-semibold text-muted">
              <Check weight="bold" className="size-4 shrink-0 text-emerald-500" aria-hidden />
              Accepted (Terms updated {formatLegalDate(TERMS_VERSION)})
            </dd>
          </div>
        </dl>

        <div className="flex flex-col gap-2.5">
          <Button
            size="lg"
            className="w-full"
            onClick={() => void finish()}
            disabled={saving}
            aria-busy={saving}
          >
            {saving ? <Spinner label="Saving your profile" /> : null}
            {saving ? "Setting up your account…" : "Start chatting"}
            {!saving && <CaretRight weight="bold" className="size-4" aria-hidden />}
          </Button>
          <Button variant="ghost" onClick={() => setStep("details")} disabled={saving}>
            <ArrowLeft weight="bold" className="size-4" aria-hidden />
            Back
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submitDetails} noValidate className="flex flex-col gap-5">
      <div>
        <p className="font-mono text-[11px] font-bold tracking-[0.25em] text-subtle uppercase">
          Step 1 of 2
        </p>
        <h2 id="welcome-title" className="mt-2 text-2xl font-black tracking-tight">
          Create your profile
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted">
          Tell us a little about yourself so PROXIMA can greet you properly.
        </p>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="signup-first" className="text-xs font-extrabold tracking-[0.2em] text-muted uppercase">
            First name
          </label>
          <input
            id="signup-first"
            value={firstName}
            onChange={(e) => setFirstName(e.target.value)}
            maxLength={ONBOARDING.firstNameMax}
            autoComplete="given-name"
            placeholder="First name"
            aria-invalid={!!errors.firstName || undefined}
            aria-describedby={errors.firstName ? "signup-first-error" : undefined}
            className="input"
          />
          {errors.firstName && (
            <p id="signup-first-error" className="text-xs font-semibold text-red-500">
              {errors.firstName}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="signup-last" className="text-xs font-extrabold tracking-[0.2em] text-muted uppercase">
            Last name <span className="normal-case tracking-normal text-subtle">(optional)</span>
          </label>
          <input
            id="signup-last"
            value={lastName}
            onChange={(e) => setLastName(e.target.value)}
            maxLength={ONBOARDING.lastNameMax}
            autoComplete="family-name"
            placeholder="Last name"
            aria-invalid={!!errors.lastName || undefined}
            aria-describedby={errors.lastName ? "signup-last-error" : undefined}
            className="input"
          />
          {errors.lastName && (
            <p id="signup-last-error" className="text-xs font-semibold text-red-500">
              {errors.lastName}
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="signup-age" className="text-xs font-extrabold tracking-[0.2em] text-muted uppercase">
          Age
        </label>
        <input
          id="signup-age"
          value={age}
          onChange={(e) => setAge(e.target.value.replace(/\D/g, "").slice(0, 3))}
          inputMode="numeric"
          autoComplete="off"
          placeholder="Your age"
          aria-invalid={!!errors.age || undefined}
          aria-describedby={errors.age ? "signup-age-error" : "signup-age-hint"}
          className="input"
        />
        {errors.age ? (
          <p id="signup-age-error" className="text-xs font-semibold text-red-500">
            {errors.age}
          </p>
        ) : (
          <p id="signup-age-hint" className="text-xs text-subtle">
            You must be at least {ONBOARDING.minAge} to create an account.
          </p>
        )}
      </div>

      <div className="flex flex-col gap-1.5">
        <label className="flex cursor-pointer items-start gap-3 rounded-2xl border border-line bg-surface-hover/60 p-3.5 text-sm leading-relaxed">
          <input
            type="checkbox"
            checked={termsAccepted}
            onChange={(e) => setTermsAccepted(e.target.checked)}
            aria-invalid={!!errors.terms || undefined}
            aria-describedby={errors.terms ? "signup-terms-error" : undefined}
            className="mt-0.5 size-5 shrink-0 accent-current"
          />
          <span>
            I agree to the{" "}
            <Link
              href="/terms"
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold underline underline-offset-2 hover:text-fg"
            >
              Terms of Use
            </Link>{" "}
            and{" "}
            <Link
              href="/privacy"
              target="_blank"
              rel="noopener noreferrer"
              className="font-bold underline underline-offset-2 hover:text-fg"
            >
              Privacy Policy
            </Link>
            .
          </span>
        </label>
        {errors.terms && (
          <p id="signup-terms-error" className="text-xs font-semibold text-red-500">
            {errors.terms}
          </p>
        )}
      </div>

      <Button type="submit" size="lg" className="w-full">
        Continue
        <CaretRight weight="bold" className="size-4" aria-hidden />
      </Button>
    </form>
  );
}

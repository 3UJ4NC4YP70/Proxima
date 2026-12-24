/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Logo } from "@/components/brand/logo";
import { SignupForm } from "@/components/onboarding/signup-form";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { requireUser, toProfile } from "@/lib/auth/session";
import { site } from "@/lib/site";

export const metadata: Metadata = {
  title: "Create your profile",
  description: `Finish setting up your ${site.name} account.`,
  robots: { index: false },
};

/** Signed-in new users complete their profile here before entering chat. */
export default async function WelcomePage() {
  const user = await requireUser("/welcome");
  if (user.onboardedAt !== null) redirect("/app");

  return (
    <div className="relative flex min-h-dvh flex-col overflow-hidden pt-safe pr-safe pb-safe pl-safe">
      <div
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-1/2 size-[70vmax] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,var(--glow)_0%,transparent_65%)]"
      />

      <header className="relative z-10 flex items-center justify-between px-5 py-4 sm:px-8">
        <Logo />
        <ThemeToggle />
      </header>

      <main id="main" className="relative z-10 flex flex-1 items-center justify-center px-5 pb-16">
        {/* The ONE backdrop-blur surface on this page. */}
        <section
          aria-labelledby="welcome-title"
          className="w-full max-w-md animate-scale-in rounded-3xl glass p-6 sm:p-9"
        >
          <p className="font-mono text-[11px] font-bold tracking-[0.3em] text-subtle uppercase">
            Welcome to {site.name}
          </p>
          <SignupForm profile={toProfile(user)} />
        </section>
      </main>
    </div>
  );
}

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
      <header className="relative z-10 flex items-center justify-between px-5 py-4 sm:px-8">
        <Logo />
        <ThemeToggle />
      </header>

      <main id="main" className="relative z-10 flex flex-1 items-center justify-center px-5 pb-16">
        {/* The ONE backdrop-blur surface on this page. */}
        <section
          aria-labelledby="welcome-title"
          className="w-full max-w-md animate-scale-in raised rounded-xl p-6 sm:p-9"
        >
          <p className="measure text-subtle">welcome to</p>
          <h1 className="display mt-2 mb-6 text-[clamp(1.9rem,6vw,2.6rem)] leading-none">{site.name}</h1>
          <SignupForm profile={toProfile(user)} />
        </section>
      </main>
    </div>
  );
}

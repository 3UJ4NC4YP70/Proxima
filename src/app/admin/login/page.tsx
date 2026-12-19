/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Logo } from "@/components/brand/logo";
import { ThemeToggle } from "@/components/theme/theme-toggle";
import { getAdminIdentity } from "@/lib/admin/guard";
import { safeCallbackUrl } from "@/lib/auth/redirect";
import { site } from "@/lib/site";
import { AdminLoginForm } from "./login-form";

export const metadata: Metadata = {
  title: "Administrator sign in",
  description: "Restricted area — PROXIMA administrators only.",
  robots: { index: false, follow: false },
};

/** Dedicated admin sign-in. Password credentials, rate-limited, server-verified. */
export default async function AdminLoginPage({ searchParams }: PageProps<"/admin/login">) {
  const params = await searchParams;
  // Already an admin? Skip the form.
  const admin = await getAdminIdentity();
  if (admin) redirect("/admin");

  const callbackUrl = safeCallbackUrl(params.callbackUrl, "/admin");

  return (
    <div className="relative flex min-h-dvh flex-col pt-safe pr-safe pb-safe pl-safe">
      <header className="relative z-10 flex items-center justify-between px-5 py-4 sm:px-8">
        <Logo />
        <ThemeToggle />
      </header>

      <main id="main" className="relative z-10 flex flex-1 items-center justify-center px-5 pb-16">
        <section
          aria-labelledby="admin-login-title"
          className="w-full max-w-md animate-scale-in rounded-2xl glass p-7 sm:p-9"
        >
          <p className="font-mono text-[11px] font-semibold tracking-[0.3em] text-subtle uppercase">
            Restricted area
          </p>
          <h1 id="admin-login-title" className="mt-3 text-2xl font-bold tracking-tight sm:text-3xl">
            Administrator sign in
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-muted">
            This account is protected by its own password. Regular {site.name} accounts sign in
            through the <Link href="/login" className="font-semibold text-fg underline underline-offset-2">main login page</Link>.
          </p>

          <AdminLoginForm callbackUrl={callbackUrl} />
        </section>
      </main>

      <footer className="relative z-10 px-5 py-4 text-center text-xs text-subtle sm:px-8">
        © {new Date().getFullYear()} {site.name} · {site.developer}
      </footer>
    </div>
  );
}

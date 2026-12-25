/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { Logo } from "@/components/brand/logo";
import { ThemeMenu } from "@/components/theme/theme-menu";
import { ButtonLink } from "@/components/ui/button";
import { MobileNav } from "./home-motion";
import { NAV } from "./nav";

/** Lightweight editorial header for the public homepage. */
export function SiteHeader() {
  return (
    <header data-header className="px-header animate-fade-up fixed inset-x-0 top-0 z-50 pt-safe">
      <div className="px-wrap flex h-18 items-center justify-between gap-4">
        <Logo />

        <nav aria-label="Sections" className="hidden md:block">
          <ul className="flex items-center gap-8">
            {NAV.map((item) => (
              <li key={item.href}>
                <a href={item.href} className="px-navlink py-2">
                  {item.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex items-center gap-3 sm:gap-4">
          <ButtonLink
            href="/login"
            variant="ghost"
            className="hidden px-2 text-sm font-semibold text-muted hover:text-fg sm:inline-flex"
          >
            Sign in
          </ButtonLink>
          <ThemeMenu syncAccount={false} />
          <ButtonLink href="/app" className="hidden px-4 py-2 text-sm min-[420px]:inline-flex">
            Open app
          </ButtonLink>
          <MobileNav />
        </div>
      </div>
    </header>
  );
}

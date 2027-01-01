/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { Logo } from "@/components/brand/logo";
import { ThemeMenu } from "@/components/theme/theme-menu";
import Link from "next/link";
import { site } from "@/lib/site";

export const NAV = [
  { href: "#capabilities", label: "Capabilities" },
  { href: "#how", label: "Protocol" },
  { href: "#demo", label: "Live demo" },
  { href: "#faq", label: "FAQ" },
] as const;

/**
 * The landing header.
 *
 * At the top of the page it is nothing but a hairline-thin rule of type over
 * the scene — the instrument is the first thing you see, not a toolbar. After
 * the first scroll (`data-scrolled`, set by LandingEffects) it settles into a
 * near-opaque plate with a single hairline. This is the only translucent
 * surface on the page: one blur, never animated, never stacked.
 */
export function SiteHeader() {
  return (
    <header data-header className="group fixed inset-x-0 top-0 z-50 pt-safe">
      <div className="mx-auto max-w-[1240px] px-4 sm:px-7">
        <div className="flex h-16 items-center justify-between gap-3 border-b border-transparent transition-[background-color,border-color] duration-500 ease-premium group-data-scrolled:border-line group-data-scrolled:bg-[color-mix(in_srgb,var(--bg)_88%,transparent)] group-data-scrolled:backdrop-blur-md">
          <Logo />

          <nav aria-label="Sections" className="hidden lg:block">
            <ul className="flex items-center gap-1">
              {NAV.map((item) => (
                <li key={item.href}>
                  <a
                    href={item.href}
                    className="inline-flex tap items-center rounded-md px-3 text-[13px] font-medium whitespace-nowrap text-muted transition-colors duration-200 hover:text-fg data-[current]:text-fg"
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="flex items-center gap-1 sm:gap-2">
            <Link
              href="/login"
              className="hidden tap items-center px-2 text-[13px] font-medium text-muted transition-colors duration-200 hover:text-fg sm:inline-flex"
            >
              Sign in
            </Link>
            <ThemeMenu syncAccount={false} />
            <Link
              href="/app"
              className="inline-flex tap items-center rounded-md bg-inverse px-3.5 text-[13px] font-semibold whitespace-nowrap text-on-inverse transition-opacity duration-200 hover:opacity-90"
            >
              Open {site.shortName}
            </Link>
          </div>
        </div>
      </div>
    </header>
  );
}

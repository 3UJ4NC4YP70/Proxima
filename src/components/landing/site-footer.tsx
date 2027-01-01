/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { ArrowRight, ArrowUpRight } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { site } from "@/lib/site";
import { NAV } from "./site-header";

/**
 * The close. A serif invitation on the left, the site's reference index on the
 * right, then the wordmark set as a plate at the very bottom edge — cropped by
 * the page, the way a title sits on a film poster.
 */
export function SiteFooter() {
  return (
    <footer className="relative overflow-hidden border-t border-line pb-safe">
      <div className="mx-auto max-w-[1240px] px-6 pt-24 sm:px-10">
        <div className="grid grid-cols-12 items-start gap-x-8 gap-y-12 pb-20">
          <div className="col-span-12 lg:col-span-7">
            <h2 className="display max-w-[18ch] text-[clamp(2.4rem,6vw,4.2rem)] leading-[0.98] text-balance">
              Ask your first question.
            </h2>
            <p className="mt-5 max-w-[44ch] text-[15px] leading-[1.7] text-muted">
              Sign in with Google and start a conversation in seconds — the demo above still needs
              nothing at all.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-6">
              <Link
                href="/app"
                data-aperture-pulse
                className="group inline-flex tap items-center gap-3 rounded-md bg-inverse px-5 py-3.5 text-sm font-semibold tracking-tight text-on-inverse transition-[transform,opacity] duration-300 ease-premium hover:-translate-y-0.5"
              >
                Open {site.shortName}
                <ArrowRight
                  weight="bold"
                  className="size-4 transition-transform duration-300 ease-premium group-hover:translate-x-1"
                  aria-hidden
                />
              </Link>
              <Link
                href="/login"
                className="border-b border-line-strong pb-1 text-sm font-medium text-muted transition-colors duration-300 hover:border-fg hover:text-fg"
              >
                Sign in
              </Link>
            </div>
          </div>

          <nav aria-label="Footer" className="col-span-12 lg:col-span-5">
            <div className="grid grid-cols-2 gap-x-8 gap-y-8 sm:grid-cols-3">
              <div>
                <p className="measure mb-3 text-subtle">Sections</p>
                <ul className="space-y-2.5">
                  {NAV.map((item) => (
                    <li key={item.href}>
                      <a
                        href={item.href}
                        className="text-[13.5px] font-medium text-muted transition-colors duration-300 hover:text-fg"
                      >
                        {item.label}
                      </a>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="measure mb-3 text-subtle">Product</p>
                <ul className="space-y-2.5">
                  <li>
                    <Link
                      href="/app"
                      className="text-[13.5px] font-medium text-muted transition-colors duration-300 hover:text-fg"
                    >
                      Workspace
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/skills"
                      className="text-[13.5px] font-medium text-muted transition-colors duration-300 hover:text-fg"
                    >
                      Skills
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/settings"
                      className="text-[13.5px] font-medium text-muted transition-colors duration-300 hover:text-fg"
                    >
                      Settings
                    </Link>
                  </li>
                </ul>
              </div>
              <div>
                <p className="measure mb-3 text-subtle">Elsewhere</p>
                <ul className="space-y-2.5">
                  <li>
                    <a
                      href={site.links.facebook}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-[13.5px] font-medium text-muted transition-colors duration-300 hover:text-fg"
                    >
                      Developer
                      <ArrowUpRight weight="bold" className="size-3" aria-hidden />
                      <span className="sr-only">(Facebook, opens in a new tab)</span>
                    </a>
                  </li>
                  <li>
                    <Link
                      href="/privacy"
                      className="text-[13.5px] font-medium text-muted transition-colors duration-300 hover:text-fg"
                    >
                      Privacy
                    </Link>
                  </li>
                  <li>
                    <Link
                      href="/terms"
                      className="text-[13.5px] font-medium text-muted transition-colors duration-300 hover:text-fg"
                    >
                      Terms
                    </Link>
                  </li>
                </ul>
              </div>
            </div>
          </nav>
        </div>

        <div className="flex flex-col items-start justify-between gap-3 border-t border-line py-6 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <Logo />
            <p className="measure text-subtle">{site.version}</p>
          </div>
          <p className="measure text-subtle">
            © {new Date().getFullYear()} · designed &amp; built by {site.developer}
          </p>
        </div>
      </div>

      {/*
        The wordmark plate: display serif, cropped by the bottom edge. Decorative
        (aria-hidden) so it never competes with the real page title for a screen
        reader, and drawn as text so it stays crisp at any density.
      */}
      <div aria-hidden className="relative -mb-[0.28em] select-none">
        <p className="display mx-auto max-w-[1240px] px-6 text-center text-[clamp(5rem,20vw,17rem)] leading-[0.78] text-fg opacity-[0.07] sm:px-10">
          {site.shortName}
        </p>
      </div>
    </footer>
  );
}

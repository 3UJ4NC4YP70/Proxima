/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { ArrowUpRight } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { site } from "@/lib/site";
import { NAV } from "./nav";

/** Quiet footer — a natural extension of the homepage rather than a second event. */
export function SiteFooter() {
  return (
    <footer className="px-footer">
      <div className="px-wrap">
        <div className="px-footer-grid">
          <div className="max-w-sm">
            <Logo />
            <p className="mt-3 text-sm leading-relaxed text-muted">
              {site.tagline} — code, files and long questions, answered plainly.
            </p>
          </div>

          <nav aria-label="Footer" className="px-footer-links">
            {NAV.map((item) => (
              <a key={item.href} href={item.href}>
                {item.label}
              </a>
            ))}
            <Link href="/login">Sign in</Link>
            <a href={site.links.facebook} target="_blank" rel="noopener noreferrer">
              Developer <ArrowUpRight weight="bold" className="inline size-3" aria-hidden />
              <span className="sr-only">(Facebook, opens in a new tab)</span>
            </a>
          </nav>
        </div>

        <div className="px-footer-meta">
          <p>
            © {new Date().getFullYear()} {site.name} · by {site.developer}
          </p>
          <div className="flex items-center gap-4">
            <Link href="/privacy" className="rounded-sm hover:text-fg">
              Privacy
            </Link>
            <Link href="/terms" className="rounded-sm hover:text-fg">
              Terms
            </Link>
            <span>{site.version}</span>
          </div>
        </div>
      </div>
    </footer>
  );
}

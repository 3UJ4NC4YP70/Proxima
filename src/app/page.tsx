/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import type { Metadata } from "next";
import { Faq } from "@/components/landing/faq";
import { DeferredLiveDemo } from "@/components/landing/deferred-live-demo";
import { Hero } from "@/components/landing/hero";
import { HowItWorks } from "@/components/landing/how-it-works";
import { DeferredLandingEffects } from "@/components/landing/deferred-landing-effects";
import { ScrollFx } from "@/components/landing/scroll-fx";
import { MotionProvider } from "@/components/motion/motion-provider";
import { SiteFooter } from "@/components/landing/site-footer";
import { SiteHeader } from "@/components/landing/site-header";
import { Skills } from "@/components/landing/skills";
import { site } from "@/lib/site";
import "./home.css";

export const metadata: Metadata = { alternates: { canonical: "/" } };

/** Tells Google what PROXIMA is (structured data). */
const jsonLd = {
  "@context": "https://schema.org",
  "@type": "WebApplication",
  name: site.name,
  alternateName: site.shortName,
  description: site.description,
  url: site.url,
  applicationCategory: "ProductivityApplication",
  operatingSystem: "Any (web browser)",
  author: { "@type": "Person", name: site.developer, url: site.links.facebook },
};

/**
 * The PROXIMA landing page.
 * Static (built once, served instantly). Only the theme button and the motion
 * effects ship JavaScript up front; the live demo's chunk loads when you
 * approach it.
 */
export default function Home() {
  return (
    <MotionProvider>
      <div className="px-home relative overflow-x-clip pr-safe pl-safe">
        <script
          type="application/ld+json"
          // Safe: our own constant data; "<" is escaped so it can't close the tag.
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
        />
        <SiteHeader />
        <main id="main">
          <Hero />
          <Skills />
          <HowItWorks />
          {/* One centred block: no carousel, no sideways slider — the demo sits
              in the middle of the viewport when you reach it. */}
          <section
            id="demo"
            aria-labelledby="demo-title"
            className="px-section flex min-h-[100svh] flex-col justify-center px-4 sm:px-8"
          >
            <div data-reveal className="mx-auto max-w-4xl text-center">
              <p className="px-eyebrow justify-center">Live demo</p>
              <h2 id="demo-title" className="px-title">
                Try it <em>right now.</em>
              </h2>
              <p className="px-lead mx-auto text-center">
                A real conversation with the live engine — no account needed, nothing saved.
              </p>
            </div>
            <div data-reveal className="px-demo-shell mx-auto mt-10 w-full max-w-4xl">
              <div className="px-demo-inner">
                {/* The demo's code and JavaScript wait until it is near the screen. */}
                <DeferredLiveDemo />
              </div>
            </div>
          </section>
          <Faq />
        </main>
        <SiteFooter />
        <DeferredLandingEffects />
        <ScrollFx />
      </div>
    </MotionProvider>
  );
}

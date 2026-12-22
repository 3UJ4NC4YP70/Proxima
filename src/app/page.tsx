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
import { SectionHeading } from "@/components/landing/magnetic";
import { Modes } from "@/components/landing/modes";
import { Agents } from "@/components/landing/agents";
import { Models } from "@/components/landing/models";
import { ProductIntro } from "@/components/landing/product-intro";
import { ScrollFx } from "@/components/landing/scroll-fx";
import { MotionProvider } from "@/components/motion/motion-provider";
import { SiteFooter } from "@/components/landing/site-footer";
import { SiteHeader } from "@/components/landing/site-header";
import { Skills } from "@/components/landing/skills";
import { Tools } from "@/components/landing/tools";
import { Workspace } from "@/components/landing/workspace";
import { LIMITS } from "@/lib/limits";
import { site } from "@/lib/site";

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
 * effects ship JavaScript up front; the interactive previews and the live
 * demo's chunks load as you approach them.
 */
export default function Home() {
  return (
    <MotionProvider>
      <div className="relative overflow-x-clip pr-safe pl-safe">
        <script
          type="application/ld+json"
          // Safe: our own constant data; "<" is escaped so it can't close the tag.
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
        />
        <SiteHeader />
        <main id="main">
          <Hero />
          <ProductIntro />
          <Skills />
          <Workspace />
          <Modes />
          <Agents />
          <Models />
          <Tools />
          <HowItWorks />
          {/* One centred block: no carousel, no sideways slider — the demo sits
              in the middle of the viewport when you reach it. */}
          <section
            id="demo"
            aria-labelledby="demo-title"
            className="flex min-h-[100svh] flex-col justify-center px-4 py-24 sm:px-8 sm:py-32"
          >
            <SectionHeading
              id="demo-title"
              eyebrow="Live demo"
              title="Try it right now."
              text={`A real conversation with the live engine — no account needed, nothing saved. ${LIMITS.demoMessageMax} characters a message, five messages a minute.`}
            />
            <div data-reveal className="mt-12">
              {/* The demo's code and JavaScript wait until it is near the screen. */}
              <DeferredLiveDemo />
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

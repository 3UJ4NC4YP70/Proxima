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
import { SectionMark } from "@/components/landing/section-mark";
import { ScrollFx } from "@/components/landing/scroll-fx";
import { StarfieldStage } from "@/components/landing/starfield-stage";
import { MotionProvider } from "@/components/motion/motion-provider";
import { SiteFooter } from "@/components/landing/site-footer";
import { SiteHeader } from "@/components/landing/site-header";
import { Skills } from "@/components/landing/skills";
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
 *
 * Static (built once, served instantly). Only the theme button and the hero's
 * deferred effects ship JavaScript up front; the aperture mounts on idle and
 * the live demo's chunk loads when you approach it.
 *
 * The page is one continuous score: hero (instrument at rest) → capabilities
 * (a spec sheet) → protocol (a path) → demo (the instrument in your hands) →
 * questions → close. No section repeats another's shape.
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
        {/*
          The starfield is atmosphere: a fixed field of three.js stars behind
          the whole page (the product's namesake — the nearest star — present
          everywhere, not only in the hero's aperture). It is tier-gated and
          degrades to a CSS drawing, so it never blocks the page.
        */}
        <StarfieldStage />
        <div className="relative z-10">
          <SiteHeader />
          <main id="main">
            <Hero />
            <Skills />
            <HowItWorks />

            {/*
              The demo sits in the middle of the viewport when you reach it — one
              centred object, framed by a hairline and a mono caption so it reads
              as the product rather than as an embedded widget.
            */}
            <section
              id="demo"
              aria-labelledby="demo-title"
              className="flex min-h-[100svh] flex-col justify-center px-6 py-24 sm:px-10 sm:py-32"
            >
              <div className="ruled mx-auto w-full max-w-[1240px] px-0 sm:px-10">
                <SectionMark
                  index="03"
                  id="demo-title"
                  label="Live demo"
                  title="Use it before you sign in."
                  text="A real conversation with the live engine. Nothing is saved and no account is needed."
                  action={
                    <p className="measure hidden text-subtle sm:block">
                      <span className="mr-2 inline-block size-1.5 -translate-y-px rounded-full bg-[var(--accent)] align-middle" />
                      engine connected
                    </p>
                  }
                />
                <div data-reveal className="mt-12">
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
      </div>
    </MotionProvider>
  );
}

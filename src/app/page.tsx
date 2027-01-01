/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import type { Metadata } from "next";
import { Faq } from "@/components/landing/faq";
import { Hero } from "@/components/landing/hero";
import { HowItWorks } from "@/components/landing/how-it-works";
import { DeferredLandingEffects } from "@/components/landing/deferred-landing-effects";
import { ScrollFx } from "@/components/landing/scroll-fx";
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
 * Static (built once, served instantly). Only the theme button and the motion
 * effects ship JavaScript up front.
 */
export default function Home() {
  return (
    <MotionProvider>
      <div className="relative overflow-x-clip pr-safe pl-safe">
        {/* Film grain over the whole page (3% SVG noise, pointer-events none). */}
        <div aria-hidden className="noise-layer home-grain" />
        <script
          type="application/ld+json"
          // Safe: our own constant data; "<" is escaped so it can't close the tag.
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
        />
        <SiteHeader />
        <main id="main">
          <Hero />
          {/* One plain statement between the hero and the capabilities. Static
              text — no scroll-linked animation. */}
          <section aria-labelledby="manifesto-title" className="px-5 py-28 sm:px-8 sm:py-36">
            <h2
              id="manifesto-title"
              data-reveal
              className="mx-auto max-w-4xl text-center text-[clamp(1.55rem,4.4vw,2.9rem)] leading-[1.18] font-bold tracking-tight text-balance"
            >
              Most questions start small: an error you don&apos;t understand, a file you didn&apos;t
              write, a homework problem at midnight.
            </h2>
          </section>
          <Skills />
          <HowItWorks />
          <Faq />
        </main>
        <SiteFooter />
        <DeferredLandingEffects />
        <ScrollFx />
      </div>
    </MotionProvider>
  );
}

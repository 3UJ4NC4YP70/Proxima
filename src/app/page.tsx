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
import { ScrollManifesto } from "@/components/landing/scroll-manifesto";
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
          <ScrollManifesto />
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

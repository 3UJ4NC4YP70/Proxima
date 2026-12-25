/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import type { Metadata } from "next";
import { DeferredLandingEffects } from "@/components/landing/deferred-landing-effects";
import { Ethos } from "@/components/landing/ethos";
import { Faq } from "@/components/landing/faq";
import { FinalCta } from "@/components/landing/final-cta";
import { Hero } from "@/components/landing/hero";
import { HowItWorks } from "@/components/landing/how-it-works";
import { Philosophy } from "@/components/landing/philosophy";
import { ScrollFx } from "@/components/landing/scroll-fx";
import { SiteFooter } from "@/components/landing/site-footer";
import { SiteHeader } from "@/components/landing/site-header";
import { Skills } from "@/components/landing/skills";
import { MotionProvider } from "@/components/motion/motion-provider";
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
 * The PROXIMA public homepage.
 * Static (built once, served instantly). Framer Motion handles purposeful
 * entrances; the deferred effects file handles scroll reveals and nav state.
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
          <Philosophy />
          <Skills />
          <HowItWorks />
          <Ethos />
          <Faq />
          <FinalCta />
        </main>
        <SiteFooter />
        <DeferredLandingEffects />
        <ScrollFx />
      </div>
    </MotionProvider>
  );
}

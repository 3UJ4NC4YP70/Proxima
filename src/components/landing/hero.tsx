/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { ArrowDownRight, ArrowRight } from "@phosphor-icons/react/ssr";
import Link from "next/link";
import { ButtonLink } from "@/components/ui/button";
import { site } from "@/lib/site";
import { HeroEntrance, HeroHeadline, SoftParallax } from "./home-motion";

const LINES = ["Think brighter.", "Build faster."];

export function Hero() {
  return (
    <section aria-labelledby="hero-title" className="px-hero">
      <div aria-hidden className="px-ambient" />

      <div className="px-wrap">
        <div className="px-hero-grid">
          <div>
            <HeroEntrance delay={0.05}>
              <p className="px-label">
                <b>01</b>
                <span>{site.name} · {site.tagline}</span>
              </p>
            </HeroEntrance>

            <HeroHeadline id="hero-title" lines={LINES} className="px-hero-title" />

            <HeroEntrance delay={0.42}>
              <p className="px-hero-copy">
                A private assistant for code, files and long questions. It works in a real
                Linux workspace, edits real files, and shows each step as it happens.
              </p>

              <div className="px-hero-actions">
                <ButtonLink href="/app" className="px-action">
                  Open {site.shortName} <ArrowRight weight="bold" className="size-4" aria-hidden />
                </ButtonLink>
                <Link href="#skills" className="px-textlink">
                  What it does <ArrowDownRight weight="bold" className="size-3.5" aria-hidden />
                </Link>
              </div>
            </HeroEntrance>
          </div>

          <SoftParallax distance={14} className="px-colophon">
            <p>
              <strong>Designed &amp; built by</strong>
              {site.developer}
            </p>
            <p>
              <strong>Version</strong>
              {site.version}
            </p>
          </SoftParallax>
        </div>
      </div>
    </section>
  );
}

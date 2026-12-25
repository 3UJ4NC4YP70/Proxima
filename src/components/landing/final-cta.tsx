/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { ArrowRight } from "@phosphor-icons/react/ssr";
import { ButtonLink } from "@/components/ui/button";
import { Reveal } from "./home-motion";
import { site } from "@/lib/site";

export function FinalCta() {
  return (
    <section aria-labelledby="closing-title" className="px-band px-band--deep px-top-rule px-closing">
      <div className="px-wrap">
        <div className="px-closing-inner">
          <Reveal>
            <p className="px-label justify-center">
              <b>07</b>
              <span>Begin</span>
            </p>
            <h2 id="closing-title" className="px-display mt-5">
              Ask your first question.
            </h2>
            <p className="px-body mx-auto mt-4 text-center">
              Sign in with Google and start your first conversation in seconds.
            </p>
            <ButtonLink href="/app" className="px-action">
              Open {site.shortName} <ArrowRight weight="bold" className="size-4" aria-hidden />
            </ButtonLink>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

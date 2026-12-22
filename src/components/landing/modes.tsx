/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { DeferredModes } from "./deferred-modes";
import { SectionHeading } from "./magnetic";

/**
 * Response-modes section shell: heading server-rendered, the interactive
 * picker loads when the visitor approaches it (deferred-modes.tsx).
 */
export function Modes() {
  return (
    <section id="modes" aria-labelledby="modes-title" className="cv-auto px-5 py-24 sm:px-8 sm:py-32">
      <SectionHeading
        id="modes-title"
        eyebrow="Response modes"
        title="Four ways to answer, one chat."
        text="The same question gets a different shape depending on what you need — from a two-line reply to runnable code to a structured breakdown."
      />
      <div className="mt-12">
        <DeferredModes />
      </div>
    </section>
  );
}

/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { DeferredWorkspace } from "./deferred-workspace";
import { SectionHeading } from "./magnetic";

/**
 * Product-preview section shell. The heading and caption are server-rendered
 * (fast paint, indexable copy); the tab explorer itself is a client chunk
 * that only downloads once you scroll near it — see deferred-workspace.tsx.
 */
export function Workspace() {
  return (
    <section
      id="workspace"
      aria-labelledby="workspace-title"
      className="cv-auto relative overflow-hidden px-5 py-24 sm:px-8 sm:py-32"
    >
      {/* Ambient stage light behind the window */}
      <div
        aria-hidden
        className="pointer-events-none absolute top-1/2 left-1/2 -z-10 size-[80vmax] -translate-x-1/2 -translate-y-1/2 rounded-full bg-[radial-gradient(circle,color-mix(in_srgb,var(--accent)_12%,transparent)_0%,transparent_58%)] opacity-70"
      />

      <SectionHeading
        id="workspace-title"
        eyebrow="The workspace"
        title="One interface, four surfaces."
        text="The chat where answers stream in live, the skills that shape them, Image Studio for pictures, and a sandbox where your code actually runs — all behind one Google sign-in."
      />

      <div className="mt-10">
        <DeferredWorkspace />
      </div>

      <p
        data-reveal
        className="mx-auto mt-6 max-w-2xl text-center text-[13.5px] leading-relaxed text-subtle"
      >
        A picture of the real interface — the live version starts in the demo below, or in the app
        itself once you sign in.
      </p>
    </section>
  );
}

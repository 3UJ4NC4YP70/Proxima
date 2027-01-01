/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { site } from "@/lib/site";
import { SectionMark } from "./section-mark";

/**
 * The setup path, drawn as a protocol: a vertical rule with three stations.
 *
 * Deliberately *not* an even three-column row — the stations step in from the
 * left margin as they descend, which reads as a path rather than as a pitch.
 */
const STATIONS = [
  {
    title: "Sign in with Google",
    text: "One tap, no new password to remember. The live demo above needs no account at all.",
  },
  {
    title: `Tell ${site.shortName} about you`,
    text: "Your name, and how old you are, so an explanation lands at the right depth. Ten seconds, editable later.",
  },
  {
    title: "Ask the real question",
    text: "Replies stream in as they are written. Every conversation is saved to your account, on every device.",
  },
] as const;

export function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-title" className="cv-auto px-6 py-24 sm:px-10 sm:py-32">
      <div className="ruled mx-auto max-w-[1240px] px-0 sm:px-10">
        <SectionMark
          index="02"
          id="how-title"
          label="Protocol"
          title="From landing here to your first answer."
          text="Under a minute, and nothing to install."
        />

        <ol className="relative mt-16 border-t border-line">
          {/* The rule the stations sit on. */}
          <span
            aria-hidden
            className="absolute top-0 bottom-0 left-[15px] w-px bg-line sm:left-[23px]"
          />
          {STATIONS.map((station, i) => (
            <li
              key={station.title}
              className="group relative grid grid-cols-12 items-start gap-x-6 border-b border-line py-8 sm:py-10"
            >
              <div className="col-span-12 flex items-start gap-5 sm:col-span-9 sm:gap-8">
                <span className="relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full bg-bg sm:size-12">
                  <span className="measure text-subtle transition-colors duration-300 group-hover:text-[var(--accent-text)]">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                </span>
                <div className="min-w-0 pt-1">
                  <h3 className="text-[clamp(1.15rem,2.4vw,1.6rem)] leading-tight font-medium tracking-tight">
                    {station.title}
                  </h3>
                  <p className="mt-2.5 max-w-[54ch] text-[14.5px] leading-[1.7] text-pretty text-muted">
                    {station.text}
                  </p>
                </div>
              </div>
              <p className="measure col-span-12 mt-4 pl-13 text-subtle sm:col-span-3 sm:mt-2 sm:pl-0 sm:text-right">
                {i === 0 ? "one tap" : i === 1 ? "ten seconds" : "streams live"}
              </p>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

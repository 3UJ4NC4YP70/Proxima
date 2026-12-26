/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { Reveal } from "@/components/motion/primitives";
import { site } from "@/lib/site";

/**
 * What Proxima is, who it's for, and the numbers behind it — an editorial
 * two-column spread instead of another card grid: one big statement on the
 * left, three hairline-separated definitions on the right, and a mono spec
 * strip underneath.
 */
const DEFINITIONS = [
  {
    label: "What it is",
    text: "A streaming AI chat workspace with skills, voice, an image studio and an isolated code sandbox — one login, one conversation history, every device.",
  },
  {
    label: "Who it's for",
    text: "Developers debugging and reviewing code, students and researchers working through files and long questions, and anyone who wants one well-made tool instead of five.",
  },
  {
    label: "Why it's different",
    text: "Four answer modes instead of one generic voice, ten skills you control, replies that arrive word by word, and an optional agent that shows every step it took.",
  },
];

const SPECS = [
  { value: "4", label: "answer modes" },
  { value: "10", label: "built-in skills" },
  { value: "2", label: "providers, auto-fallback" },
  { value: "22", label: "built-in themes" },
  { value: "3×100", label: "KB files per message" },
];

export function ProductIntro() {
  return (
    <section
      id="product"
      aria-labelledby="product-title"
      className="cv-auto relative px-5 py-24 sm:px-8 sm:py-32"
    >
      <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,0.85fr)] lg:gap-16">
        {/* Statement */}
        <Reveal className="max-w-2xl">
          <p className="font-mono text-[11px] font-bold tracking-[0.25em] text-subtle uppercase">
            What {site.shortName} is
          </p>
          <h2
            id="product-title"
            className="mt-4 text-[clamp(2rem,5vw,3.4rem)] leading-[1.05] font-black tracking-tight text-balance"
          >
            One quiet place for work that used to live in{" "}
            <span className="text-gradient">five different tabs.</span>
          </h2>
          <p className="mt-5 max-w-xl text-base leading-relaxed text-pretty text-muted sm:text-lg">
            {site.shortName} is built around one idea: the answer should be the only thing you
            wait for. Attach the file, pick how carefully it should think, and read the reply as
            it streams. Keep it, export it, or hand the follow-up work to the agent — it runs in
            the same conversation, with the same context.
          </p>
          <p className="mt-4 max-w-xl text-base leading-relaxed text-pretty text-muted sm:text-lg">
            Nothing is shared between accounts, and every conversation can be exported or
            deleted from your settings.
          </p>
        </Reveal>

        {/* Definitions — hairline rows, not cards */}
        <div className="flex flex-col justify-center gap-0 self-center">
          {DEFINITIONS.map(({ label, text }, i) => (
            <Reveal
              key={label}
              delay={i * 0.08}
              className="border-t border-line py-6 first:border-t-0 first:pt-0 last:pb-0"
            >
              <p className="font-mono text-[11px] font-bold tracking-[0.2em] text-subtle uppercase">
                {label}
              </p>
              <p className="mt-2.5 text-[15px] leading-relaxed text-muted">{text}</p>
            </Reveal>
          ))}
        </div>
      </div>

      {/* Spec strip */}
      <Reveal
        delay={0.15}
        className="mx-auto mt-14 max-w-6xl overflow-hidden rounded-3xl glass px-4 py-5 sm:px-6"
      >
        <dl className="grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
          {SPECS.map(({ value, label }) => (
            <div key={label} className="min-w-0">
              <dt className="sr-only">{label}</dt>
              <dd>
                <p className="font-mono text-xl font-black tracking-tight text-fg sm:text-2xl">
                  {value}
                </p>
                <p className="mt-1 font-mono text-[10.5px] font-bold tracking-[0.14em] text-subtle uppercase">
                  {label}
                </p>
              </dd>
            </div>
          ))}
        </dl>
      </Reveal>
    </section>
  );
}

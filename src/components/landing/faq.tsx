/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { Plus } from "@phosphor-icons/react/ssr";
import { site } from "@/lib/site";

export const FAQS = [
  {
    q: `Who is ${site.shortName}?`,
    a: `${site.shortName} is an AI assistant you chat with about code, files and everyday questions. You type, it replies in plain language.`,
  },
  {
    q: "Who made it?",
    a: `${site.shortName} is made by ${site.developer}.`,
  },
];

/** Accessible accordion using native <details> — works even without JavaScript. */
export function Faq() {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: FAQS.map((f) => ({
      "@type": "Question",
      name: f.q,
      acceptedAnswer: { "@type": "Answer", text: f.a },
    })),
  };

  return (
    <section id="faq" aria-labelledby="faq-title" className="cv-auto px-5 py-16 sm:px-8 sm:py-24">
      <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:items-start lg:gap-16">
        <div data-reveal className="max-w-md">
          <h2
            id="faq-title"
            className="font-display text-[clamp(2rem,5.5vw,3.5rem)] leading-[1.04] font-black tracking-tight text-balance"
          >
            Common questions
          </h2>
          <p className="mt-4 text-base leading-relaxed text-pretty text-muted sm:text-lg">
            Short answers to the things people ask most.
          </p>
        </div>

        <div className="flex flex-col gap-3">
          {FAQS.map((f, i) => (
            <details
              key={f.q}
              name="faq"
              data-reveal
              style={{ "--d": `${Math.min(i, 4) * 60}ms` } as React.CSSProperties}
              className="faq group rounded-3xl classy-card transition-[border-color] duration-300 open:border-line-strong"
            >
              <summary className="flex tap cursor-pointer items-center justify-between gap-4 rounded-3xl px-5 py-4 text-left text-[15px] font-semibold transition-colors duration-300 hover:bg-surface-hover sm:px-6 sm:py-5 sm:text-base">
                {f.q}
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-line transition-colors duration-300 group-hover:bg-surface-hover">
                  <Plus weight="bold" className="faq-icon size-4" aria-hidden />
                </span>
              </summary>
              <p className="faq-body px-5 pb-5 text-[15px] leading-relaxed text-muted sm:px-6 sm:pb-6">
                {f.a}
              </p>
            </details>
          ))}
        </div>
      </div>
      <script
        type="application/ld+json"
        // Static text from this file only (no user input) — safe to inline.
        dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }}
      />
    </section>
  );
}

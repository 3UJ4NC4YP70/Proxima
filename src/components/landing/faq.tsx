/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { Plus } from "@phosphor-icons/react/ssr";
import { LIMITS } from "@/lib/limits";
import { site } from "@/lib/site";

export const FAQS = [
  {
    q: `What is ${site.shortName}?`,
    a: `${site.shortName} is an AI assistant you chat with about code, files and everyday questions. You type, it replies in plain language.`,
  },
  {
    q: "Do I need an account?",
    a: "Yes. Sign in with Google — there is no separate password to set up. Your chats are saved to that account, and you can attach files and use voice input.",
  },
  {
    q: "Are my chats private?",
    a: "Chats are saved in a database tied only to your account, so other people cannot open them. You can export or delete any chat, or all of them, at any time in the app.",
  },
  {
    q: "Which files can I attach?",
    a: `Text and code files — .txt, .md, .py, .js, .json, .csv — up to ${LIMITS.attachmentsMax} files per message, ${Math.round(LIMITS.attachmentBytesMax / 1024)} KB each. ${site.shortName} reads the files and answers based on them.`,
  },
  {
    q: "Does voice input work on my phone?",
    a: "Yes, where the browser supports it: Chrome and Edge on Android and desktop, and Safari on iPhone. Tap the microphone, speak, and the words appear in the message box.",
  },
  {
    q: `Can ${site.shortName} talk back?`,
    a: "Yes. Turn on Voice mode from the speaker button in the chat header and pick a voice. Replies can be read aloud — tap the speaker under a reply, or let hands-free mode listen for your next question.",
  },
  {
    q: "Why is the first reply sometimes slow?",
    a: `When nobody has used ${site.shortName} for a while, the first reply can take a bit longer. After that, replies are usually quick.`,
  },
  {
    q: `Who built ${site.shortName}?`,
    a: `${site.shortName} (${site.version}) was designed and built by ${site.developer}.`,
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
    <section id="faq" aria-labelledby="faq-title" className="cv-auto px-5 py-24 sm:px-8 sm:py-32">
      <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:items-start lg:gap-16">
        <div data-reveal className="max-w-md">
          <p className="font-mono text-[11px] font-bold tracking-[0.25em] text-subtle uppercase">
            <span aria-hidden className="mr-3 text-subtle/50">
              [ 03 ]
            </span>
            FAQ
          </p>
          <h2
            id="faq-title"
            className="mt-4 text-[clamp(2rem,5.5vw,3.5rem)] leading-[1.04] font-black tracking-tight text-balance"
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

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
    a: `${site.shortName} is a private AI assistant for code, files and long questions. You type; it answers in plain language, live.`,
  },
  {
    q: "Do I need an account?",
    a: "Not to try it — the live demo above works without signing in (it isn’t saved). To keep your chats, attach files and use voice input, sign in with Google. It takes one tap.",
  },
  {
    q: "Are my chats private?",
    a: "Your chats are stored in a secure database linked only to your account. Nobody else can open them. You can export or delete any chat — or all of them — at any time from the app.",
  },
  {
    q: "Which files can I attach?",
    a: `Text and code files like .txt, .md, .py, .js, .json or .csv — up to ${LIMITS.attachmentsMax} files per message, ${Math.round(LIMITS.attachmentBytesMax / 1024)} KB each. ${site.shortName} reads the contents and answers about them.`,
  },
  {
    q: "Does voice input work on my phone?",
    a: "Yes, in browsers that support speech recognition — Chrome and Edge on Android and computers, and Safari on iPhone. Tap the mic, speak, and your words appear in the message box.",
  },
  {
    q: `Can ${site.shortName} talk back?`,
    a: "Yes. Open Voice mode from the speaker button in the chat header, choose a girl or boy voice, and turn on read-aloud. Natural quality uses a realistic neural voice; Device quality works offline. Each finished answer is spoken, or tap the speaker under any reply. Hands-free also opens the mic for your next question.",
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
    <section id="faq" aria-labelledby="faq-title" className="px-section px-5 sm:px-8">
      <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] lg:items-start lg:gap-16">
        <div data-reveal className="lg:sticky lg:top-28">
          <p className="px-eyebrow">FAQ</p>
          <h2 id="faq-title" className="px-title">
            Questions, <em>answered.</em>
          </h2>
          <p className="px-lead">The practical stuff, in plain language.</p>
        </div>

        <div className="px-faq-list">
          {FAQS.map((f, i) => (
            <details
              key={f.q}
              name="faq"
              data-reveal
              style={{ "--d": `${Math.min(i, 4) * 60}ms` } as React.CSSProperties}
              className="px-faq-item group"
            >
              <summary className="flex tap cursor-pointer items-center justify-between gap-4 px-5 py-4 text-left text-[15px] font-semibold transition-colors duration-300 sm:px-6 sm:py-5 sm:text-base">
                {f.q}
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full border border-line">
                  <Plus weight="bold" className="px-faq-plus size-4" aria-hidden />
                </span>
              </summary>
              <p className="px-5 pb-5 text-[15px] leading-relaxed text-muted sm:px-6 sm:pb-6">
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

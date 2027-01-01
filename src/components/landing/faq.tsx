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
    a: "Not to try it — the live demo below works without signing in (it isn’t saved). To keep your chats, attach files and use voice input, sign in with Google. It takes one tap.",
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
    a: "Yes. Open Voice mode from the speaker button in the chat header, choose a voice, and turn on read-aloud. Natural quality uses a realistic neural voice; Device quality works offline. Each finished answer is spoken, or tap the speaker under any reply. Hands-free also opens the mic for your next question.",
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

/**
 * FAQ as a two-column reference: a sticky statement on the left, hairline rows
 * on the right. Native `<details>` keeps it keyboard-accessible and functional
 * with JavaScript switched off; the disclosure marker is our own plus icon.
 */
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
    <section id="faq" aria-labelledby="faq-title" className="cv-auto px-6 py-24 sm:px-10 sm:py-32">
      <div className="ruled mx-auto max-w-[1240px] px-0 sm:px-10">
        <div className="grid grid-cols-12 gap-x-8 gap-y-10">
          <div className="col-span-12 lg:col-span-4">
            <div className="lg:sticky lg:top-28">
              <p className="measure border-t border-line pt-5 text-subtle">
                04 <span aria-hidden className="px-2 text-line-strong">/</span> FAQ
              </p>
              <h2
                id="faq-title"
                className="display mt-4 max-w-[16ch] text-[clamp(1.9rem,4.2vw,3rem)] leading-[1.06] text-balance"
              >
                The practical questions.
              </h2>
              <p className="mt-4 max-w-[34ch] text-[14.5px] leading-[1.7] text-muted">
                Answered plainly, including the parts that are not finished yet.
              </p>
            </div>
          </div>

          <div className="col-span-12 lg:col-span-8">
            <div className="border-t border-line">
              {FAQS.map((f) => (
                <details key={f.q} name="faq" className="faq group border-b border-line">
                  <summary className="flex tap cursor-pointer items-start justify-between gap-6 py-5 text-left text-[15px] font-medium tracking-tight transition-colors duration-300 hover:text-fg">
                    {f.q}
                    <span
                      aria-hidden
                      className="mt-0.5 flex size-5 shrink-0 items-center justify-center text-subtle transition-colors duration-300 group-hover:text-[var(--accent-text)]"
                    >
                      <Plus weight="bold" className="faq-icon size-4" />
                    </span>
                  </summary>
                  <p className="faq-body max-w-[62ch] pb-6 text-[14.5px] leading-[1.72] text-pretty text-muted">
                    {f.a}
                  </p>
                </details>
              ))}
            </div>
          </div>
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

/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { FaqAccordionItem, Reveal } from "./home-motion";
import { LIMITS } from "@/lib/limits";
import { site } from "@/lib/site";

export const FAQS = [
  {
    q: `What is ${site.shortName}?`,
    a: `${site.shortName} is a private AI assistant for code, files and long questions. You type; it answers in plain language, live.`,
  },
  {
    q: "Do I need an account?",
    a: "To keep your chats, attach files and use voice input, sign in with Google. It takes one tap — no new password to remember.",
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
    <section id="faq" aria-labelledby="faq-title" className="px-band px-top-rule">
      <div className="px-wrap px-faq-layout">
        <Reveal className="px-faq-intro">
          <p className="px-label">
            <b>06</b>
            <span>FAQ</span>
          </p>
          <h2 id="faq-title" className="px-display mt-5">
            Questions, answered.
          </h2>
          <p className="px-body mt-4">The practical stuff, in plain language.</p>
        </Reveal>

        <div className="px-faq-list">
          {FAQS.map((f) => (
            <FaqAccordionItem key={f.q} question={f.q} answer={f.a} />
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

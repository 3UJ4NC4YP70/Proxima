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
    q: "What can the autonomous agent do?",
    a: `Start a message with /agent (or turn on agent mode) and ${site.shortName} breaks your goal into one to five ordered steps, runs each one with a sandboxed tool, checkpoints every result, and answers from what the tools really returned. It never gets an arbitrary shell or access to files outside its workspace.`,
  },
  {
    q: "Which AI models does it use?",
    a: "Two, both from NVIDIA: chat, reasoning and code run on NVIDIA's NIM endpoint (with a separate vision model for attached images), and OpenRouter answers only if the primary stalls before its first word. Both are configured in config.json — no other providers are wired in.",
  },
  {
    q: "What are skills?",
    a: "Ten built-in skills — coding, web research, writing, math, data, documents, productivity, creative work, image understanding and developer tooling — shape how a reply is written. Enable up to three per chat, and read each skill's exact permissions on the Skills page before it runs.",
  },
  {
    q: "Does Proxima browse the web?",
    a: "No. It doesn't fetch live pages. The web-research skill works on sources you paste or attach: it compares what you gave it, flags conflicting evidence, and suggests what still needs checking — without pretending it looked anything up.",
  },
  {
    q: "Can I make images?",
    a: "Yes — Image Studio generates a picture from a prompt or edits one you upload, keeps everything in a private gallery, and lets you download a picture or attach it to a conversation. Signing in is required, because each picture costs an API call.",
  },
  {
    q: "What does memory remember?",
    a: "Only what you allow. Memory is an opt-in switch in Settings: when you turn it on, useful facts from your chats are stored and brought into later replies. Review, edit or delete every memory there — and switching it off stops any new recording.",
  },
  {
    q: "Can I take my chats with me?",
    a: "Yes. Any conversation exports as Markdown or JSON straight from the app, and you can delete a single chat — or your whole history — at any time.",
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
            FAQ
          </p>
          <h2
            id="faq-title"
            className="mt-4 text-[clamp(2rem,5.5vw,3.5rem)] leading-[1.04] font-black tracking-tight text-balance"
          >
            Questions, answered.
          </h2>
          <p className="mt-4 text-base leading-relaxed text-pretty text-muted sm:text-lg">
            The practical stuff, in plain language.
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

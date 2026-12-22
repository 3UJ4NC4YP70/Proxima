/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { ChatCircleText, GoogleLogo, UserCircle } from "@phosphor-icons/react/ssr";
import { site } from "@/lib/site";

const STEPS = [
  {
    icon: GoogleLogo,
    title: "Sign in with Google",
    text: "One tap, no new password to remember. Your account is what keeps every conversation private to you — on your phone, your laptop, everywhere.",
  },
  {
    icon: UserCircle,
    title: `Tell ${site.shortName} about you`,
    text: "Your name and age, so answers land at the right level. Ten seconds now; change it any time in Settings.",
  },
  {
    icon: ChatCircleText,
    title: "Ask anything — watch it stream",
    text: "Pick a mode, attach a file, or speak your question. Replies arrive word by word, save to your account, and are ready to export whenever you are.",
  },
];

/**
 * Three-step onboarding with a timeline rail: the connector line draws
 * itself once the section scrolls into view (CSS only — see .draw-line in
 * globals.css), and the numbered steps arrive one after another.
 */
export function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-title" className="cv-auto px-5 py-24 sm:px-8 sm:py-32">
      <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-start lg:gap-16">
        <div data-reveal className="max-w-md">
          <p className="font-mono text-[11px] font-bold tracking-[0.25em] text-subtle uppercase">
            How it works
          </p>
          <h2
            id="how-title"
            className="mt-4 text-[clamp(2rem,5.5vw,3.5rem)] leading-[1.04] font-black tracking-tight text-balance"
          >
            Ready in three steps.
          </h2>
          <p className="mt-4 text-base leading-relaxed text-pretty text-muted sm:text-lg">
            From landing here to your first streamed answer in under a minute — then the deeper
            tools (agent, studio, sandbox) are one click away whenever you need them.
          </p>
        </div>

        <div className="relative">
          {/* Timeline rail — draws itself when the list reveals */}
          <span
            aria-hidden
            data-reveal
            className="draw-line absolute top-8 bottom-8 left-[44px] hidden w-px bg-gradient-to-b from-accent/70 via-line-strong to-transparent sm:block"
          />
          <ol className="relative grid gap-4">
            {STEPS.map(({ icon: Icon, title, text }, i) => (
            <li
              key={title}
              data-reveal
              style={{ "--d": `${i * 90}ms` } as React.CSSProperties}
              className="spotlight halo-card relative rounded-3xl classy-card p-5 sm:p-6"
            >
              <div className="flex gap-4">
                <div className="relative flex size-12 shrink-0 items-center justify-center rounded-2xl bg-inverse text-on-inverse shadow-sm">
                  <Icon weight="bold" className="size-6" aria-hidden />
                  <span className="absolute -top-2 -right-2 flex size-5 items-center justify-center rounded-full border border-line bg-surface-solid font-mono text-[10px] font-bold text-fg">
                    {i + 1}
                  </span>
                </div>
                <div className="min-w-0">
                  <h3 className="text-lg font-black tracking-tight">{title}</h3>
                  <p className="mt-1.5 text-[15px] leading-relaxed text-muted">{text}</p>
                </div>
              </div>
            </li>
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

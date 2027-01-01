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
    text: "There is no Proxima password to remember.",
  },
  {
    icon: UserCircle,
    title: `Tell ${site.shortName} about you`,
    text: "Your name and age help the answers fit you. It takes about ten seconds.",
  },
  {
    icon: ChatCircleText,
    title: "Ask anything",
    text: "Replies come in as they are written. Your chats are saved to your account, on every device.",
  },
];

export function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-title" className="cv-auto px-5 py-24 sm:px-8 sm:py-32">
      <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)] lg:items-start lg:gap-16">
        <div data-reveal className="max-w-md">
          <p className="font-mono text-[11px] font-bold tracking-[0.25em] text-subtle uppercase">
            <span aria-hidden className="mr-3 text-subtle/50">
              [ 02 ]
            </span>
            How it works
          </p>
          <h2
            id="how-title"
            className="mt-4 text-[clamp(2rem,5.5vw,3.5rem)] leading-[1.04] font-black tracking-tight text-balance"
          >
            Three steps to your first answer
          </h2>
          <p className="mt-4 text-base leading-relaxed text-pretty text-muted sm:text-lg">
            From this page to your first answer, about a minute.
          </p>
        </div>

        <ol className="grid gap-4">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <li
              key={title}
              data-reveal
              style={{ "--d": `${i * 90}ms` } as React.CSSProperties}
              className="spotlight classy-card flex gap-4 rounded-3xl p-5 sm:p-6"
            >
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
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

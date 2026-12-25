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
    text: "One tap. No new password to remember.",
  },
  {
    icon: UserCircle,
    title: `Tell ${site.shortName} about you`,
    text: "Your name and age, so answers fit you. Takes ten seconds.",
  },
  {
    icon: ChatCircleText,
    title: "Ask anything",
    text: "Replies stream in live. Every chat is saved to your account, on every device.",
  },
];

export function HowItWorks() {
  return (
    <section id="how" aria-labelledby="how-title" className="px-section px-5 sm:px-8">
      <div className="mx-auto grid max-w-6xl gap-10 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:items-center lg:gap-16">
        <div data-reveal>
          <p className="px-eyebrow">How it works</p>
          <h2 id="how-title" className="px-title">
            Ready in <em>three steps.</em>
          </h2>
          <p className="px-lead">
            From landing here to your first answer in under a minute.
          </p>
        </div>

        <ol className="px-steps">
          {STEPS.map(({ icon: Icon, title, text }, i) => (
            <li
              key={title}
              data-reveal
              style={{ "--d": `${i * 90}ms` } as React.CSSProperties}
              className="px-step"
            >
              <div className="px-step-node">
                <Icon weight="bold" className="size-6" aria-hidden />
              </div>
              <div className="min-w-0">
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
              <span className="px-step-num">0{i + 1}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

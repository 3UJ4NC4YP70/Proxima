/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { Reveal, SoftParallax } from "./home-motion";
import { site } from "@/lib/site";

const PRINCIPLES = [
  {
    title: "Private by design",
    text: "Chats are stored in a secure database linked only to your account. Export or delete any chat — or all of them — whenever you like.",
  },
  {
    title: "Your words, your voice",
    text: "Speak a question on your phone, or turn on read-aloud and listen to the reply. Natural and Device voices are both available.",
  },
  {
    title: "Made by hand",
    text: `${site.name} (${site.version}) was designed and built by ${site.developer}. Themes, voice and the workspace all belong to one coherent system.`,
  },
];

export function Ethos() {
  return (
    <section aria-labelledby="ethos-title" className="px-band px-band--lifted px-top-rule">
      <div className="px-wrap px-ethos">
        <SoftParallax distance={12}>
          <Reveal>
            <p className="px-label">
              <b>05</b>
              <span>The experience</span>
            </p>
            <h2 id="ethos-title" className="px-display mt-5">
              Built to stay out of your way.
            </h2>
            <p className="px-body mt-5">
              Quiet surfaces, one clear action, and motion that only appears when it explains
              something. Nothing competes with the answer.
            </p>
          </Reveal>
        </SoftParallax>

        <SoftParallax distance={-12}>
          <Reveal delay={0.08}>
            <div className="px-ethos-list">
              {PRINCIPLES.map(({ title, text }) => (
                <div key={title} className="px-ethos-item">
                  <h3>{title}</h3>
                  <p>{text}</p>
                </div>
              ))}
            </div>
          </Reveal>
        </SoftParallax>
      </div>
    </section>
  );
}

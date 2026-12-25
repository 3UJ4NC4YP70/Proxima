/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { Reveal } from "./home-motion";
import { site } from "@/lib/site";

/** A quiet statement of what makes Proxima different, in its own words. */
export function Philosophy() {
  return (
    <section aria-labelledby="philosophy-title" className="px-band px-band--lifted px-top-rule">
      <div className="px-wrap px-philosophy">
        <Reveal>
          <p className="px-label">
            <b>02</b>
            <span>Philosophy</span>
          </p>
        </Reveal>

        <div>
          <Reveal>
            <h2 id="philosophy-title" className="px-display">
              A calmer way to work through hard problems.
            </h2>
          </Reveal>
          <Reveal delay={0.08}>
            <p className="px-philosophy-text">
              {site.description}
            </p>
            <p className="px-philosophy-text">
              Nothing here is a performance. Commands run in a real workspace, files are read
              and changed on disk, and output arrives as the work happens.
            </p>
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
/**
 * Section links shared by the floating header, the footer sitemap and the
 * scroll-spy in landing-effects — one list, so a new section can never be
 * added to one and forgotten in the others.
 */
export const NAV = [
  { href: "#skills", label: "Capabilities" },
  { href: "#workspace", label: "Workspace" },
  { href: "#how", label: "How it works" },
  { href: "#demo", label: "Live demo" },
  { href: "#faq", label: "FAQ" },
] as const;

/** Section ids the scroll-spy highlights (derived from the links above). */
export const SPY_SECTION_IDS: readonly string[] = NAV.map(({ href }) => href.slice(1));

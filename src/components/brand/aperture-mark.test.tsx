/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ApertureMark } from "./aperture-mark";

/**
 * The mark stands in for the WebGL centrepiece wherever a canvas would be
 * wasteful, so it has to be cheap, decorative and size-aware.
 */
describe("<ApertureMark />", () => {
  const fins = (container: HTMLElement) => container.querySelectorAll("line").length;

  it("is decorative — screen readers skip it entirely", () => {
    const { container } = render(<ApertureMark />);
    const svg = container.querySelector("svg");
    expect(svg).toHaveAttribute("aria-hidden", "true");
    expect(svg).not.toHaveAttribute("role", "img");
  });

  it("draws fewer fins when it is drawn small", () => {
    const small = render(<ApertureMark size={40} />);
    const large = render(<ApertureMark size={160} />);
    expect(fins(small.container)).toBeLessThan(fins(large.container));
    expect(fins(large.container)).toBeLessThanOrEqual(44);
    expect(fins(small.container)).toBeGreaterThanOrEqual(16);
  });

  it("thickens its hairlines as it shrinks so they stay visible at 1x", () => {
    const small = render(<ApertureMark size={40} />);
    const large = render(<ApertureMark size={160} />);
    // Hairlines are set once on the fin group rather than repeated per line.
    const stroke = (c: HTMLElement) => Number(c.querySelector("g")?.getAttribute("stroke-width"));
    expect(stroke(small.container)).toBeGreaterThan(stroke(large.container));
  });

  it("uses the theme accent for the single index arm and nothing else", () => {
    const { container } = render(<ApertureMark />);
    const accent = container.querySelectorAll('[stroke="var(--accent)"], [fill="var(--accent)"]');
    expect(accent.length).toBe(2); // the arc + its node
    expect(container.querySelector("path")).toHaveAttribute("stroke", "var(--accent)");
  });

  it("renders the same geometry on every mount (no random seed)", () => {
    const a = render(<ApertureMark />).container.innerHTML;
    const b = render(<ApertureMark />).container.innerHTML;
    expect(a).toBe(b);
  });
});

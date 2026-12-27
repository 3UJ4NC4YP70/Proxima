/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { VoiceOrb, parseCssColor } from "./voice-orb";

describe("parseCssColor", () => {
  it("parses hex colours", () => {
    expect(parseCssColor("#6d28d9")).toEqual({ r: 109, g: 40, b: 217 });
    expect(parseCssColor("#fff")).toEqual({ r: 255, g: 255, b: 255 });
    expect(parseCssColor("#A78BFA")).toEqual({ r: 167, g: 139, b: 250 });
  });

  it("parses comma and space rgb syntax (themes use both)", () => {
    expect(parseCssColor("rgb(109, 40, 217)")).toEqual({ r: 109, g: 40, b: 217 });
    expect(parseCssColor("rgb(109 40 217 / 0.18)")).toEqual({ r: 109, g: 40, b: 217 });
    expect(parseCssColor("rgba(167, 139, 250, 0.22)")).toEqual({ r: 167, g: 139, b: 250 });
  });

  it("parses hsl colours", () => {
    expect(parseCssColor("hsl(0, 100%, 50%)")).toEqual({ r: 255, g: 0, b: 0 });
    expect(parseCssColor("hsl(120 100% 25%)")).toEqual({ r: 0, g: 128, b: 0 });
  });

  it("rejects things it cannot parse and clamps channels", () => {
    expect(parseCssColor("var(--accent)")).toBeNull();
    expect(parseCssColor("")).toBeNull();
    expect(parseCssColor("rgb(300, -5, 12)")).toEqual({ r: 255, g: 0, b: 12 });
  });
});

describe("<VoiceOrb />", () => {
  it("renders a canvas without touching it when no 2d context exists", () => {
    const spy = vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
    const { container } = render(<VoiceOrb state="listening" getLevel={() => 0.4} />);
    expect(container.querySelector("canvas")).not.toBeNull();
    spy.mockRestore();
  });
});

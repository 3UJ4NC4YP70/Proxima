/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(
  resolve(process.cwd(), "src/components/chat/thinkingRenderer.css"),
  "utf8",
);

describe("thinking renderer styles", () => {
  it("uses existing theme tokens and a masked bounded viewport", () => {
    expect(css).toContain("var(--muted)");
    expect(css).toContain("var(--line)");
    expect(css).toContain("mask-image: linear-gradient");
    expect(css).toContain("max-height: 320px");
    expect(css).toContain("overflow-anchor: none");
  });

  it("keeps the mobile bound and avoids card decoration", () => {
    expect(css).toMatch(/@media \(max-width: 640px\)/);
    expect(css).toContain("max-height: 280px");
    expect(css).not.toMatch(/box-shadow|backdrop-filter|border-radius/);
  });
});

// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("./inline-thinking.css", import.meta.url), "utf8");

describe("inline thinking styles", () => {
  it("uses soft top and bottom fading edges", () => {
    expect(css).toContain("mask-image: linear-gradient");
    expect(css).toContain("transparent 0%");
    expect(css).toContain("transparent 100%");
  });

  it("uses Proxima theme tokens without a decorative surface", () => {
    expect(css).toContain("color: var(--muted)");
    expect(css).toContain("font-family: var(--font-mono)");
    expect(css).toContain("border-left: 1px solid var(--line-strong)");
    expect(css).not.toContain("dream-");
    expect(css).not.toContain("box-shadow");
    expect(css).not.toContain("accent");
  });

  it("respects reduced-motion and static-effect settings", () => {
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(css).toContain('html[data-fx="static"]');
  });
});

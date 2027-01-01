// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(
  new URL("./inline-thinking.css", import.meta.url),
  "utf8",
);

describe("thinking viewport styles", () => {
  it("uses strong soft top and bottom fading edges", () => {
    expect(css).toContain("-webkit-mask-image: linear-gradient");
    expect(css).toContain("mask-image: linear-gradient");
    expect(css).toContain("transparent 0%");
    expect(css).toContain("#000 18%");
    expect(css).toContain("#000 72%");
    expect(css).toContain("transparent 100%");
  });

  it("uses a faint bordered viewport with theme-aware fading", () => {
    expect(css).toContain("color: var(--muted)");
    expect(css).toContain("color: var(--fg)");
    expect(css).toContain("font-family: var(--font-mono)");
    expect(css).toContain("max-height: 18rem");
    expect(css).toContain("min-height: 2.75rem");
    expect(css).toContain("background: transparent");
    expect(css).toContain("border-left: 1px solid var(--line-strong)");
    expect(css).toContain("background: linear-gradient(90deg, var(--surface-hover)");
    expect(css).toContain("opacity: 0.76");
    expect(css).not.toContain("box-shadow");
    expect(css).not.toContain("dream-");
    expect(css).not.toContain("accent");
  });

  it("has mobile sizing and GPU-friendly dot motion", () => {
    expect(css).toContain("@media (max-width: 640px)");
    expect(css).toContain("max-height: 14rem");
    expect(css).toContain("will-change: transform, opacity");
    expect(css).toContain("transform: scale");
  });

  it("keeps the dot in the header and collapses only the details", () => {
    expect(css).toContain(".thinking-viewport__dot");
    expect(css).toContain("flex: none");
    expect(css).not.toContain(".thinking-viewport--compact .thinking-viewport__dot");
    expect(css).toContain(".thinking-viewport--compact .thinking-viewport__scroll");
  });

  it("respects reduced-motion and static-effect settings", () => {
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(css).toContain('html[data-fx="static"]');
    expect(css).toContain("animation: none");
  });
});

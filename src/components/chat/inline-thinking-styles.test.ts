// @vitest-environment node
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = [
  "ThinkingViewport",
  "ThinkingHeader",
  "ThinkingStream",
  "ThinkingTimeline",
  "ThinkingIndicator",
  "ThinkingGradient",
  "ThinkingAnimations",
  "ThinkingResponsive",
  "ThinkingTheme",
  "ThinkingTransitions",
]
  .map((name) =>
    readFileSync(new URL(`../thinking/${name}.css`, import.meta.url), "utf8"),
  )
  .join("\n");

describe("thinking viewport styles", () => {
  it("matches the minimal monospace brain header", () => {
    expect(css).toContain(".thinking-viewport__header");
    expect(css).toContain("font-family: var(--font-mono");
    expect(css).toContain(".thinking-viewport__icon");
    expect(css).not.toContain("thinking-viewport__elapsed");
  });

  it("uses a quiet left-ruled stream with soft top and bottom fades", () => {
    expect(css).toContain("border-left: 1px solid var(--line-strong");
    expect(css).toContain("-webkit-mask-image: linear-gradient");
    expect(css).toContain("mask-image: linear-gradient");
    expect(css).toContain("transparent 0%");
    expect(css).toContain("transparent 100%");
    expect(css).toContain("background: transparent");
    expect(css).not.toContain("box-shadow");
    expect(css).not.toContain("background: linear-gradient(90deg");
  });

  it("places a small activity dot below the stream instead of in the header", () => {
    expect(css).toContain("width: 10px");
    expect(css).toContain("height: 10px");
    expect(css).toContain("margin: 0.65rem 0 0 0.1875rem");
    expect(css).not.toContain(".thinking-viewport__header .thinking-viewport__dot");
  });

  it("keeps mobile sizing and reduced-motion/static-effect support", () => {
    expect(css).toContain("@media (max-width: 640px)");
    expect(css).toContain("max-height: 12rem");
    expect(css).toContain("font-size: 11px");
    expect(css).toContain("line-height: 1.5");
    expect(css).toContain("prefers-reduced-motion: reduce");
    expect(css).toContain('html[data-fx="static"]');
    expect(css).toContain("animation: none");
  });

  it("fades newly revealed text without animating reduced-motion or static-fx text", () => {
    expect(css).toContain("@keyframes thinking-text-chunk-in");
    expect(css).toContain(".thinking-summary__chunk");
    expect(css).toContain("animation: thinking-text-chunk-in");
    expect(css).toMatch(
      /prefers-reduced-motion: reduce[\s\S]*\.thinking-summary__chunk[\s\S]*animation: none/,
    );
    expect(css).toMatch(
      /html\[data-fx="static"\] \.thinking-summary__chunk[\s\S]*animation: none/,
    );
  });

  it("does not retain the old compact responding interface", () => {
    expect(css).not.toContain("thinking-viewport--compact");
    expect(css).not.toContain("Responding");
  });
});

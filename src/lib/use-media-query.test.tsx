/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useMediaQuery } from "./use-media-query";

function Probe({ query }: { query: string }) {
  return <span>{String(useMediaQuery(query))}</span>;
}

describe("useMediaQuery", () => {
  afterEach(() => vi.restoreAllMocks());

  it("reads one cached MediaQueryList per query across many renders", () => {
    const mql = {
      matches: true,
      media: "(min-width: 1024px)",
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    };
    const matchMedia = vi.fn(() => mql);
    Object.defineProperty(window, "matchMedia", { configurable: true, value: matchMedia });

    const { container, rerender } = render(<Probe query="(min-width: 1024px)" />);
    expect(container.textContent).toBe("true");
    const afterMount = matchMedia.mock.calls.length;

    for (let i = 0; i < 60; i++) rerender(<Probe query="(min-width: 1024px)" />);
    expect(matchMedia.mock.calls.length).toBe(afterMount);
    expect(mql.addEventListener).toHaveBeenCalledTimes(1);
  });
});

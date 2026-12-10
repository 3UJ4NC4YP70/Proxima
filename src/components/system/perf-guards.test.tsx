/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { act, render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PerfGuards } from "./perf-guards";

function mockMotionPreference(initial: boolean) {
  let reduced = initial;
  const listeners = new Set<() => void>();
  const media = {
    get matches() {
      return reduced;
    },
    media: "(prefers-reduced-motion: reduce)",
    addEventListener: vi.fn((_type: string, listener: () => void) => listeners.add(listener)),
    removeEventListener: vi.fn((_type: string, listener: () => void) => listeners.delete(listener)),
  };
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: vi.fn((query: string) => (query.includes("prefers-reduced-motion") ? media : { matches: false })),
  });
  Object.defineProperty(navigator, "hardwareConcurrency", { configurable: true, value: 8 });
  return {
    setReduced(value: boolean) {
      reduced = value;
      for (const listener of listeners) listener();
    },
    media,
  };
}

afterEach(() => {
  delete document.documentElement.dataset.fx;
  delete document.documentElement.dataset.hidden;
  vi.restoreAllMocks();
});

describe("PerfGuards", () => {
  it("uses a static scene for reduced motion and reacts when the preference changes", () => {
    const motion = mockMotionPreference(true);
    const { unmount } = render(<PerfGuards />);

    expect(document.documentElement.dataset.fx).toBe("static");

    act(() => motion.setReduced(false));
    expect(document.documentElement.dataset.fx).toBe("full");

    unmount();
    expect(motion.media.removeEventListener).toHaveBeenCalledWith("change", expect.any(Function));
  });

  it("marks hidden documents so CSS can pause animation", () => {
    mockMotionPreference(false);
    let hidden = true;
    Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
    const { unmount } = render(<PerfGuards />);

    expect(document.documentElement.dataset.hidden).toBe("true");
    hidden = false;
    act(() => document.dispatchEvent(new Event("visibilitychange")));
    expect(document.documentElement.dataset.hidden).toBe("false");

    unmount();
  });
});

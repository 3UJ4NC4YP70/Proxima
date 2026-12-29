import { act, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThinkingViewport } from "./ThinkingViewport";

let frames: Map<number, FrameRequestCallback>;
let nextFrame: number;

beforeEach(() => {
  frames = new Map();
  nextFrame = 0;
  vi.stubGlobal(
    "requestAnimationFrame",
    vi.fn((callback: FrameRequestCallback) => {
      const id = ++nextFrame;
      frames.set(id, callback);
      return id;
    }),
  );
  vi.stubGlobal(
    "cancelAnimationFrame",
    vi.fn((id: number) => {
      frames.delete(id);
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

function flushFrames() {
  act(() => {
    const pending = [...frames.values()];
    frames.clear();
    pending.forEach((callback) => callback(0));
  });
}

function dimensions(
  element: HTMLElement,
  scrollHeight = 1000,
  clientHeight = 200,
) {
  Object.defineProperty(element, "scrollHeight", {
    configurable: true,
    value: scrollHeight,
  });
  Object.defineProperty(element, "clientHeight", {
    configurable: true,
    value: clientHeight,
  });
}

describe("<ThinkingViewport /> scrolling", () => {
  it("follows incremental text with one animation-frame scroll write", () => {
    const { container, rerender } = render(<ThinkingViewport text="first" />);
    const scroller = container.querySelector<HTMLElement>(
      ".thinking-viewport__scroll",
    )!;
    dimensions(scroller);
    flushFrames();
    expect(scroller.scrollTop).toBe(800);

    dimensions(scroller, 1400);
    rerender(<ThinkingViewport text={"first\n".repeat(100)} />);
    flushFrames();
    expect(scroller.scrollTop).toBe(1200);
  });

  it("respects manual scrolling and resumes only at the bottom", () => {
    const { container, rerender } = render(<ThinkingViewport text="first" />);
    const scroller = container.querySelector<HTMLElement>(
      ".thinking-viewport__scroll",
    )!;
    dimensions(scroller);
    flushFrames();

    scroller.scrollTop = 100;
    fireEvent.scroll(scroller);
    dimensions(scroller, 1400);
    rerender(<ThinkingViewport text={"first\n".repeat(100)} />);
    flushFrames();
    expect(scroller.scrollTop).toBe(100);

    scroller.scrollTop = 1200;
    fireEvent.scroll(scroller);
    flushFrames();
    expect(scroller.scrollTop).toBe(1200);
  });

  it("cancels a pending frame when the stream unmounts", () => {
    const { unmount } = render(<ThinkingViewport text="stream" />);
    expect(frames.size).toBeGreaterThan(0);
    unmount();
    expect(frames.size).toBe(0);
    expect(window.cancelAnimationFrame).toHaveBeenCalled();
  });
});

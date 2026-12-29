/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useThinkingScroll } from "./useThinkingScroll";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("useThinkingScroll", () => {
  it("throttles internal following and releases it on user scrolling", () => {
    let nextFrame = 0;
    const frames = new Map<number, FrameRequestCallback>();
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
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: vi.fn(() => ({ matches: false })),
    });

    const { result } = renderHook(() => useThinkingScroll());
    const element = document.createElement("div");
    Object.defineProperties(element, {
      scrollHeight: { configurable: true, value: 500 },
      clientHeight: { configurable: true, value: 100 },
      scrollTop: { configurable: true, writable: true, value: 0 },
    });
    element.scrollTo = vi.fn();
    result.current.viewportRef.current = element;

    act(() => {
      result.current.follow();
      result.current.follow();
    });
    expect(window.requestAnimationFrame).toHaveBeenCalledOnce();
    const callback = frames.get(1);
    expect(callback).toBeDefined();
    act(() => callback!(0));
    expect(element.scrollTo).toHaveBeenCalledWith({
      top: 400,
      behavior: "smooth",
    });

    act(() => {
      result.current.onUserScroll();
      result.current.follow();
    });
    expect(window.requestAnimationFrame).toHaveBeenCalledOnce();
    expect(element.scrollTo).toHaveBeenCalledOnce();
  });
});

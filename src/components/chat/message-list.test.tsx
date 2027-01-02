/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { act, render } from "@testing-library/react";
import { useEffect, useLayoutEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ConversationState, UiMessage } from "@/lib/chat/client/chat-state";
import { MessageList } from "./message-list";

// A child layout/passive effect pair brackets the parent's commit phase:
// all layout effects run before any passive effects in a React commit.
let inCommitPhase = false;
let commitHeightReads = 0;

vi.mock("./message-item", () => ({
  MessageItem: () => {
    useLayoutEffect(() => {
      inCommitPhase = true;
    });
    useEffect(() => {
      inCommitPhase = false;
    });
    return null;
  },
}));

vi.mock("@tanstack/react-virtual", () => ({
  useVirtualizer: (options: { count: number }) => ({
    getTotalSize: () => options.count * 100,
    getVirtualItems: () =>
      Array.from({ length: options.count }, (_, index) => ({
        index,
        key: index,
        start: index * 100,
      })),
    measureElement: () => {},
  }),
}));

vi.mock("next/dynamic", () => ({ default: () => () => null }));

const msg = (id: string, content: string): UiMessage => ({
  id,
  clientKey: id,
  role: "assistant",
  content,
  attachments: null,
  latencyMs: null,
  complete: true,
  createdAt: "2026-11-19T10:00:00.000Z",
});

const conv = (messages: UiMessage[]): ConversationState => ({
  messages,
  hasMore: true,
  nextBefore: "older",
  status: "ready",
  loadingOlder: false,
});

describe("<MessageList /> scroll anchoring", () => {
  afterEach(() => vi.restoreAllMocks());

  it("keeps the reading position when older messages are prepended while scrolled up", () => {
    let height = 1000;
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
      configurable: true,
      get: () => {
        if (inCommitPhase) commitHeightReads++;
        return height;
      },
    });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", {
      configurable: true,
      get: () => 500,
    });
    commitHeightReads = 0;

    const onLoadOlder = vi.fn();
    const { container, rerender } = render(
      <MessageList
        conversation={conv([msg("m2", "Second"), msg("m3", "Third")])}
        onRetry={() => {}}
        onLoadOlder={onLoadOlder}
        canRetry
        pinSignal={0}
      />,
    );
    const scroller = container.querySelector('[aria-label="Conversation"]')!;
    Object.defineProperty(scroller, "scrollTop", { configurable: true, writable: true, value: 200 });

    act(() => {
      scroller.dispatchEvent(new Event("scroll"));
    });
    expect(onLoadOlder).toHaveBeenCalled();

    // Older page arrives: content grows by 400px above the current position.
    height = 1400;
    rerender(
      <MessageList
        conversation={conv([msg("m1", "First"), msg("m2", "Second"), msg("m3", "Third")])}
        onRetry={() => {}}
        onLoadOlder={onLoadOlder}
        canRetry
        pinSignal={0}
      />,
    );
    expect(scroller.scrollTop).toBe(600);

    // 30 streamed token updates on the same conversation must not force a
    // synchronous layout read during React's commit phase.
    const before = commitHeightReads;
    for (let i = 0; i < 30; i++) {
      rerender(
        <MessageList
          conversation={conv([
            msg("m1", "First"),
            msg("m2", "Second"),
            msg("m3", "Third" + "a".repeat(i + 1)),
          ])}
          onRetry={() => {}}
          onLoadOlder={onLoadOlder}
          canRetry
          pinSignal={0}
        />,
      );
    }
    expect(commitHeightReads - before).toBe(0);
  });
  it("scrolls to the latest message when the visual viewport resizes (keyboard) while pinned", async () => {
    const height = 1000;
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
      configurable: true,
      get: () => height,
    });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", {
      configurable: true,
      get: () => 500,
    });
    const listeners: (() => void)[] = [];
    vi.stubGlobal("visualViewport", {
      addEventListener: (_type: string, cb: () => void) => listeners.push(cb),
      removeEventListener: () => {},
    });
    try {
      const { container } = render(
        <MessageList
          conversation={conv([msg("m1", "First"), msg("m2", "Second")])}
          onRetry={() => {}}
          onLoadOlder={() => {}}
          canRetry
          pinSignal={0}
        />,
      );
      const scroller = container.querySelector('[aria-label="Conversation"]') as HTMLElement;
      // Let the first mount positioning land before simulating the keyboard.
      await vi.waitFor(() => expect(scroller.scrollTop).toBe(height));
      Object.defineProperty(scroller, "scrollTop", { configurable: true, writable: true, value: 0 });

      // Keyboard opens: the visual viewport resizes, nothing else changes.
      act(() => listeners.forEach((cb) => cb()));
      // Bottom is scrollHeight − clientHeight (500), reached by gliding.
      await vi.waitFor(() => expect(scroller.scrollTop).toBe(height - 500));
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("glides smoothly to the bottom while streaming instead of jumping instantly", async () => {
    let height = 1000;
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
      configurable: true,
      get: () => height,
    });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", {
      configurable: true,
      get: () => 500,
    });
    const { container, rerender } = render(
      <MessageList
        conversation={conv([msg("m1", "First"), msg("m2", "Second")])}
        onRetry={() => {}}
        onLoadOlder={() => {}}
        canRetry
        pinSignal={0}
      />,
    );
    const scroller = container.querySelector('[aria-label="Conversation"]') as HTMLElement;
    // First positioning snaps straight to the raw bottom.
    await vi.waitFor(() => expect(scroller.scrollTop).toBe(height));
    Object.defineProperty(scroller, "scrollTop", {
      configurable: true,
      writable: true,
      value: height - 500,
    });

    // A new line of streamed text grows the content; the follow must glide.
    height = 1600;
    rerender(
      <MessageList
        conversation={conv([msg("m1", "First"), msg("m2", "Second, with a whole new line arriving")])}
        onRetry={() => {}}
        onLoadOlder={() => {}}
        canRetry
        pinSignal={0}
      />,
    );
    expect(scroller.scrollTop).toBe(500); // not jumped yet

    // A few frames in, the glide is under way but has not teleported.
    await new Promise((resolve) => setTimeout(resolve, 70));
    expect(scroller.scrollTop).toBeGreaterThan(500);
    expect(scroller.scrollTop).toBeLessThan(height - 500);

    await vi.waitFor(() => expect(scroller.scrollTop).toBe(height - 500));
  });

  it("keeps the viewport still during the thinking-only phase, then follows first text", async () => {
    let height = 1000;
    Object.defineProperty(HTMLElement.prototype, "scrollHeight", {
      configurable: true,
      get: () => height,
    });
    Object.defineProperty(HTMLElement.prototype, "clientHeight", {
      configurable: true,
      get: () => 500,
    });
    const thinking: UiMessage = { ...msg("m2", ""), status: "streaming", complete: false };
    const { container, rerender } = render(
      <MessageList
        conversation={conv([msg("m1", "First")])}
        onRetry={() => {}}
        onLoadOlder={() => {}}
        canRetry
        pinSignal={0}
      />,
    );
    const scroller = container.querySelector('[aria-label="Conversation"]') as HTMLElement;
    await vi.waitFor(() => expect(scroller.scrollTop).toBe(height));

    // The thinking bubble appears and the content grows — no follow yet.
    height = 1200;
    rerender(
      <MessageList
        conversation={conv([msg("m1", "First"), thinking])}
        onRetry={() => {}}
        onLoadOlder={() => {}}
        canRetry
        pinSignal={0}
      />,
    );
    await new Promise((resolve) => setTimeout(resolve, 120));
    expect(scroller.scrollTop).toBe(1000); // viewport did not chase the thinking bubble

    // First streamed text lands: following resumes and glides to the bottom.
    height = 1400;
    rerender(
      <MessageList
        conversation={conv([msg("m1", "First"), { ...thinking, content: "Answering now" }])}
        onRetry={() => {}}
        onLoadOlder={() => {}}
        canRetry
        pinSignal={0}
      />,
    );
    await vi.waitFor(() => expect(scroller.scrollTop).toBe(height - 500));
  });

});

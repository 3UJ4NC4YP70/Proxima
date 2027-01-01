import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { streamChat } from "@/lib/chat/client/stream-chat";
import { InlineThinking } from "./InlineThinking";
import { ThinkingStream } from "./ThinkingStream";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("<ThinkingStream />", () => {
  it("shows the brain heading, bottom activity dot, and an empty real-event viewport", () => {
    const { container } = render(<ThinkingStream />);
    expect(screen.getByText("Thinking...", { exact: true })).toBeInTheDocument();
    expect(container.querySelector(".thinking-viewport__icon")).not.toBeNull();
    expect(container.querySelector(".thinking-viewport__dot")?.parentElement).toHaveClass(
      "thinking-viewport",
    );
    expect(container.querySelector('[role="timer"]')).toBeNull();
    expect(container.querySelector(".thinking-viewport__scroll")).not.toBeNull();
    expect(container.querySelector(".thinking-viewport__placeholder")).not.toBeNull();
  });

  it.each(["thinking", "coding", "analyze"] as const)(
    "uses the same minimal Thinking header in %s mode",
    (mode) => {
      render(<ThinkingStream mode={mode} />);
      expect(screen.getByText("Thinking...", { exact: true })).toBeInTheDocument();
    },
  );

  it("does not show the thinking viewport in Fast mode", () => {
    const { container } = render(<ThinkingStream mode="fast" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("yields to the answer bubble instead of showing the old Responding interface", () => {
    const { container } = render(
      <ThinkingStream summary="Considering the options" hasAnswer />,
    );
    expect(container).toBeEmptyDOMElement();
    expect(screen.queryByText("Responding...", { exact: true })).toBeNull();
  });

  it("puts public summary text inside the fading viewport", () => {
    const { container } = render(<ThinkingStream summary="Considering the options" />);
    expect(container.querySelector(".thinking-viewport__scroll")?.textContent).toBe(
      "Considering the options",
    );
    expect(container.querySelector(".thinking-summary")).toBeInTheDocument();
  });

  it("renders normalized public activities without private reasoning", () => {
    const { container } = render(
      <ThinkingStream
        snapshot={{
          status: "thinking",
          summary: "Public summary",
          activities: [
            {
              id: "call-1",
              kind: "tool",
              label: "Executing tools",
              status: "started",
            },
          ],
        }}
      />,
    );
    expect(container.querySelector(".thinking-timeline__label")?.textContent).toBe(
      "Executing tools",
    );
    expect(container.querySelector(".thinking-viewport")?.textContent).not.toContain(
      "private chain of thought",
    );
  });

  it("updates incrementally and preserves long public text", () => {
    const { container, rerender } = render(<ThinkingStream summary="Consider" />);
    rerender(<ThinkingStream summary="Considering" />);
    expect(container.querySelector(".thinking-summary")).toHaveTextContent("Considering");

    const longText = Array.from({ length: 200 }, (_, index) => `line ${index}`).join("\n");
    rerender(<ThinkingStream text={longText} />);
    expect(container.querySelector(".thinking-summary")?.textContent).toBe(longText);
  });

  it("streams a summary burst that arrives after an empty viewport", async () => {
    const { container, rerender } = render(<ThinkingStream />);
    const text = "Consider the options carefully before answering";

    rerender(<ThinkingStream summary={text} />);
    rerender(<ThinkingStream summary={`${text}!`} />);
    expect(container.querySelector(".thinking-summary")?.textContent ?? "").not.toBe(`${text}!`);
    await waitFor(() =>
      expect(container.querySelector(".thinking-summary")).toHaveTextContent(`${text}!`),
    );
  });

  it("fades only each newly revealed summary chunk", () => {
    const { container, rerender } = render(<ThinkingStream summary="Consider" />);
    expect(container.querySelector(".thinking-summary__chunk")).toHaveTextContent("Consider");

    rerender(<ThinkingStream summary="Considering" />);
    expect(container.querySelector(".thinking-summary__chunk")).toHaveTextContent("ing");
    expect(container.querySelector(".thinking-summary")).toHaveTextContent("Considering");
    expect(container.querySelectorAll(".thinking-summary__chunk")).toHaveLength(1);
  });

  it("reveals appended text immediately when reduced motion is requested", () => {
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query) =>
        ({ matches: query.includes("prefers-reduced-motion") }) as MediaQueryList,
    );
    const { container, rerender } = render(<ThinkingStream summary="Consider" />);

    rerender(<ThinkingStream summary="Considering" />);

    expect(container.querySelector(".thinking-summary")).toHaveTextContent("Considering");
  });

  it("reveals appended text immediately in static-fx mode", () => {
    document.documentElement.dataset.fx = "static";
    try {
      const { container, rerender } = render(<ThinkingStream summary="Consider" />);
      rerender(<ThinkingStream summary="Considering" />);
      expect(container.querySelector(".thinking-summary")).toHaveTextContent("Considering");
    } finally {
      delete document.documentElement.dataset.fx;
    }
  });

  it("renders public summary chunks from the real SSE client", async () => {
    const events: [string, unknown][] = [
      ["thinking-summary", { text: "Consider" }],
      ["thinking-summary", { text: "ing the options" }],
      ["token", { text: "Answer" }],
      ["done", { messageId: null, latencyMs: 1, source: "test" }],
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        const response = new Response(
          events
            .map(([event, data]) => `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
            .join(""),
          { headers: { "content-type": "text/event-stream" } },
        );
        return response;
      }),
    );

    const summary: string[] = [];
    const { container, rerender } = render(<ThinkingStream />);
    await streamChat(
      { message: "Hello" },
      {
        onText: () => {},
        onThinkingSummary: (text) => {
          summary.push(text);
          rerender(<ThinkingStream summary={summary.join("")} />);
        },
        onDone: () => {},
        onError: (error) => {
          throw new Error(error.message);
        },
      },
    );
    expect(container.querySelector(".thinking-summary")).toHaveTextContent(
      "Considering the options",
    );
  });

  it("keeps theme switching on inherited CSS variables", () => {
    const { container, rerender } = render(
      <div data-theme="proxima">
        <ThinkingStream summary="Public summary" />
      </div>,
    );
    rerender(
      <div data-theme="ocean">
        <ThinkingStream summary="Public summary" />
      </div>,
    );
    expect(container.querySelector(".thinking-summary")).toHaveTextContent("Public summary");
    expect(container.querySelector(".thinking-viewport")?.getAttribute("style")).toBeNull();
  });

  it("does not render after streaming ends without a completion snapshot", () => {
    const { container } = render(<ThinkingStream summary="Done thinking" streaming={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("keeps the InlineThinking compatibility export on the same implementation", () => {
    const { container } = render(<InlineThinking summary="Public summary" />);
    expect(container.querySelector(".thinking-summary")).toHaveTextContent("Public summary");
  });
});

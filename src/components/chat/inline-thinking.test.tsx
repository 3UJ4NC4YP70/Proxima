import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { streamChat } from "@/lib/chat/client/stream-chat";
import { InlineThinking, explicitThinkingActivity } from "./InlineThinking";
import { ThinkingStream, thinkingStreamText } from "./ThinkingStream";

afterEach(() => vi.unstubAllGlobals());

describe("<ThinkingStream />", () => {
  it("shows the brain heading, pulsing dot, and animated placeholder while waiting", () => {
    const { container } = render(<ThinkingStream />);
    expect(
      screen.getByText("Thinking...", { exact: true }),
    ).toBeInTheDocument();
    expect(container.querySelector(".thinking-viewport__icon")).not.toBeNull();
    expect(container.querySelector(".thinking-viewport__dot")).not.toBeNull();
    expect(container.querySelector(".thinking-viewport__dot")?.parentElement).toHaveClass(
      "thinking-viewport__header",
    );
    expect(container.querySelector('[role="timer"]')?.textContent).toContain("0s elapsed");
    expect(container.querySelector(".thinking-viewport__scroll")).not.toBeNull();
    expect(container.querySelector(".thinking-viewport__placeholder")).not.toBeNull();
  });

  it.each(["thinking", "coding", "analyze"] as const)(
    "shows a mode-aware viewport in %s mode",
    (mode) => {
      render(<ThinkingStream mode={mode} />);
      const label =
        mode === "coding"
          ? "Writing code..."
          : mode === "analyze"
            ? "Analyzing..."
            : "Thinking...";
      expect(screen.getByText(label, { exact: true })).toBeInTheDocument();
    },
  );

  it("does not show the thinking viewport in Fast mode", () => {
    const { container } = render(<ThinkingStream mode="fast" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("compacts into a responding label when the answer starts", () => {
    const { container } = render(
      <ThinkingStream summary="Considering the options" hasAnswer />,
    );
    expect(container.querySelector(".thinking-viewport")).toHaveClass(
      "thinking-viewport--compact",
    );
    expect(screen.getByText("Responding...", { exact: true })).toBeInTheDocument();
    expect(container.querySelector(".thinking-viewport__dot")?.parentElement).toHaveClass(
      "thinking-viewport__header",
    );
  });

  it("puts public summary text inside the fading viewport", () => {
    const { container } = render(
      <ThinkingStream summary="Considering the options" />,
    );
    expect(
      container.querySelector(".thinking-viewport__scroll")?.textContent,
    ).toBe("Considering the options");
    expect(
      container.querySelector(".thinking-viewport__text"),
    ).toBeInTheDocument();
  });

  it("renders explicit safe step progress without private reasoning", () => {
    const { container } = render(
      <ThinkingStream
        mode="thinking"
        activity="Step 2 of 3: Working through the approach"
      />,
    );
    expect(container.querySelector(".thinking-viewport__text")?.textContent).toBe(
      "Step 2 of 3: Working through the approach",
    );
    expect(container.querySelector(".thinking-viewport")?.textContent).not.toContain(
      "private chain of thought",
    );
  });

  it("accepts only explicit command, file, and agent progress", () => {
    expect(explicitThinkingActivity("Planning task steps…")).toBeUndefined();
    expect(explicitThinkingActivity("Waking up the engine…")).toBeUndefined();
    expect(explicitThinkingActivity("Please wait…")).toBeUndefined();
    expect(explicitThinkingActivity("$ npm test")).toBe("$ npm test");
    expect(explicitThinkingActivity("Writing file 1 of 2: src/app.ts")).toBe(
      "Writing file 1 of 2: src/app.ts",
    );
    expect(explicitThinkingActivity("Continuing src/app.ts…")).toBe(
      "Continuing src/app.ts…",
    );
    expect(explicitThinkingActivity("Step 2 of 4: Inspect repository")).toBe(
      "Step 2 of 4: Inspect repository",
    );
    expect(explicitThinkingActivity("Analyzing command output…")).toBe(
      "Analyzing command output…",
    );
  });

  it("keeps public summary and explicit progress without inventing text", () => {
    expect(thinkingStreamText("Consider", "Step 1 of 2: Inspect")).toBe(
      "Consider\n\nStep 1 of 2: Inspect",
    );
    const { container } = render(
      <ThinkingStream summary="Consider" activity="Step 1 of 2: Inspect" />,
    );
    expect(
      container.querySelector(".thinking-viewport__text")?.textContent,
    ).toBe("Consider\n\nStep 1 of 2: Inspect");
  });

  it("updates incrementally and preserves long streams", () => {
    const { container, rerender } = render(
      <ThinkingStream summary="Consider" />,
    );
    rerender(<ThinkingStream summary="Considering" />);
    expect(
      container.querySelector(".thinking-viewport__text"),
    ).toHaveTextContent("Considering");

    const longText = Array.from(
      { length: 200 },
      (_, index) => `line ${index}`,
    ).join("\n");
    rerender(<ThinkingStream text={longText} />);
    expect(
      container.querySelector(".thinking-viewport__text")?.textContent,
    ).toBe(longText);
  });

  it("renders public summary chunks from the real SSE client", async () => {
    const events: [string, unknown][] = [
      ["reasoning-summary", { text: "Consider" }],
      ["reasoning-summary", { text: "ing the options" }],
      ["token", { text: "Answer" }],
      ["done", { messageId: null, latencyMs: 1, source: "test" }],
    ];
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        const response = new Response(
          events
            .map(
              ([event, data]) =>
                `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`,
            )
            .join(""),
          { headers: { "content-type": "text/event-stream" } },
        );
        return response;
      }),
    );

    const summary: string[] = [];
    const { rerender } = render(<ThinkingStream />);
    await streamChat(
      { message: "Hello" },
      {
        onText: () => {},
        onReasoningSummary: (text) => {
          summary.push(text);
          rerender(<ThinkingStream summary={summary.join("")} />);
        },
        onDone: () => {},
        onError: (error) => {
          throw new Error(error.message);
        },
      },
    );
    expect(
      screen.getByText("Considering the options", { exact: true }),
    ).toBeInTheDocument();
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
    expect(
      container.querySelector(".thinking-viewport__text"),
    ).toHaveTextContent("Public summary");
    expect(
      container.querySelector(".thinking-viewport")?.getAttribute("style"),
    ).toBeNull();
  });

  it("does not render after streaming ends", () => {
    const { container } = render(
      <ThinkingStream summary="Done thinking" streaming={false} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it("keeps the InlineThinking compatibility export on the same implementation", () => {
    const { container } = render(<InlineThinking summary="Public summary" />);
    expect(
      container.querySelector(".thinking-viewport__text"),
    ).toHaveTextContent("Public summary");
  });
});

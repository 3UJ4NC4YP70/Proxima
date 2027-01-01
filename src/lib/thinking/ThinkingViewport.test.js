import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ThinkingViewport } from "@/components/thinking/ThinkingViewport";

const activity = {
  id: "call-1",
  kind: "tool",
  label: "Executing tools",
  status: "started",
  toolId: "call-1",
};

describe("ThinkingViewport", () => {
  it("renders the minimal brain header and real public activity", () => {
    const { container } = render(
      React.createElement(ThinkingViewport, {
        streaming: true,
        snapshot: {
          status: "thinking",
          summary: "Public summary",
          activities: [activity],
        },
      }),
    );

    expect(screen.getByText("Thinking...", { exact: true })).toBeInTheDocument();
    expect(screen.getByText("Public summary")).toBeInTheDocument();
    expect(screen.getByText("Executing tools")).toBeInTheDocument();
    expect(container.querySelector(".thinking-viewport__icon")).not.toBeNull();
    expect(container.querySelector(".thinking-viewport__dot")).not.toBeNull();
    expect(container.querySelector(".thinking-viewport__dot")?.parentElement).toHaveClass(
      "thinking-viewport",
    );
    expect(container.querySelector(".thinking-gradient")).not.toBeNull();
  });

  it("uses a quiet natural-language completion summary", () => {
    const { container } = render(
      React.createElement(ThinkingViewport, {
        streaming: true,
        snapshot: { status: "complete", elapsedMs: 12_000, activities: [activity] },
      }),
    );

    expect(screen.getByText("Thought for 12 seconds")).toBeInTheDocument();
    expect(screen.queryByText("Thinking...", { exact: true })).toBeNull();
    expect(screen.queryByRole("timer")).toBeNull();
    expect(container.querySelector(".thinking-viewport__dot")).toBeNull();
    expect(container.querySelector(".thinking-viewport__scroll")).toBeNull();
  });

  it("does not invent activities while waiting for real events", () => {
    const { container } = render(
      React.createElement(ThinkingViewport, {
        streaming: true,
        snapshot: { status: "thinking", activities: [] },
      }),
    );

    expect(container.querySelectorAll(".thinking-timeline__item")).toHaveLength(0);
    expect(container.querySelector(".thinking-viewport__placeholder")).not.toBeNull();
  });
});

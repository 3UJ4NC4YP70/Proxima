/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import React from "react";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CognitionPanel } from "./CognitionPanel";

const activity = {
  id: "call-1",
  kind: "tool",
  label: "Executing tools",
  status: "started",
  toolId: "call-1",
};

describe("CognitionPanel", () => {
  it("renders the minimal brain header and real public activity", () => {
    const { container } = render(
      React.createElement(CognitionPanel, {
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
    expect(container.querySelector(".cognition-glyph")).not.toBeNull();
    expect(container.querySelector(".cognition-pulse")).not.toBeNull();
    expect(container.querySelector(".cognition-pulse")?.parentElement).toHaveClass(
      "cognition-viewport",
    );
    expect(container.querySelector(".cognition-fade")).not.toBeNull();
  });

  it("uses a quiet natural-language completion summary", () => {
    const { container } = render(
      React.createElement(CognitionPanel, {
        streaming: true,
        snapshot: { status: "complete", elapsedMs: 12_000, activities: [activity] },
      }),
    );

    expect(screen.getByText("Thought for 12 seconds")).toBeInTheDocument();
    expect(screen.queryByText("Thinking...", { exact: true })).toBeNull();
    expect(container.querySelector(".cognition-pulse")).toBeNull();
    expect(container.querySelector(".cognition-feed")).toBeNull();
  });

  it("does not invent activities while waiting for real events", () => {
    const { container } = render(
      React.createElement(CognitionPanel, {
        streaming: true,
        snapshot: { status: "thinking", activities: [] },
      }),
    );

    expect(container.querySelectorAll(".cognition-caption")).toHaveLength(0);
    expect(container.querySelector(".cognition-feed__placeholder")).not.toBeNull();
  });

  it("hides the viewport in Fast mode", () => {
    const { container } = render(
      React.createElement(CognitionPanel, {
        streaming: true,
        mode: "fast",
        snapshot: { status: "thinking", activities: [activity] },
      }),
    );
    expect(container.querySelector(".cognition-viewport")).toBeNull();
  });
});

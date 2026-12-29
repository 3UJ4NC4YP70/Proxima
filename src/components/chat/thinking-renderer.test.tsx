/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import type {
  ThinkingEvent,
  ThinkingStreamMessage,
} from "@/lib/chat/client/thinkingEvents";
import { ThinkingRenderer } from "./ThinkingRenderer";

const completedThought: ThinkingEvent = {
  id: "thought-1",
  kind: "thinking",
  label: "Thinking...",
  text: "Public summary",
  status: "complete",
  durationMs: 1200,
};

describe("<ThinkingRenderer />", () => {
  it("keeps a quiet waiting row without fabricating progress text", () => {
    const { container } = render(<ThinkingRenderer streaming />);
    expect(screen.getByText("Thinking...")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(
      /connecting|waking up|still working|step \d+/i,
    );
  });

  it("renders chronological thought, search, and tool rows", () => {
    const events: ThinkingEvent[] = [
      completedThought,
      {
        id: "search-1",
        kind: "search",
        label: 'Searched for "potato"',
        text: "Query: potato",
        status: "complete",
      },
      {
        id: "tool-1",
        kind: "tool",
        label: "Tool: read_file",
        text: "Path: src/app.ts",
        status: "complete",
      },
      {
        id: "thought-2",
        kind: "thinking",
        label: "Thinking...",
        text: "Current public summary",
        status: "streaming",
      },
    ];
    const { container } = render(
      <ThinkingRenderer events={events} streaming />,
    );
    const labels = Array.from(
      container.querySelectorAll(".thinking-entry__label"),
    ).map((element) => element.textContent);
    expect(labels).toEqual([
      "Thought for 1 second",
      'Searched for "potato"',
      "Tool: read_file",
      "Thinking...",
    ]);
    expect(screen.getByText("Current public summary")).toBeInTheDocument();
    expect(container.querySelectorAll(".thinking-entry")).toHaveLength(4);
  });

  it("collapses a completed thought and allows reopening it", async () => {
    const { rerender } = render(
      <ThinkingRenderer
        events={[
          { ...completedThought, status: "streaming", durationMs: undefined },
        ]}
        streaming
      />,
    );
    const activeToggle = screen.getByRole("button", { name: "Thinking..." });
    expect(activeToggle).toHaveAttribute("aria-expanded", "true");

    rerender(<ThinkingRenderer events={[completedThought]} thoughtMs={1200} />);
    const toggle = await screen.findByRole("button", {
      name: "Thought for 1 second",
    });
    await waitFor(() =>
      expect(toggle).toHaveAttribute("aria-expanded", "false"),
    );
    expect(screen.queryByText("Public summary")).not.toBeInTheDocument();

    await userEvent.click(toggle);
    expect(await screen.findByText("Public summary")).toBeInTheDocument();
    expect(toggle).toHaveAttribute("aria-expanded", "true");
  });

  it("does not put raw reasoning into the public viewport", () => {
    const message = {
      status: "streaming",
      reasoningSummary: "Public summary",
      reasoning: "Private chain of thought",
    } as ThinkingStreamMessage;
    render(<ThinkingRenderer message={message} hasAnswer />);
    expect(screen.getByText("Public summary")).toBeInTheDocument();
    expect(
      screen.queryByText("Private chain of thought"),
    ).not.toBeInTheDocument();
  });

  it("keeps long streamed content in the same inline entry", () => {
    const longText = Array.from(
      { length: 80 },
      (_, index) => `Public line ${index + 1}`,
    ).join("\n");
    const event: ThinkingEvent = {
      id: "long-thought",
      kind: "thinking",
      label: "Thinking...",
      text: "Short",
      status: "streaming",
    };
    const { container, rerender } = render(
      <ThinkingRenderer events={[event]} streaming />,
    );
    rerender(
      <ThinkingRenderer events={[{ ...event, text: longText }]} streaming />,
    );
    expect(container.querySelector(".thinking-entry__text")?.textContent).toBe(longText);
    expect(container.querySelectorAll(".thinking-entry")).toHaveLength(1);
    expect(container.querySelector(".thinking-viewport")).not.toBeNull();
  });

  it("uses the bounded internal viewport rather than a page scroller", () => {
    const { container } = render(
      <ThinkingRenderer
        events={[
          { ...completedThought, status: "streaming", durationMs: undefined },
        ]}
        streaming
      />,
    );
    const viewport = container.querySelector(".thinking-viewport");
    expect(viewport).toHaveAttribute("data-lenis-prevent");
    expect(viewport).toHaveAttribute("role", "region");
  });
});

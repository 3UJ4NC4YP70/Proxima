/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { DreamThinking } from "./dream-thinking";

describe("<DreamThinking />", () => {
  it("uses a visual waiting surface without inventing status or thought text", () => {
    const { container } = render(<DreamThinking streaming hasAnswer={false} />);
    expect(container.querySelector(".dream-thinking")).not.toBeNull();
    expect(container.querySelector(".dream-thinking__waiting")).not.toBeNull();
    expect(container.textContent).toBe("");
    expect(screen.queryByText(/still working|thinking step|step \d+/i)).not.toBeInTheDocument();
  });

  it("renders incoming summary fragments and fades older lines", () => {
    const { container, rerender } = render(
      <DreamThinking streaming hasAnswer summary="Consider" />,
    );
    expect(container.textContent).toContain("Consider");
    rerender(<DreamThinking streaming hasAnswer summary={"Considering the options\nNext line"} />);
    expect(container.textContent).toContain("Considering the options");
    expect(container.textContent).toContain("Next line");
    const lines = container.querySelectorAll(".dream-thinking__line");
    expect(lines).toHaveLength(2);
    expect(lines[0].getAttribute("style")).toContain("opacity");
  });

  it("collapses to an expandable Thought for Xs label after completion", async () => {
    const { container, rerender } = render(
      <DreamThinking streaming hasAnswer={false} summary="A genuine provider summary" />,
    );
    expect(container.querySelector(".dream-thinking__summary")).not.toBeNull();
    rerender(
      <DreamThinking
        streaming={false}
        hasAnswer
        thoughtMs={4200}
        summary="A genuine provider summary"
      />,
    );
    const toggle = screen.getByRole("button", { name: /Thought for 4s/ });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(container.textContent).not.toContain("A genuine provider summary");
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(container.textContent).toContain("A genuine provider summary"));
  });

  it("leaves the expanded panel empty when a provider has no summary", async () => {
    const { container } = render(<DreamThinking streaming={false} thoughtMs={1000} hasAnswer />);
    const toggle = screen.getByRole("button", { name: /Thought for 1s/ });
    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    await waitFor(() => expect(container.querySelector(".dream-thinking__expanded")).not.toBeNull());
    expect(container.querySelector(".dream-thinking__waiting")).not.toBeNull();
    expect(container.textContent).not.toMatch(/thinking step|still working|step \d+/i);
  });
});

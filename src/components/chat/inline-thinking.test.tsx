import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { InlineThinking, explicitThinkingActivity } from "./InlineThinking";

describe("<InlineThinking />", () => {
  it("shows a quiet animated label while waiting", () => {
    const { container } = render(<InlineThinking />);
    expect(screen.getByText("Thinking...")).toBeInTheDocument();
    expect(container.querySelector(".inline-thinking__icon")).not.toBeNull();
    expect(container.querySelector(".inline-thinking__viewport")).toBeNull();
    expect(container.querySelector(".thinking-orb")).toBeNull();
  });

  it("puts public summary text inside the fading viewport", () => {
    const { container } = render(<InlineThinking summary="Considering the options" />);
    expect(container.querySelector(".inline-thinking__viewport")?.textContent).toBe(
      "Considering the options",
    );
    expect(container.querySelector(".inline-thinking__text")).toBeInTheDocument();
  });

  it("accepts only explicit command and file activity", () => {
    expect(explicitThinkingActivity("Planning the project files…")).toBeUndefined();
    expect(explicitThinkingActivity("Waking up the engine…")).toBeUndefined();
    expect(explicitThinkingActivity("$ npm test")).toBe("$ npm test");
    expect(explicitThinkingActivity("Writing file 1 of 2: src/app.ts")).toBe(
      "Writing file 1 of 2: src/app.ts",
    );
    expect(explicitThinkingActivity("Continuing src/app.ts…")).toBe("Continuing src/app.ts…");
  });

  it("does not render after streaming ends", () => {
    const { container } = render(<InlineThinking summary="Done thinking" streaming={false} />);
    expect(container).toBeEmptyDOMElement();
  });
});

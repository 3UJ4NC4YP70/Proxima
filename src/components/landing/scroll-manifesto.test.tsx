/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ScrollManifesto } from "./scroll-manifesto";

function mockMotion(reduced: boolean) {
  vi.stubGlobal(
    "matchMedia",
    vi.fn().mockImplementation((query: string) => ({
      matches: reduced && query.includes("reduce"),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  );
}

describe("<ScrollManifesto />", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("renders the full statement as one readable sentence", () => {
    mockMotion(true);
    const { container } = render(<ScrollManifesto />);
    // Words live in separate spans; the heading's text is the sentence.
    expect(container.querySelector("h2")?.textContent).toContain(
      "Why does this code work on my machine, but not on the server?",
    );
    expect(screen.getByRole("heading", { level: 2 })).toBeInTheDocument();
  });

  it("leaves every word at full ink under reduced motion (no --p written)", () => {
    mockMotion(true);
    const { container } = render(<ScrollManifesto />);
    const heading = container.querySelector("h2")!;
    expect(heading.style.getPropertyValue("--p")).toBe("");
  });

  it("drives the fill from scroll when motion is allowed", async () => {
    mockMotion(false);
    const { container } = render(<ScrollManifesto />);
    const heading = container.querySelector("h2")!;
    // The fill lerps toward the scroll target over rAF frames.
    await waitFor(() => expect(heading.style.getPropertyValue("--p")).not.toBe(""));
  });
});

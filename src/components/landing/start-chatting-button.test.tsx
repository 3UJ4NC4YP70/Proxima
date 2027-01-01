/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { StartChattingButton } from "./start-chatting-button";

describe("<StartChattingButton />", () => {
  it("links to the app with the landing CTA label", () => {
    render(<StartChattingButton />);
    const link = screen.getByRole("link", { name: /start chatting/i });
    expect(link).toHaveAttribute("href", "/app");
  });

  it("keeps the planet mark decorative and accepts a width class", () => {
    const { container } = render(<StartChattingButton className="w-full" />);
    expect(container.querySelector('span[aria-hidden="true"] svg')).not.toBeNull();
    expect(screen.getByRole("link", { name: /start chatting/i }).className).toContain("w-full");
  });
});

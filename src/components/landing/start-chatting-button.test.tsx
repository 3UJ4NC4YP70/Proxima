/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StartChattingButton } from "./start-chatting-button";

const signInMock = vi.hoisted(() => vi.fn().mockResolvedValue(undefined));
vi.mock("next-auth/react", () => ({ signIn: signInMock }));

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

  it("warps on click, morphs into the chooser, and signs in with the picked provider", async () => {
    render(<StartChattingButton />);
    fireEvent.click(screen.getByRole("link", { name: /start chatting/i }));

    const google = await waitFor(
      () => screen.getByRole("button", { name: /continue with google/i }),
      { timeout: 4000 },
    );
    const github = screen.getByRole("button", { name: /continue with github/i });
    expect(github).toBeInTheDocument();

    fireEvent.click(google);
    expect(signInMock).toHaveBeenCalledWith("google", { callbackUrl: "/app" });

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /continue with google/i })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("link", { name: /start chatting/i })).toBeInTheDocument();
  });
});

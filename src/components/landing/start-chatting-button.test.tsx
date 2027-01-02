/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { StartChattingButton } from "./start-chatting-button";
import { site } from "@/lib/site";
import { WARP_SESSION_KEY } from "./warp-reveal";

const pushMock = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: pushMock }) }));

describe("<StartChattingButton />", () => {
  it("links to login with the app as callback, labelled for the landing CTA", () => {
    render(<StartChattingButton />);
    const link = screen.getByRole("link", { name: /start chatting/i });
    expect(link).toHaveAttribute("href", "/login?callbackUrl=%2Fapp");
  });

  it("keeps the planet mark decorative and accepts a width class", () => {
    const { container } = render(<StartChattingButton className="w-full" />);
    expect(container.querySelector('span[aria-hidden="true"] svg')).not.toBeNull();
    expect(screen.getByRole("link", { name: /start chatting/i }).className).toContain("w-full");
  });

  it("plays the warp, flags the arrival, then routes to /login", async () => {
    window.sessionStorage.removeItem(WARP_SESSION_KEY);
    render(<StartChattingButton />);
    fireEvent.click(screen.getByRole("link", { name: /start chatting/i }));

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/login?callbackUrl=%2Fapp"), {
      timeout: 4000,
    });
    expect(window.sessionStorage.getItem(WARP_SESSION_KEY)).toBe("1");
  });

  it("shows the creator's Facebook and Instagram glass links under the CTA", () => {
    render(<StartChattingButton />);
    const facebook = screen.getByRole("link", { name: /facebook/i });
    expect(facebook).toHaveAttribute("href", site.links.facebook);
    expect(facebook).toHaveAttribute("target", "_blank");
    const instagram = screen.getByRole("link", { name: /instagram/i });
    expect(instagram).toHaveAttribute("href", site.links.instagram);
    expect(instagram).toHaveAttribute("target", "_blank");
  });
});

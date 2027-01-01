/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { StartChattingButton } from "./start-chatting-button";

const csrfOk = () =>
  vi.fn().mockResolvedValue({ ok: true, json: async () => ({ csrfToken: "test-token" }) });

describe("<StartChattingButton />", () => {
  beforeEach(() => {
    vi.stubGlobal("fetch", csrfOk());
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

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

  it("warps on click, then morphs into provider sign-in forms", async () => {
    render(<StartChattingButton />);
    fireEvent.click(screen.getByRole("link", { name: /start chatting/i }));

    await waitFor(
      () => screen.getByRole("button", { name: /continue with google/i }),
      { timeout: 4000 },
    );
    expect(screen.getByRole("button", { name: /continue with github/i })).toBeInTheDocument();

    const googleForm = document.querySelector('form[action="/api/auth/signin/google"]');
    expect(googleForm).not.toBeNull();
    expect(googleForm?.querySelector('input[name="callbackUrl"]')).toHaveValue("/app");
    expect(googleForm?.querySelector('input[name="csrfToken"]')).toHaveValue("test-token");
    expect(document.querySelector('form[action="/api/auth/signin/github"]')).not.toBeNull();

    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /continue with google/i })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("link", { name: /start chatting/i })).toBeInTheDocument();
  });

  it("falls back to /login links when the CSRF fetch fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("auth route down")));
    render(<StartChattingButton />);
    fireEvent.click(screen.getByRole("link", { name: /start chatting/i }));

    const google = await waitFor(
      () => screen.getByRole("link", { name: /continue with google/i }),
      { timeout: 4000 },
    );
    expect(google).toHaveAttribute("href", "/login?callbackUrl=%2Fapp");
    expect(screen.getByRole("link", { name: /continue with github/i })).toBeInTheDocument();
  });
});

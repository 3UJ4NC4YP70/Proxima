/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Profile } from "@/lib/chat/types";

const mocks = vi.hoisted(() => ({
  replace: vi.fn(),
  refresh: vi.fn(),
  updateProfile: vi.fn(),
}));
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: mocks.replace, refresh: mocks.refresh }),
}));
vi.mock("@/lib/chat/client/api", () => ({ api: { updateProfile: mocks.updateProfile } }));

const { SignupForm } = await import("./signup-form");

const PROFILE: Profile = {
  id: "u1",
  name: "Alex Rivera",
  displayName: null,
  email: "alex@example.com",
  image: null,
  age: null,
  theme: "dark",
  themePalette: "proxima",
  customThemes: null,
  particles: true,
  memoryEnabled: false,
  memoryConsented: false,
  termsAccepted: false,
  termsAcceptedAt: null,
  termsVersion: null,
  onboarded: false,
};

describe("<SignupForm />", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.updateProfile.mockResolvedValue({});
  });

  it("collects first name, surname, age and required Terms, then saves on confirm", async () => {
    const user = userEvent.setup();
    render(<SignupForm profile={PROFILE} />);

    expect(screen.getByLabelText(/First name/i)).toHaveValue("Alex");
    expect(screen.getByLabelText(/Last name/i)).toHaveValue("Rivera");

    // Cards show on the first step before anything is filled.
    await user.click(screen.getByRole("button", { name: /Continue/i }));
    expect(screen.getByText(/Enter an age from 13 to 120/i)).toBeInTheDocument();
    expect(screen.getByText(/Please accept the Terms of Use/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText("Age"), "22");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /Continue/i }));

    expect(screen.getByRole("heading", { name: "Confirm your details" })).toBeInTheDocument();
    expect(screen.getByText("Alex Rivera")).toBeInTheDocument();
    expect(screen.getByText("22")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Start chatting/i }));
    expect(mocks.updateProfile).toHaveBeenCalledWith({
      firstName: "Alex",
      lastName: "Rivera",
      age: 22,
      termsAccepted: true,
      termsVersion: "2026-11-19",
      completeOnboarding: true,
    });
    expect(mocks.replace).toHaveBeenCalledWith("/app");
  });

  it("blocks under-13 sign-ups", async () => {
    const user = userEvent.setup();
    render(<SignupForm profile={PROFILE} />);
    await user.type(screen.getByLabelText("Age"), "12");
    await user.click(screen.getByRole("checkbox"));
    await user.click(screen.getByRole("button", { name: /Continue/i }));
    expect(screen.getByText(/at least 13/i)).toBeInTheDocument();
    expect(screen.queryByText("Confirm your details")).not.toBeInTheDocument();
  });
});

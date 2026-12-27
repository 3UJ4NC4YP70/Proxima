/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const live = vi.hoisted(() => ({
  current: null as unknown,
  toggleMute: vi.fn(),
  interrupt: vi.fn(),
  sendTyped: vi.fn(),
  retry: vi.fn(),
}));

vi.mock("@/lib/chat/client/use-live-call", () => ({
  useLiveCall: () => live.current,
}));

import { LiveCallOverlay } from "./live-call";

function canned(overrides: Record<string, unknown> = {}) {
  return {
    phase: "listening",
    muted: false,
    interim: "hel",
    turns: [
      { role: "user", text: "hello" },
      { role: "assistant", text: "Hi there! How can I help?" },
    ],
    errorMessage: null,
    notice: null,
    textOnly: false,
    sttSupported: true,
    getMicLevel: () => 0,
    toggleMute: live.toggleMute,
    interrupt: live.interrupt,
    sendTyped: live.sendTyped,
    retry: live.retry,
    ...overrides,
  };
}

const baseProps = {
  conversationId: "conv-1",
  voice: "girl" as const,
  speed: 1,
  engine: "natural" as const,
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(null);
  live.current = canned();
});

describe("<LiveCallOverlay />", () => {
  it("shows the timer pill, captions and the call controls", () => {
    render(<LiveCallOverlay {...baseProps} onClose={vi.fn()} onConversationId={vi.fn()} />);
    expect(screen.getByText("Live")).toBeTruthy();
    expect(screen.getByText("0:00")).toBeTruthy();
    expect(screen.getByText("hel")).toBeTruthy();
    expect(screen.getByText(/Hi there/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Mute microphone" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "End live call" })).toBeTruthy();
  });

  it("ends the call and toggles mute from the controls", async () => {
    const onClose = vi.fn();
    render(<LiveCallOverlay {...baseProps} onClose={onClose} onConversationId={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Mute microphone" }));
    expect(live.toggleMute).toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "End live call" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("offers typed input in text-only mode", async () => {
    live.current = canned({ textOnly: true, interim: "", turns: [] });
    render(<LiveCallOverlay {...baseProps} onClose={vi.fn()} onConversationId={vi.fn()} />);
    const input = screen.getByLabelText("Type instead of speaking");
    await userEvent.type(input, "typed hello");
    await userEvent.click(screen.getByRole("button", { name: "Send typed message" }));
    expect(live.sendTyped).toHaveBeenCalledWith("typed hello");
  });
});

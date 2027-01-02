/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ModeMenu } from "./mode-menu";

describe("<ModeMenu />", () => {
  it("lists all four modes and reports the chosen one", async () => {
    const onChange = vi.fn();
    render(<ModeMenu mode="thinking" onChange={onChange} />);

    const trigger = screen.getByRole("button", { name: /answer mode: thinking/i });
    await userEvent.click(trigger);

    expect(screen.getByRole("menu", { name: "Answer mode" })).toBeInTheDocument();
    expect(screen.getByRole("menuitemradio", { name: /thinking/i })).toHaveAttribute("aria-checked", "true");

    await userEvent.click(screen.getByRole("menuitemradio", { name: /coding/i }));
    expect(onChange).toHaveBeenCalledWith("coding");
    // Choosing a mode closes the menu.
    expect(screen.queryByRole("menu", { name: "Answer mode" })).toBeNull();
  });

  it("closes with Escape and offers no thinking-effort picker", async () => {
    render(<ModeMenu mode="analyze" onChange={() => {}} />);
    await userEvent.click(screen.getByRole("button", { name: /answer mode: analyze/i }));

    // Effort is fixed at High: no Low / Medium / High choosing buttons.
    expect(screen.queryByRole("group", { name: "Thinking effort" })).toBeNull();
    expect(screen.queryByRole("menuitemradio", { name: /^(low|medium|high)$/i })).toBeNull();
    expect(screen.queryByRole("menuitemcheckbox", { name: /show thinking/i })).toBeNull();

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("menu", { name: "Answer mode" })).toBeNull();
  });
});

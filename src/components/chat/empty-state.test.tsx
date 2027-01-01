/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { EmptyState } from "./empty-state";

/**
 * The first screen of a new chat. Every starter has to be a real button that
 * sends its own text — no decorative examples.
 */
describe("<EmptyState />", () => {
  it("greets the signed-in user on the same measure as the conversation", () => {
    const { container } = render(<EmptyState name="Sujan" />);
    expect(screen.getByText(/welcome back, sujan/i)).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 2 })).toHaveTextContent(/ask anything/i);
    expect(container.querySelector(".max-w-\\[46rem\\]")).not.toBeNull();
  });

  it("falls back to a neutral label when there is no name", () => {
    render(<EmptyState />);
    expect(screen.getByText(/new conversation/i)).toBeInTheDocument();
  });

  it("sends the exact prompt of whichever starter is pressed", async () => {
    const onStart = vi.fn();
    render(<EmptyState onStart={onStart} />);
    const starters = screen.getAllByRole("button");
    expect(starters).toHaveLength(3);
    await userEvent.click(starters[1]);
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onStart.mock.calls[0][0]).toMatch(/longest palindromic substring/i);
  });

  it("is reachable and fireable from the keyboard", async () => {
    const onStart = vi.fn();
    render(<EmptyState onStart={onStart} />);
    await userEvent.tab();
    expect(screen.getAllByRole("button")[0]).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    expect(onStart).toHaveBeenCalledTimes(1);
  });

  it("hides the starters when nothing can handle them", () => {
    render(<EmptyState />);
    expect(screen.queryAllByRole("button")).toHaveLength(0);
  });
});

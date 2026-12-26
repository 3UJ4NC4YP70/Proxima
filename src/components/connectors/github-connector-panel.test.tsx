/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GithubConnectorPanel } from "./github-connector-panel";

const mocks = vi.hoisted(() => ({
  githubConnector: vi.fn(),
  listGithubRepositories: vi.fn(),
  disconnectGithubConnector: vi.fn(),
}));

vi.mock("@/lib/chat/client/api", () => ({ api: mocks }));

const disconnected = { configured: true, connected: false, login: null };
const connected = { configured: true, connected: true, login: "octocat" };

beforeEach(() => {
  vi.clearAllMocks();
  window.history.replaceState({}, "", "/");
  mocks.disconnectGithubConnector.mockResolvedValue({ connected: false });
});

describe("GithubConnectorPanel", () => {
  it("offers a same-site GitHub connection from Settings", () => {
    render(<GithubConnectorPanel initialStatus={disconnected} />);
    const link = screen.getByRole("link", { name: "Connect GitHub" });
    expect(link).toHaveAttribute(
      "href",
      "/api/connectors/github/start?returnTo=%2Fsettings%23settings-connectors",
    );
    expect(mocks.githubConnector).not.toHaveBeenCalled();
  });

  it("shows only connection state and disconnects without listing repositories", async () => {
    render(<GithubConnectorPanel initialStatus={connected} />);

    expect(screen.getByText("GitHub connected")).toBeInTheDocument();
    expect(screen.getByText("@octocat")).toBeInTheDocument();
    expect(screen.getByText("On")).toBeInTheDocument();
    expect(screen.queryByText("Your repositories")).not.toBeInTheDocument();
    expect(mocks.listGithubRepositories).not.toHaveBeenCalled();

    await userEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    expect(mocks.disconnectGithubConnector).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("link", { name: "Connect GitHub" })).toBeInTheDocument();
    expect(screen.getByText("GitHub not connected")).toBeInTheDocument();
    expect(screen.getByText("Off")).toBeInTheDocument();
  });

  it("loads status when used from the chat dialog", async () => {
    mocks.githubConnector.mockResolvedValue({ connector: disconnected });
    render(<GithubConnectorPanel returnTo="/app" />);
    expect(await screen.findByRole("link", { name: "Connect GitHub" })).toBeInTheDocument();
    expect(mocks.githubConnector).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "Connect GitHub" })).toHaveAttribute(
      "href",
      "/api/connectors/github/start?returnTo=%2Fapp",
    );
  });
});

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

  it("loads repositories and disconnects the connected account", async () => {
    mocks.listGithubRepositories.mockResolvedValue({
      repositories: [
        {
          id: 1,
          name: "proxima",
          fullName: "octocat/proxima",
          private: true,
          url: "https://github.com/octocat/proxima",
          description: "The app",
          defaultBranch: "main",
          updatedAt: "2026-12-26T00:00:00Z",
        },
      ],
    });
    render(<GithubConnectorPanel initialStatus={connected} />);

    expect(await screen.findByText("octocat/proxima")).toBeInTheDocument();
    expect(screen.getByText("Private")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Disconnect" }));
    expect(mocks.disconnectGithubConnector).toHaveBeenCalledTimes(1);
    expect(await screen.findByRole("link", { name: "Connect GitHub" })).toBeInTheDocument();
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

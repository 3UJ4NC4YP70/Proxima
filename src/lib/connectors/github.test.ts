// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encryptGithubSecret } from "./github-crypto";

const state = vi.hoisted(() => ({
  findUnique: vi.fn(),
  update: vi.fn(),
  upsert: vi.fn(),
  deleteMany: vi.fn(),
}));

vi.mock("@/lib/db", () => ({
  db: {
    githubConnection: {
      findUnique: state.findUnique,
      update: state.update,
      upsert: state.upsert,
      deleteMany: state.deleteMany,
    },
  },
}));

import {
  completeGithubConnection,
  getGithubConnectorConfig,
  listGithubRepositoriesForUser,
  resolveGithubRepositorySelection,
} from "./github";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const repository = {
  id: 1,
  name: "proxima",
  full_name: "octocat/proxima",
  private: true,
  html_url: "https://github.com/octocat/proxima",
  description: "The app",
  default_branch: "main",
  updated_at: "2026-12-26T00:00:00Z",
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("AUTH_SECRET", "a-test-secret-with-at-least-32-characters");
  vi.stubEnv("AUTH_GITHUB_ID", "github-client");
  vi.stubEnv("AUTH_GITHUB_SECRET", "github-secret");
  vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://example.com");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("GitHub connector service", () => {
  it("uses the login OAuth app and a same-site callback by default", () => {
    const config = getGithubConnectorConfig({
      AUTH_GITHUB_ID: "github-client",
      AUTH_GITHUB_SECRET: "github-secret",
      NEXT_PUBLIC_SITE_URL: "https://example.com",
    });
    expect(config).toMatchObject({
      clientId: "github-client",
      clientSecret: "github-secret",
      redirectUri: "https://example.com/api/connectors/github/callback",
      configured: true,
    });
    expect(config.scope).toContain("repo");
  });

  it("does not mix a partial dedicated app with login credentials", () => {
    const config = getGithubConnectorConfig({
      AUTH_GITHUB_ID: "login-client",
      AUTH_GITHUB_SECRET: "login-secret",
      GITHUB_CONNECTOR_CLIENT_ID: "dedicated-client",
    });
    expect(config.configured).toBe(false);
    expect(config.clientId).toBe("dedicated-client");
    expect(config.clientSecret).toBe("");
  });

  it("lists safe repository metadata using the stored user token", async () => {
    state.findUnique.mockResolvedValue({
      userId: "user-1",
      githubUserId: "123",
      githubLogin: "octocat",
      accessTokenEncrypted: encryptGithubSecret("github-access-token"),
      refreshTokenEncrypted: null,
      scope: "repo",
      expiresAt: null,
    });
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse([repository]));
    vi.stubGlobal("fetch", fetchMock);

    await expect(listGithubRepositoriesForUser("user-1")).resolves.toEqual([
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
    ]);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("https://api.github.com/user/repos?");
    expect(init?.headers).toMatchObject({ Authorization: "Bearer github-access-token" });
  });

  it("resolves only repositories granted to the connected user", async () => {
    state.findUnique.mockResolvedValue({
      userId: "user-1",
      githubUserId: "123",
      githubLogin: "octocat",
      accessTokenEncrypted: encryptGithubSecret("github-access-token"),
      refreshTokenEncrypted: null,
      scope: "repo",
      expiresAt: null,
    });
    vi.stubGlobal(
      "fetch",
      vi.fn().mockImplementation(() => Promise.resolve(jsonResponse([repository]))),
    );

    await expect(resolveGithubRepositorySelection("user-1", "OCTOCAT/PROXIMA")).resolves.toMatchObject({
      fullName: "octocat/proxima",
    });
    await expect(resolveGithubRepositorySelection("user-1", "octocat/not-granted")).rejects.toMatchObject({
      code: "github_repository_not_accessible",
    });
  });

  it("requires a connection before listing repositories", async () => {
    state.findUnique.mockResolvedValue(null);
    await expect(listGithubRepositoriesForUser("user-1")).rejects.toMatchObject({
      code: "github_not_connected",
    });
  });

  it("does not retain a stale refresh token after GitHub rotates credentials", async () => {
    state.findUnique.mockResolvedValue({
      userId: "user-1",
      githubUserId: "123",
      githubLogin: "octocat",
      accessTokenEncrypted: encryptGithubSecret("old-access-token"),
      refreshTokenEncrypted: encryptGithubSecret("old-refresh-token"),
      scope: "repo",
      expiresAt: new Date(0),
    });
    state.update.mockResolvedValue({
      accessTokenEncrypted: encryptGithubSecret("new-access-token"),
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({ access_token: "new-access-token", expires_in: 3600, scope: "repo" }),
      )
      .mockResolvedValueOnce(jsonResponse([]));
    vi.stubGlobal("fetch", fetchMock);

    await listGithubRepositoriesForUser("user-1");
    expect(state.update.mock.calls[0]![0].data.refreshTokenEncrypted).toBeNull();
  });

  it("stores encrypted credentials after the OAuth callback", async () => {
    state.findUnique.mockResolvedValue(null);
    state.upsert.mockResolvedValue({});
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        jsonResponse({
          access_token: "github-access-token",
          refresh_token: "github-refresh-token",
          expires_in: 3600,
          scope: "repo",
        }),
      )
      .mockResolvedValueOnce(jsonResponse({ id: 123, login: "octocat" }));
    vi.stubGlobal("fetch", fetchMock);
    const config = getGithubConnectorConfig();

    await completeGithubConnection({ userId: "user-1", code: "oauth-code", config });
    expect(state.upsert).toHaveBeenCalledTimes(1);
    const create = state.upsert.mock.calls[0]![0].create;
    expect(create.githubUserId).toBe("123");
    expect(create.accessTokenEncrypted).not.toContain("github-access-token");
    expect(create.refreshTokenEncrypted).not.toContain("github-refresh-token");
  });

  it("refuses to connect a GitHub account owned by another PROXIMA user", async () => {
    state.findUnique.mockResolvedValueOnce({ userId: "another-user" });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(jsonResponse({ access_token: "github-access-token" }))
      .mockResolvedValueOnce(jsonResponse({ id: 123, login: "octocat" }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      completeGithubConnection({
        userId: "user-1",
        code: "oauth-code",
        config: getGithubConnectorConfig(),
      }),
    ).rejects.toMatchObject({ code: "github_already_connected" });
    expect(state.upsert).not.toHaveBeenCalled();
  });
});

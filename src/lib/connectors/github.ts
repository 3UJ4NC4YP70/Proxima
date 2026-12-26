import "server-only";

import { z } from "zod";
import { ApiError } from "@/lib/api/http";
import { db } from "@/lib/db";
import { resolveSiteUrl } from "@/lib/site";
import { decryptGithubSecret, encryptGithubSecret } from "./github-crypto";
import type { GithubConnectorStatus, GithubRepository } from "./types";

const GITHUB_API_URL = "https://api.github.com";
const GITHUB_OAUTH_URL = "https://github.com/login/oauth";
const DEFAULT_GITHUB_SCOPE = "repo read:user offline_access";
const MAX_REPOSITORY_PAGES = 3;
const REPOSITORIES_PER_PAGE = 100;

const tokenResponseSchema = z
  .object({
    access_token: z.string().min(1).optional(),
    refresh_token: z.string().min(1).optional(),
    expires_in: z.number().int().positive().optional(),
    scope: z.string().optional(),
    error: z.string().optional(),
  })
  .passthrough();

const githubUserSchema = z.object({
  id: z.number().int().positive(),
  login: z.string().min(1).max(255),
});

const githubRepositorySchema = z.object({
  id: z.number().int().positive(),
  name: z.string().min(1).max(255),
  full_name: z.string().min(1).max(512),
  private: z.boolean(),
  html_url: z.string().url().max(2048),
  description: z.string().max(2000).nullable(),
  default_branch: z.string().max(255).nullable(),
  updated_at: z.string().max(100).nullable(),
});

export type GithubConnectorConfig = {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
  scope: string;
  configured: boolean;
};

export type StoredGithubConnection = {
  userId: string;
  githubUserId: string;
  githubLogin: string;
  accessTokenEncrypted: string;
  refreshTokenEncrypted: string | null;
  scope: string;
  expiresAt: Date | null;
};

type GithubTokenResponse = z.infer<typeof tokenResponseSchema>;

const connectionSelect = {
  userId: true,
  githubUserId: true,
  githubLogin: true,
  accessTokenEncrypted: true,
  refreshTokenEncrypted: true,
  scope: true,
  expiresAt: true,
} as const;

function notConfiguredError(): ApiError {
  return new ApiError(
    503,
    "github_connector_not_configured",
    "GitHub repository access is not configured yet. Please contact the site administrator.",
  );
}

function reconnectError(): ApiError {
  return new ApiError(
    409,
    "github_reconnect_required",
    "Your GitHub connection expired or was revoked. Please reconnect GitHub.",
  );
}

function unavailableError(): ApiError {
  return new ApiError(
    502,
    "github_unavailable",
    "GitHub could not be reached. Please try again in a moment.",
  );
}

/** Use dedicated connector credentials, or the existing GitHub login app. */
export function getGithubConnectorConfig(
  env: Record<string, string | undefined> = process.env,
): GithubConnectorConfig {
  const dedicatedId = env.GITHUB_CONNECTOR_CLIENT_ID?.trim() || "";
  const dedicatedSecret = env.GITHUB_CONNECTOR_CLIENT_SECRET?.trim() || "";
  // Credentials must come from one OAuth app. A partial dedicated pair is
  // treated as incomplete instead of silently mixing it with login secrets.
  const hasDedicatedCredentials = Boolean(dedicatedId || dedicatedSecret);
  const clientId = hasDedicatedCredentials
    ? dedicatedId
    : env.AUTH_GITHUB_ID?.trim() || "";
  const clientSecret = hasDedicatedCredentials
    ? dedicatedSecret
    : env.AUTH_GITHUB_SECRET?.trim() || "";
  const redirectUri =
    env.GITHUB_CONNECTOR_REDIRECT_URI?.trim() ||
    `${resolveSiteUrl(env)}/api/connectors/github/callback`;
  return {
    clientId,
    clientSecret,
    redirectUri,
    scope: env.GITHUB_CONNECTOR_SCOPE?.trim() || DEFAULT_GITHUB_SCOPE,
    configured: Boolean(clientId && clientSecret),
  };
}

export function isGithubConnectorConfigured(): boolean {
  return getGithubConnectorConfig().configured;
}

export function requireGithubConnectorConfig(): GithubConnectorConfig {
  const config = getGithubConnectorConfig();
  if (!config.configured) throw notConfiguredError();
  // Fail early on a malformed administrator-provided callback URL.
  try {
    const url = new URL(config.redirectUri);
    if (url.protocol !== "https:" && url.hostname !== "localhost" && url.hostname !== "127.0.0.1") {
      throw new Error("invalid protocol");
    }
  } catch {
    throw new ApiError(
      500,
      "github_connector_configuration",
      "The GitHub connector callback URL is invalid.",
    );
  }
  return config;
}

async function requestGithubToken(
  config: GithubConnectorConfig,
  params: Record<string, string>,
): Promise<GithubTokenResponse> {
  let response: Response;
  try {
    response = await fetch(`${GITHUB_OAUTH_URL}/access_token`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: new URLSearchParams({
        client_id: config.clientId,
        client_secret: config.clientSecret,
        ...params,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw unavailableError();
  }

  const data: unknown = await response.json().catch(() => null);
  const parsed = tokenResponseSchema.safeParse(data);
  if (!response.ok || !parsed.success || parsed.data.error || !parsed.data.access_token) {
    throw new ApiError(
      400,
      "github_oauth_failed",
      "GitHub could not complete the connection. Please try again.",
    );
  }
  return parsed.data;
}

async function fetchGithubUser(accessToken: string): Promise<{ id: number; login: string }> {
  let response: Response;
  try {
    response = await fetch(`${GITHUB_API_URL}/user`, {
      headers: githubHeaders(accessToken),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw unavailableError();
  }
  if (response.status === 401) throw reconnectError();
  if (!response.ok) throw unavailableError();
  const parsed = githubUserSchema.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw unavailableError();
  return parsed.data;
}

function githubHeaders(accessToken: string): HeadersInit {
  return {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${accessToken}`,
    "X-GitHub-Api-Version": "2022-11-28",
    "User-Agent": "proxima-github-connector",
  };
}

async function githubApiRequest(path: string, accessToken: string): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`${GITHUB_API_URL}${path}`, {
      headers: githubHeaders(accessToken),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw unavailableError();
  }
  if (response.status === 401) throw reconnectError();
  if (!response.ok) throw unavailableError();
  return response;
}

function tokenExpiry(expiresIn: number | undefined): Date | null {
  return expiresIn ? new Date(Date.now() + expiresIn * 1000) : null;
}

async function refreshGithubConnection(
  connection: StoredGithubConnection,
  config: GithubConnectorConfig,
): Promise<string> {
  if (!connection.refreshTokenEncrypted) throw reconnectError();
  const tokens = await requestGithubToken(config, {
    grant_type: "refresh_token",
    refresh_token: decryptGithubSecret(connection.refreshTokenEncrypted),
  });
  if (!tokens.access_token) throw reconnectError();
  const updated = await db.githubConnection.update({
    where: { userId: connection.userId },
    data: {
      accessTokenEncrypted: encryptGithubSecret(tokens.access_token),
      // GitHub rotates refresh tokens. Never retain an old token after a
      // refresh response that does not include a replacement.
      refreshTokenEncrypted: tokens.refresh_token
        ? encryptGithubSecret(tokens.refresh_token)
        : null,
      expiresAt: tokenExpiry(tokens.expires_in),
      scope: tokens.scope || connection.scope,
    },
    select: { accessTokenEncrypted: true },
  });
  return decryptGithubSecret(updated.accessTokenEncrypted);
}

async function validGithubAccessToken(
  connection: StoredGithubConnection,
  config: GithubConnectorConfig,
): Promise<string> {
  try {
    if (connection.expiresAt && connection.expiresAt.getTime() <= Date.now() + 60_000) {
      return await refreshGithubConnection(connection, config);
    }
    return decryptGithubSecret(connection.accessTokenEncrypted);
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw reconnectError();
  }
}

async function storedConnection(userId: string): Promise<StoredGithubConnection | null> {
  return db.githubConnection.findUnique({ where: { userId }, select: connectionSelect });
}

/**
 * Keep GitHub credentials inside a server-only operation. Workspace and Git
 * tools use this callback instead of returning a token to a route or client.
 */
export async function withGithubAccessToken<T>(
  userId: string,
  operation: (accessToken: string) => Promise<T>,
): Promise<T> {
  const config = requireGithubConnectorConfig();
  const connection = await storedConnection(userId);
  if (!connection) {
    throw new ApiError(409, "github_not_connected", "Connect GitHub before accessing repositories.");
  }
  const accessToken = await validGithubAccessToken(connection, config);
  return operation(accessToken);
}

export async function getGithubConnectorStatus(userId: string): Promise<GithubConnectorStatus> {
  const config = getGithubConnectorConfig();
  const connection = await db.githubConnection.findUnique({
    where: { userId },
    select: { githubLogin: true },
  });
  return {
    configured: config.configured,
    connected: Boolean(connection),
    login: connection?.githubLogin ?? null,
  };
}

const githubRepositoryNameSchema = z
  .string()
  .min(1)
  .max(200)
  .regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/(?!\.{1,2}$)[A-Za-z0-9_.-]{1,100}$/);

function toGithubRepository(repository: z.infer<typeof githubRepositorySchema>): GithubRepository {
  const url = new URL(repository.html_url);
  if (url.protocol !== "https:" || url.hostname !== "github.com") throw unavailableError();
  return {
    id: repository.id,
    name: repository.name,
    fullName: repository.full_name,
    private: repository.private,
    url: repository.html_url,
    description: repository.description,
    defaultBranch: repository.default_branch,
    updatedAt: repository.updated_at,
  };
}

/** List at most 300 repositories, newest first, using only the user's token. */
export async function listGithubRepositoriesForUser(userId: string): Promise<GithubRepository[]> {
  const config = requireGithubConnectorConfig();
  const connection = await storedConnection(userId);
  if (!connection) {
    throw new ApiError(409, "github_not_connected", "Connect GitHub before listing repositories.");
  }
  const accessToken = await validGithubAccessToken(connection, config);
  const repositories: GithubRepository[] = [];

  for (let page = 1; page <= MAX_REPOSITORY_PAGES; page += 1) {
    const query = new URLSearchParams({
      per_page: String(REPOSITORIES_PER_PAGE),
      page: String(page),
      sort: "updated",
      affiliation: "owner,collaborator,organization_member",
    });
    const response = await githubApiRequest(`/user/repos?${query}`, accessToken);
    const parsed = z.array(githubRepositorySchema).safeParse(await response.json().catch(() => null));
    if (!parsed.success) throw unavailableError();
    repositories.push(...parsed.data.map(toGithubRepository));
    if (parsed.data.length < REPOSITORIES_PER_PAGE) break;
  }
  return repositories.slice(0, MAX_REPOSITORY_PAGES * REPOSITORIES_PER_PAGE);
}

/** Resolve a selection through the same owner-scoped listing, never an arbitrary client URL. */
export async function resolveGithubRepositorySelection(
  userId: string,
  fullName: string,
): Promise<GithubRepository> {
  const name = githubRepositoryNameSchema.parse(fullName);
  const repository = (await listGithubRepositoriesForUser(userId)).find(
    (item) => item.fullName.toLowerCase() === name.toLowerCase(),
  );
  if (!repository) {
    throw new ApiError(
      403,
      "github_repository_not_accessible",
      "Select a repository that Proxima has permission to access, then try again.",
    );
  }
  return repository;
}

/** Complete the connector callback and atomically upsert the user's connection. */
export async function completeGithubConnection({
  userId,
  code,
  config,
}: {
  userId: string;
  code: string;
  config: GithubConnectorConfig;
}): Promise<void> {
  const tokens = await requestGithubToken(config, {
    code,
    redirect_uri: config.redirectUri,
  });
  if (!tokens.access_token) throw unavailableError();
  const githubUser = await fetchGithubUser(tokens.access_token);
  const githubUserId = String(githubUser.id);

  const existingGithubAccount = await db.githubConnection.findUnique({
    where: { githubUserId },
    select: { userId: true },
  });
  if (existingGithubAccount && existingGithubAccount.userId !== userId) {
    throw new ApiError(
      409,
      "github_already_connected",
      "This GitHub account is already connected to another PROXIMA account.",
    );
  }

  const data = {
    githubUserId,
    githubLogin: githubUser.login,
    accessTokenEncrypted: encryptGithubSecret(tokens.access_token),
    // A reconnect replaces the credential pair. Do not keep a stale refresh
    // token when GitHub issues a non-expiring token or omits a replacement.
    refreshTokenEncrypted: tokens.refresh_token
      ? encryptGithubSecret(tokens.refresh_token)
      : null,
    scope: tokens.scope || config.scope,
    expiresAt: tokenExpiry(tokens.expires_in),
  };

  try {
    await db.githubConnection.upsert({
      where: { userId },
      create: { userId, ...data },
      update: data,
    });
  } catch (error) {
    // The unique GitHub id also protects against two simultaneous connections.
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      throw new ApiError(
        409,
        "github_already_connected",
        "This GitHub account is already connected to another PROXIMA account.",
      );
    }
    throw error;
  }
}

export async function disconnectGithubConnection(userId: string): Promise<void> {
  await db.githubConnection.deleteMany({ where: { userId } });
}

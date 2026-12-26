/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { cookies } from "next/headers";
import { NextRequest, NextResponse } from "next/server";
import { ApiError } from "@/lib/api/http";
import { getApiUserId } from "@/lib/auth/api";
import {
  githubOAuthStateCookie,
  verifyGithubOAuthState,
} from "@/lib/connectors/github-crypto";
import { getConnectorReturnTo, withConnectorError } from "@/lib/connectors/github-route-utils";
import {
  completeGithubConnection,
  getGithubConnectorConfig,
  requireGithubConnectorConfig,
} from "@/lib/connectors/github";

/** Finish the GitHub OAuth flow and save the connection for the signed-in user. */
export async function GET(request: NextRequest) {
  const jar = await cookies();
  const stateCookie = jar.get(githubOAuthStateCookie.name)?.value;
  const userId = await getApiUserId();

  const clearState = (response: NextResponse) => {
    response.cookies.set(githubOAuthStateCookie.name, "", {
      httpOnly: true,
      sameSite: "lax",
      secure: request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https",
      path: "/api/connectors/github",
      maxAge: 0,
    });
    return response;
  };
  const redirectTo = (returnTo: string, errorCode?: string) => {
    const destination = errorCode ? withConnectorError(returnTo, errorCode) : returnTo;
    return clearState(NextResponse.redirect(new URL(destination, request.nextUrl), 303));
  };

  if (!userId) {
    const login = new URL("/login", request.nextUrl);
    login.searchParams.set("callbackUrl", "/settings#settings-connectors");
    return clearState(NextResponse.redirect(login));
  }

  const state = request.nextUrl.searchParams.get("state") ?? "";
  const payload = verifyGithubOAuthState(state, stateCookie, userId);
  if (!payload) return redirectTo("/settings#settings-connectors", "state");
  const returnTo = getConnectorReturnTo(payload.returnTo);

  const githubError = request.nextUrl.searchParams.get("error");
  if (githubError) {
    return redirectTo(returnTo, githubError === "access_denied" ? "denied" : "github");
  }

  const code = request.nextUrl.searchParams.get("code") ?? "";
  if (!code || code.length > 4096) return redirectTo(returnTo, "github");

  let config: ReturnType<typeof getGithubConnectorConfig>;
  try {
    config = requireGithubConnectorConfig();
  } catch {
    return redirectTo(returnTo, "configuration");
  }
  if (payload.redirectUri !== config.redirectUri) return redirectTo(returnTo, "configuration");

  try {
    await completeGithubConnection({ userId, code, config });
    return redirectTo(returnTo);
  } catch (error) {
    const apiCode = error instanceof ApiError ? error.code : "github";
    const friendlyCode =
      apiCode === "github_already_connected"
        ? "already_connected"
        : apiCode === "github_reconnect_required"
          ? "reconnect"
          : "github";
    return redirectTo(returnTo, friendlyCode);
  }
}

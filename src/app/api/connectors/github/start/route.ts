/*
  || Created and Approved ||
            BY
  ||  Sujan Shrestha.         ||
*/
import { NextRequest, NextResponse } from "next/server";
import { getApiUserId } from "@/lib/auth/api";
import {
  createGithubOAuthState,
  githubOAuthStateCookie,
} from "@/lib/connectors/github-crypto";
import { getConnectorReturnTo, withConnectorError } from "@/lib/connectors/github-route-utils";
import { requireGithubConnectorConfig } from "@/lib/connectors/github";

/** Start the repository connector's GitHub OAuth flow. */
export async function GET(request: NextRequest) {
  const returnTo = getConnectorReturnTo(request.nextUrl.searchParams.get("returnTo"));
  const userId = await getApiUserId();
  if (!userId) {
    const login = new URL("/login", request.nextUrl);
    login.searchParams.set("callbackUrl", returnTo);
    return NextResponse.redirect(login);
  }

  let config: ReturnType<typeof requireGithubConnectorConfig>;
  try {
    config = requireGithubConnectorConfig();
  } catch {
    return NextResponse.redirect(
      new URL(withConnectorError(returnTo, "configuration"), request.nextUrl),
    );
  }

  const { state, cookieValue } = createGithubOAuthState(userId, returnTo, config.redirectUri);
  const authorizationUrl = new URL("https://github.com/login/oauth/authorize");
  authorizationUrl.searchParams.set("client_id", config.clientId);
  authorizationUrl.searchParams.set("redirect_uri", config.redirectUri);
  authorizationUrl.searchParams.set("scope", config.scope);
  authorizationUrl.searchParams.set("state", state);
  authorizationUrl.searchParams.set("response_type", "code");

  const response = NextResponse.redirect(authorizationUrl);
  response.headers.set("Cache-Control", "no-store");
  response.cookies.set(githubOAuthStateCookie.name, cookieValue, {
    httpOnly: true,
    sameSite: "lax",
    secure: request.nextUrl.protocol === "https:" || request.headers.get("x-forwarded-proto") === "https",
    path: "/api/connectors/github",
    maxAge: githubOAuthStateCookie.maxAge,
  });
  return response;
}
